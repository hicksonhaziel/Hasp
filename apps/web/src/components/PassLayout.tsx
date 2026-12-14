'use client';

import {artworkUrl} from '@/lib/artwork';

import { ArrowLeft, CalendarBlank, MapPin, X, ArrowUpRight, Check, ShareNetwork } from '@phosphor-icons/react';
import Link from 'next/link';
import { useRef, useState, type ComponentProps, type ReactNode } from 'react';
import { TicketArt } from './TicketArt';
import { API_BASE } from '@/lib/api';

export function dateLabel(iso: string) {
  return new Date(iso).toLocaleString(undefined,{month:'short',day:'numeric',hour:'numeric',minute:'2-digit'});
}

export function PassLayout({ children, title, slug, host, flyer, logo, start, end, location, mood, guest, caption, demo }:{
  flyer?:string|null;logo?:string|null;title:string; slug:string; start:string; end:string; host?:string; guest?:string;
  caption:string; location:string; mood:ComponentProps<typeof TicketArt>['mood']; children:ReactNode; demo?:boolean;
}) {
  const poster=useRef<HTMLDialogElement>(null);
  const [shared, setShared] = useState('');
  const date = new Date(start);
  const time = (value:string) => new Date(value).toLocaleTimeString(undefined,{hour:'numeric',minute:'2-digit'});
  async function share() {
    const url = locationUrl(slug);
    try {
      if (navigator.share) await navigator.share({ title, url });
      else { await navigator.clipboard.writeText(url); setShared('Link copied'); }
    } catch (e) {
      if ((e as Error).name !== 'AbortError') setShared('Copy link');
    }
  }
  return <main className="pass-page">
    <nav aria-label="Event actions" className="pass-nav">
      <Link href={guest ? '/events/'+slug : '/#events'}><ArrowLeft weight="duotone" />{guest ? 'Event details' : 'All events'}</Link>
      <button type="button" onClick={share}>{shared === 'Link copied' ? <Check weight="duotone" /> : <ShareNetwork weight="duotone" />}{shared || 'Share event'}</button>
    </nav>
    {shared === 'Copy link' && <input aria-label="Event link" readOnly value={locationUrl(slug)} onFocus={e => e.target.select()} />}
    <div className="pass-spread">
      <article className="pass-print" data-mood={mood}>
        <div className="pass-poster" data-flyer={!!artworkUrl(flyer)}>
          <div className="pass-meta"><span>{caption}</span><span>{demo ? 'Demo' : 'Testnet'}</span></div>
          {artworkUrl(flyer)?<><button type="button" className="flyer-open" onClick={()=>poster.current?.showModal()} aria-label="View full flyer">
            <img className="event-flyer" alt={title+' flyer'} src={artworkUrl(flyer)}/>
            <ArrowUpRight weight="duotone"/>
          </button>
          <dialog ref={poster} className="poster-view" aria-label={title+' flyer'} onClick={ev=>{if(ev.target===ev.currentTarget)poster.current?.close()}}>
            <button type="button" aria-label="Close flyer" onClick={()=>poster.current?.close()}><X weight="duotone" size={22}/></button>
            <img alt={title+' flyer'} src={artworkUrl(flyer)}/>
          </dialog></>:<TicketArt mood={mood}/>}
          <h1>{title}</h1>
          <p className="pass-when">{date.toLocaleDateString(undefined,{weekday:'short',month:'short',day:'numeric'})} · {time(start)}</p>
        </div>
        <div className="pass-perf" />
        <div className="pass-signature">
          <div className="host-row">
            {!guest&&artworkUrl(logo)&&<img src={artworkUrl(logo)} className="brand-logo" alt="Host logo"/>}
            <div className="min-w-0 flex-1"><span>{guest ? 'Reserved for' : 'Hosted by'}</span><strong>{guest || host}</strong></div>
          </div>
          <div className="pass-date">{date.toLocaleDateString('en',{month:'short'})} {date.getDate()}</div>
        </div>
      </article>
      <section className="pass-action">
        {children}
        <div className="pass-logistics">
          <a href={API_BASE+'/api/events/'+slug+'/calendar.ics'} title="Add to calendar">
            <CalendarBlank weight="duotone"/><div><strong>{date.toLocaleDateString(undefined,{weekday:'long',month:'long',day:'numeric'})}</strong>
            <p>{time(start)} – {date.toDateString() === new Date(end).toDateString() ? time(end) : dateLabel(end)} · local time</p></div>
            <ArrowUpRight className="ml-auto" weight="duotone"/></a>
          <div><MapPin weight="duotone"/><strong>{/^https?:\/\//.test(location) ? <a href={location} target="_blank" rel="noreferrer">Open meeting link <ArrowUpRight weight="duotone"/></a> : location || 'Venue to be announced'}</strong></div>
        </div>
      </section>
    </div>
  </main>;
}
function locationUrl(slug:string) { return new URL('/events/'+slug,window.location.origin).href; }
