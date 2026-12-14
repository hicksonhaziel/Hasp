import {randomBytes,randomUUID} from 'node:crypto';
import type {DbPool} from '@hasp/db';
import {getUdtScriptForAsset,type TransitionActor} from '@hasp/engine';
import {toHex,type FiberClient,type HexString,type CkbInvoice} from '@hasp/fiber-client';
import type {CommitmentService} from './commitment-service.js';

type Share = {
  kind:'organiser_payout'|'kickback'|'donation';
  amount:bigint;
  invoice?:string;
  recipient?:string;
};
type Context = {
  pool:DbPool;
  organiserNode:FiberClient;
  attendeeSandboxNode:FiberClient;
  commitmentService:CommitmentService;
  actor:TransitionActor;
  allowDemo:boolean;
};

function tokenScript(invoice:CkbInvoice) {
  return invoice.data.attrs.flatMap(a=>a && typeof a==='object' && 'udt_script' in a ? [a.udt_script] : []);
}

export function checkDestination(source:CkbInvoice,target:CkbInvoice,amount:bigint) {
  if(target.currency!=='Fibt'||!target.amount||BigInt(target.amount)!==amount) {
    throw new Error('Request the exact payout amount on Fiber testnet.');
  }
  // Compare the node-decoded UDT script, including issuer arguments.
  if(JSON.stringify(tokenScript(source))!==JSON.stringify(tokenScript(target))) {
    throw new Error('The payment request uses a different asset.');
  }
}

async function finishBatch(pool:DbPool,service:CommitmentService,batch:string,actor:TransitionActor){
  const sources=await pool.query<{commitment_id:string}>(
    `SELECT s.commitment_id FROM payout_sources s JOIN commitments c ON c.id=s.commitment_id
     WHERE s.batch_id=$1 AND c.state='FORFEITED'
     AND EXISTS (SELECT 1 FROM payouts WHERE batch_id=$1)
     AND NOT EXISTS (SELECT 1 FROM payouts WHERE batch_id=$1 AND status<>'SETTLED')`,[batch]);
  for(const {commitment_id:id} of sources.rows) {
    await service.applyTransition(id,{action:'MARK_PAID_OUT',actor,nowMs:Date.now(),
      idempotencyKey:'payout:'+batch+':'+id});
  }
}

// A timeout is ambiguous. Only query the original payment hash, never resend it.
export async function reconcilePayouts(pool:DbPool,node:FiberClient,service:CommitmentService){
  const open=await pool.query<{id:string;fiber_payment_hash:HexString}>(
    "SELECT id,fiber_payment_hash FROM payouts WHERE batch_id IS NOT NULL AND status='SUBMITTED'");
  for(const row of open.rows){
    const result=await node.getPayment(row.fiber_payment_hash).catch(()=>null);
    if(result?.status==='Success'||result?.status==='Failed'){
      await pool.query("UPDATE payouts SET status=$2,updated_at=NOW() WHERE id=$1 AND status='SUBMITTED'",
        [row.id,result.status==='Success'?'SETTLED':'FAILED']);
    }
  }
  const batches=await pool.query<{batch_id:string}>(
    `SELECT DISTINCT s.batch_id FROM payout_sources s JOIN commitments c ON c.id=s.commitment_id
     WHERE c.state='FORFEITED'`);
  for(const row of batches.rows){
    await finishBatch(pool,service,row.batch_id,{kind:'system',id:'payout-reconciliation'});
    // Only a completely failed batch is safe to release for a new request.
    await pool.query(`DELETE FROM payout_sources WHERE batch_id=$1
      AND EXISTS (SELECT 1 FROM payouts WHERE batch_id=$1 AND status='FAILED')
      AND NOT EXISTS (SELECT 1 FROM payouts WHERE batch_id=$1 AND status<>'FAILED')`,[row.batch_id]);
  }
}

export function checkDailyLimit(limit:string,asset:string,used:bigint,requested:bigint) {
  if(asset !== 'HUSD' || !/^[1-9][0-9]{0,8}$/.test(limit) || used + requested > BigInt(limit)*100_000_000n)
    throw new Error('This payment is outside the organisation’s 24-hour HUSD limit.');
}

export async function payBatch(ctx:Context,org:string,event:string|undefined,ids:string[],shares:Share[]){
  const {pool,organiserNode:node}=ctx;
  const sources=await pool.query<{asset:string;payment_hash:HexString;amount_raw:string;is_demo:boolean}>(
    `SELECT i.asset,i.payment_hash,i.amount_raw,e.is_demo FROM commitments c
     JOIN registrations r ON r.id=c.registration_id JOIN events e ON e.id=r.event_id
     JOIN invoices i ON i.payment_hash=c.payment_hash AND i.commitment_id=c.id
     WHERE c.id=ANY($1::uuid[]) AND c.state='FORFEITED' AND i.fiber_status='Paid'
       AND e.organisation_id=$2 AND ($3::uuid IS NULL OR e.id=$3)`,[ids,org,event??null]);
  const first=sources.rows[0];
  if(!first||sources.rowCount!==ids.length||sources.rows.some(r=>r.asset!==first.asset))
    throw new Error('Collections changed. Refresh your balance before trying again.');
  if(shares.some(s=>s.amount<=0n)||shares.reduce((n,s)=>n+s.amount,0n)!==
    sources.rows.reduce((n,r)=>n+BigInt(r.amount_raw),0n))
    throw new Error('Payout shares must cover the collected deposits exactly.');
  const reference=await node.getInvoice({payment_hash:first.payment_hash});
  if(reference.status!=='Paid')throw new Error('Collection is still pending.');
  const batch=randomUUID();
  const plan=[];
  for(const share of shares){
    let invoice=share.invoice?.trim();
    const demo=!invoice;
    if(!invoice){
      if(!ctx.allowDemo||sources.rows.some(r=>!r.is_demo))
        throw new Error('Each recipient needs a verified payment request.');
      const script=getUdtScriptForAsset(first.asset);
      invoice=(await ctx.attendeeSandboxNode.newInvoice({
        amount:toHex(share.amount),currency:'Fibt',description:'Hasp testnet '+share.kind,
        payment_preimage:('0x'+randomBytes(32).toString('hex')) as HexString,hash_algorithm:'sha256',
        ...(script?{udt_type_script:script}:{}),allow_mpp:false,
      })).invoice_address;
    }
    const parsed=(await node.parseInvoice(invoice)).invoice;
    checkDestination(reference.invoice,parsed,share.amount);
    plan.push({...share,id:randomUUID(),invoice,hash:parsed.data.payment_hash,demo});
  }
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const membership=await client.query(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
      WHERE m.organisation_id=$1 AND u.email=$2 AND m.role IN ('owner','admin') FOR SHARE OF m`,[org,ctx.actor.id]);
    if(!membership.rowCount)throw new Error('Only a current organisation manager can send a payout.');
    const limit=process.env.HASP_PAYOUT_LIMIT_HUSD;
    if(limit || process.env.HASP_HOSTED==='true'){
      // Serialize different events in one organisation before reading the rolling total.
      await client.query('SELECT id FROM organisations WHERE id=$1 FOR UPDATE',[org]);
      const total=await client.query(`SELECT COALESCE(SUM(amount_raw::numeric),0)::text AS used
        FROM payouts WHERE organisation_id=$1 AND status<>'FAILED' AND asset='HUSD'
          AND (created_at>NOW()-interval '24 hours' OR status IN ('PENDING','SUBMITTED'))`,[org]);
      checkDailyLimit(limit??'',first.asset,BigInt(total.rows[0].used),shares.reduce((sum,s)=>sum+s.amount,0n));
    }
    const claims=await client.query(`INSERT INTO payout_sources(commitment_id,batch_id)
      SELECT id,$2 FROM commitments WHERE id=ANY($1::uuid[]) AND state='FORFEITED'
      ORDER BY id ON CONFLICT DO NOTHING`,[ids,batch]);
    if(claims.rowCount!==ids.length)throw new Error('This payout is already being processed. Check payment history.');
    for(const item of plan){
      await client.query(`INSERT INTO payouts
        (id,batch_id,organisation_id,event_id,kind,recipient_registration_id,destination,amount_raw,asset,status,fiber_payment_hash)
        VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,'PENDING',$10)`,
        [item.id,batch,org,event??null,item.kind,item.recipient??null,item.demo?'Demo payer':'Fiber wallet',
          item.amount.toString(),first.asset,item.hash]);
    }
    await client.query('COMMIT');
  }catch(error){
    await client.query('ROLLBACK');
    throw error;
  }finally{client.release()}
  const results=[];
  for(const item of plan){
    await pool.query("UPDATE payouts SET status='SUBMITTED',updated_at=NOW() WHERE id=$1",[item.id]);
    let payment=await node.sendPayment({invoice:item.invoice});
    if(payment.payment_hash!==item.hash)throw new Error('Payment needs review.');
    const deadline=Date.now()+20000;
    while(Date.now()<deadline&&(payment.status==='Created'||payment.status==='Inflight')){
      await new Promise(done=>setTimeout(done,150));
      payment=await node.getPayment(item.hash);
    }
    if(payment.status!=='Success')throw new Error('Payment unconfirmed. Check payment history before trying again.');
    await pool.query("UPDATE payouts SET status='SETTLED',updated_at=NOW() WHERE id=$1",[item.id]);
    results.push({id:item.id,kind:item.kind,amountRaw:item.amount.toString(),fiberPaymentHash:item.hash,feeHex:payment.fee});
  }
  await finishBatch(pool,ctx.commitmentService,batch,ctx.actor);
  return results;
}
