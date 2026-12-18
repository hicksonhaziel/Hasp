'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Copy, ShareNetwork, Wallet } from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { dateLabel } from './PassLayout';
import { canConfirmInvoice, confirmationDeadline, type TicketData } from '@/lib/ticket';

export function PaymentChoice({data, amount, busy, act, offline}:{
  data:TicketData; offline:boolean; amount:string; busy:string;
  act:(action:string,body?:object)=>Promise<void>;
}) {
  const {commitment:c,invoice} = data;
  const [copied,setCopied] = useState(false);
  const [manual,setManual] = useState(false);
  const missed = c.forfeit_policy==='donation'?'the deposit may go to the community fund.'
    : c.forfeit_policy==='kickback'?'the deposit may be shared with attendees.'
    : c.forfeit_policy==='split'?'the deposit may be split under the event policy.'
    : c.organisation_name+' may collect the deposit.';
  const payment = invoice?.invoice_address;
  const deadline=confirmationDeadline(c,invoice?.final_expiry_at);
  const [now,setNow]=useState(Date.now);
  const [share,setShare]=useState(false);
  const [shareFailed,setShareFailed]=useState(false);
  useEffect(()=>{
    setShare(!!payment&&typeof navigator.share==='function'&&(!navigator.canShare||navigator.canShare({text:payment})));
    const tick=()=>setNow(Date.now());
    const timer=setInterval(tick,1000);
    document.addEventListener('visibilitychange',tick);
    return ()=>{clearInterval(timer);document.removeEventListener('visibilitychange',tick)};
  },[payment]);
  const seconds=Math.ceil((deadline-now)/1000);
  const blocked=offline||!Number.isFinite(deadline)||seconds<=0||
    (invoice&&(!canConfirmInvoice(c,invoice.final_expiry_at,now)||!payment?.startsWith('fibt')||invoice.asset!==c.asset||invoice.amount_raw!==c.deposit_amount_shannons||invoice.fiber_status!=='Open'));
  if(blocked)return <div className="pass-act">
    <p>{seconds<=0?'The confirmation window has closed.':'Waiting for an up-to-date payment status.'} Don’t send a payment. If you already paid, keep your wallet receipt.</p>
    <button type="button" className="pass-secondary" disabled={!!busy} onClick={()=>act('sync')}>Check status</button>
  </div>;
  async function handoff(){
    if(!payment||Date.now()>=deadline)return;
    try{await navigator.share({text:payment});setShareFailed(false)}
    catch(error){if(!(error instanceof Error&&error.name==='AbortError'))setShareFailed(true)}
  }
  async function copy() {
    if (!payment||Date.now()>=deadline) return;
    try { await navigator.clipboard.writeText(payment); setCopied(true); }
    catch { setManual(true); }
  }
  return <>
    <div className="payment-window"><span>{c.claim_expires_at?'Seat offered until':'Confirm by'}</span>
      <time dateTime={new Date(deadline).toISOString()}>{seconds<=600?Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0'):dateLabel(new Date(deadline).toISOString())}</time>
    </div>
    <p>Check in to release <strong>{amount}</strong>. {Date.now() < Date.parse(c.cancel_cutoff_at)
      ? 'You can also cancel by '+dateLabel(c.cancel_cutoff_at)+'.' : 'The early cancellation window has closed.'}</p>
    <p className="pass-muted mt-2">If you miss check-in by {dateLabel(c.grace_ends_at)}, {missed}</p>
    {!c.demoPayment&&!payment&&<p className="pass-muted mt-2">Hasp receives the hold and applies the event policy. Your wallet keeps the signing keys.</p>}
    <div className="pass-act">
      {c.demoPayment && !payment && <>
        <button className="pass-primary" disabled={!!busy} onClick={()=>act('sandbox-pay')}>
          {busy==='sandbox-pay'?'Confirming your seat…':'Use demo funds'}<ArrowRight weight="duotone"/>
        </button>
        <p className="pass-muted text-center">Hasp provides the test funds. You spend nothing.</p>
      </>}
      {payment ? <>
        <p>Check that your Fiber wallet shows <strong>{amount}</strong> on testnet. Approve the hold once.</p>
        {share&&<button type="button" className="pass-primary" onClick={handoff}><ShareNetwork weight="duotone"/>Share request with a wallet</button>}
        {shareFailed&&<p role="status">Couldn’t open sharing. Copy the request instead.</p>}
        {share&&<p className="pass-muted">Choose a wallet that accepts Fiber invoices. Sharing alone won’t lock funds.</p>}
        <QRCodeSVG className="pass-qr" value={payment} size={228} marginSize={3} title="Wallet payment request"/>
        <button type="button" className={share?'pass-secondary':'pass-primary'} onClick={copy}>
          {copied?<Check weight="duotone"/>:<Copy weight="duotone"/>}{copied?'Copied':'Copy Fiber invoice'}
        </button>
        {manual && <textarea readOnly value={payment} aria-label="Payment request" onFocus={e=>e.target.select()}/>}
        <button className="pass-secondary" disabled={!!busy} onClick={()=>act('sync')}>{busy==='sync'?'Checking…':'Check payment status'}</button>
        <p className="pass-muted">Already sent it? This page updates automatically. Don’t pay again.</p>
        {c.demoPayment && <details><summary>Haven’t paid yet?</summary>
          <p>Use this only if you haven’t sent a payment from your wallet.</p>
          <button type="button" className="pass-link" disabled={!!busy} onClick={()=>act('sandbox-pay')}>Use Hasp’s test funds instead</button>
        </details>}
      </> : <button type="button" className={c.demoPayment?'pass-secondary':'pass-primary'} disabled={!!busy} onClick={()=>act('lock-invoice')}>
        <Wallet weight="duotone"/>{busy==='lock-invoice'?'Preparing payment…':`Pay by QR or copy invoice`}
      </button>}
      <p className="pass-muted">Fiber testnet · {c.asset==='HUSD'?'HUSD is a simulated stablecoin with no cash value.':'Use testnet funds only.'}</p>
      <Link className="pass-link" href="/trust" target="_blank" rel="noopener noreferrer">How deposits work</Link>
    </div>
  </>;
}
