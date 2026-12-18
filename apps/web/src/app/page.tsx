'use client';

import {artworkUrl} from '@/lib/artwork';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import './story.css';
import {PhoneStory} from '@/components/PhoneStory';
import {ArrowRight, Compass,Ticket,Scan,LockOpen,Plus} from '@phosphor-icons/react';
import {TicketArt} from '@/components/TicketArt';
import { apiFetch, formatAssetAmount, formatDateRange } from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView } from '@/components/MotionPrimitives';

interface EventRow {
  cover_image_url:string|null;
  id: string;
  slug: string;
  title: string;
  is_demo:boolean;
  inviteOnly?:boolean;
  mode:string;
  description: string;
  event_type: string;
  location_or_url: string;
  starts_at: string;
  ends_at: string;
  capacity: number|null;
  deposit_amount_shannons: string;
  asset: string;
  forfeit_policy: string;
  waiver_min_shows: number | null;
  experiment_enabled: boolean;
  credit_toward_bill: boolean;
  status: string;
  organisation_name: string;
  registered_count: string;
  waitlisted_count: string;
}

const TYPE_FILTERS = [
  { key: 'all', label: 'All events' },
  { key: 'meetup', label: 'Meetups' },
  { key: 'workshop', label: 'Workshops' },
  { key: 'online', label: 'Online' },
];

export default function HomePage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [failed,setFailed] = useState(false);

  useEffect(() => {
    apiFetch<{ events: EventRow[] }>('/api/events')
      .catch(() => {setFailed(true);return {events:[]}})
      .then((evRes) => {
        setEvents(evRes.events);
        setLoading(false);
      });
  }, []);

  const filteredEvents = useMemo(() => {
    const active = events.filter((e) => e.status !== 'cancelled' && Date.parse(e.ends_at)>Date.now());
    if (filter === 'all') return active;
    if (filter === 'meetup') {
      return active.filter((e) => ['meetup', 'in_person', 'appointment'].includes(e.event_type));
    }
    if (filter === 'workshop') {
      return active.filter((e) => ['workshop', 'cohort', 'series'].includes(e.event_type));
    }
    return active.filter((e) => e.event_type === filter);
  }, [events, filter]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Hero section */}
      <section className="grid items-center gap-5 pt-6 pb-4 sm:pt-16 sm:pb-12 lg:grid-cols-12 lg:gap-14 lg:pt-20 lg:pb-16">
        <FadeInView className="lg:col-span-7">
          <h1 className="font-display text-4xl leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.5rem]">
            Lock your spot.{' '}
            <span className="relative inline-block">
              <span style={{ color: 'var(--hasp-locked)' }}>Get it back</span>
              <motion.span
                aria-hidden="true"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.45, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  backgroundColor: 'var(--hasp-accent-periwinkle)',
                  transformOrigin: 'left',
                }}
                className="absolute inset-x-0 -bottom-1 h-1 rounded-full opacity-85"
              />
            </span>{' '}
            when you show up.
          </h1>

          <p
            style={{ color: 'var(--hasp-text-muted)' }}
            className="mt-6 max-w-xl text-pretty text-base leading-relaxed sm:text-lg"
          >
            Reserve a workshop seat with a refundable deposit.
            Check in to release it, or cancel early to pass your seat to someone waiting.
          </p>

          <div className="mt-6 flex flex-wrap items-center gap-2 sm:gap-3.5">
            <a
              href="#events"
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="inline-flex items-center gap-2 rounded-2xl px-3 sm:px-6 py-3.5 text-sm font-semibold shadow-sm transition-transform hover:-translate-y-0.5"
            >
              <Compass size={18} weight="duotone" />
              Find an event
            </a>

            <Link
              href="/organiser/new"
              style={{
                backgroundColor: 'var(--hasp-surface)',
                borderColor: 'var(--hasp-border)',
                color: 'var(--hasp-text)',
              }}
              className="inline-flex items-center gap-2 rounded-2xl border px-3 sm:px-6 py-3.5 text-sm font-semibold transition-transform hover:-translate-y-0.5"
            >
              Host an event <ArrowRight size={15} weight="duotone" />
            </Link>
          </div>

          <div className="mt-6 sm:mt-10 flex flex-wrap items-center gap-3">
            <div className="flex -space-x-2.5">
              <HaspAvatar role="organiser" size={38} alt="Community host" />
              <HaspAvatar role="attendee" size={38} alt="Verified attendee" />
              <HaspAvatar role="builder" size={38} alt="Fiber builder" />
            </div>
            <div className="text-xs leading-snug" style={{ color: 'var(--hasp-text-muted)' }}>
              <div className="font-semibold" style={{ color: 'var(--hasp-text)' }}>
                Built for community hosts &amp; attendees
              </div>
              <div>
                Fiber testnet · Check in with a QR code
              </div>
            </div>
          </div>
        </FadeInView>

        <FadeInView delay={0.12} className="lg:col-span-5 min-w-0">
          <PhoneStory/>
        </FadeInView>
      </section>

      {/* Public Events Directory */}
      <section id="events" className="mt-6 scroll-mt-24">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <h2 className="font-display text-4xl tracking-tight">What’s on</h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TYPE_FILTERS.map((t) => {
              const active = filter === t.key;
              return (
                <button
                  key={t.key} aria-pressed={active}
                  type="button"
                  onClick={() => setFilter(t.key)}
                  style={{
                    backgroundColor: active ? 'var(--hasp-primary)' : 'var(--hasp-surface)',
                    color: active ? 'var(--hasp-primary-text)' : 'var(--hasp-text-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors"
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        <div key={filter} className="host-enter mt-6 border-t border-[#c9d5ff]">
          {loading ? <div className="pass-loading" aria-label="Loading events" role="status"/> :
            failed ? <p role="alert" className="py-7">The event service is temporarily unavailable. <button className="underline" onClick={()=>location.reload()}>Try again</button> <Link href="/trust" className="pass-link">Try the deposit walkthrough</Link></p> :
            !filteredEvents.length ? <p className="py-7">No upcoming events here yet. {filter!=='all' && <button className="underline" onClick={()=>setFilter('all')}>Show all</button>}{filter==='all'&&<><Link href="/trust" className="pass-link">Try the deposit walkthrough</Link> · <Link href="/organiser/new" className="pass-link">Host a workshop</Link></>}</p> :
            [...filteredEvents].sort((a,b)=>Date.parse(a.starts_at)-Date.parse(b.starts_at)).map(ev=>{
              const remaining=ev.capacity===null?Infinity:Math.max(0,ev.capacity-Number(ev.registered_count));
              return <Link key={ev.id} href={'/events/'+ev.slug} className="listing">
                <div className="listing-art">{artworkUrl(ev.cover_image_url)?<img loading="lazy" src={artworkUrl(ev.cover_image_url)} alt=""/>:<TicketArt mood={remaining?'invite':'waiting'}/>}</div>
                <div>
                  <p className="font-mono text-xs">{formatDateRange(ev.starts_at)}{ev.inviteOnly?' · Private demo':ev.is_demo?' · Demo':''}</p>
                  <h3>{ev.title}</h3>
                  <p className="pass-muted">{ev.organisation_name} · {/^https?:/.test(ev.location_or_url)?'Online':ev.location_or_url}</p>
                </div>
                <div className="listing-seat">
                  <p>{ev.mode==='baseline_off'?'No deposit':formatAssetAmount(ev.deposit_amount_shannons,ev.asset)+' deposit'}</p>
                  <p className="pass-muted">{ev.inviteOnly?'View invitation':ev.capacity===null?'Open registration':remaining?remaining+(remaining===1?' seat left':' seats left'):'Join waitlist'}</p>
                </div>
                <ArrowRight size={25} weight="duotone"/>
              </Link>
            })}
        </div>
      </section>
      <section className="seat-guide" aria-labelledby="seat-title">
        <h2 id="seat-title">From booking to check-in</h2>
        <ol>
          <li><Ticket weight="duotone"/><h3>Save a seat</h3><p>Pick a workshop and check its cancellation deadline. If a deposit is required, confirm it to get your ticket.</p></li>
          <li><Scan weight="duotone"/><h3>Show your ticket</h3><p>Open My Tickets at the door. Show your QR to the host or scan the venue code yourself.</p></li>
          <li><LockOpen weight="duotone"/><h3>Get it back</h3><p>Check-in releases the hold. Your ticket becomes a receipt. Check your paying wallet for the updated balance.</p></li>
        </ol>
      </section>
      <section className="seat-faq">
        <div><h2>Common questions</h2><Link href="/trust">How deposits work <ArrowRight weight="duotone"/></Link></div>
        <div>{[
          ['Is the deposit a ticket fee?', 'No. Fiber holds the amount until you check in or cancel on time. If you miss check-in and the grace period ends, the host may collect it under the event policy.'],
          ['Do I need a wallet?', 'Events without deposits don’t require a wallet. For a deposit, set up Hasp wallet with a passkey or pay the invoice with a compatible Fiber testnet wallet. Test funds and routes are limited.'],
          ['What if I can’t make it?', 'Open My Tickets, select your reservation and cancel before the deadline. Your deposit is released and the next person on the waitlist can take the seat.'],
          ['When do I pay on the waitlist?', 'Joining the waitlist costs nothing. If a seat opens up, confirm it before the deadline on your ticket. Otherwise the invitation passes to the next guest.'],
          ['What happens if my camera won’t work?', 'Show your ticket QR to the host or enter the venue code on your ticket. Wait for the check-in receipt before leaving.'],
          ['How do I host a workshop?', 'Choose Host an event and sign in with a verified account. Hosts choose the capacity, deposit and cancellation window. Leave the seat limit blank for an open event.'],
        ].map(([q,a])=><details key={q}><summary>{q}<Plus weight="duotone"/></summary><p>{a}</p></details>)}</div>
      </section>
    </main>
  );
}
