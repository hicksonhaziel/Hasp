'use client';

import Link from 'next/link';
import {useParams} from 'next/navigation';
import {useEffect,useState} from 'react';
import {ArrowLeft,Printer} from '@phosphor-icons/react';
import {apiFetch,formatDateRange,formatAssetAmount} from '@/lib/api';
import {HaspWordmark} from '@/components/HaspWordmark';
import {guestStatus,type Guest} from '@/lib/guest';
import type {RoomCounts} from '@/components/RoomBoard';

type Summary=RoomCounts & {
  totalRegistered:number;showUpRatePct:number;releasedShannons:string;forfeitedShannons:string;
  lockedShannons:string;avgReleaseMs:number|null;
};
type Details={
  title:string;organisation_name:string;starts_at:string;ends_at:string;location_or_url:string;
  asset:string;mode:string;forfeit_policy:string;deposit_amount_shannons:string;is_demo:boolean;
};
export default function EventReport(){
  const {slug}=useParams<{slug:string}>();
  return <ReportScreen key={slug} slug={slug}/>;
}
function ReportScreen({slug}:{slug:string}){
  const path='/api/events/'+slug;
  const [data,setData]=useState<{info:Details;stats:Summary;guests:Guest[];at:string}>();
  const [failed,setFailed]=useState(false);
  const [names,setNames]=useState(false);
  useEffect(()=>{
    let live=true;
    Promise.all([
      apiFetch<{event:Details}>(path),
      apiFetch<{analytics:Summary}>(path+'/analytics'),
      apiFetch<{attendees:Guest[]}>(path+'/attendees'),
    ]).then(([event,stats,list])=>{
      if(live)setData({info:event.event,stats:stats.analytics,guests:list.attendees,at:new Date().toLocaleString()});
    }).catch(()=>{if(live)setFailed(true)});
    return ()=>{live=false};
  },[path]);
  if(!data)return <main className="pass-notice">{failed?<><p>Couldn’t load the report. Check your connection and host account.</p>
    <Link className="pass-link" href="/organiser">Back to events</Link></>:<p role="status">Preparing report…</p>}</main>;
  const {stats:a,info:e,guests}=data;
  const amount=(value:string)=>formatAssetAmount(value,e.asset);
  return <main className="host event-report">
    <nav className="no-print host-row host-space mb-8">
      <Link className="bare" href={'/organiser/'+slug}><ArrowLeft weight="duotone"/>Room</Link>
      <button className="ink" onClick={()=>window.print()}><Printer weight="duotone"/>Print or save PDF</button>
    </nav>
    <header className="host-row host-space"><HaspWordmark/><span className="serial">{e.is_demo?'Demo · ':''}Fiber testnet</span></header>
    <h1 className="my-5">{e.title}</h1>
    <p>{e.organisation_name} · {formatDateRange(e.starts_at,e.ends_at)}</p><p>{e.location_or_url}</p>
    <section className="report-banner">
      <h2>{a.checkedInReleasedCount} of {a.totalRegistered} checked in</h2>
      <p>Waitlist · {a.promoted} offered · {a.confirmedReplacements} confirmed · {a.recoveredAttendees} checked in · {a.earlyCancellations} early cancellations</p>
    </section>
    <p className="hint">Registrations include early cancellations. A deposit release alone doesn’t count as a check-in.</p>
    {e.mode!=='baseline_off'&&<section className="my-8">
      <h2>Deposits</h2>
      <dl className="host-facts">
        <div><dt>Per seat</dt><dd>{amount(e.deposit_amount_shannons)}</dd></div>
        <div><dt>Missed check-in policy</dt><dd>{({organiser:'Host',donation:'Community fund',kickback:'Attendees',split:'Split'})[e.forfeit_policy as 'organiser'|'donation'|'kickback'|'split']}</dd></div>
        <div><dt>Currently held</dt><dd>{amount(a.lockedShannons)}</dd></div>
        <div><dt>Released</dt><dd>{amount(a.releasedShannons)}</dd></div>
        <div><dt>Collected</dt><dd>{amount(a.forfeitedShannons)}</dd></div>
        {a.avgReleaseMs!==null&&<div><dt>Average time to confirm cancellation</dt><dd>{a.avgReleaseMs} ms</dd></div>}
      </dl>
    </section>}
    <div className="host-row host-space"><h2>Guest list</h2>
      <label className="tick no-print"><input type="checkbox" checked={names} onChange={ev=>setNames(ev.target.checked)}/>Include names</label></div>
    <dl className="host-facts">
      {guests.map((g,index)=><div key={g.commitment_id}><dt>{names?g.attendee_name:'Guest '+(index+1)}</dt><dd>{guestStatus(g,e.mode)}</dd></div>)}
    </dl>
    {guests.length===500&&<p>First 500 entries shown. Use the CSV export for the full list.</p>}
    <p className="hint mt-8">Snapshot · {data.at}</p>
  </main>;
}
