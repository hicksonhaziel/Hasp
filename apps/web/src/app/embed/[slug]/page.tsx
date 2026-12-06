'use client';

import { useEffect, useState } from 'react';
import { useParams } from 'next/navigation';
import { CalendarBlank, LockSimple, MapPin, ShieldCheck, UsersThree } from '@phosphor-icons/react';
import { apiFetch, formatAssetAmount, formatDateRange, saveAttendeeIdentifier } from '@/lib/api';
import { HaspMarkA } from '@/components/HaspMarkA';

interface EmbedEventDetail {
  event: {
    slug: string;
    title: string;
    organisation_name: string;
    location_or_url: string;
    starts_at: string;
    ends_at: string;
    capacity: number;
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
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<EmbedEventDetail>(`/api/events/${slug}`)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [slug]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      if (email.trim()) saveAttendeeIdentifier(email.trim());
      const res = await apiFetch<{ commitment: { id: string } }>(`/api/events/${slug}/rsvp`, {
        method: 'POST',
        body: JSON.stringify({
          name,
          ...(email.trim() ? { email: email.trim() } : {}),
        }),
      });
      const targetUrl = `${window.location.origin}/commitments/${res.commitment.id}`;
      if (window.top && window.top !== window) {
        window.top.location.href = targetUrl;
      } else {
        window.location.assign(targetUrl);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  if (!detail) {
    return (
      <main className="p-4 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
        {error ? error : 'Loading Hasp widget...'}
      </main>
    );
  }

  const { event, counts } = detail;
  const spotsLeft = Math.max(0, event.capacity - counts.registered_count);
  const depositLabel = formatAssetAmount(event.deposit_amount_shannons, event.asset);

  return (
    <main className="mx-auto max-w-md p-3">
      <div
        style={{
          backgroundColor: 'var(--hasp-surface)',
          borderColor: 'var(--hasp-border)',
        }}
        className="overflow-hidden rounded-3xl border shadow-sm"
      >
        <div className="h-1.5 w-full hasp-spectrum-bar" />
        <div className="p-5">
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <HaspMarkA framed state="locked" size={28} />
              <span className="font-mono text-[11px] font-semibold" style={{ color: 'var(--hasp-text-muted)' }}>
                {event.organisation_name}
              </span>
            </div>
            <span
              style={{
                backgroundColor: 'var(--hasp-locked-soft)',
                color: 'var(--hasp-locked)',
              }}
              className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold"
            >
              {depositLabel} hold
            </span>
          </div>

          <h1 className="mt-3 font-display text-xl leading-snug">{event.title}</h1>

          <div className="mt-3 space-y-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            <div className="flex items-center gap-1.5">
              <CalendarBlank size={14} weight="duotone" />
              <span>{formatDateRange(event.starts_at, event.ends_at)}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <MapPin size={14} weight="duotone" />
              <span>{event.location_or_url}</span>
            </div>
            <div className="flex items-center gap-1.5">
              <UsersThree size={14} weight="duotone" />
              <span>
                {counts.registered_count}/{event.capacity} reserved ({spotsLeft === 0 ? 'Waitlist open' : `${spotsLeft} seats left`})
              </span>
            </div>
          </div>

          {error && (
            <div
              style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
              className="mt-3 rounded-xl p-2.5 text-xs"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-4 space-y-2.5">
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Your name"
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            />
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Email (optional, for reminders)"
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="w-full rounded-xl border px-3 py-2 text-xs outline-none"
            />
            <button
              type="submit"
              disabled={submitting || event.status === 'cancelled'}
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              <LockSimple size={14} weight="duotone" />
              {submitting ? 'Reserving...' : spotsLeft === 0 ? 'Join Waitlist' : `Reserve (${depositLabel})`}
            </button>
          </form>

          <div
            style={{ color: 'var(--hasp-text-muted)' }}
            className="mt-4 flex items-center justify-center gap-1.5 text-[11px]"
          >
            <ShieldCheck size={13} weight="duotone" style={{ color: 'var(--hasp-released)' }} />
            <span>Channel-native hold · Returns with 0 fee when you check in</span>
          </div>
        </div>
      </div>
    </main>
  );
}
