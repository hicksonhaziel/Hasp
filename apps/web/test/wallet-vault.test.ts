import {it,expect,afterEach,vi} from 'vitest';
import {passkeyKeys,storageKey} from '../src/lib/wallet-vault';

afterEach(()=>vi.unstubAllGlobals());
function device(){
  const store=new Map<string,string>();
  vi.stubGlobal('localStorage',{getItem:(k:string)=>store.get(k)??null,setItem:(k:string,v:string)=>store.set(k,v)});
  const material=crypto.getRandomValues(new Uint8Array(32));
  const rawId=crypto.getRandomValues(new Uint8Array(24)).buffer;
  const create=vi.fn(async()=>({rawId,getClientExtensionResults:()=>({prf:{enabled:true}})}));
  const get=vi.fn(async()=>({rawId,getClientExtensionResults:()=>({prf:{results:{first:material}}})}));
  vi.stubGlobal('navigator',{credentials:{create,get}});
  return {store,material,get,create};
}

it('uses PRF and WebCrypto to preserve both signing keys and reject the wrong unlock key',async()=>{
  const {store,material,create,get}=device();
  const secret=await passkeyKeys();
  expect(secret).toHaveLength(64);
  expect(await passkeyKeys()).toEqual(secret);
  expect(create).toHaveBeenCalledOnce();
  expect(get).toHaveBeenCalledTimes(2);
  const saved=store.get(storageKey)!;
  expect(saved).not.toContain(btoa(String.fromCharCode(...secret)));
  material[0]=material[0]!^1;
  await expect(passkeyKeys()).rejects.toMatchObject({name:'OperationError'});
  expect(store.get(storageKey)).toBe(saved);
});

it('does not save an unprotected wallet if PRF is unavailable',async()=>{
  const {store,get}=device();
  get.mockResolvedValueOnce({rawId:new ArrayBuffer(1),getClientExtensionResults:()=>({})} as never);
  await expect(passkeyKeys()).rejects.toThrow();
  expect(store.size).toBe(0);
});

it('only moves a legacy wallet to a passkey with unlocked keys',async()=>{
  const {store}=device();
  store.set(storageKey,'old');
  await expect(passkeyKeys()).rejects.toThrow();
  const keys=crypto.getRandomValues(new Uint8Array(64));
  await passkeyKeys(keys);
  expect(await passkeyKeys()).toEqual(keys);
});
