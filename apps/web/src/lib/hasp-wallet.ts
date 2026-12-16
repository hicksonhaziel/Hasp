import {parseDocument} from 'yaml';
import {apiFetch} from './api';
import type {Fiber} from '@nervosnetwork/fiber-js';

export const storageKey='hasp.testnet.wallet.v1';
const hub='0261d0f6184df0cf060e3538578395994164b7301608e1616b5e5286145ad5dbaf';
const address='/dns4/oizcadow5kgxxsx75sjqc3onoy.srv.us/tcp/443/wss/p2p/QmecyCxKSMiMgwjTeqUcFLPSmtzWMcYTmsx8X8swWKFyK3';
const script={
  code_hash:'0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
  hash_type:'type',
  args:'0x28986647160d6398e3e7c064ae381f78b96178ff479c9510088dcca15bc8111300000000',
} as const;
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
async function keys(password:string){
  const saved=localStorage.getItem(storageKey);
  const bytes=saved?Uint8Array.from(atob(saved),c=>c.charCodeAt(0)):crypto.getRandomValues(new Uint8Array(28));
  const salt=bytes.slice(0,16),iv=bytes.slice(16,28);
  const raw=await crypto.subtle.importKey('raw',new TextEncoder().encode(password),'PBKDF2',false,['deriveKey']);
  const key=await crypto.subtle.deriveKey({name:'PBKDF2',salt,iterations:600000,hash:'SHA-256'},raw,
    {name:'AES-GCM',length:256},false,['encrypt','decrypt']);
  if(saved)return new Uint8Array(await crypto.subtle.decrypt({name:'AES-GCM',iv},key,bytes.slice(28)));
  const {randomSecretKey}=await import('@nervosnetwork/fiber-js');
  const secret=new Uint8Array([...randomSecretKey(),...randomSecretKey()]);
  const cipher=await crypto.subtle.encrypt({name:'AES-GCM',iv},key,secret);
  localStorage.setItem(storageKey,btoa(String.fromCharCode(...bytes,...new Uint8Array(cipher))));
  return secret;
}
export class BrowserWallet{
  fiber!:Fiber;
  version='0.11.0-rc2';
  constructor(private id:string){}
  post<T>(data:object){
    return apiFetch<T>('/api/commitments/'+this.id+'/wallet',{method:'POST',body:JSON.stringify(data)});
  }
  async rpc<T>(method:string,fn:()=>Promise<T>){
    const start=performance.now();
    let result:unknown, ok=false;
    try{const value=await fn();result=value;ok=true;return value}
    finally{
      const r=result as {channels?:{state:{state_name:string}}[],peers?:unknown[],status?:string}|undefined;
      void this.post({method,ok,durationMs:Math.round(performance.now()-start),nodeVersion:this.version,
        count:r?.channels?.length??r?.peers?.length,status:r?.status??(r?.channels?.some(c=>c.state.state_name==='ChannelReady')?'ChannelReady':undefined)}).catch(()=>{});
    }
  }
  async setup(password:string,step:(text:string)=>void,active:()=>boolean){
    step('Unlocking on this device');
    const secret=await keys(password);
    const {Fiber}=await import('@nervosnetwork/fiber-js');
    this.fiber=new Fiber();
    const config=parseDocument(this.fiber.getDefaultConfig('testnet','https://testnet.ckbapp.dev/'),{schema:'failsafe'});
    config.setIn(['fiber','listening_addr'],'/ip4/127.0.0.1/tcp/8228');
    config.setIn(['fiber','bootnode_addrs'],[]);
    config.setIn(['fiber','announce_listening_addr'],'false');
    config.setIn(['fiber','announced_addrs'],[]);
    config.setIn(['ckb','udt_whitelist'],[{name:'HUSD',script,auto_accept_amount:'100000000',
      cell_deps:[{type_id:{code_hash:'0x00000000000000000000000000000000000000000000000000545950455f4944',
        hash_type:'type',args:'0x44ec8b96663e06cc94c8c468a4d46d7d9af69eaf418f6390c9f11bb763dda0ae'}}]}]);
    step('Starting your wallet');
    await this.fiber.start(config.toString({lineWidth:0}),secret.slice(0,32),secret.slice(32),undefined,'error','/hasp-husd-v1');
    secret.fill(0);
    const info=await this.rpc('node_info',()=>this.fiber.nodeInfo());
    this.version=info.version;
    step('Finding Hasp on Fiber');
    const connected=async()=> (await this.rpc('list_peers',()=>this.fiber.listPeers())).peers.some(p=>p.pubkey===hub);
    if(!await connected()){
      await this.rpc('connect_peer',()=>this.fiber.connectPeer({address,save:false}));
      const until=Date.now()+20000;
      while(!await connected()){
        if(Date.now()>until)throw Error('offline');
        await sleep(1200);
      }
    }
    const channel=async()=> (await this.rpc('list_channels',()=>this.fiber.listChannels({pubkey:hub}))).channels.find(c=>
      c.funding_udt_type_script?.args===script.args&&c.funding_udt_type_script.code_hash===script.code_hash);
    if(!await channel()){
      if(!active())throw Error("closed");
      step('Funding · 10 HUSD + test CKB');
      const grant=()=>this.post<{status:string}>({peer:info.pubkey,args:info.default_funding_lock_script.args});
      const end=Date.now()+150000;
      let tx=await grant();
      while(tx.status!=='committed'){
        if(Date.now()>end||tx.status==='rejected')throw Error('funding');
        await sleep(6500);
        tx=await grant();
      }
      step('Opening your HUSD channel');
      await sleep(4000);
      if(!active())throw Error("closed");
      if(!await channel())await this.rpc('open_channel',()=>this.fiber.openChannel({
        pubkey:hub,public:true,funding_amount:'0x3b9aca00',funding_udt_type_script:script}));
    }
    step('Waiting for channel confirmation');
    const end=Date.now()+240000;
    while(active()&&Date.now()<end){
      const ch=await channel();
      if(ch?.state.state_name==='ChannelReady')return BigInt(ch.local_balance);
      await sleep(5500);
    }
    throw Error('confirmation');
  }
  status(hash:string){
    return this.rpc('get_payment',()=>this.fiber.getPayment({payment_hash:hash as `0x${string}`}));
  }
  async pay(invoice:string,hash:string){
    if(!/^0x[a-f0-9]{64}$/.test(hash))throw Error('hash');
    const previous=await this.status(hash).catch(()=>null);
    if(previous&&previous.status!=='Failed')return previous;
    const hint=await this.post<import('@nervosnetwork/fiber-js').HopHint>({route:true});
    if(hint.pubkey!==hub)throw Error('Unexpected peer');
    return this.rpc('send_payment',()=>this.fiber.sendPayment({invoice,hop_hints:[hint],max_fee_amount:'0xf4240'}));
  }
}
