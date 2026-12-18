'use client';

import { useCallback,useEffect,useRef,useState } from 'react';
import Link from 'next/link';
import {useParams} from 'next/navigation';
import {ArrowLeft,Copy} from '@phosphor-icons/react';
import {QRCodeSVG} from 'qrcode.react';
import {apiFetch} from '@/lib/api';
import {HaspWordmark} from '@/components/HaspWordmark';
import {TicketArt} from '@/components/TicketArt';

type Venue={token:string;expiresAtMs:number};
export default function DoorQrKioskPage(){
  const {slug}=useParams<{slug:string}>();
  return <VenueScreen key={slug} slug={slug}/>;
}
function VenueCode({token}:{token:string}){
  const [result,setResult]=useState<'copied'|'manual'>();
  async function copy(){
    try{await navigator.clipboard.writeText(token);setResult('copied')}
    catch{setResult('manual')}
  }
  return <>
    <button type="button" className="bare" onClick={copy}><Copy weight="duotone"/>Copy venue code</button>
    {result==='copied'&&<p role="status">Copied. Paste it into the guest ticket before the code changes.</p>}
    {result==='manual'&&<label>Copy this code manually
      <input readOnly className="w-full font-mono" value={token} onFocus={e=>e.target.select()}/>
    </label>}
  </>;
}

function VenueScreen({slug}:{slug:string}){
  const [title,setTitle]=useState('');
  const [qr,setQr]=useState<Venue>();
  const [demo,setDemo]=useState(false);
  const [failed,setFailed]=useState(false);
  const [now,setNow]=useState(Date.now);
  const [closed,setClosed]=useState(false);
  const running=useRef(false);
  const refresh=useCallback(async()=>{
    if(document.hidden || running.current || closed)return;
    running.current=true;
    try {
      const path='/api/events/'+slug;
      const {event,localDemo}=await apiFetch<{event:{title:string;status:string;ends_at:string;grace_minutes:number};localDemo:boolean}>(path);
      setTitle(event.title);setDemo(localDemo);
      const ended=event.status==='cancelled'||Date.now()>=Date.parse(event.ends_at)+event.grace_minutes*60000;
      setClosed(ended);
      if(ended){setQr(undefined);return}
      const next=await apiFetch<Venue>(path+'/venue-qr');
      setQr(next);setFailed(false);setNow(Date.now());
    }catch{setFailed(true);setQr(undefined)}
    finally{running.current=false}
  },[slug,closed]);
  useEffect(()=>{
    void refresh();
    if(closed)return;
    const tick=setInterval(()=>{if(!document.hidden)setNow(Date.now())},1000);
    const poll=setInterval(()=>void refresh(),10000);
    document.addEventListener('visibilitychange',refresh);
    return ()=>{clearInterval(tick);clearInterval(poll);document.removeEventListener('visibilitychange',refresh)};
  },[refresh,closed]);
  useEffect(()=>{
    if(!qr)return;
    const id=setTimeout(()=>void refresh(),Math.max(500,qr.expiresAtMs-Date.now()+50));
    return ()=>clearTimeout(id);
  },[qr,refresh]);
  const seconds=qr?Math.ceil((qr.expiresAtMs-now)/1000):0;
  return <main className="host venue">
    <nav className="host-row host-space"><HaspWordmark/><Link href={'/organiser/'+slug} className="bare"><ArrowLeft weight="duotone"/>Live room</Link></nav>
    <article className="venue-poster">
      <div className="venue-text">
        <p className="serial">{demo?'Demo · ':''}Guest check-in</p>
        <TicketArt mood={closed?'closed':'ready'}/>
        <h1>{title||'Guest check-in'}</h1>
        <p>{closed?'Check-in has ended.':'Open your Hasp ticket and scan this code. Keep your ticket open for your receipt.'}</p>
      </div>
      <div className="venue-scan">
        {closed?<h2>Check-in closed</h2>:qr&&seconds>0?<>
          <QRCodeSVG value={qr.token} title="Venue check-in code" size={380} marginSize={4}/>
          <p className="serial">New code in {seconds}s</p>
          <VenueCode key={qr.expiresAtMs} token={qr.token}/>
        </>:failed?<><p>Check your connection and host access.</p>
          <Link href={'/organiser/login?room='+encodeURIComponent(slug)} className="ink">Sign in</Link>
          <button className="line" onClick={refresh}>Retry</button>
        </>:<p role="status">Refreshing venue code…</p>}
      </div>
    </article>
  </main>
}
