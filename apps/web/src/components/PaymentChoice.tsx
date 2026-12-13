'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRight, Check, Copy, Wallet } from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { dateLabel } from './PassLayout';
import type { TicketData } from '@/lib/ticket';

export function PaymentChoice({data, amount, busy, act}:{
  data:TicketData; amount:string; busy:string;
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
  async function copy() {
    if (!payment) return;
    try { await navigator.clipboard.writeText(payment); setCopied(true); }
    catch { setManual(true); }
  }
  return <>
    {c.claim_expires_at && <p className="mb-3">A seat opened up! Confirm by {dateLabel(c.claim_expires_at)}.</p>}
    <p>Check in to release <strong>{amount}</strong>. {Date.now() < Date.parse(c.cancel_cutoff_at)
      ? 'You can also cancel by '+dateLabel(c.cancel_cutoff_at)+'.' : 'The early cancellation window has closed.'}</p>
    <p className="pass-muted mt-2">If you miss check-in, {missed}</p>
    <div className="pass-act">
      {c.demoPayment && !payment && <>
        <button className="pass-primary" disabled={!!busy} onClick={()=>act('sandbox-pay')}>
          {busy==='sandbox-pay'?'Confirming your seat…':'Use demo funds'}<ArrowRight weight="duotone"/>
        </button>
        <p className="pass-muted text-center">Hasp provides the test funds. You spend nothing.</p>
      </>}
      {payment ? <>
        <p>Scan with a Fiber wallet that supports {c.asset} on testnet, or copy the payment request.</p>
        <QRCodeSVG className="pass-qr" value={payment} size={228} marginSize={3} title="Wallet payment request"/>
        <button type="button" className="pass-primary" onClick={copy}>
          {copied?<Check weight="duotone"/>:<Copy weight="duotone"/>}{copied?'Copied':'Copy payment request'}
        </button>
        {manual && <textarea readOnly value={payment} aria-label="Payment request" onFocus={e=>e.target.select()}/>}
        <button className="pass-secondary" disabled={!!busy} onClick={()=>act('sync')}>{busy==='sync'?'Checking…':'Check payment status'}</button>
        <p className="pass-muted">Already sent it? This page updates automatically. Don’t pay again.</p>
        {c.demoPayment && <details><summary>Haven’t paid yet?</summary>
          <p>Use this only if you haven’t sent a payment from your wallet.</p>
          <button type="button" className="pass-link" disabled={!!busy} onClick={()=>act('sandbox-pay')}>Use Hasp’s test funds instead</button>
        </details>}
      </> : <button type="button" className={c.demoPayment?'pass-secondary':'pass-primary'} disabled={!!busy} onClick={()=>act('lock-invoice')}>
        <Wallet weight="duotone"/>{busy==='lock-invoice'?'Preparing payment…':`Use my Fiber wallet`}
      </button>}
      <p className="pass-muted">Fiber testnet · {c.asset==='HUSD'?'HUSD is a simulated stablecoin with no cash value.':'Use testnet funds only.'}</p>
      <Link className="pass-link" href="/trust" target="_blank" rel="noopener noreferrer">How deposits work</Link>
    </div>
  </>;
}
