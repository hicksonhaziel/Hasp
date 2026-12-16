import {ccc} from '@ckb-ccc/core';
import type {DbPool} from '@hasp/db';
import {getUdtScriptForAsset,TESTNET_HUSD_UDT_SCRIPT as husd} from '@hasp/engine';
import type {FiberClient} from '@hasp/fiber-client';

const client=new ccc.ClientPublicTestnet({url:'https://testnet.ckbapp.dev/'});
export async function fundBrowser(pool:DbPool,hub:FiberClient,user:string,id:string,args:string,peer:string){
  const key=process.env.HASP_UDT_ISSUER_KEY;
  const limit=Number(process.env.HASP_WALLET_GRANTS);
  if(!key||!Number.isSafeInteger(limit)||limit<1)throw Error('disabled');
  const db=await pool.connect();
  try {
    await db.query('BEGIN');
    // Hold the issuer lock until the signed transaction has a durable receipt.
    await db.query('SELECT pg_advisory_xact_lock(16401228)');
    const asset=(await db.query(`SELECT e.asset FROM commitments c JOIN registrations r ON r.id=c.registration_id
      JOIN events e ON e.id=r.event_id JOIN users u ON lower(u.email)=lower(r.attendee_email)
      WHERE c.id=$1 AND u.id=$2`,[id,user])).rows[0]?.asset;
    if(!asset)throw Error('ineligible');
    const script=getUdtScriptForAsset(asset);
    const existing=(await db.query('SELECT * FROM browser_funding WHERE lock_args=$1 AND asset=$2',[args,asset])).rows[0];
    if(existing){
      if(existing.user_id!==user||existing.pubkey!==peer)throw Error('different wallet');
      await db.query('COMMIT');
      return {hash:existing.tx_hash,status:(await client.getTransaction(existing.tx_hash))?.status??'pending'};
    }
    const eligible=await db.query(`SELECT 1 FROM commitments c JOIN registrations r ON r.id=c.registration_id
      JOIN events e ON e.id=r.event_id JOIN users u ON lower(u.email)=lower(r.attendee_email)
      WHERE c.id=$1 AND u.id=$2 AND e.status='published' AND e.ends_at>now() AND NOT e.is_demo
      AND c.state IN ('REGISTERED','INVITED_TO_LOCK','LOCK_PENDING')
      AND e.deposit_amount_shannons BETWEEN 1 AND (CASE WHEN e.asset='CKB' THEN 9900000000 ELSE 999000000 END)
      AND NOT EXISTS(SELECT FROM browser_funding WHERE user_id=$2 AND created_at>now()-interval '24 hours')
      AND (SELECT count(*) FROM browser_funding)<$3`,[id,user,limit]);
    if(!eligible.rowCount)throw Error('ineligible');
    if((await db.query('SELECT 1 FROM browser_funding WHERE (lock_args=$1 OR pubkey=$2) AND user_id<>$3',[args,peer,user])).rowCount)throw Error('different wallet');
    if(!(await hub.listPeers()).peers.some(p=>p.pubkey===peer))throw Error('peer offline');
    const signer=new ccc.SignerCkbPrivateKey(client,key);
    const issuer=(await signer.getRecommendedAddressObj()).script;
    if(issuer.hash()+'00000000'!==husd.args)throw Error('issuer mismatch');
    const lock=await ccc.Script.fromKnownScript(client,ccc.KnownScript.Secp256k1Blake160,args);
    const tx=ccc.Transaction.from({});
    if(script){
      const type=ccc.Script.from({codeHash:script.code_hash,hashType:script.hash_type,args:script.args});
      const amount=1000000000n;
      tx.addOutput({lock,type,capacity:ccc.fixedPointFrom('300')},ccc.hexFrom(ccc.numLeToBytes(amount,16)));
      if(asset!=='HUSD'){
        // The Hasp issuer may only mint HUSD. Preserve all third-party change.
        await tx.completeInputsByUdt(signer,type);
        const change=await tx.getInputsUdtBalance(client,type)-amount;
        if(change<0n)throw Error('insufficient reserve');
        if(change>0n)tx.addOutput({lock:issuer,type},ccc.hexFrom(ccc.numLeToBytes(change,16)));
      }
      if(asset==='RUSD'){
        const dep=await client.findSingletonCellByType(ccc.Script.from({
          codeHash:'0x00000000000000000000000000000000000000000000000000545950455f4944',
          hashType:'type',args:'0x97d30b723c0b2c66e9cb8d4d0df4ab5d7222cbb00d4a9a2055ce2e5d7f0d8b0f'}));
        if(!dep||dep.cellOutput.type?.hash()!==script.code_hash)throw Error('wrong network');
        tx.addCellDeps({outPoint:dep.outPoint,depType:'code'});
      }else await tx.addCellDepsOfKnownScripts(client,ccc.KnownScript.XUdt);
    }
    tx.addOutput({lock,capacity:ccc.fixedPointFrom(script?'300':'600')});
    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer,1500);
    const signed=await signer.signTransaction(tx);
    const hash=signed.hash();
    await db.query('INSERT INTO browser_funding(lock_args,user_id,pubkey,tx_hash,asset) VALUES($1,$2,$3,$4,$5)',[args,user,peer,hash,asset]);
    await db.query('COMMIT');
    await client.sendTransaction(signed);
    return {hash,status:'pending'};
  }catch(err){await db.query('ROLLBACK');throw err}
  finally{db.release()}
}
