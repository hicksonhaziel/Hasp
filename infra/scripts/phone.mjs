// Only the guest routes below cross the HTTPS tunnel. Both QR codes stay on loopback.
import {createServer} from 'node:http';
import {randomBytes} from 'node:crypto';
import {execFileSync} from 'node:child_process';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
const slug=process.env.HASP_PHONE_SLUG||readFileSync(homedir()+'/.local/state/hasp-phone/slug','utf8').trim();
if(!/^build-a-pocket-synth-[a-f0-9]{6}$/.test(slug))throw Error('Missing phone event');
const origin=process.env.PUBLIC_WEB_URL;
if(!origin||new URL(origin).protocol!=='https:')throw Error('Set PUBLIC_WEB_URL');
const local='http://127.0.0.1:4180';
const event='/api/events/'+slug;
const key=()=>randomBytes(32).toString('hex');
let invite=key();
const sessions=new Map();
const auth=await fetch(local+'/api/auth/sandbox-login',{method:'POST',headers:{'content-type':'application/json'},body:'{}'});
const host=(await auth.json()).sessionToken;
if(!host)throw Error('Local phone API unavailable');
const qr=value=>execFileSync('qrencode',['-s','7','-o','-'],{input:value});
const guard=handler=>createServer(async(req,res)=>{
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Frame-Options','DENY');
  res.setHeader('X-Content-Type-Options','nosniff');
  try{await handler(req,res)}catch{if(!res.headersSent)res.writeHead(503);res.end()}
});
guard(async(req,res)=>{
  if(req.headers.host!=='127.0.0.1:4178'||req.method!=='GET')return res.writeHead(403).end();
  if(req.url==='/invite')return res.writeHead(200,{'Content-Type':'image/png'}).end(qr(origin+'/pair#'+invite));
  if(req.url==='/door'){
    const r=await fetch(local+event+'/venue-qr',{headers:{'x-hasp-session':host}});
    const {token}=await r.json();
    if(!token)throw Error();
    return res.writeHead(200,{'Content-Type':'image/png'}).end(qr(token));
  }
  res.writeHead(200,{'Content-Type':'text/html;charset=utf-8'}).end(`<!doctype html><meta name="referrer" content="no-referrer"><title>Hasp · Phone test</title>
  <style>body{font:18px system-ui;text-align:center;margin:7vh auto;color:#171a21}img{width:min(62vh,90vw);image-rendering:pixelated}a{color:#6d48c5}</style>
  ${req.url==='/checkin'?'<h1>Scan from your Hasp ticket</h1><img id="door" src="/door"><script>setInterval(()=>document.querySelector("#door").src="/door",10000)</script><p><a href="/">Pair another phone</a></p>':'<h1>Scan with your phone camera</h1><p>Private, single-use invitation · Reload for another phone</p><img src="/invite"><p><a href="/checkin">Show venue code after reserving</a></p>'}`);
}).listen(4178,'127.0.0.1');
guard(async(req,res)=>{
  const path=req.url;
  const post=req.method==='POST';
  const deny=()=>res.writeHead(403).end();
  if(post?req.headers.origin!==origin:req.method!=='GET')return deny();
  const publicRead=!post&&['/api/events',event,'/api/auth/session','/api/status',event+'/calendar.ics'].includes(path);
  const artwork=!post&&/^\/api\/artwork\/[a-f0-9]{64}$/.test(path);
  const session=sessions.get(req.headers.cookie?.match(/(?:^|; *)__Host-haspPhone=([a-f0-9]{64})(?:;|$)/)?.[1]);
  if(!publicRead&&!artwork&&path!=='/api/pair'&&(!session||session.until<Date.now()))return deny();
  let body='';
  if(post)for await(const chunk of req){body+=chunk;if(body.length>4096)return deny()}
  if(post&&path==='/api/pair'&&body===invite){
    invite=key();
    for(const [id,record] of sessions)if(record.until<Date.now())sessions.delete(id);
    const id=key();
    sessions.set(id,{until:Date.now()+12*3600000});
    res.setHeader('Set-Cookie','__Host-haspPhone='+id+'; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=43200');
    return res.writeHead(200,{'Content-Type':'application/json'}).end(JSON.stringify({slug}));
  }
  const reserve=post&&path===event+'/rsvp';
  if(reserve){
    const {name,requestId}=JSON.parse(body);
    if(!name||!requestId)return deny();
    session.requestId??=requestId;
    body=JSON.stringify({name,requestId:session.requestId});
  }else if(!publicRead&&!artwork){
    if(!session?.ticket)return deny();
    const ticket='/api/commitments/'+session.ticket;
    if(post?!['lock-invoice','sync','sandbox-pay','cancel-early','drop-seat','checkin'].some(a=>path===ticket+'/'+a):path!==ticket)return deny();
    if(post&&path.endsWith('/checkin')&&JSON.parse(body).method!=='venue_qr')return deny();
  }
  const r=await fetch(local+path,{redirect:'error',method:req.method,...(post&&{headers:{'content-type':'application/json'},body})});
  let data=Buffer.from(await r.arrayBuffer());
  if(!post&&path===event&&r.ok){
    const detail=JSON.parse(data);
    detail.phonePairRequired=!session||session.until<Date.now();
    data=Buffer.from(JSON.stringify(detail));
  }
  if(!post&&path==='/api/auth/session'&&r.ok){
    data=Buffer.from(JSON.stringify({...JSON.parse(data),phoneTest:true}));
  }
  if(reserve&&r.ok)session.ticket=JSON.parse(data).commitment.id;
  res.writeHead(r.status,{'Content-Type':r.headers.get('content-type')||'application/octet-stream'}).end(data);
}).listen(4179,'127.0.0.1');
