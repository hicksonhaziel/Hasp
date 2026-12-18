// The credential protects local key material. It never signs an account login.
export const storageKey='hasp.testnet.wallet.v1';
const label=new TextEncoder().encode('Hasp / Fiber testnet / wallet key v2');
const encode=(bytes:Uint8Array)=>btoa(String.fromCharCode(...bytes));
const decode=(value:string)=>Uint8Array.from(atob(value),c=>c.charCodeAt(0));
const random=(n:number)=>crypto.getRandomValues(new Uint8Array(n));
type Vault={version:2;credential:string;salt:string;iv:string;cipher:string};

export async function legacyKeys(pass:string,saved:string){
  if(!saved||saved.startsWith('{'))throw Error('No legacy wallet');
  const bytes=decode(saved);
  const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(pass),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt:bytes.slice(0,16),iterations:600000,hash:'SHA-256'},raw,
    {name:'AES-GCM',length:256},false,['decrypt']);
  return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:bytes.slice(16,28)},key,bytes.slice(28)));
}

export async function passkeyKeys(existing?:Uint8Array){
  const stored=localStorage.getItem(storageKey);
  if(stored&&!stored.startsWith('{')&&!existing)throw Error('Use your existing wallet');
  const vault:Vault|undefined=stored?.startsWith('{')?JSON.parse(stored):undefined;
  if(vault&&vault.version!==2)throw Error('Unknown wallet');
  const salt=vault?decode(vault.salt):random(32);
  const extensions={prf:{eval:{first:salt}}};
  // Prefer this device without excluding roaming authenticators.
  const preference={hints:['client-device']};
  let id=vault?decode(vault.credential):undefined;
  let material:BufferSource|undefined;
  if(!id){
    const created=await navigator.credentials.create({publicKey:{
      challenge:random(32),rp:{name:'Hasp'},user:{id:random(32),name:'Hasp wallet',displayName:'Hasp testnet wallet'},
      pubKeyCredParams:[{type:'public-key',alg:-7},{type:'public-key',alg:-257}],
      ...preference,
      authenticatorSelection:{userVerification:'required',residentKey:'required'},
      extensions,attestation:'none'
    }}) as PublicKeyCredential|null;
    if(!created)throw Error('Cancelled');
    id=new Uint8Array(created.rawId);
    const prf=created.getClientExtensionResults().prf;
    if(!prf?.enabled&&!prf?.results)throw new Error('PRF unavailable');
    material=prf.results?.first;
  }
  if(!material){
    const assertion=await navigator.credentials.get({publicKey:{
      challenge:random(32),...preference,allowCredentials:[{id,type:'public-key'}],userVerification:'required',extensions
    }}) as PublicKeyCredential|null;
    if(!assertion||encode(new Uint8Array(assertion.rawId))!==encode(id))throw Error('Cancelled');
    material=assertion.getClientExtensionResults().prf?.results?.first;
  }
  if(!material||material.byteLength!==32)throw new Error('PRF unavailable');
  const base=await crypto.subtle.importKey('raw',material,'HKDF',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'HKDF',salt,info:label,hash:'SHA-256'},base,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  if(vault)return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv:decode(vault.iv),additionalData:label},key,decode(vault.cipher)));
  const secret=existing?new Uint8Array(existing):random(64);
  const iv=random(12);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv,additionalData:label},key,secret);
  if(localStorage.getItem(storageKey)!==stored)throw Error('Wallet changed');
  localStorage.setItem(storageKey,JSON.stringify({version:2,credential:encode(id),salt:encode(salt),iv:encode(iv),cipher:encode(new Uint8Array(cipher))} satisfies Vault));
  return secret;
}
