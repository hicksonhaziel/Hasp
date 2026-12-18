'use client';
import {useEffect,useRef,useState} from 'react';
import {Wallet,DownloadSimple,CheckCircle} from '@phosphor-icons/react';
import {apiFetch,formatAssetAmount} from '@/lib/api';
import {canConfirmInvoice,type TicketData} from '@/lib/ticket';
import {BrowserWallet,loadWallet,walletRoute} from '@/lib/hasp-wallet';
import {legacyKeys,passkeyKeys,storageKey} from '@/lib/wallet-vault';

export function HaspWallet({data,refresh,disabled}:{data:TicketData;refresh:()=>Promise<void>;disabled:boolean}){
  const c=data.commitment;
  const [stored,setStored]=useState(false);
  const [legacy,setLegacy]=useState(false);
  const [upgrade,setUpgrade]=useState(false);
  const [route,setRoute]=useState<Awaited<ReturnType<typeof walletRoute>>>();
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
    try{
      const saved=localStorage.getItem(storageKey);
      setStored(!!saved);setLegacy(!!saved&&!saved.startsWith('{'));
      setUnsupported(!crossOriginIsolated||!navigator.locks||(!saved&&!window.PublicKeyCredential));
    }
    catch{setUnsupported(true)}
    return ()=>{mounted.current=false;end.current?.()};
  },[]);
  async function choose(){
    setError('');setLoading(true);setStep('Checking '+c.asset+' availability');
    void loadWallet().catch(()=>{});
    try{setRoute(await walletRoute(c.id,c.asset))}
    catch{setError('Hasp couldn’t find a '+c.asset+' route. Try again later or check with the host.')}
    finally{setLoading(false);setStep('')}
  }
  async function start(pass?:string){
    if(!route)return;
    if(loading)return;
    setLoading(true);setError('');setStep('Preparing your wallet');
    try{
      await navigator.locks.request('hasp-husd',{ifAvailable:true},async lock=>{
        if(!lock){setError('Your wallet is open in another tab. Close it first.');return}
        const wallet=new BrowserWallet(c.id,c.asset);
        if(!mounted.current)return;
        const stopped=new Promise<void>(resolve=>{end.current=resolve});
        try{
          setStep('Unlocking on this device');
          const secret=legacy?await legacyKeys(pass??'',localStorage.getItem(storageKey)??''):await passkeyKeys();
          let amount:bigint;
          try{
            if(legacy&&upgrade){(await passkeyKeys(secret)).fill(0);setLegacy(false)}
            if(!mounted.current)return;
            setStored(true);
            amount=await wallet.setup(secret,route,setStep,()=>mounted.current);
          }finally{secret.fill(0)}
          node.current=wallet;setStored(true);setBalance(amount);setLoading(false);setStep('');
          await stopped;
        }finally{await wallet.fiber?.stop().catch(()=>{})}
      });
    }catch(err){
      setError(err instanceof Error&&err.message==='download'?'Wallet download interrupted. Check your connection and unlock again.':
        err instanceof Error&&err.message==='offline'?'Couldn’t connect to Hasp. Check your connection and try again.':
        err instanceof Error&&err.message==='confirmation'?'Your channel is still opening. Unlock again to check its progress.':
        err instanceof Error&&err.message==='PRF unavailable'?'This passkey provider doesn’t support wallet encryption (PRF). Choose another compatible provider or use a funded Fiber wallet.':
        err instanceof DOMException&&err.name==='NotAllowedError'?(stored
          ? 'Use your original passkey and browser profile. Keep your site data.'
          : 'Passkey cancelled or unavailable. Try this device or a compatible password manager.'):
        err instanceof DOMException&&err.name==='OperationError'?'That didn’t unlock your saved wallet.':
        'Wallet setup paused. Try again here or use another Fiber wallet.');
    }finally{setLoading(false);setStep('')}
  }
  async function pay(){
    if(!node.current||loading||sent||disabled)return;
    setLoading(true);setStep('Checking the deposit');setError('');
    const path='/api/commitments/'+c.id;
    try{
      if(!data.invoice)await apiFetch(path+'/lock-invoice',{method:'POST',body:'{}'});
      const {commitment:ticket,invoice:i}=await apiFetch<TicketData>(path);
      if(!i||i.asset!==c.asset||i.amount_raw!==c.deposit_amount_shannons||i.fiber_status!=='Open'||
        !i.invoice_address.startsWith('fibt')||ticket.state!=='LOCK_PENDING'||
        !canConfirmInvoice(ticket,i.final_expiry_at))throw Error('expired');
      setStep('Locking your deposit');
      const result=await node.current.pay(i.invoice_address,i.payment_hash);
      if(result.status==='Failed')throw Error('failed');
      setSent(true);
      try{localStorage.setItem('hasp.hold.'+c.id,'browser')}catch{/* The invoice remains authoritative. */}
    }catch{setError('We couldn’t confirm the hold. Check the ticket status before trying again.')}
    finally{await refresh();setLoading(false);setStep('')}
  }
  function backup(){
    const encrypted=localStorage.getItem(storageKey);
    if(!encrypted)return;
    const link=document.createElement('a');
    link.href='data:text/plain;charset=utf-8,'+encodeURIComponent(encrypted);
    link.download='Hasp-encrypted-keys.txt';link.click();
  }
  const finished=!['REGISTERED','INVITED_TO_LOCK','LOCK_PENDING'].includes(c.state);
  if(finished&&balance===undefined&&(!stored||localStorage.getItem('hasp.hold.'+c.id)!=='browser'))return null;
  if(unsupported)return finished?null:<p className="pass-muted">Hasp wallet needs a compatible browser. <a href={'/commitments/'+c.id} className="underline">Reopen ticket</a> or use your own wallet.</p>;
  if(!route)return <div className="wallet-sheet pass-form">
    <button type="button" className="pass-primary" disabled={disabled||loading} onClick={choose}>
      <Wallet weight="duotone" size={22}/>{loading?step:finished?'Reconnect Hasp wallet':'Use Hasp wallet'}
    </button>
    {!finished&&<p className="pass-muted">Optional · {stored?'Use your saved wallet.':'Set up with a passkey.'} Already have a Fiber wallet? Use the QR or invoice below.</p>}
    {error&&<p role="alert">{error}</p>}
  </div>;
  return <section className="wallet-sheet pass-form">
    <div className="flex items-center gap-2"><Wallet size={24} weight="duotone"/><strong>Hasp wallet</strong>
      <span className="ml-auto font-mono text-xs">{finished||sent?'FIBER':balance!==undefined?formatAssetAmount(balance,c.asset):'TESTNET'}</span></div>
    {loading?<div role="status"><span className="wallet-pulse"/>{step}<p className="pass-muted">{step==='Loading wallet software'?'The first download can take a while. Keep this tab open.':'Keep this tab open while we connect.'}</p></div>
    :balance===undefined?<div className="pass-form">
      <p>{stored?'Unlock your saved wallet to connect to '+c.asset+'.':'Choose this device or a compatible password manager. Your wallet keys stay in this browser.'}</p>
      {!stored&&<details><summary>Asked to use a phone?</summary>
        <p>Go back in the passkey prompt and look for this device or Google Password Manager. On Chrome, use a regular signed-in profile. If only a phone is offered, you can still use a funded Fiber wallet.</p>
      </details>}
      {!finished&&<p className="pass-muted">First setup opens a testnet channel for {c.asset}. One grant per day while funds last. Nothing is locked until you approve.</p>}
      {legacy?<form className="pass-form" onSubmit={ev=>{
        ev.preventDefault();const form=ev.currentTarget;const pass=String(new FormData(form).get('pass'));form.reset();void start(pass);
      }}>
        <label>Existing wallet passphrase<input required type="password" name="pass" autoComplete="current-password"/></label>
        <label><input type="checkbox" checked={upgrade} onChange={ev=>setUpgrade(ev.target.checked)}/> Switch this wallet to a passkey</label>
        <button disabled={disabled} className="pass-primary">Unlock wallet</button>
      </form>:<button type="button" className="pass-primary" disabled={disabled} onClick={()=>start()}>{stored?'Unlock with passkey':'Create with passkey'}</button>}
      <button type="button" className="pass-link" onClick={()=>{setError('');setRoute(undefined)}}>Back</button>
    </div>
:finished?<p role="status">Wallet connected. Leave this tab open until the deposit is released or collected.</p>
    :sent?<p role="status">Hold requested. Keep this tab open while we check.</p>
    :c.state==='REGISTERED'?<p><CheckCircle weight="duotone"/> Ready for the deposit window.</p>
    :<><button className="pass-primary" disabled={disabled||balance<BigInt(c.deposit_amount_shannons)} onClick={pay}>Lock {formatAssetAmount(c.deposit_amount_shannons,c.asset)}</button>
    <p className="pass-muted">Routing fee up to {c.asset==='CKB'?'0.1':'0.01'} {c.asset}. Check in to release the deposit. If you miss the event, the host may collect it.</p></>}
    {error&&<p role="alert">{error}</p>}
    {stored&&<details><summary>Back up keys</summary><p className="pass-muted">The encrypted keys need your {legacy?'passphrase':'passkey'}. They cannot restore an active channel. Keep this browser’s site data.</p>
      <button className="pass-link" onClick={backup}><DownloadSimple weight="duotone"/>Save encrypted keys</button></details>}
  </section>;
}
