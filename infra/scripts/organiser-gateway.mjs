// Keep the paired phone sandbox behind its own access checks and cookie.
import {createServer} from 'node:http';
import {readFileSync} from 'node:fs';
import {homedir} from 'node:os';
const slug=process.env.HASP_PHONE_SLUG||readFileSync(homedir()+'/.local/state/hasp-phone/slug','utf8').trim();
if(!/^build-a-pocket-synth-[a-f0-9]{6}$/.test(slug))throw Error('Missing phone event');
const origin=process.env.PUBLIC_WEB_URL;
if(!origin||new URL(origin).protocol!=='https:')throw Error('Set PUBLIC_WEB_URL');
const origins=new Set([origin,'https://hasp.lol','https://www.hasp.lol']);
const allowed=[
  /^GET (auth\/session|profile|attendees\/dashboard|organisations|events|status|staff\/resolve|organiser\/payouts|artwork\/[a-f0-9]{64})$/,
  /^POST (auth\/(identity\/(challenge|complete)|code(\/verify)?|logout)|events)$/,
  /^PUT (profile|attendees\/preferences)$/,
  /^(GET|POST) organisations\/[a-f0-9-]{36}\/members$/,
  /^PATCH organisations\/[a-f0-9-]{36}\/branding$/,
  /^GET events\/[a-z0-9-]+(\/(attendees|analytics|export\.csv|calendar\.ics|venue-qr))?$/,
  /^PATCH events\/[a-z0-9-]+\/flyer$/,
  /^POST events\/[a-z0-9-]+\/(rsvp|staff-links|checkin-batch|cancel|online-code|clone)$/,
  /^GET commitments\/[a-f0-9-]{36}$/,
  /^POST commitments\/[a-f0-9-]{36}\/(checkin|cancel-early|drop-seat|online-signal|attestation|sync|wallet|lock-invoice)$/,
];
async function route(req,res){
  const {method,url}=req;
  res.setHeader('Cache-Control','private, no-store');
  res.setHeader('X-Content-Type-Options','nosniff');
  function json(status,data){
    res.writeHead(status,{'content-type':'application/json'}).end(JSON.stringify(data));
  }
  if(!url.startsWith('/api/')||(method!=='GET'&&!origins.has(req.headers.origin)))
    return json(403,{error:'Open Hasp to continue.'});
  const path=url.slice(5).split('?')[0];
  const cookies=(req.headers.cookie||'').split(';').map(c=>c.trim());
  const guest=cookies.find(c=>/^__Host-haspPhone=[a-f0-9]{64}$/.test(c));
  const account=cookies.filter(c=>/^hasp_(session|google|joyid)=/.test(c)).join('; ');
  const workshop=path==='events/'+slug||path.startsWith('events/'+slug+'/');
  const phone=path==='pair'||(guest&&workshop&&await fetch('http://127.0.0.1:4179/api/events/'+slug,
    {headers:{cookie:guest}}).then(r=>r.json()).then(e=>e.phonePairRequired===false).catch(()=>false));
  const ticket=guest&&/^commitments\/[a-f0-9-]{36}(\/[a-z-]+)?$/.test(path);
  const hostAllowed=allowed.some(re=>re.test(method+' '+path));
  if(!phone&&!ticket&&!hostAllowed)return json(403,{error:'Unavailable on this test site.'});
  const chunks=[];
  let size=0;
  for await(const chunk of req){
    if((size+=chunk.length)>4*1024*1024)return json(413,{error:'File too large.'});
    chunks.push(chunk);
  }
  const body=size?Buffer.concat(chunks):undefined;
  function call(demo,target=url){
    const headers={cookie:demo?guest||'':account};
    for(const key of ['origin','content-type','x-hasp-staff-token']){
      if(req.headers[key]&&(!demo||key!=='x-hasp-staff-token'))headers[key]=req.headers[key];
    }
    // Phone API remains on its original origin behind the pairing gateway.
    if(demo&&headers.origin)headers.origin=origin;
    return fetch('http://127.0.0.1:'+(demo?4179:4181)+target,
      {method,body,headers,redirect:'error',signal:AbortSignal.timeout(25000)});
  }
  let result;
  if(phone||ticket)result=await call(true);
  if(!result||(ticket&&result.status===403&&hostAllowed))result=await call(false);
  if(result.ok&&method==='GET'&&path==='events'){
    const data=await result.json();
    const preview=await call(true).then(r=>r.json()).catch(()=>null);
    const workshop=preview?.events?.find(event=>event.slug===slug);
    if(workshop&&!data.events.some(event=>event.slug===slug))data.events.push({...workshop,inviteOnly:true});
    return json(200,data);
  }
  if(result.ok&&path==='auth/session'){
    const session=await result.json();
    session.restrictedHost=true;
    if(guest&&!session.authenticated){
      // A cookie alone doesn't prove an active phone pairing after a restart.
      const event=await call(true,'/api/events/'+slug).then(r=>r.json()).catch(()=>null);
      session.localDemo=event?.phonePairRequired===false;
    }
    return json(200,session);
  }
  if(result.status===404&&path.startsWith('artwork/'))result=await call(true);
  const data=Buffer.from(await result.arrayBuffer());
  for(const key of ['content-type','content-disposition','cross-origin-resource-policy']){
    if(result.headers.has(key))res.setHeader(key,result.headers.get(key));
  }
  const set=result.headers.getSetCookie();
  if(set.length)res.setHeader('Set-Cookie',set);
  res.writeHead(result.status).end(data);
}
const server=createServer((req,res)=>route(req,res).catch(()=>res.writeHead(503).end()))
  .listen(process.env.RAILWAY_SERVICE_ID?8080:4182,process.env.RAILWAY_SERVICE_ID?'0.0.0.0':'127.0.0.1');

// Forward only a fresh WebSocket handshake to the P2P port. Never forward
// cookies, client-supplied destinations or HTTP requests to the node RPC.
import {connect} from 'node:net';
let peers=0;
server.on('upgrade',(req,socket,head)=>{
  const key=req.headers['sec-websocket-key'];
  if(req.url!=='/'||!origins.has(req.headers.origin)||req.headers.upgrade?.toLowerCase()!=='websocket'||
    !/^[a-zA-Z0-9+/]{22}==$/.test(key)||peers>=24)return socket.destroy();
  peers++;
  const peer=connect(8228,'127.0.0.1',()=>{
    peer.write(['GET / HTTP/1.1','Host: localhost:8228','Connection: Upgrade','Upgrade: websocket',
      'Sec-WebSocket-Version: 13','Sec-WebSocket-Key: '+key,'',''].join('\r\n'));
    if(head.length)peer.write(head);
    socket.pipe(peer).pipe(socket);
  });
  socket.setTimeout(180000,()=>socket.destroy());
  socket.on('error',()=>socket.destroy()).once('close',()=>{peers--;peer.destroy()});
  peer.on('error',()=>peer.destroy()).once('close',()=>socket.destroy());
});
