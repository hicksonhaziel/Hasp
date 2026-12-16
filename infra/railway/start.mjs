import {receive} from './import.mjs';
import {statfsSync,accessSync,constants} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {createPool} from '../../packages/db/dist/index.js';

process.umask(0o077);
const checks={};
async function check(name,fn){
  try {await fn(); checks[name]=true}
  catch(e){checks[name]=false;console.warn('Check failed',name,e.code||e.name)}
}
await check('storage',()=>{
  accessSync('/data',constants.W_OK);
  const s=statfsSync('/data');
  if(process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||s.bavail*s.bsize<(existsSync('/data/nodes')?8e6:300e6))throw Error();
});
await check('fiber',()=>execFileSync('fnn',['--version']));
await check('database',async()=>{
  const pool=createPool();
  try {
    const {rows}=await pool.query('select current_schema() as name, count(*) from schema_migrations');
    if(rows[0]?.name!=='hasp_organiser_live')throw Error();
  }finally{await pool.end()}
});
await check('chain',async()=>{
  const r=await fetch('https://testnet.ckbapp.dev/',{method:'POST',headers:{'content-type':'application/json'},
    body:JSON.stringify({jsonrpc:'2.0',id:1,method:'get_tip_block_number',params:[]}),signal:AbortSignal.timeout(8000)});
  if(!(await r.json()).result)throw Error();
});
await check('email',async()=>{
  const r=await fetch('https://api.resend.com/emails',{signal:AbortSignal.timeout(8000)});
  if(![401,403].includes(r.status))throw Error();
});
console.log('Railway preflight',checks);
import {existsSync,readFileSync,writeFileSync} from 'node:fs';
import {spawn} from 'node:child_process';
import {setTimeout as sleep} from 'node:timers/promises';
import {FiberClient,JsonlEvidenceSink} from '../../packages/fiber-client/dist/index.js';
import {deploymentIssues} from '../../apps/api/dist/deployment.js';

const env=process.env;
const issues=deploymentIssues(env);
if(issues.length)throw Error(issues.join('\n'));
if(!existsSync('/data/nodes')){
  if(Object.values(checks).includes(false))throw Error('Preflight failed');
  await receive(checks);
}
const children=new Set();
let closing=false;
async function stop(code){
  if(closing)return;
  closing=true;
  for(const child of children)child.kill('SIGTERM');
  for(let i=0;i<100&&children.size;i++)await sleep(100);
  process.exit(code);
}
process.on('SIGTERM',()=>stop(0));
process.on('SIGINT',()=>stop(0));
function start(name,bin,args,vars){
  const child=spawn(bin,args,{env:{PATH:env.PATH,NODE_EXTRA_CA_CERTS:env.NODE_EXTRA_CA_CERTS,...vars},
    stdio:['ignore','ignore','pipe']});
  children.add(child);
  child.stderr.on('data',chunk=>{const code=String(chunk).match(/\b(?:E[A-Z_]{3,}|[0-9A-Z]{5}|TypeError|SyntaxError|ReferenceError|panic|panicked|Error)\b/);if(code)console.warn(name,code[0])});
  child.on('error',()=>stop(1));
  child.on('exit',code=>{
    children.delete(child);
    if(!closing){console.error('Unexpected exit',name,code);void stop(1)}
  });
}
const sink=new JsonlEvidenceSink('/data/evidence/raw/startup.jsonl');
const nodes=[];
for(const [i,label] of ['hub','organiser','attendee'].entries()){
  const port=8228+i*100;
  const base='/data/nodes/'+label;
  for(const file of ['ckb/key','fiber/sk','fiber/store/CURRENT']){
    if(!existsSync(base+'/'+file))throw Error('Incomplete Fiber volume');
  }
  const config=readFileSync('infra/configs/'+label+'.yml','utf8')
    .replace('/ip4/0.0.0.0/tcp/8228','/ip4/127.0.0.1/tcp/'+port)
    .replace(/172\.28\.0\.1\d:8227/,'127.0.0.1:'+(port-1))
    .replace(/  announce_listening_addr:[\s\S]*?  bootnode_addrs:/,'  announce_listening_addr: false\n  bootnode_addrs:');
  const path='/tmp/'+label+'.yml';
  writeFileSync(path,config);
  start(label,'fnn',['-d',base,'-c',path],{RUST_LOG:'warn',FIBER_SECRET_KEY_PASSWORD:env['PASSWORD_'+label]});
  nodes.push(new FiberClient({rpcUrl:'http://127.0.0.1:'+(port-1),nodeLabel:label,evidenceSink:sink}));
}
async function ready(task){
  for(let i=0;i<30;i++){
    try{return await task()}catch{await sleep(1000)}
  }
  throw Error('Startup timed out');
}
const info=await ready(()=>Promise.all(nodes.map(n=>n.nodeInfo())));
if(info.some((n,i)=>n.pubkey!==env.NODE_IDS.split(',')[i]))throw Error('Unexpected Fiber identity');
console.log('Verified all three Fiber identities');
for(const [i,j] of [[2,0],[0,1]]){
  if(!(await nodes[i].listPeers()).peers.some(p=>p.pubkey===info[j].pubkey)){
    await nodes[i].connectPeer({address:'/ip4/127.0.0.1/tcp/'+(8228+j*100),save:true}).catch(()=>{});
  }
}
const common={HOST:'127.0.0.1',PUBLIC_WEB_URL:env.PUBLIC_WEB_URL,HASP_EVIDENCE_DIR:env.HASP_EVIDENCE_DIR,
  FIBER_HUB_P2P_ADDR:env.FIBER_HUB_P2P_ADDR,FIBER_ORGANISER_P2P_ADDR:env.FIBER_ORGANISER_P2P_ADDR};
const live=Object.fromEntries(Object.entries(env).filter(([k])=>!/^PASSWORD_|^PREVIEW_|^TRANSFER_/.test(k)));
const preview=Object.fromEntries(Object.entries(env).filter(([k])=>k.startsWith('PREVIEW_')).map(([k,v])=>[k.slice(8),v]));
const api=['apps/api/dist/index.js'];
start('live','node',api,{...live,...common,PORT:'4181'});
start('preview','node',api,{...preview,...common,PORT:'4180',ENABLE_DEV_ROUTES:'true',ENABLE_SANDBOX_AUTH:'true',ENABLE_SANDBOX:'true'});
async function waitFor(port){
  await ready(async()=>{
    const r=await fetch('http://127.0.0.1:'+port+'/api/auth/session',{signal:AbortSignal.timeout(2000)});
    if(!r.ok)throw Error();
  });
}
await Promise.all([4180,4181].map(waitFor));
const gateway={PUBLIC_WEB_URL:env.PUBLIC_WEB_URL,HASP_PHONE_SLUG:env.HASP_PHONE_SLUG};
start('pair','node',['infra/scripts/phone.mjs'],gateway);
await waitFor(4179);
start('gateway','node',['infra/scripts/organiser-gateway.mjs'],{...gateway,RAILWAY_SERVICE_ID:env.RAILWAY_SERVICE_ID});
await sleep(3000);
for(const n of nodes){
  const channels=(await n.listChannels({})).channels;
  console.log('ChannelReady',channels.filter(c=>c.state.state_name==='ChannelReady'&&c.enabled).length,
    'active holds',channels.filter(c=>BigInt(c.received_tlc_balance)>0n).length);
}
