'use client';
import {useEffect,useRef,useState} from 'react';
import {Wallet,DownloadSimple,CheckCircle} from '@phosphor-icons/react';
import {apiFetch,formatAssetAmount} from '@/lib/api';
import {confirmationDeadline,type TicketData} from '@/lib/ticket';
import type {BrowserWallet} from '@/lib/hasp-wallet';

export function HaspWallet({data,refresh,disabled}:{data:TicketData;refresh:()=>Promise<void>;disabled:boolean}){
  const c=data.commitment;
  const [stored,setStored]=useState(false);
  const [step,setStep]=useState('');
  const [balance,setBalance]=useState<bigint>();
  const [error,setError]=useState('');
  const [loading,setLoading]=useState(false);
  const node=useRef<BrowserWallet | undefined>(undefined);
  const [sent,setSent]=useState(false);
  useEffect(()=>{
    if(!sent||!data.invoice||c.state!=='LOCK_PENDING')return;
    const hash=data.invoice.payment_hash;
    const timer=setTimeout(async()=>{
      if((await node.current?.status(hash).catch(()=>null))?.status==='Failed'){
        setSent(false);setError('The payment didn’t reach the host. Check your balance and try again.');
      }
    },12000);
    return ()=>clearTimeout(timer);
  },[sent,data.invoice?.payment_hash,c.state]);

  const mounted=useRef(true);
  const end=useRef<(() => void) | undefined>(undefined);
  const [unsupported,setUnsupported]=useState(false);
  useEffect(()=>{
    mounted.current=true;
    try{setStored(!!localStorage.getItem('hasp.testnet.wallet.v1'));setUnsupported(!crossOriginIsolated||!navigator.locks)}
    catch{setUnsupported(true)}
    return ()=>{mounted.current=false;end.current?.()};
  },[]);
  async function start(pass:string){
    if(loading)return;
    setLoading(true);setError('');setStep('Preparing your wallet');
    try{
      await navigator.locks.request('hasp-husd',{ifAvailable:true},async lock=>{
        if(!lock){setError('Your wallet is open in another tab. Close it first.');return}
        const {BrowserWallet}=await import('@/lib/hasp-wallet');
        const wallet=new BrowserWallet(c.id);
        if(!mounted.current)return;
        const stopped=new Promise<void>(resolve=>{end.current=resolve});
        try{
          const amount=await wallet.setup(pass,setStep,()=>mounted.current);
          node.current=wallet;setStored(true);setBalance(amount);setLoading(false);setStep('');
          await stopped;
        }finally{await wallet.fiber?.stop().catch(()=>{})}
      });
    }catch(err){
      setError(err instanceof DOMException&&err.name==='OperationError'?'That passphrase didn’t unlock your wallet.':'Setup paused. Try again here or use a Fiber wallet below.');
    }finally{setStored(!!localStorage.getItem('hasp.testnet.wallet.v1'));setLoading(false);setStep('')}
  }
  async function pay(){
    if(!node.current||loading||sent||disabled)return;
    setLoading(true);setStep('Checking the deposit');setError('');
    const path='/api/commitments/'+c.id;
    try{
      if(!data.invoice)await apiFetch(path+'/lock-invoice',{method:'POST',body:'{}'});
      const {commitment:ticket,invoice:i}=await apiFetch<TicketData>(path);
      if(!i||i.asset!=='HUSD'||i.amount_raw!==c.deposit_amount_shannons||i.fiber_status!=='Open'||
        !i.invoice_address.startsWith('fibt')||ticket.state!=='LOCK_PENDING'||
        Date.now()>=confirmationDeadline(ticket,i.final_expiry_at))throw Error('expired');
      setStep('Locking your deposit');
      const result=await node.current.pay(i.invoice_address,i.payment_hash);
      if(result.status==='Failed')throw Error('failed');
      setSent(true);
      try{localStorage.setItem('hasp.hold.'+c.id,'browser')}catch{/* The invoice remains authoritative. */}
    }catch{setError('We couldn’t confirm the hold. Check the ticket status before trying again.')}
    finally{await refresh();setLoading(false);setStep('')}
  }
  function backup(){
    const encrypted=localStorage.getItem('hasp.testnet.wallet.v1');
    if(!encrypted)return;
    const link=document.createElement('a');
    link.href='data:text/plain;charset=utf-8,'+encodeURIComponent(encrypted);
    link.download='Hasp-encrypted-keys.txt';link.click();
  }
  const finished=!['REGISTERED','INVITED_TO_LOCK','LOCK_PENDING'].includes(c.state);
  if(finished&&balance===undefined&&(!stored||localStorage.getItem('hasp.hold.'+c.id)!=='browser'))return null;
  if(unsupported)return <p className="pass-muted">Hasp wallet needs an isolated browser tab. <a href={'/commitments/'+c.id} className="underline">Reopen ticket</a> or use another wallet.</p>;
  return <section className="wallet-sheet pass-form">
    <div className="flex items-center gap-2"><Wallet size={24} weight="duotone"/><strong>Hasp wallet</strong>
      <span className="ml-auto font-mono text-xs">{finished||sent?'FIBER':balance!==undefined?formatAssetAmount(balance,'HUSD'):'TESTNET'}</span></div>
    {loading?<div role="status"><span className="wallet-pulse"/>{step}<p className="pass-muted">Stay on this tab. First setup can take a few minutes.</p></div>
    :balance===undefined?<form className="pass-form" onSubmit={ev=>{
      ev.preventDefault();const form=ev.currentTarget;const pass=String(new FormData(form).get('pass'));form.reset();void start(pass);
    }}>
      <p>{stored?'Unlock on this device to check your balance and reconnect.':'Create a wallet in this browser. Hasp sends 10 test HUSD and opens a payment channel. No deposit until you approve.'}</p>
      <label>Wallet passphrase<input required type="password" name="pass" minLength={12} autoComplete={stored?'current-password':'new-password'} placeholder="At least 12 characters"/></label>
      {!stored&&<p className="pass-muted">Save this passphrase. We can’t reset it. One test grant per account per day while funds last.</p>}
      <button disabled={disabled} className="pass-primary">{stored?'Unlock wallet':'Create & fund wallet'}</button>
    </form>:finished?<p role="status">Wallet connected. Leave this tab open until the deposit is released or collected.</p>
    :sent?<p role="status">Hold requested. Keep this tab open while we check.</p>
    :c.state==='REGISTERED'?<p><CheckCircle weight="duotone"/> Ready for the deposit window.</p>
    :<><button className="pass-primary" disabled={disabled||balance<BigInt(c.deposit_amount_shannons)} onClick={pay}>Lock {formatAssetAmount(c.deposit_amount_shannons,'HUSD')}</button>
    <p className="pass-muted">Routing fee up to 0.01 HUSD. Check in to release the deposit. If you miss the event, the host may collect it.</p></>}
    {error&&<p role="alert">{error}</p>}
    {stored&&<details><summary>Back up keys</summary><p className="pass-muted">The encrypted keys need your passphrase. They cannot restore an active channel. Keep this browser’s site data.</p>
      <button className="pass-link" onClick={backup}><DownloadSimple weight="duotone"/>Save encrypted keys</button></details>}
  </section>;
}
