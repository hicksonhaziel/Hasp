import {createServer} from 'node:http';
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
  if(process.env.RAILWAY_VOLUME_MOUNT_PATH!=='/data'||s.bavail*s.bsize<300e6)throw Error();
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
createServer((req,res)=>{
  if(req.url!=='/health'||req.method!=='GET')return res.writeHead(404).end();
  res.writeHead(200,{'content-type':'application/json','cache-control':'no-store'}).end(JSON.stringify(checks));
}).listen(8080,'0.0.0.0');
