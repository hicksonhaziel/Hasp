import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { fork, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { rehearse } from './rehearsal.mjs';

// Kill only our disposable API child. The interactive API and the shared nodes stay running.
await rehearse(async ({pool,schema,config})=>{
  const env={...process.env, HOST:'127.0.0.1',PORT:'0',NODE_ENV:'development',
    ENABLE_SANDBOX:'true',ENABLE_SANDBOX_AUTH:'true',ENABLE_DEV_ROUTES:'true',
    ENABLE_REFUND_FALLBACK:'false',SMTP_URL:'',TELEGRAM_BOT_TOKEN:'',OPS_ALERT_WEBHOOK_URL:'',
    HASP_SESSION_SECRET:config.authSessionSecret,HASP_CHECKIN_HMAC_SECRET:config.checkinHmacSecret,
    HASP_PREIMAGE_KEY_HEX:config.preimageMasterKeyHex};
  let child, origin;
  async function boot(){
    child=fork('apps/api/dist/index.js',[],{env,stdio:['ignore','ignore','ignore','ipc']});
    const [address]=await once(child,'message',{signal:AbortSignal.timeout(30000)});
    assert.match(address,/^http:\/\/127\.0\.0\.1:\d+$/);
    origin=address;
  }
  async function stop(signal){
    if(!child||child.exitCode!==null||child.signalCode)return;
    const done=once(child,'exit');
    child.kill(signal);
    await done;
  }
  const headers={'content-type':'application/json'};
  async function call(path,body){
    const response=await fetch(origin+'/api/'+path,{method:body?'POST':'GET',headers,
      body:body?JSON.stringify(body):undefined,signal:AbortSignal.timeout(30000)});
    assert.ok(response.ok,path+' '+response.status);
    return response.json();
  }
  try{
    await boot();
    headers['x-hasp-session']=(await call('auth/sandbox-login',{})).sessionToken;
    const {event}=await call('events',{demo:true,title:'API recovery',organisationName:'Test workshop',
      startsAtIso:new Date(Date.now()+4*3600000).toISOString(),endsAtIso:new Date(Date.now()+5*3600000).toISOString(),
      capacity:3,mode:'lock_at_rsvp',asset:'HUSD',depositCkb:'2'});
    const base='events/'+event.slug;
    const reserve=async name=>'commitments/'+(await call(base+'/rsvp',{name,email:name+'@example.invalid'})).commitment.id;
    const paths=await Promise.all(['Ada','Sol','Lee'].map(reserve));
    for(const path of paths)assert.equal((await call(path+'/sandbox-pay',{})).status,'Received');
    assert.equal((await call(base+'/analytics')).analytics.currentlyLocked,3);
    await stop('SIGKILL');
    await boot();
    for(const path of paths)await call(path+'/sync',{});
    assert.equal((await call(base+'/analytics')).analytics.currentlyLocked,3);
    console.log('All three real holds survived the API restart.');
    const {token}=await call(base+'/venue-qr');
    const start=performance.now();
    const results=await Promise.all(paths.map(path=>call(path+'/checkin',{method:'venue_qr',venueToken:token})));
    assert.ok(results.every(result=>result.invoiceStatus==='Cancelled'));
    console.log('Three simultaneous check-ins confirmed in',Math.round(performance.now()-start),'ms');
    const final=(await call(base+'/analytics')).analytics;
    assert.equal(final.checkedInReleasedCount,3);
    assert.equal(final.currentlyLocked,0);
    await stop('SIGTERM');
    if(process.env.HASP_RESTORE_CHECK==='true'){
      // Stream the isolated synthetic schema in memory. Never print or save the dump.
      const copy='hasp_test_restore_'+randomUUID().replaceAll('-','');
      const dump=spawnSync('docker',['exec','hasp-postgres','pg_dump','-U','hasp','-d','hasp','--no-owner','--no-acl','-n',schema],
        {encoding:'utf8',maxBuffer:10*1024*1024});
      assert.equal(dump.status,0,'Local database snapshot failed');
      assert.ok(dump.stdout.includes('CREATE SCHEMA '+schema+';'));
      const restored=spawnSync('docker',['exec','-i','hasp-postgres','psql','-U','hasp','-d','hasp','-X','-1','-v','ON_ERROR_STOP=1'],
        {input:dump.stdout.replaceAll(schema,copy),stdio:['pipe','ignore','ignore']});
      assert.equal(restored.status,0,'Local restore failed');
      for(const table of ['events','registrations','commitments','invoices','checkins','audit_log']){
        const diff=await pool.query(`SELECT 1 FROM (
          (SELECT to_jsonb(a) FROM ${schema}.${table} a EXCEPT ALL SELECT to_jsonb(b) FROM ${copy}.${table} b)
          UNION ALL
          (SELECT to_jsonb(b) FROM ${copy}.${table} b EXCEPT ALL SELECT to_jsonb(a) FROM ${schema}.${table} a)
        ) delta`);
        assert.equal(diff.rowCount,0,table);
      }
      console.log('Restored isolated PostgreSQL snapshot matched all six tables.');
    }
  } finally {await stop('SIGTERM')}
});
