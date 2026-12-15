import assert from 'node:assert/strict';
import {rehearse} from './rehearsal.mjs';

// The payer receives only the wallet string. This checks fnn interoperability,
// not a third-party wallet UI or independently funded channel.
await rehearse(async ({app,attendeeSandboxNode:payer,organiserNode:receiver})=>{
  const headers={};
  async function call(url,payload){
    const r=await app.inject({url:'/api/'+url,headers,method:payload?'POST':'GET',payload});
    assert.ok(r.statusCode<300,url+' '+r.statusCode);
    return r.json();
  }
  headers['x-hasp-session']=(await call('auth/sandbox-login',{})).sessionToken;
  const {event}=await call('events',{demo:true,title:'Wallet handoff',mode:'lock_at_rsvp',
    asset:'HUSD',depositCkb:'2',startsAtIso:new Date(Date.now()+14400000).toISOString(),
    endsAtIso:new Date(Date.now()+18000000).toISOString()});
  const {commitment}=await call('events/'+event.slug+'/rsvp',{name:'Test guest'});
  const path='commitments/'+commitment.id;
  try{
    await payer.nodeInfo();
    await receiver.nodeInfo();
    await call(path+'/lock-invoice',{});
    const {invoice,commitment:pending}=await call(path);
    assert.equal(invoice.amount_raw,pending.deposit_amount_shannons);
    assert.equal(invoice.asset,pending.asset);
    assert.equal(invoice.fiber_status,"Open");
    assert.ok(Date.parse(pending.lock_window_closes_at)>Date.now());
    const request=invoice.invoice_address;
    assert.ok(request.startsWith('fibt'));
    const decoded=(await payer.parseInvoice(request)).invoice;
    assert.equal(decoded.currency,'Fibt');
    assert.equal(BigInt(decoded.amount),200000000n);
    assert.equal(decoded.data.payment_hash,invoice.payment_hash);
    assert.equal(invoice.asset,'HUSD');
    const result=await payer.sendPayment({invoice:request,dry_run:true});
    assert.notEqual(result.status,'Failed');
    assert.equal((await receiver.getInvoice({payment_hash:invoice.payment_hash})).status,'Open');
    console.log('Guest wallet invoice decoded and routed without moving funds.');
  }finally{
    await call(path+'/drop-seat',{});
  }
});
