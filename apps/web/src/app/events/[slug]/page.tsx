'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  CalendarBlank,
  CalendarPlus,
  Check,
  Copy,
  LockSimple,
  MapPin,
  QrCode,
  ShieldCheck,
  UsersThree,
} from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { API_BASE, apiFetch, formatShannonsAsCkb } from '@/lib/api';

interface EventDetail {
  event: {
    id: string;
    slug: string;
    title: string;
    description: string;
    organisation_name: string;
    location_or_url: string;
    event_type: string;
    starts_at: string;
    ends_at: string;
    capacity: number;
    deposit_amount_shannons: string;
    mode: string;
    status: string;
    lock_window_hours: number;
    grace_minutes: number;
    cancel_cutoff_hours: number;
    forfeit_policy: string;
  };
  counts: {
    registered_count: number;
    waitlisted_count: number;
  };
}

export default function EventRsvpPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [telegramHandle, setTelegramHandle] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<EventDetail>(`/api/events/${slug}`)
      .then(setDetail)
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [slug]);

  async function handleRsvp(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ commitment: { id: string } }>(`/api/events/${slug}/rsvp`, {
        method: 'POST',
        body: JSON.stringify({
          name,
          ...(email.trim() ? { email: email.trim() } : {}),
          ...(telegramHandle.trim() ? { telegramHandle: telegramHandle.trim() } : {}),
        }),
      });
      // Full-document navigation ensures COOP/COEP headers apply on /commitments/[id] for WASM SharedArrayBuffer
      window.location.assign(`/commitments/${res.commitment.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  function handleCopyShareLink() {
    navigator.clipboard?.writeText(window.location.href).catch(() => undefined);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  if (!detail) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
        {error ? `Error: ${error}` : 'Loading event...'}
      </main>
    );
  }

  const { event, counts } = detail;
  const spotsLeft = Math.max(0, event.capacity - counts.registered_count);
  const isFull = spotsLeft === 0;
  const isCancelled = event.status === 'cancelled';

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
        <Link href="/" className="hover:underline">
          ← All events
        </Link>
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={handleCopyShareLink}
            className="inline-flex items-center gap-1 font-medium underline"
          >
            {copied ? <Check size={14} weight="duotone" /> : <Copy size={14} weight="duotone" />}
            {copied ? 'Link copied' : 'Share link'}
          </button>
          <button
            type="button"
            onClick={() => setShowQr((s) => !s)}
            className="inline-flex items-center gap-1 font-medium underline"
          >
            <QrCode size={14} weight="duotone" /> Event QR
          </button>
          <a
            href={`${API_BASE}/api/events/${event.slug}/calendar.ics`}
            className="inline-flex items-center gap-1 font-medium underline"
          >
            <CalendarPlus size={14} weight="duotone" /> Add .ics
          </a>
          <Link href={`/organiser/${slug}`} className="font-medium underline">
            Organiser console
          </Link>
        </div>
      </div>

      {showQr && (
        <div
          style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
          className="mb-6 flex flex-col items-center gap-2 rounded-2xl border p-5 text-center"
        >
          <div className="rounded-xl bg-white p-3">
            <QRCodeSVG
              value={typeof window !== 'undefined' ? window.location.href : `https://hasp.local/events/${event.slug}`}
              size={160}
            />
          </div>
          <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">
            Scan to open this public RSVP page on mobile
          </div>
        </div>
      )}

      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="rounded-3xl border p-6 shadow-sm sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-2">
          <span
            style={{ color: 'var(--hasp-locked)' }}
            className="text-xs font-semibold uppercase tracking-wide"
          >
            {event.organisation_name}
          </span>
          <span
            style={{
              backgroundColor: isFull ? 'var(--hasp-forfeited-soft)' : 'var(--hasp-released-soft)',
              color: isFull ? 'var(--hasp-forfeited)' : 'var(--hasp-released)',
            }}
            className="inline-flex shrink-0 whitespace-nowrap items-center gap-1.5 rounded-full px-3 py-1 font-mono text-xs font-semibold"
          >
            <UsersThree size={14} weight="duotone" />
            {isFull ? `Waitlist (${counts.waitlisted_count})` : `${spotsLeft} of ${event.capacity} left`}
          </span>
        </div>

        <h1 className="font-display mt-3 text-2xl font-bold sm:text-3xl">{event.title}</h1>
        {event.description && (
          <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-3 text-sm leading-relaxed">
            {event.description}
          </p>
        )}

        <div
          style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
          className="mt-5 grid gap-3 rounded-2xl border p-4 text-xs sm:grid-cols-2"
        >
          <div className="flex items-start gap-2">
            <CalendarBlank size={16} weight="duotone" className="mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold">When</div>
              <div style={{ color: 'var(--hasp-text-muted)' }}>
                {new Date(event.starts_at).toLocaleString()}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <MapPin size={16} weight="duotone" className="mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold">Where ({event.event_type.replace('_', ' ')})</div>
              <div style={{ color: 'var(--hasp-text-muted)' }}>{event.location_or_url || 'TBA'}</div>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <LockSimple size={16} weight="duotone" className="mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold">Refundable deposit</div>
              <div style={{ color: 'var(--hasp-text-muted)' }} className="font-mono">
                {event.mode === 'baseline_off'
                  ? 'None (reminder-only control)'
                  : `${formatShannonsAsCkb(event.deposit_amount_shannons)} hold`}
              </div>
            </div>
          </div>
          <div className="flex items-start gap-2">
            <ShieldCheck size={16} weight="duotone" className="mt-0.5 shrink-0" />
            <div>
              <div className="font-semibold">Policy</div>
              <div style={{ color: 'var(--hasp-text-muted)' }}>
                Free early cancel until {event.cancel_cutoff_hours}h before start · {event.grace_minutes}m check-in grace
              </div>
            </div>
          </div>
        </div>

        {isCancelled ? (
          <div className="mt-6 rounded-2xl border border-amber-300/60 bg-amber-50/60 p-4 text-sm text-amber-900">
            This event was cancelled by the organiser. Any active deposits have been released automatically.
          </div>
        ) : (
          <form onSubmit={handleRsvp} className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold">Your name</label>
              <input
                required
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="e.g. Dami O."
                style={{
                  backgroundColor: 'var(--hasp-bg)',
                  borderColor: 'var(--hasp-border)',
                  color: 'var(--hasp-text)',
                }}
                className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#9EB3F7]"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Email (for ticket & calendar)</label>
                <input
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@example.com"
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#9EB3F7]"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Telegram handle (optional)</label>
                <input
                  value={telegramHandle}
                  onChange={(e) => setTelegramHandle(e.target.value)}
                  placeholder="@handle"
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2 focus:ring-[#9EB3F7]"
                />
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
                {error}
              </div>
            )}

            <button
              type="submit"
              disabled={submitting || (!email.trim() && !telegramHandle.trim())}
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="w-full rounded-xl py-3 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              {submitting
                ? 'Reserving seat...'
                : isFull
                  ? 'Join Waitlist (No Wallet Required)'
                  : 'Reserve Free Spot Now'}
            </button>
          </form>
        )}
      </div>
    </main>
  );
}
