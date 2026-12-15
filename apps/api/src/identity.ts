import {createHash,randomBytes,randomUUID} from 'node:crypto';
import {createRemoteJWKSet,jwtVerify} from 'jose';
import {verifySignature,verifyCredential} from '@joyid/ckb';
import {z} from 'zod';
import type {DbPool} from '@hasp/db';
import {issueSession,hashSecretToken} from './auth.js';

export const providers=z.enum(['google','joyid']);
type Provider=z.infer<typeof providers>;
type Identity={provider:Provider;subject:string;email?:string;name:string};
const googleKeys=createRemoteJWKSet(new URL('https://www.googleapis.com/oauth2/v3/certs'));
export const clientId=()=>process.env.GOOGLE_CLIENT_ID?.trim()||undefined;
export async function googleIdentity(token:string,nonce:string):Promise<Identity>{
  const audience=clientId();
  if(!audience)throw Error();
  const {payload:p}=await jwtVerify(token,googleKeys,{algorithms:['RS256'],audience,
    issuer:['accounts.google.com','https://accounts.google.com'],requiredClaims:['exp','iat','sub'],maxTokenAge:'5m'});
  if(p.nonce!==nonce||p.email_verified!==true||!p.sub||(p.azp&&p.azp!==audience))throw Error();
  const email=z.string().email().parse(p.email).toLowerCase();
  if(!email.endsWith('@gmail.com')&&!p.hd)throw Error('Use an email code for this address.');
  return {provider:'google',subject:p.sub,email,name:typeof p.name==='string'?p.name.slice(0,80):email.split('@')[0]!};
}

const wallet=z.object({
  address:z.string().regex(/^ckb1[a-z0-9]{40,240}$/),
  pubkey:z.string().regex(/^(?:[a-f0-9]{128}|[a-f0-9]{520})$/),
  signature:z.string().min(10).max(2048),message:z.string().min(10).max(8192),
  keyType:z.enum(['main_key','sub_key','main_session_key','sub_session_key']),
  alg:z.union([z.literal(-7),z.literal(-257)])
});
export async function joyIdentity(input:unknown,challenge:string):Promise<Identity>{
  const data=wallet.parse(input);
  if(data.keyType.endsWith('session_key')&&data.message!==Buffer.from(challenge).toString('base64url'))throw Error();
  if(!await verifySignature({...data,challenge}))throw Error();
  if(!await verifyCredential(data,'https://api.joy.id/api/v1'))throw Error();
  return {provider:'joyid',subject:data.address,name:'CKB organiser'};
}

export async function challengeFor(pool:DbPool,secret:string,provider:Provider,origin:string,user?:string){
  const cookie=randomBytes(32).toString('hex');
  const digest=hashSecretToken(cookie,secret);
  const challenge=message(digest,provider,origin,!!user);
  await pool.query('DELETE FROM sign_in_challenges WHERE expires_at<=now()');
  await pool.query("INSERT INTO sign_in_challenges VALUES ($1,$2,$3,now()+interval '5 minutes')",[digest,provider,user??null]);
  return {cookie,challenge};
}
function message(digest:string,provider:Provider,origin:string,link:boolean){
  const nonce=createHash('sha256').update(digest).digest('hex');
  return provider==='google'?nonce:
    (link?'Link this wallet to my Hasp account':'Sign in to Hasp')+' at '+origin+'. No transaction or transfer. Code: '+nonce;
}
export async function consume(pool:DbPool,secret:string,provider:Provider,origin:string,cookie:string,user?:string){
  const digest=hashSecretToken(cookie,secret);
  const result=await pool.query(`DELETE FROM sign_in_challenges WHERE digest=$1 AND provider=$2
    AND expires_at>now() AND link_user IS NOT DISTINCT FROM $3::uuid RETURNING digest`,[digest,provider,user??null]);
  if(!result.rowCount)throw Error();
  return message(digest,provider,origin,!!user);
}

export async function finishIdentity(pool:DbPool,identity:Identity,secret:string,linkUser?:string){
  const client=await pool.connect();
  try{
    await client.query('BEGIN');
    const {provider,subject,name}=identity;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))',[provider+':'+subject]);
    const existing=(await client.query('SELECT user_id FROM account_identities WHERE provider=$1 AND subject=$2',[provider,subject])).rows[0];
    if(linkUser&&(provider!=='joyid'||(existing&&existing.user_id!==linkUser)))throw Error();
    let id=existing?.user_id??linkUser;
    if(!id){
      // Reserved, non-deliverable identifier for the legacy email-indexed roster.
      const email=identity.email??randomUUID()+'@wallet.invalid';
      id=(await client.query(`INSERT INTO users(id,email,display_name) VALUES ($1,$2,$3)
        ON CONFLICT(email) DO UPDATE SET email=EXCLUDED.email RETURNING id`,[randomUUID(),email,name])).rows[0].id;
    }
    if(!existing)await client.query('INSERT INTO account_identities(provider,subject,user_id) VALUES ($1,$2,$3)',[provider,subject,id]);
    const row=(await client.query('SELECT id,email,display_name FROM users WHERE id=$1',[id])).rows[0];
    const result=linkUser?null:await issueSession(client,row,secret);
    await client.query('COMMIT');
    return result;
  }catch(err){await client.query('ROLLBACK');throw err}
  finally{client.release()}
}
