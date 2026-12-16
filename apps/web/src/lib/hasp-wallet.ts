import {parseDocument} from 'yaml';
import {apiFetch} from './api';
import type {Fiber} from '@nervosnetwork/fiber-js';


const hub='0261d0f6184df0cf060e3538578395994164b7301608e1616b5e5286145ad5dbaf';
const address='/dns4/' + process.env.NEXT_PUBLIC_FIBER_HOST + '/tcp/443/wss/p2p/QmecyCxKSMiMgwjTeqUcFLPSmtzWMcYTmsx8X8swWKFyK3';
const sleep=(ms:number)=>new Promise(resolve=>setTimeout(resolve,ms));
type Route=import('@nervosnetwork/fiber-js').HopHint & {asset:string;script:import('@nervosnetwork/fiber-js').Script|null};
export async function walletRoute(id:string,asset:string){
  const result=await apiFetch<Route>('/api/commitments/'+id+'/wallet',{method:'POST',body:JSON.stringify({route:true})});
  if(result.asset!==asset||result.pubkey!==hub||Boolean(result.script)!==(asset!=='CKB'))throw Error('Unexpected route');
  return result;
}
// Start the large Fiber download only after the attendee chooses this wallet.
// The passkey prompt must still run directly from the next user gesture.
export const loadWallet = () => import('@nervosnetwork/fiber-js');
export class BrowserWallet{
  fiber!:Fiber;
  version='0.11.0-rc2';
  constructor(private id:string,private asset:string){}
  post<T>(data:object){
    return apiFetch<T>('/api/commitments/'+this.id+'/wallet',{method:'POST',body:JSON.stringify(data)});
  }
  async rpc<T>(method:string,fn:()=>Promise<T>){
    const start=performance.now();
    let result:unknown, ok=false;
    try{const value=await fn();result=value;ok=true;return value}
    finally{
      const r=result as {channels?:{state:{state_name:string}}[],peers?:unknown[],status?:string}|undefined;
      void this.post({asset:this.asset,method,ok,durationMs:Math.round(performance.now()-start),nodeVersion:this.version,
        count:r?.channels?.length??r?.peers?.length,status:r?.status??(r?.channels?.some(c=>c.state.state_name==='ChannelReady')?'ChannelReady':undefined)}).catch(()=>{});
    }
  }
  async setup(secret:Uint8Array,route:Route,step:(text:string)=>void,active:()=>boolean){
    const script=route.script;
    step('Loading wallet software');
    const {Fiber}=await loadWallet().catch(()=>{throw Error('download')});
    if(!active())throw Error('closed');
    this.fiber=new Fiber();
    const config=parseDocument(this.fiber.getDefaultConfig('testnet','https://testnet.ckbapp.dev/'),{schema:'failsafe'});
    config.setIn(['fiber','listening_addr'],'/ip4/127.0.0.1/tcp/8228');
    config.setIn(['fiber','bootnode_addrs'],[]);
    config.setIn(['fiber','announce_listening_addr'],'false');
    config.setIn(['fiber','announced_addrs'],[]);
    // Keep all previously opened currencies available when resuming this node.
    const xudt='0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb';
    const dep='0x44ec8b96663e06cc94c8c468a4d46d7d9af69eaf418f6390c9f11bb763dda0ae';
    const tokens=[
      ['HUSD',xudt,'0x28986647160d6398e3e7c064ae381f78b96178ff479c9510088dcca15bc8111300000000',dep],
      ['SUSD',xudt,'0x6ff0537e5c2510e58ecf8c82766d42e8ff281c993a90189b85178ba6ee19cdc000000000',dep],
      ['RUSD','0x1142755a044bf2ee358cba9f2da187ce928c91cd4dc8692ded0337efa677d21a',
        '0x878fcc6f1f08d48e87bb1c3b3d5083f23f8a39c5d5c764f253b55b998526439b',
        '0x97d30b723c0b2c66e9cb8d4d0df4ab5d7222cbb00d4a9a2055ce2e5d7f0d8b0f'],
    ];
    if(script&&!tokens.some(([name,code,args])=>name===this.asset&&script.code_hash===code&&script.args===args&&script.hash_type==='type'))throw Error('Unexpected token');
    config.setIn(['ckb','udt_whitelist'],tokens.map(([name,code_hash,args,typeId])=>({
      name,script:{code_hash,hash_type:'type',args},auto_accept_amount:'100000000',
      cell_deps:[{type_id:{code_hash:'0x00000000000000000000000000000000000000000000000000545950455f4944',hash_type:'type',args:typeId}}]
    })));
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
      c.funding_udt_type_script?.args===script?.args&&c.funding_udt_type_script?.code_hash===script?.code_hash&&c.funding_udt_type_script?.hash_type===script?.hash_type);
    if(!await channel()){
      if(!active())throw Error("closed");
      step('Funding your '+this.asset+' wallet');
      const grant=()=>this.post<{status:string}>({peer:info.pubkey,args:info.default_funding_lock_script.args});
      const end=Date.now()+150000;
      let tx=await grant();
      while(tx.status!=='committed'){
        if(Date.now()>end||tx.status==='rejected')throw Error('funding');
        await sleep(6500);
        tx=await grant();
      }
      step('Opening your '+this.asset+' channel');
      await sleep(4000);
      if(!active())throw Error("closed");
      if(!await channel())await this.rpc('open_channel',()=>this.fiber.openChannel({
        pubkey:hub,public:true,funding_amount:script?'0x3b9aca00':'0x5d21dba00',...(script?{funding_udt_type_script:script}:{})}));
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
    const {pubkey,channel_outpoint,fee_rate,tlc_expiry_delta}=await walletRoute(this.id,this.asset);
    const hint={pubkey,channel_outpoint,fee_rate,tlc_expiry_delta};
    return this.rpc('send_payment',()=>this.fiber.sendPayment({invoice,hop_hints:[hint],max_fee_amount:this.asset==='CKB'?'0x989680':'0xf4240'}));
  }
}
