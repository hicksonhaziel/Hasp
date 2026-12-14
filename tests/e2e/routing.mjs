import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { setTimeout as pause } from 'node:timers/promises';
import { getUdtScriptForAsset } from '../../packages/engine/dist/index.js';
import { toHex, fromHex } from '../../packages/fiber-client/dist/index.js';
import { rehearse } from './rehearsal.mjs';

await rehearse(async ({organiserNode:receiver,attendeeSandboxNode:payer})=>{
  const script=getUdtScriptForAsset('HUSD');
  const {channels}=await payer.listChannels({});
  const available=channels.filter(c=>c.funding_udt_type_script?.args===script.args)
    .reduce((sum,c)=>sum+fromHex(c.local_balance),0n);
  assert.ok(available>200000000n,'Fund the demo HUSD route before rehearsal');
  const invoice=(amount,seconds)=>receiver.newInvoice({
    amount:toHex(amount),currency:'Fibt',description:'Hasp route rehearsal',
    payment_hash:'0x'+randomBytes(32).toString('hex'),hash_algorithm:'sha256',
    expiry:toHex(seconds),udt_type_script:script,allow_mpp:false,
  });
  for(const [amount,shouldRoute] of [[200000000n,true],[available+1n,false]]){
    const request=await invoice(amount,120);
    const key={payment_hash:request.invoice.data.payment_hash};
    try{
      let routed;
      try{
        const result=await payer.sendPayment({invoice:request.invoice_address,dry_run:true});
        routed=result.status!=='Failed';
      }catch(error){
        if(!/route|path|liquidity|balance|capacity/i.test(error.message))throw error;
        routed=false;
      }
      assert.equal(routed,shouldRoute);
      assert.equal((await receiver.getInvoice(key)).status,'Open');
      console.log(shouldRoute?'Normal dry route found.':'Over-capacity route declined without moving funds.');
    }finally{await receiver.cancelInvoice(key)}
  }
  const short=await invoice(200000000n,2);
  const key={payment_hash:short.invoice.data.payment_hash};
  try{
    for(let i=0;i<15;i++){
      if((await receiver.getInvoice(key)).status==='Expired')break;
      await pause(500);
    }
    assert.equal((await receiver.getInvoice(key)).status,'Expired');
    console.log('Unpaid testnet invoice expired at the node.');
  }finally{
    if((await receiver.getInvoice(key)).status==='Open')await receiver.cancelInvoice(key);
  }
});
