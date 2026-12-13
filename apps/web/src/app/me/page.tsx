'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { ArrowRight, ArrowUpRight } from '@phosphor-icons/react';
import { apiFetch, formatDateRange } from '@/lib/api';
import { ticketStage, ticketHeadings, type Ticket, type TicketData } from '@/lib/ticket';
import {ProfileEditor} from '@/components/ProfileEditor';
import { TicketArt } from '@/components/TicketArt';

const settings = [
  ['email_enabled','emailEnabled','Email updates'],
  ['telegram_enabled','telegramEnabled','Telegram updates'],
  ['reminders_enabled','remindersEnabled','Event reminders'],
  ['digest_enabled','digestEnabled','Event summaries'],
  ['reliability_opted_out','reliabilityOptedOut','Exclude me from attendance scoring'],
] as const;
type Entry = Pick<Ticket, 'state'|'checkin_id'|'registration_status'|'event_status'|'event_mode'|
  'deposit_waived'|'experiment_arm'|'event_starts_at'|'event_title'|'attendee_name'> & {commitment_id:string};
type Account = {
  commitments:Entry[];
  preferences:Record<typeof settings[number][0],boolean>;
  reliability:{optedOut:boolean; showsCount:number; noshowsCount:number; band:string};
};
const finished = (row:Entry) => ['closed','collected','expired','returned','attended'].includes(ticketStage(row));

async function readDemoTickets() {
  const keys = Object.keys(localStorage).filter(key=>/^hasp-demo:[\da-f-]{36}$/i.test(key));
  const results = await Promise.allSettled(keys.map(async key=>{
    const id = key.slice('hasp-demo:'.length);
    const {commitment:c} = await apiFetch<TicketData>('/api/commitments/'+id);
    if (!c.localDemo || c.event_slug!==localStorage.getItem(key)) return;
    return {...c,commitment_id:id};
  }));
  const rows = results.flatMap(r=>r.status==='fulfilled' && r.value ? [r.value]:[]);
  return {rows,missing:results.some(r=>r.status==='rejected')};
}

export default function MyTickets() {
  const [account,setAccount] = useState<Account>();
  const [local,setLocal] = useState<Entry[]>([]);
  const [demo,setDemo] = useState(false);
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [error,setError] = useState('');
  useEffect(()=>{
    let active=true;
    async function load() {
      const session = await apiFetch<{authenticated:boolean;localDemo:boolean}>('/api/auth/session');
      if(!active) return;
      setDemo(session.localDemo);
      if(session.localDemo) {
        const {rows,missing} = await readDemoTickets();
        if(!active) return;
        setLocal(rows);
        if(missing) setError('Some demo tickets couldn’t be opened.');
      }
      if(session.authenticated) {
        const profile = await apiFetch<Account>('/api/attendees/dashboard');
        if(active) setAccount(profile);
      }
    }
    load().catch(()=>{if(active) setError('We couldn’t load all your tickets.')})
      .finally(()=>{if(active) setLoading(false)});
    return ()=>{active=false};
  },[]);
  async function change(key:typeof settings[number][0]){
    if(!account || busy) return;
    setBusy(true);setError('');
    try {
      const prefs = account.preferences;
      const body = Object.fromEntries(settings.map(([field,name])=>[name,field===key?!prefs[field]:prefs[field]]));
      setAccount(await apiFetch<Account>('/api/attendees/preferences',{method:'PUT',body:JSON.stringify(body)}));
    } catch {setError('We couldn’t save that preference. Try again.')}
    finally {setBusy(false)}
  }
  async function logout(){
    try {
      await apiFetch('/api/auth/logout',{method:'POST',body:'{}'});
      window.location.reload();
    } catch {setError('Sign out failed. Try again.')}
  }
  const rows=[...new Map([...(account?.commitments??[]),...local].map(row=>[row.commitment_id,row])).values()];
  const next=rows.filter(row=>!finished(row)).sort((a,b)=>Date.parse(a.event_starts_at)-Date.parse(b.event_starts_at));
  const past=rows.filter(finished).sort((a,b)=>Date.parse(b.event_starts_at)-Date.parse(a.event_starts_at));
  function group(label:string,items:Entry[]){
    if(!items.length) return null;
    return <section className="mt-9">
      <h2 className="font-display text-2xl mb-4">{label}</h2>
      {items.map(row=>{
        const id=row.commitment_id;
        const stage=ticketStage(row);
        const saved=local.some(item=>item.commitment_id===id);
        return <div key={id} className="mb-4">
          <Link href={'/commitments/'+id} className="pocket-ticket" data-stage={stage}>
            <div>
              <p className="font-mono text-xs">{formatDateRange(row.event_starts_at)}</p>
              <h3>{row.event_title}</h3>
              <p>{row.attendee_name} · {stage==='attended'?'Checked in':ticketHeadings[stage]}</p>
            </div>
            <span><ArrowUpRight weight="duotone" size={28}/></span>
          </Link>
          {saved && finished(row) && <button className="pass-link" onClick={()=>{
            try {
              localStorage.removeItem('hasp-demo:'+id);
              setLocal(list=>list.filter(t=>t.commitment_id!==id));
            } catch {setError('This browser couldn’t remove your ticket.')}
          }}>Forget demo on this device</button>}
        </div>
      })}
    </section>
  }
  const signedOut=!demo && !account;
  return <main className="ticket-book">
    <header className="flex items-center justify-between gap-3">
      <div><h1 className="pass-title">My tickets</h1>
        {demo && <p>Demo tickets stay in this browser.</p>}
      </div>
      <div className="w-1/3 max-w-44"><TicketArt mood={past.length&&!next.length?'celebrate':'invite'}/></div>
    </header>
    <ProfileEditor role="attendee"/>
    {error && <p role="alert" className="pass-error">{error} <button className="underline" onClick={()=>location.reload()}>Retry</button></p>}
    {loading ? <div className="pass-loading" role="status" aria-label="Finding tickets"/> : <>
      {group('Your plans',next)}
      {group('Receipts & past reservations',past)}
      {!rows.length && !error && <p className="mt-8">{signedOut?'Use the email you reserved with to see your tickets and receipts.':'Your first reservation will appear here.'}</p>}
      <Link className="pass-primary mt-5" href={signedOut?'/organiser/login?returnTo=me':'/#events'}>
        {signedOut?'Sign in to see tickets':'Browse events'} <ArrowRight weight="duotone"/>
      </Link>
      {account && <div className="pass-action">
        <details><summary>Notifications & privacy</summary>
          {!account.reliability.optedOut && <p className="pass-muted">Attendance · {account.reliability.band} · {account.reliability.showsCount} attended · {account.reliability.noshowsCount} missed</p>}
          {settings.map(([key,,label])=><label key={key} className="preference">{label}
            <input type="checkbox" checked={account.preferences[key]} disabled={busy} onChange={()=>change(key)}/>
          </label>)}
        </details>
        <button className="pass-link" onClick={logout}>Sign out</button>
      </div>}
    </>}
  </main>;
}
