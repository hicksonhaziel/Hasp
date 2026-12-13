import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createPool,runMigrations} from '../../packages/db/dist/index.js';
import {FiberClient,JsonlEvidenceSink} from '../../packages/fiber-client/dist/index.js';
import {buildServer} from '../../apps/api/dist/server.js';
import {loadConfig} from '../../apps/api/dist/config.js';

const config={...loadConfig(),enableSandbox:true,enableSandboxAuth:true,devRoutes:true,
  smtpUrl:undefined,telegramBotToken:undefined,opsAlertWebhookUrl:undefined};
const schema='hasp_test_queue_'+randomUUID().replaceAll('-','');
process.env.PGOPTIONS='-c search_path='+schema;
const pool=createPool(config.databaseUrl);
const evidenceSink=new JsonlEvidenceSink('evidence/raw/queue-rpc.jsonl');
const node=(nodeLabel,rpcUrl)=>new FiberClient({nodeLabel,rpcUrl,evidenceSink});
const {app,service}=await buildServer({pool,config,hubNode:node('hub',config.hubRpcUrl),
  organiserNode:node('organiser',config.organiserRpcUrl),
  attendeeSandboxNode:node('attendee-sandbox',config.attendeeSandboxRpcUrl)});
const headers={};
async function call(path,payload) {
  const response=await app.inject({url:'/api/'+path,method:payload?'POST':'GET',headers,payload});
  assert.ok(response.statusCode<300,path+' '+response.statusCode+' '+(response.statusCode>=400?response.json().error:''));
  return response.json();
}
try {
  await pool.query('CREATE SCHEMA '+schema);
  await runMigrations(pool);
  headers['x-hasp-session']=(await call('auth/sandbox-login',{})).sessionToken;
  const {event}=await call('events',{demo:true,title:'A full workshop',organisationName:'Queue rehearsal',
    startsAtIso:new Date(Date.now()+4*3600000).toISOString(),endsAtIso:new Date(Date.now()+5*3600000).toISOString(),
    capacity:2,mode:'lock_at_rsvp',asset:'HUSD',depositCkb:'2'});
  let base='events/'+event.slug;
  const seat=async name=>'commitments/'+(await call(base+'/rsvp',{name,email:name+'@example.invalid'})).commitment.id;
  const ticket=async path=>(await call(path)).commitment;
  const drop=path=>call(path+'/drop-seat',{});
  const first=await seat('River'), second=await seat('Ada');
  const a=await seat('Yemi'), b=await seat('Jo'), c=await seat('Nora');
  await Promise.all([drop(first),drop(second),drop(first),seat('Later')]);
  assert.equal((await ticket(a)).state,'INVITED_TO_LOCK');
  assert.equal((await ticket(b)).state,'INVITED_TO_LOCK');
  assert.equal((await ticket(c)).state,'WAITLISTED');
  assert.equal((await ticket(c)).waitlist_position,1);
  const roster=await call(base+'/attendees?q=Nora');
  assert.equal(roster.attendees[0].waitlist_position,1);
  assert.equal((await call(base+'/attendees?q=Later')).attendees[0].waitlist_position,2);
  assert.equal((await call(base+'/analytics')).analytics.promoted,2);
  console.log('Two vacancies, duplicate drop, concurrent RSVP and queue priority passed.');
  await call(a+'/lock-invoice',{});
  const registration=(await ticket(a)).registration_id;
  // Only move the claim deadline. The engine and real node resolve the invoice.
  await pool.query("UPDATE registrations SET claim_expires_at=NOW()-interval '1 minute' WHERE id=$1",[registration]);
  await service.expireOffersAndFillSeats();
  await service.expireOffersAndFillSeats();
  assert.equal((await ticket(a)).state,'LOCK_TIMEOUT');
  assert.equal((await call(a)).invoice.fiber_status,'Cancelled');
  assert.equal((await ticket(c)).state,'INVITED_TO_LOCK');
  const counts=(await call(base+'/analytics')).analytics;
  assert.equal(counts.promoted,3);
  assert.equal(counts.waitlisted,1);
  assert.equal(counts.recoveredAttendees,0);
  console.log('Expired HUSD invoice closed and one replacement offered.');
  await call(c+'/lock-invoice',{});
  assert.equal((await call(base+'/cancel',{})).failedCount,0);
  assert.equal((await call(base+'/cancel',{})).failedCount,0);
  await service.expireOffersAndFillSeats();
  assert.equal((await call(c)).invoice.fiber_status,'Cancelled');
  const final=(await call(base+'/analytics')).analytics;
  assert.equal(final.promoted,3);
  assert.equal(final.totalRegistered,5);
  assert.equal(final.confirmedReplacements,0);
  assert.equal((await pool.query("SELECT 1 FROM registrations WHERE status <> 'CANCELLED'")).rowCount,0);
  assert.equal((await pool.query("SELECT 1 FROM commitments WHERE state <> 'LOCK_TIMEOUT'")).rowCount,0);
  console.log('Whole event cancellation and retry closed the queue without new offers.');

  const free=(await call('events',{demo:true,title:'Open workshop',organisationId:event.organisation_id,
    startsAtIso:new Date(Date.now()+4*3600000).toISOString(),endsAtIso:new Date(Date.now()+5*3600000).toISOString(),
    capacity:1,mode:'baseline_off',asset:'HUSD',depositCkb:'0'})).event;
  base='events/'+free.slug;
  const original=await seat('Sam');
  const waiting=await seat('Lara');
  await drop(original);
  const replacement=await ticket(waiting);
  assert.equal(replacement.state,'REGISTERED');
  assert.equal(replacement.claim_expires_at,null);
  const freeCounts=(await call(base+'/analytics')).analytics;
  assert.equal(freeCounts.promoted,1);
  assert.equal(freeCounts.confirmedReplacements,1);
  assert.equal(freeCounts.recoveredAttendees,0);
  assert.equal((await call(waiting)).invoice,null);
  // An unavailable CKB tip must not block admission or create a false block reference.
  config.ckbTestnetRpcUrl='http://127.0.0.1:0';
  const {token}=await call(base+'/venue-qr');
  await call(waiting+'/checkin',{method:'venue_qr',venueToken:token});
  const {attestation}=await call(waiting);
  assert.equal(attestation.status,'OFFCHAIN_ONLY');
  assert.equal(attestation.tip_block_number,null);
  assert.equal(attestation.tx_hash,null);
  console.log('Free replacement confirmed without a payment or an invented arrival.');
} finally {
  await app.close();
  await pool.end();
}
