import {readFile} from 'node:fs/promises';
import {createServer} from 'node:net';
import {once} from 'node:events';
import assert from 'node:assert/strict';
import {pathToFileURL} from 'node:url';
const root = pathToFileURL(process.cwd() + '/');
const {createPool} = await import(new URL('packages/db/dist/index.js',root));
const {loadConfig} = await import(new URL('apps/api/dist/config.js',root));
const {buildServer} = await import(new URL('apps/api/dist/server.js',root));
const config=loadConfig();
const pool=createPool(config.databaseUrl);
const schema=(await pool.query('select current_schema() AS name')).rows[0].name;
assert.match(schema,/^hasp_(test|dec13_review)/,'Use an isolated test schema');
let code;
const notices=[];
const inbox=createServer(socket=>{
 socket.setEncoding('utf8');
 socket.write('220 localhost\r\n');
 let buffer='', body=false, message='';
 socket.on('data', data=>{
  buffer+=data;
  while(buffer.includes('\r\n')){
   const end=buffer.indexOf('\r\n'), line=buffer.slice(0,end);
   buffer=buffer.slice(end+2);
   if(body){
    if(line==='.') {
      body=false;
      if(/^Subject: (Waitlist confirmation|Spot opened)/m.test(message)) {
        notices.push(message.replace(/=\r\n/g,''));
      }
      message='';
      socket.write('250 OK\r\n');
    } else {
      // Undo SMTP dot stuffing before joining quoted-printable soft breaks.
      message+=line.replace(/^\.\./,'.')+'\r\n';
      if(line.startsWith('Enter '))code??=line.match(/Enter (\d{6})/)?.[1];
    }
   }else if(line==='DATA'){body=true;socket.write('354 ready\r\n')}
   else if(line==='QUIT')socket.end('221 done\r\n');
   else socket.write('250 localhost\r\n');
  }
 });
});
inbox.listen(0,'127.0.0.1');
await once(inbox,'listening');
config.enableSandboxAuth=false;
config.enableSandbox=false;
config.devRoutes=false;
// Exercise the HTTPS cookie configuration locally without contacting a deployment.
config.publicWebUrl='https://hasp.example.invalid';
config.smtpUrl='smtp://127.0.0.1:'+inbox.address().port;
const {app}=await buildServer({pool,config});
try{
const email='local-signin-'+Date.now()+'@example.test';
const requestedAt=Date.now();
const send=await app.inject({method:'POST',url:'/api/auth/code',payload:{email}});
assert.equal(send.statusCode,200);
assert.ok(code);
const result=await app.inject({method:'POST',url:'/api/auth/code/verify',payload:{email,code,displayName:'River'}});
assert.equal(result.statusCode,200);
assert.equal(result.json().user.displayName,'River');
assert.ok(!result.json().sessionToken);
for (const flag of ['HttpOnly','Secure','SameSite=Lax','Path=/']) {
  assert.ok(result.headers['set-cookie'].split('; ').includes(flag),flag);
}
assert.equal((await pool.query("select payload->>'text' as body from notifications where recipient=$1 ORDER BY created_at DESC limit 1",[email])).rows[0].body,'[private]');
console.log('Local SMTP, code verification, private cookie and stored email redaction passed.');
const headers={cookie:result.headers['set-cookie'].split(';')[0]};
async function call(path,payload,method=payload?'POST':'GET'){
 const response=await app.inject({method,url:'/api/'+path,headers,payload});
 assert.ok(response.statusCode>=200 && response.statusCode<300,path+' '+response.statusCode);
 return response.json();
}
const photo='data:image/jpeg;base64,'+await readFile('apps/web/public/brand/avatar-organiser.jpg','base64');
await call('profile',{displayName:'River Studio',photo},'PUT');
const account=await call('profile');
assert.equal(account.displayName,'River Studio');
assert.ok(account.photo.startsWith('data:image/webp;base64,'));
await call('profile',{displayName:'River Studio',photo:null},'PUT');
assert.equal((await call('profile')).photo,null);
const flyer='data:image/jpeg;base64,'+await readFile('apps/web/public/brand/event-cover-fiber.jpg','base64');
const publication={flyer,requestId:crypto.randomUUID(),title:'Account test',organisationName:'Local rehearsal',startsAtIso:new Date(Date.now()+4*3600000).toISOString(),endsAtIso:new Date(Date.now()+5*3600000).toISOString(),capacity:1,mode:'lock_at_rsvp',asset:'HUSD',depositCkb:'2'};
const [{event},retry]=await Promise.all([call('events',publication),call('events',publication)]);
assert.equal(event.id,retry.event.id);
const image=await app.inject({method:'GET',url:event.cover_image_url});
assert.equal(image.statusCode,200);
assert.equal(image.headers['content-type'],'image/webp');
const orgPath='organisations/'+event.organisation_id+'/branding';
await call(orgPath,{logo:photo},'PATCH');
const details=(await call('events/'+event.slug)).event;
assert.ok(details.organisation_logo.startsWith('/api/artwork/'));
const update='events/'+event.slug+'/flyer';
await call(update,{flyer:photo},'PATCH');
assert.notEqual((await call('events/'+event.slug)).event.cover_image_url,event.cover_image_url);
// A weekly copy cannot ask for an immediate lock that exceeds the hold cap.
await assert.rejects(call('events/'+event.slug+'/clone',{shiftDays:7}),/clone 400/);
const cloned=await call('events/'+event.slug+'/clone',{shiftDays:1});
assert.equal(cloned.cover_image_url,(await call('events/'+event.slug)).event.cover_image_url);
await call(update,{flyer:null},'PATCH');
await call(orgPath,{logo:null},'PATCH');
const removed=(await call('events/'+event.slug)).event;
assert.equal(removed.cover_image_url,null);
assert.equal(removed.organisation_logo,null);
console.log('Profile, organisation logo, publish, replace, clone and remove flyer passed.');
const next=await call('events',{...publication,requestId:crypto.randomUUID(),organisationId:event.organisation_id});
assert.equal(next.event.organisation_id,event.organisation_id);
assert.notEqual(next.event.id,event.id);
const other=await call('events',{...publication,organisationName:'Other workshop',requestId:crypto.randomUUID()});
assert.notEqual(other.event.organisation_id,event.organisation_id);
const {organisations}=await call('organisations');
assert.equal(organisations.length,2);
for(const org of organisations){
 assert.equal(org.role,'owner');
 const {members}=await call('organisations/'+org.id+'/members');
 assert.equal(members.length,1);
 assert.equal(members[0].email,email);
}
console.log('Publish retry, organisation reuse and two independent host rosters passed.');
// Separate verified accounts exercise the same organisation in different roles.
const team = org => 'organisations/'+org.organisation_id+'/members';
const assign = (org,email,role) => call(team(org),{email,role});
async function signIn(email) {
  code=undefined;
  await call('auth/code',{email});
  assert.ok(code);
  const result=await app.inject({method:'POST',url:'/api/auth/code/verify',payload:{email,code}});
  assert.equal(result.statusCode,200);
  const headers={cookie:result.headers['set-cookie'].split(';')[0]};
  return async (path,payload,method=payload?'POST':'GET')=>{
    const response=await app.inject({method,url:'/api/'+path,headers,payload});
    assert.ok([200,201].includes(response.statusCode),path+' '+response.statusCode);
    return response.json();
  };
}
const helperEmail='door-'+crypto.randomUUID()+'@example.test';
const managerEmail='manager-'+crypto.randomUUID()+'@example.test';
const guestEmail='guest-'+crypto.randomUUID()+'@example.test';
await assign(event,helperEmail,'checkin_staff');
await assign(other.event,managerEmail,'admin');
const helper=await signIn(helperEmail);
const manager=await signIn(managerEmail);
const guest=await signIn(guestEmail);
const roles=async account=>(await account('organisations')).organisations.map(o=>[o.id,o.role]);
assert.deepEqual(await roles(helper),[]);
assert.deepEqual(await roles(manager),[[other.event.organisation_id,'admin']]);
assert.deepEqual(await roles(guest),[]);
await helper('events/'+event.slug+'/venue-qr');
await helper('attendees/dashboard');
await manager(team(other.event));
await manager('organiser/payouts?orgId='+other.event.organisation_id);
await assign(other.event,helperEmail,'admin');
await assign(other.event,helperEmail,'admin');
assert.deepEqual(await roles(helper),[[other.event.organisation_id,'admin']]);
const roster=(await helper(team(other.event))).members;
assert.equal(roster.filter(m=>m.email===helperEmail).length,1);
await helper('events/'+other.event.slug+'/staff-links',{label:'North entrance'});
await helper('events/'+event.slug+'/venue-qr');
await assign(other.event,helperEmail,'checkin_staff');
assert.deepEqual(await roles(helper),[]);
await helper('events/'+other.event.slug+'/venue-qr');
await assign(other.event,managerEmail,'owner');
await manager(team(other.event),{email:guestEmail,role:'admin'});
assert.deepEqual(await roles(guest),[[other.event.organisation_id,'admin']]);
assert.deepEqual((await call(team(event))).members.map(m=>m.email).sort(),[email,helperEmail].sort());
console.log('Separate accounts, independent rosters, door access, role changes and repeated saves passed.');
// A future deposit reservation and a free pass both start in REGISTERED.
for(const free of [false,true]){
  const {event:room}=await call('events',{...publication,flyer:undefined,requestId:crypto.randomUUID(),
    organisationId:event.organisation_id,mode:free?'baseline_off':'confirm_to_lock',
    lockWindowHours:1,depositCkb:free?'0':'2'});
  const base='events/'+room.slug;
  const {commitment:seat}=await guest(base+'/rsvp',{name:'Guest',email:guestEmail});
  assert.equal(seat.state,'REGISTERED');
  const path='commitments/'+seat.id;
  const scan={method:'venue_qr',venueToken:(await call(base+'/venue-qr')).token};
  if(free)assert.equal((await guest(path+'/checkin',scan)).invoiceStatus,'NoDeposit');
  await assert.rejects(guest(path+'/checkin',scan),/checkin 400/);
  const ticket=await guest(path);
  assert.equal(ticket.commitment.state,free?'RELEASED':'REGISTERED');
  assert.equal(ticket.invoice,null);
  const proofs=await pool.query('SELECT id FROM checkins WHERE commitment_id=$1',[seat.id]);
  assert.equal(proofs.rowCount,free?1:0);
}
console.log('Free admission, duplicate entry and delayed deposit checks passed.');
const {commitment}=await call('events/'+event.slug+'/rsvp',{name:'Local guest',email});
const waiting=await guest('events/'+event.slug+'/rsvp',{name:'Waiting guest',email:guestEmail});
assert.equal(waiting.registrationStatus,'WAITLISTED');
assert.equal(notices.length,1);
assert.ok(notices[0].includes('Waitlist confirmation'));
const ticket=await call('commitments/'+commitment.id);
assert.equal(ticket.commitment.localDemo,false);
assert.ok((await call('attendees/dashboard')).commitments.some(c=>c.commitment_id===commitment.id));
assert.equal((await call('attendees/preferences',{digestEnabled:false},'PUT')).preferences.digest_enabled,false);
// Wait for the normal resend window. Both sessions must come from a fresh code.
await new Promise(resolve=>setTimeout(resolve,Math.max(0,requestedAt+31000-Date.now())));
const secondSignIn=await signIn(email);
assert.equal((await secondSignIn('auth/session')).authenticated,true);
assert.ok((await secondSignIn('attendees/dashboard')).commitments.some(c=>c.commitment_id===commitment.id));
await call('auth/logout',{});
assert.equal((await call('auth/session')).authenticated,false);
assert.equal((await secondSignIn('auth/session')).authenticated,true);
assert.equal((await secondSignIn('commitments/'+commitment.id)).commitment.id,commitment.id);
await secondSignIn('commitments/'+commitment.id+'/drop-seat',{});
assert.equal(notices.length,2);
for(const notice of notices){
  assert.ok(notice.includes('To: '+guestEmail));
  assert.ok(notice.includes(config.publicWebUrl+'/commitments/'+waiting.commitment.id));
}
assert.ok(notices[1].includes('Spot opened'));
assert.ok(notices[1].includes('2 HUSD'));
assert.match(notices[1],/before \d{4}-\d{2}-\d{2}T/);
console.log('Loopback inbox received the waitlist confirmation and correct HUSD invitation.');
await secondSignIn('auth/logout',{});
assert.equal((await secondSignIn('auth/session')).authenticated,false);
console.log('Secure cookie flags, independent sign-ins, ticket recovery and separate logout passed.');
console.log('Verified account RSVP, ticket retrieval, preferences, cancellation and logout passed.');
} finally {
 await app.close();await pool.end();inbox.close();
}
