import {readFileSync} from 'node:fs';
import assert from 'node:assert/strict';

const read = name => JSON.parse(readFileSync(new URL('./'+name+'.json',import.meta.url),'utf8'));
const chain = read('ckb-testnet');
const browser = read('browser-wallet-dec16');
const assets = read('deposit-assets-dec16');
const hosted = read('hosted-checkin-dec16');
const seat = read('seat-recovery-dec15');
const outcomes = read('raw/e2e-walking-skeleton');

assert.equal(hosted.hold.amountRaw,'200000000');
assert.equal(hosted.hold.asset,'HUSD');
assert.equal(hosted.hold.fiberStatus,'Received');
assert.deepEqual(hosted.auditActions,['INVITE_TO_LOCK','CREATE_LOCK_INVOICE','LOCK_CONFIRMED','CHECK_IN','BEGIN_RELEASE','CONFIRM_RELEASED']);
assert.deepEqual(hosted.receipt,{state:'RELEASED',fiberStatus:'Cancelled',eventPayoutCount:0});
assert.equal(outcomes.scenarioB.finalState,'FORFEITED');
assert.equal(browser.audit.at(-1).to_state,'RELEASED');
assert.equal(seat.confirmed.recoveredAttendees,0);
assert.equal(seat.after.recoveredAttendees,1);
assert.equal(seat.reconciliation.unresolved,0);
for(const asset of ['CKB','SUSD']){
  const calls=assets.attendeeViaHubToOrganiser[asset];
  assert.deepEqual(calls.map(c=>c.method),['new_invoice','send_payment','get_invoice','cancel_invoice']);
  assert.deepEqual(calls.slice(-2).map(c=>c.status),['Received','Cancelled']);
  assert(calls.every(c=>c.ok && c.nodeVersion && c.durationMs>=0));
}
assert.deepEqual(assets.RUSD_invoiceOnly.map(c=>c.method),['new_invoice','cancel_invoice']);
const txs={hostedGrant:chain.hostedGrant,earlierGrant:browser.grantTx,earlierChannel:browser.channelTx,
  susdFirst:assets.faucetReceipts[0],susdSecond:assets.faucetReceipts[1]};
assert.equal(new Set([...Object.values(txs),chain.hostedFiberPaymentHash]).size,6);
for(const hash of [...Object.values(txs),chain.hostedFiberPaymentHash])assert.match(hash,/^0x[a-f0-9]{64}$/);
console.log('Recorded outcomes and reference formats agree. Offline checks do not replay payments.');
if(process.argv.includes('--chain')){
  // Read-only CKB queries. No Fiber node credentials or signing keys required.
  const config=readFileSync(new URL('../infra/configs/hub.yml',import.meta.url),'utf8');
  await Promise.all(Object.entries(txs).map(async ([label,hash])=>{
    const token=label.startsWith('susd')?'SUSD':'HUSD';
    const section=config.split('- name: '+token+'\n')[1]?.split('- name:')[0];
    const args=section?.match(/args: (0x[0-9a-f]+)/)?.[1];
    const code=section?.match(/code_hash: (0x[0-9a-f]+)/)?.[1];
    assert(args && code);
    const res=await fetch('https://testnet.ckbapp.dev/',{method:'POST',headers:{'content-type':'application/json'},
      body:JSON.stringify({id:1,jsonrpc:'2.0',method:'get_transaction',params:[hash]}),signal:AbortSignal.timeout(20000)});
    assert(res.ok,label+' lookup failed');
    const {result}=await res.json();
    assert.equal(result?.tx_status.status,'committed',label);
    assert.equal(result.tx_status.block_number,chain.blocks[label],label);
    assert(result.transaction.outputs.some(o=>o.type?.args===args && o.type.code_hash===code && o.type.hash_type==='type'),label);
    console.log(label,token,'committed at',chain.blocks[label]);
  }));
}
