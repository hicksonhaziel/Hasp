// Local-only. Create a workshop through the regular publishing API, with no deposits or attendees.
import {createRequire} from 'node:module';
import {createHash} from 'node:crypto';
import assert from 'node:assert/strict';
const sharp=createRequire(new URL('../../apps/api/package.json',import.meta.url))('sharp');
const base=process.env.HASP_PHONE==='true'?'http://127.0.0.1:4180/api/':'http://127.0.0.1:4000/api/';
let token;
async function call(path,body){
  const response=await fetch(base+path,{redirect:'error',method:body?'POST':'GET',
    headers:{'Content-Type':'application/json',...(token?{'x-hasp-session':token}:{})},
    body:body?JSON.stringify(body):undefined});
  assert.ok(response.ok,path+' failed ('+response.status+')');
  return response.json();
}
assert.ok((await call('auth/session')).localDemo,'Use the loopback demo API');
token=(await call('auth/sandbox-login',{})).sessionToken;
assert.ok(token);
const start=new Date(process.argv[2]||new Date(Math.ceil((Date.now()+5*3600000)/3600000)*3600000));
const hash=createHash('sha256').update('patch-club:'+start.toISOString()).digest('hex');
const requestId=[hash.slice(0,8),hash.slice(8,12),'4'+hash.slice(13,16),'a'+hash.slice(17,20),hash.slice(20,32)].join('-');
const {organisations}=await call('organisations');
const name='Patch Club Lagos';
const flyer=await sharp(new URL('../../apps/web/public/brand/patch-club.svg',import.meta.url).pathname).webp({quality:92}).toBuffer();
const {event}=await call('events',{requestId,demo:true,organisationName:name,
  organisationId:organisations.find(o=>o.name===name)?.id,
  title:'Build a pocket synth',eventType:'workshop',locationOrUrl:'Studio 02, Yaba, Lagos',
  description:'One bench, one kit. Wire a tiny keyboard, patch your first bass line and take the synth home. All parts provided.',
  flyer:'data:image/webp;base64,'+flyer.toString('base64'),
  startsAtIso:start.toISOString(),endsAtIso:new Date(+start+90*60000).toISOString(),
  capacity:process.env.HASP_PHONE==='true'?4:1,mode:'lock_at_rsvp',cancelCutoffHours:1,asset:'HUSD',depositCkb:'2'});
assert.ok(event.is_demo && event.cover_image_url);
if(process.env.HASP_PHONE==='true')console.log(event.slug);else console.log(start.toISOString(),'http://localhost:3000/events/'+event.slug,'http://localhost:3000/organiser/'+event.slug);
