import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {createPool,runMigrations} from '../../packages/db/dist/index.js';
import {FiberClient,JsonlEvidenceSink} from '../../packages/fiber-client/dist/index.js';
import {buildServer} from '../../apps/api/dist/server.js';
import {loadConfig} from '../../apps/api/dist/config.js';

// Optional browser rehearsal. Only the camera is virtual. Payments use testnet nodes.
const origin='http://localhost:3141';
const config={...loadConfig(),publicWebUrl:origin,enableSandbox:true,enableSandboxAuth:true,devRoutes:true,
  smtpUrl:undefined,telegramBotToken:undefined,opsAlertWebhookUrl:undefined};
assert.ok(['localhost','127.0.0.1','[::1]'].includes(new URL(config.databaseUrl).hostname));
const schema='hasp_test_door_'+randomUUID().replaceAll('-','');
process.env.PGOPTIONS='-c search_path='+schema;
const pool=createPool(config.databaseUrl);
const evidenceSink=new JsonlEvidenceSink('evidence/raw/door-rpc.jsonl');
const node=(nodeLabel,rpcUrl)=>new FiberClient({nodeLabel,rpcUrl,evidenceSink});
const {app}=await buildServer({pool,config,hubNode:node('hub',config.hubRpcUrl),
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
  const {createRequire}=await import('node:module');
  const require=createRequire(import.meta.url);
  assert.equal(require('playwright/package.json').version,'1.62.1');
  const {chromium}=require('playwright');
  const {spawn}=await import('node:child_process');
  const web=spawn(process.execPath,['node_modules/next/dist/bin/next','start','-p','3141','-H','127.0.0.1'],{cwd:process.env.HASP_WEB_BUILD_DIR??"apps/web",stdio:'ignore'});
  let browser;
  let base;
  try{
    browser=await chromium.launch({channel:'chrome'});
    await app.listen({host:'127.0.0.1',port:4141});
    headers['x-hasp-session']=(await call('auth/sandbox-login',{})).sessionToken;
    const {event}=await call('events',{demo:true,title:'Door rehearsal',organisationName:'Test workshop',
      startsAtIso:new Date(Date.now()+4*3600000).toISOString(),endsAtIso:new Date(Date.now()+5*3600000).toISOString(),
      capacity:2,mode:'lock_at_rsvp',asset:'HUSD',depositCkb:'2'});
    base='events/'+event.slug;
    const {url}=await call(base+'/staff-links',{label:'Workshop door'});
    const guest=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    const staff=await browser.newPage({viewport:{width:360,height:780},reducedMotion:'reduce'});
    for(let i=0;i<80;i++){
      assert.equal(web.exitCode,null,'Next.js exited during startup');
      if(await fetch(origin).then(r=>r.ok).catch(()=>false))break;
      await new Promise(done=>setTimeout(done,200));
    }
    assert.equal(web.exitCode,null);
    await staff.goto(origin+'/organiser/staff');
    await staff.getByPlaceholder('Paste here').fill(url);
    await staff.getByRole('button',{name:'Open scanner'}).click();
    const scanner=staff.getByRole('button',{name:'Scan a ticket'});
    await scanner.waitFor({timeout:12000});
    await guest.goto(origin+'/'+base);
    await guest.getByPlaceholder('Choose a nickname').fill('Rehearsal');
    await guest.getByRole('button',{name:'Continue to deposit',exact:true}).click();
    await guest.getByRole('button',{name:'Use demo funds'}).click();
    const code=guest.locator('svg.pass-qr');
    await code.waitFor({timeout:30000});
    const frame=await code.screenshot();
    assert.equal((await call(base+'/analytics')).analytics.currentlyLocked,1);
    console.log('Guest UI created a real testnet HUSD hold and displayed a ticket.');
    // Feed the rendered pass directly into jsQR via a canvas, without writing it to disk.
    await staff.evaluate(async image=>{
      const img=new Image();img.src='data:image/png;base64,'+image;await img.decode();
      const canvas=document.createElement('canvas');canvas.width=640;canvas.height=480;
      const ctx=canvas.getContext('2d');ctx.fillStyle='white';ctx.fillRect(0,0,640,480);
      const render=()=>ctx.drawImage(img,170,90,300,300);
      render();setInterval(render,150);
      navigator.mediaDevices.getUserMedia=async()=>canvas.captureStream(10);
    },frame.toString('base64'));
    await staff.context().setOffline(true);
    await staff.getByText(/Offline. Scans/).waitFor();
    await scanner.click();
    const submit=staff.getByRole('button',{name:'Send saved check-ins'});
    await submit.waitFor({timeout:12000});
    assert.equal((await call(base+'/analytics')).analytics.checkedInReleasedCount,0);
    console.log('QR decoded offline. Arrival count stayed zero.');
    await staff.context().setOffline(false);
    await submit.click();
    await staff.getByText('Guest checked in.',{exact:true}).waitFor({timeout:15000});
    await guest.getByText('You made it!',{exact:true}).waitFor({timeout:20000});
    const totals=(await call(base+'/analytics')).analytics;
    assert.equal(totals.checkedInReleasedCount,1);
    assert.equal(totals.currentlyLocked,0);
    assert.equal(totals.releasedShannons,'200000000');
    console.log('Reconnect, sync, receipt, 1 arrival, 2 HUSD released, 0 remaining holds.');
  }finally{
    try {
      if(base)assert.equal((await call(base+'/cancel',{})).failedCount,0);
    } finally {
      web.kill();
      await browser?.close();
    }
  }
}finally{
  await app.close();await pool.end();
}
