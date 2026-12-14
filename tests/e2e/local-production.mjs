// Run from the repository root after a production build against http://localhost:4141.
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {randomUUID} from 'node:crypto';
import {once} from 'node:events';
import {resolve} from 'node:path';
import {setTimeout as pause} from 'node:timers/promises';
import {createPool} from '../../packages/db/dist/index.js';
import {loadConfig} from '../../apps/api/dist/config.js';

const web='http://localhost:3141';
const api='http://localhost:4141';
const webDir=resolve(process.env.HASP_WEB_BUILD_DIR??'apps/web');
const config=loadConfig();
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(config.databaseUrl).hostname),'Use a local test database');
const schema='hasp_test_build_'+randomUUID().replaceAll('-','');
const pool=createPool(config.databaseUrl);
const env={
  ...process.env,NODE_ENV:'production',HOST:'127.0.0.1',PORT:'4141',
  PUBLIC_WEB_URL:web,PGOPTIONS:'-c search_path='+schema,
  ENABLE_DEV_ROUTES:'false',ENABLE_SANDBOX_AUTH:'false',ENABLE_SANDBOX:'false',
  SMTP_URL:'',TELEGRAM_BOT_TOKEN:'',OPS_ALERT_WEBHOOK_URL:'',NEXT_TELEMETRY_DISABLED:'1',
  HASP_EVIDENCE_DIR:resolve('evidence'),
};
async function start(args,cwd,url){
  const child=spawn(process.execPath,args,{cwd,env,stdio:'ignore'});
  for(let i=0;i<100;i++){
    if(child.exitCode!==null)throw new Error('Production process exited before startup');
    await pause(200);
    const response=await fetch(url,{signal:AbortSignal.timeout(2000)}).catch(()=>null);
    if(response?.ok)return child;
  }
  child.kill();
  throw new Error('Startup timed out');
}
async function stop(child){
  if(!child||child.exitCode!==null||child.signalCode)return;
  const done=once(child,'exit');
  child.kill('SIGTERM');
  await done;
}
let frontend,backend;
try{
  await pool.query('CREATE SCHEMA '+schema);
  for(let attempt=0;attempt<2;attempt++){
    backend=await start(['apps/api/dist/index.js'],process.cwd(),api+'/api/auth/session');
    frontend=await start(['node_modules/next/dist/bin/next','start','-H','127.0.0.1','-p','3141'],webDir,web);
    const health=await (await fetch(api+'/health')).json();
    assert.deepEqual(health,{ok:true});
    assert.deepEqual(await (await fetch(api+'/api/status')).json(),{status:'operational'});
    const {authenticated,localDemo,emailConfigured}=await (await fetch(api+'/api/auth/session')).json();
    assert.equal(authenticated,false);
    assert.equal(localDemo,false);
    assert.equal(emailConfigured,false);
    assert.deepEqual((await (await fetch(api+'/api/events')).json()).events,[]);
    for(const path of ['/','/organiser/login','/organiser/staff','/trust']){
      assert.equal((await fetch(web+path)).status,200,path);
    }
    for(const path of ['/ui','/s4-spike']){
      assert.equal((await fetch(web+path)).status,404,path);
    }
    console.log(attempt?'Restart passed':'Cold start passed');
    if(attempt===1&&process.env.HASP_BROWSER_WINDOW==='true'){
      console.log('Press Enter after the browser check.');
      await once(process.stdin,'data');
      process.stdin.pause();
    }
    await stop(frontend);await stop(backend);
  }
} finally {
  await stop(frontend);await stop(backend);
  await pool.end();
}
