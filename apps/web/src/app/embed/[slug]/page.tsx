'use client';

import {artworkUrl} from '@/lib/artwork';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { ArrowRight } from '@phosphor-icons/react';
import { apiFetch, formatAssetAmount, formatDateRange } from '@/lib/api';
import { TicketArt } from '@/components/TicketArt';
import { HaspWordmark } from '@/components/HaspWordmark';

interface EmbedEventDetail {
  event: {
    slug: string;
    cover_image_url:string|null;
    is_demo:boolean;
    mode:string;
    title: string;
    organisation_name: string;
    location_or_url: string;
    starts_at: string;
    ends_at: string;
    capacity: number|null;
    deposit_amount_shannons: string;
    asset: string;
    status: string;
  };
  counts: {
    registered_count: number;
    waitlisted_count: number;
  };
}

/**
 * Minimal standalone RSVP card meant for iframe embeds (`ORG-14`) — strictly zero website chrome or footer.
 */
export default function EmbedWidgetPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<EmbedEventDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<EmbedEventDetail>(`/api/events/${slug}`)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [slug]);

  if (!detail) {
    return (
      <main className="p-4 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
        {error ? error : 'Loading Hasp widget...'}
      </main>
    );
  }

  const { event, counts } = detail;
  const spotsLeft = event.capacity===null?Infinity:Math.max(0, event.capacity - counts.registered_count);
  const depositLabel = formatAssetAmount(event.deposit_amount_shannons, event.asset);

  const closed = event.status!=='published' || Date.parse(event.ends_at)<=Date.now();
  const free = event.mode==='baseline_off' || event.deposit_amount_shannons==='0';
  return <main className="mx-auto max-w-md p-4">
    <div className="flex items-center justify-between mb-4">
      <HaspWordmark/>
      <span className="pass-muted">{event.is_demo?'Demo · ':''}Fiber testnet</span>
    </div>
    <article className="pass-print">
      <div className="p-5">
        <div className="float-right w-24 ml-2">{artworkUrl(event.cover_image_url)?<img className="max-h-32 mx-auto" src={artworkUrl(event.cover_image_url)} alt="Event flyer"/>:<TicketArt mood={closed?'closed':'invite'}/>}</div>
        <p className="text-sm break-words">{event.organisation_name}</p>
        <h1 className="font-display text-3xl tracking-tight leading-tight break-words mt-2">{event.title}</h1>
        <p className="clear-both font-mono text-xs pt-4">{formatDateRange(event.starts_at,event.ends_at)}</p>
        <p className="text-sm mt-1 break-words">{/^https?:/.test(event.location_or_url)?'Online':event.location_or_url}</p>
      </div>
      <div className="pass-perf"/>
      <div className="pass-signature">
        <strong>{free?'No deposit':depositLabel+' deposit'}</strong>
        <span>{closed?'Closed':event.capacity===null?'Open registration':spotsLeft===0?'Waitlist open':spotsLeft+(spotsLeft===1?' seat left':' seats left')}</span>
      </div>
    </article>
    <a className="pass-primary mt-4" href={'/events/'+slug} target="_blank" rel="noopener noreferrer">
      {closed?'View event':spotsLeft?'Reserve a seat':'Join the waitlist'} <ArrowRight weight="duotone"/>
    </a>
  </main>;
}
