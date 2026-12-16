import {ccc} from '@ckb-ccc/core';
import type {DbPool} from '@hasp/db';
import {TESTNET_HUSD_UDT_SCRIPT as husd} from '@hasp/engine';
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
    const existing=(await db.query('SELECT * FROM browser_funding WHERE lock_args=$1',[args])).rows[0];
    if(existing){
      if(existing.user_id!==user||existing.pubkey!==peer)throw Error('different wallet');
      await db.query('COMMIT');
      return {hash:existing.tx_hash,status:(await client.getTransaction(existing.tx_hash))?.status??'pending'};
    }
    const eligible=await db.query(`SELECT 1 FROM commitments c JOIN registrations r ON r.id=c.registration_id
      JOIN events e ON e.id=r.event_id JOIN users u ON lower(u.email)=lower(r.attendee_email)
      WHERE c.id=$1 AND u.id=$2 AND e.status='published' AND e.ends_at>now() AND NOT e.is_demo
      AND e.asset='HUSD' AND c.state IN ('REGISTERED','INVITED_TO_LOCK','LOCK_PENDING')
      AND e.deposit_amount_shannons BETWEEN 1 AND 999000000
      AND NOT EXISTS(SELECT FROM browser_funding WHERE user_id=$2 AND created_at>now()-interval '24 hours')
      AND (SELECT count(*) FROM browser_funding)<$3`,[id,user,limit]);
    if(!eligible.rowCount)throw Error('ineligible');
    if(!(await hub.listPeers()).peers.some(p=>p.pubkey===peer))throw Error('peer offline');
    const signer=new ccc.SignerCkbPrivateKey(client,key);
    const issuer=(await signer.getRecommendedAddressObj()).script;
    if(issuer.hash()+'00000000'!==husd.args)throw Error('issuer mismatch');
    const lock=await ccc.Script.fromKnownScript(client,ccc.KnownScript.Secp256k1Blake160,args);
    const type=await ccc.Script.fromKnownScript(client,ccc.KnownScript.XUdt,husd.args);
    if(type.codeHash!==husd.code_hash)throw Error('wrong network');
    const capacity=ccc.fixedPointFrom('300');
    const tx=ccc.Transaction.from({outputs:[{lock,type,capacity},{lock,capacity}],
      outputsData:[ccc.hexFrom(ccc.numLeToBytes(1000000000n,16)),'0x']});
    await tx.addCellDepsOfKnownScripts(client,ccc.KnownScript.XUdt);
    await tx.completeInputsByCapacity(signer);
    await tx.completeFeeBy(signer,1500);
    const signed=await signer.signTransaction(tx);
    const hash=signed.hash();
    await db.query('INSERT INTO browser_funding(lock_args,user_id,pubkey,tx_hash) VALUES($1,$2,$3,$4)',[args,user,peer,hash]);
    await db.query('COMMIT');
    await client.sendTransaction(signed);
    return {hash,status:'pending'};
  }catch(err){await db.query('ROLLBACK');throw err}
  finally{db.release()}
}
