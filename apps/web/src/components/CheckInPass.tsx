'use client';

import { useState } from 'react';
import { QRCodeSVG } from 'qrcode.react';
import { QrScanner } from './QrScanner';
import { dateLabel } from './PassLayout';
import type { TicketData } from '@/lib/ticket';

export function CheckInPass({data,amount,busy,act}:{
  data:TicketData; amount:string; busy:string;
  act:(action:string,body?:object)=>Promise<void>;
}) {
  const {commitment:c,personalCheckinToken} = data;
  const [code,setCode] = useState('');
  const [paste,setPaste] = useState('');
  const scanner = <div className="pass-scan">
    <QrScanner buttonLabel="Scan the venue code" onScan={venueToken=>{if(!busy)void act('checkin',{method:'venue_qr',venueToken});}}/>
    <details><summary>Enter venue code instead</summary>
      <form onSubmit={ev=>{ev.preventDefault();void act('checkin',{method:'venue_qr',venueToken:paste.trim()});}}>
        <label>Code from the venue screen<input value={paste} onChange={e=>setPaste(e.target.value)} required/></label>
        <button className="pass-secondary" disabled={!!busy}>Check in</button>
      </form>
    </details>
  </div>;
  const door = <>
    <QRCodeSVG title="Your personal check-in pass" value={personalCheckinToken} size={200} marginSize={3} className="pass-qr"/>
    <p className="pass-muted text-center">Show this pass to door staff. Keep it private.</p>
    <details><summary>Show my ticket code</summary>
      <p>Only share this with the person checking you in.</p>
      <input aria-label="Private ticket code" readOnly value={personalCheckinToken} onFocus={e=>e.target.select()}/>
    </details>
    {scanner}
  </>;
  return <>
    <p>{c.state==='LOCKED' ? amount+' locked. Check in to release it.' : c.deposit_waived ? 'Your deposit was waived for returning.' : 'No deposit needed.'}</p>
    <p className="pass-muted mt-2">Check in by {dateLabel(c.grace_ends_at)}.</p>
    {c.hasOnlineCode ? <>
      <form onSubmit={e=>{e.preventDefault();void act('checkin',{method:'online_code',onlineCode:code.trim().toUpperCase()});}}>
        <label>Code from your host<input required value={code} onChange={e=>setCode(e.target.value)}/></label>
        <button className="pass-primary" disabled={!!busy}>Check in</button>
      </form>
      <button type="button" className="pass-link" disabled={!!busy} onClick={()=>act('online-signal',{signal:'heartbeat'})}>Let the host know I’m here</button>
      <details><summary>Checking in at the door?</summary>{door}</details>
    </> : door}
    {busy==='checkin' && <p role="status">Checking you in…</p>}
  </>;
}
