'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  CalendarBlank,
  CalendarPlus,
  Check,
  CheckCircle,
  Code,
  Copy,
  Flask,
  LockSimple,
  MapPin,
  PaperPlaneTilt,
  QrCode,
  ShieldCheck,
  UsersThree,
} from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  API_BASE,
  apiFetch,
  formatAssetAmount,
  formatDateRange,
  getSavedAttendeeIdentifier,
  saveAttendeeIdentifier,
} from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';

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
    asset: string;
    mode: string;
    status: string;
    lock_window_hours: number;
    grace_minutes: number;
    cancel_cutoff_hours: number;
    forfeit_policy: string;
    forfeit_split_json?: { organiserPct?: number; kickbackPct?: number; donationPct?: number };
    donation_destination?: string;
    waiver_min_shows?: number | null;
    experiment_enabled?: boolean;
    credit_toward_bill?: boolean;
  };
  counts: {
    registered_count: number;
    waitlisted_count: number;
  };
}

export default function EventRsvpPage() {
  const { slug } = useParams<{ slug: string }>();
  const [detail, setDetail] = useState<EventDetail | null>(null);
  const [tgStatus, setTgStatus] = useState<{ configured: boolean; username: string | null } | null>(null);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [telegramHandle, setTelegramHandle] = useState('');
  const [code, setCode] = useState('');
  const [sent, setSent] = useState(false);
  const [verified, setVerified] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [copied, setCopied] = useState(false);
  const [copiedEmbed, setCopiedEmbed] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const saved = getSavedAttendeeIdentifier();
    if (saved.includes('@') && !saved.startsWith('@')) {
      setEmail(saved);
    } else if (saved.startsWith('@')) {
      setTelegramHandle(saved);
    }
    apiFetch<{ user?: {email: string} }>('/api/auth/session').then(({user}) => {
      if (user) { setEmail(user.email); setVerified(user.email); }
    }).catch(() => undefined);
    Promise.all([
      apiFetch<EventDetail>(`/api/events/${slug}`),
      apiFetch<{ configured: boolean; username: string | null }>('/api/telegram/status').catch(() => null),
    ])
      .then(([evData, tg]) => {
        setDetail(evData);
        setTgStatus(tg);
      })
      .catch((err) => setError(err instanceof Error ? err.message : String(err)));
  }, [slug]);

  async function handleRsvp(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const cleanedEmail = email.trim();
      if (verified !== cleanedEmail) {
        await apiFetch(sent ? '/api/auth/code/verify' : '/api/auth/code', {
          method: 'POST', body: JSON.stringify({ email: cleanedEmail, code }),
        });
        if (!sent) return setSent(true);
        setVerified(cleanedEmail);
        setSent(false);
      }
      const cleanedTg = telegramHandle.trim();
      if (cleanedEmail) saveAttendeeIdentifier(cleanedEmail);
      else if (cleanedTg) saveAttendeeIdentifier(cleanedTg.startsWith('@') ? cleanedTg : `@${cleanedTg}`);

      const res = await apiFetch<{ commitment: { id: string } }>(`/api/events/${slug}/rsvp`, {
        method: 'POST',
        body: JSON.stringify({
          name,
          ...(cleanedEmail ? { email: cleanedEmail } : {}),
          ...(cleanedTg ? { telegramHandle: cleanedTg } : {}),
        }),
      });
      // Full-document navigation preserves COOP/COEP headers required on /commitments/[id] for WASM SharedArrayBuffer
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

  function handleCopyEmbedSnippet() {
    const origin = typeof window !== 'undefined' ? window.location.origin : '';
    const code = `<iframe src="${origin}/embed/${slug}" width="100%" height="520" style="border:0;border-radius:20px;"></iframe>`;
    navigator.clipboard?.writeText(code).catch(() => undefined);
    setCopiedEmbed(true);
    setTimeout(() => setCopiedEmbed(false), 1800);
  }

  if (!detail) {
    return (
      <main className="mx-auto max-w-3xl px-4 py-12 text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
        {error ? `Error: ${error}` : 'Loading event details...'}
      </main>
    );
  }

  const { event, counts } = detail;
  const spotsLeft = Math.max(0, event.capacity - counts.registered_count);
  const isFull = spotsLeft === 0;
  const isCancelled = event.status === 'cancelled';
  const depositLabel = formatAssetAmount(event.deposit_amount_shannons, event.asset);

  const policySummary =
    event.forfeit_policy === 'kickback'
      ? 'No-show forfeits split automatically across attendees who show up.'
      : event.forfeit_policy === 'donation'
        ? `No-show forfeits route automatically to ${event.donation_destination || 'the community prize/donation pool'}.`
        : event.forfeit_policy === 'split'
          ? `Split settlement: ${event.forfeit_split_json?.organiserPct ?? 50}% host · ${event.forfeit_split_json?.kickbackPct ?? 30}% attendee kickback · ${event.forfeit_split_json?.donationPct ?? 20}% pool.`
          : 'Settled only if you neither check in nor cancel before cutoff.';

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-xs">
        <Link
          href="/"
          style={{ color: 'var(--hasp-text-muted)' }}
          className="inline-flex items-center gap-1.5 font-medium hover:underline"
        >
          <ArrowLeft size={14} weight="duotone" /> All upcoming events
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={handleCopyShareLink}
            style={{
              borderColor: 'var(--hasp-border)',
              backgroundColor: 'var(--hasp-surface)',
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
          >
            {copied ? <Check size={14} weight="duotone" /> : <Copy size={14} weight="duotone" />}
            {copied ? 'Link copied' : 'Share'}
          </button>

          <button
            type="button"
            onClick={() => setShowQr((s) => !s)}
            style={{
              borderColor: 'var(--hasp-border)',
              backgroundColor: 'var(--hasp-surface)',
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
          >
            <QrCode size={14} weight="duotone" />
            {showQr ? 'Hide QR' : 'Invite QR'}
          </button>

          <a
            href={`${API_BASE}/api/events/${slug}/calendar.ics`}
            style={{
              borderColor: 'var(--hasp-border)',
              backgroundColor: 'var(--hasp-surface)',
            }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
          >
            <CalendarPlus size={14} weight="duotone" /> Add .ics
          </a>
        </div>
      </div>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Left Details Column */}
        <FadeInView className="space-y-6 lg:col-span-7">
          <MotionSurface className="overflow-hidden">
            <div className="relative h-48 sm:h-56">
              <img
                src="/brand/event-cover-fiber.jpg"
                alt={event.title}
                className="h-full w-full object-cover"
              />
              <div className="absolute inset-0 bg-gradient-to-t from-[#11131A]/90 via-[#11131A]/35 to-transparent" />
              <div className="absolute inset-x-6 bottom-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="rounded-full bg-white/95 px-2.5 py-0.5 font-mono text-[11px] font-semibold uppercase text-[#171A21]">
                    {event.event_type.replaceAll('_', ' ')}
                  </span>
                  <span className="rounded-full bg-[#11131A]/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#D4EAFF] backdrop-blur">
                    {event.asset} · {event.mode === 'lock_at_rsvp' ? 'Confirm now' : 'Reserve first'}
                  </span>
                  {isCancelled && (
                    <span className="rounded-full bg-red-600 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-white">
                      CANCELLED
                    </span>
                  )}
                </div>
                <h1 className="mt-2.5 font-display text-2xl text-white sm:text-3xl">{event.title}</h1>
              </div>
            </div>

            <div className="p-6">
              <div className="flex flex-wrap items-center justify-between gap-4 pb-5 border-b" style={{ borderColor: 'var(--hasp-border)' }}>
                <div className="flex items-center gap-3">
                  <HaspAvatar role="organiser" size={42} alt={event.organisation_name} />
                  <div>
                    <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                      Hosted by
                    </div>
                    <div className="font-semibold">{event.organisation_name}</div>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                    Refundable commitment
                  </div>
                  <div className="font-mono text-lg font-bold" style={{ color: 'var(--hasp-locked)' }}>
                    {depositLabel}
                  </div>
                </div>
              </div>

              <p className="mt-5 text-sm leading-relaxed sm:text-base" style={{ color: 'var(--hasp-text-muted)' }}>
                {event.description}
              </p>

              <div className="mt-6 grid gap-3 sm:grid-cols-3 text-xs">
                <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <CalendarBlank size={15} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                    When
                  </div>
                  <div className="mt-1" style={{ color: 'var(--hasp-text-muted)' }}>
                    {formatDateRange(event.starts_at, event.ends_at)}
                  </div>
                </div>

                <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <MapPin size={15} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                    Where
                  </div>
                  <div className="mt-1 break-words" style={{ color: 'var(--hasp-text-muted)' }}>
                    {event.location_or_url || 'Venue to be announced'}
                  </div>
                </div>

                <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-3.5">
                  <div className="flex items-center gap-1.5 font-semibold">
                    <UsersThree size={15} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                    Capacity
                  </div>
                  <div className="mt-1 font-mono font-semibold" style={{ color: 'var(--hasp-released)' }}>
                    {counts.registered_count}/{event.capacity} · {isFull ? `${counts.waitlisted_count} waitlisted` : `${spotsLeft} open`}
                  </div>
                </div>
              </div>
            </div>
          </MotionSurface>

          {/* Deposit Rules & Protocol Clarity Card */}
          <MotionSurface className="p-6">
            <div className="flex items-center gap-2 font-display text-lg">
              <ShieldCheck size={20} weight="duotone" style={{ color: 'var(--hasp-released)' }} />
              Your {depositLabel} deposit · {event.asset === 'HUSD' ? 'Simulated testnet asset' : 'Testnet'}
            </div>

            <div className="mt-4 grid gap-3 sm:grid-cols-2 text-xs leading-relaxed">
              <div style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }} className="rounded-2xl p-4">
                <div className="font-semibold">Check in or cancel early</div>
                <p className="mt-1 opacity-90">
                  Check in by {new Date(new Date(event.ends_at).getTime() + event.grace_minutes * 60000).toLocaleString()} or cancel at least {event.cancel_cutoff_hours}h before the start. Hasp will request release of the deposit.
                </p>
              </div>
              <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-4">
                <div className="font-semibold">Policy if Absent</div>
                <p className="mt-1" style={{ color: 'var(--hasp-text-muted)' }}>
                  {policySummary}
                </p>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap gap-2 text-xs">
              {event.waiver_min_shows ? (
                <span
                  style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold"
                >
                  <CheckCircle size={14} weight="duotone" />
                  Loyalty Waiver: {event.waiver_min_shows}+ past shows (&ge;80%) waive deposit automatically
                </span>
              ) : null}
              {event.experiment_enabled && (
                <span
                  style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold"
                >
                  <Flask size={14} weight="duotone" />
                  A/B Attendance Study active
                </span>
              )}
              {event.credit_toward_bill && (
                <span
                  style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                  className="inline-flex items-center gap-1.5 rounded-full px-3 py-1 font-semibold"
                >
                  Appointment deposit counts as booking credit
                </span>
              )}
            </div>

            {/* Embed + QR collapsible */}
            <AnimatePresence>
              {showQr && (
                <motion.div
                  initial={{ height: 0, opacity: 0 }}
                  animate={{ height: 'auto', opacity: 1 }}
                  exit={{ height: 0, opacity: 0 }}
                  className="overflow-hidden"
                >
                  <div
                    style={{ borderColor: 'var(--hasp-border)' }}
                    className="mt-5 flex flex-col items-center gap-4 border-t pt-5 sm:flex-row sm:justify-between"
                  >
                    <div className="rounded-2xl bg-white p-3 shadow-sm">
                      <QRCodeSVG value={typeof window !== 'undefined' ? window.location.href : slug} size={136} />
                    </div>
                    <div className="flex-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                      <div className="font-semibold" style={{ color: 'var(--hasp-text)' }}>
                        Embed this RSVP card anywhere
                      </div>
                      <p className="mt-1">
                        Drop our lightweight no-chrome widget into Meetup descriptions, Notion docs, or event microsites.
                      </p>
                      <div className="mt-3 flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={handleCopyEmbedSnippet}
                          style={{
                            backgroundColor: 'var(--hasp-surface-muted)',
                            borderColor: 'var(--hasp-border)',
                          }}
                          className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
                        >
                          <Code size={14} weight="duotone" />
                          {copiedEmbed ? 'Copied iframe code' : 'Copy embed snippet'}
                        </button>
                        <Link
                          href={`/embed/${slug}`}
                          style={{ color: 'var(--hasp-locked)' }}
                          className="inline-flex items-center gap-1 px-2 py-1.5 font-semibold underline"
                        >
                          Preview widget
                        </Link>
                      </div>
                    </div>
                  </div>
                </motion.div>
              )}
            </AnimatePresence>
          </MotionSurface>
        </FadeInView>

        {/* Right Sticky RSVP Card */}
        <FadeInView delay={0.1} className="lg:col-span-5">
          <MotionSurface className="sticky top-24 p-6 sm:p-7">
            <div className="flex items-center justify-between">
              <h2 className="font-display text-2xl">
                {isFull ? 'Join the Waitlist' : 'Reserve your spot'}
              </h2>
              <span
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  color: 'var(--hasp-locked)',
                }}
                className="rounded-full px-3 py-1 font-mono text-xs font-semibold"
              >
                {depositLabel}
              </span>
            </div>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
              {isFull
                ? 'If someone cancels or releases a hold, waitlisted guests get a timed claim link.'
                : 'Step 1: Reserve your seat -> Step 2: Lock your refundable Fiber hold on your personal ticket.'}
            </p>

            {error && (
              <div
                style={{
                  backgroundColor: 'var(--hasp-danger-soft)',
                  color: 'var(--hasp-danger)',
                }}
                className="mt-4 rounded-2xl p-3 text-xs font-medium"
              >
                {error}
              </div>
            )}

            <form onSubmit={handleRsvp} className="mt-5 space-y-4">
              <div>
                <label className="block text-xs font-semibold">Your name *</label>
                <input
                  type="text"
                  required
                  value={name}
                  onChange={(e) => setName(e.target.value)}
                  placeholder="Alex Chen"
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold">Email for your ticket</label>
                <input
                  type="email" required
                  value={email}
                  onChange={(e) => { setEmail(e.target.value); setSent(false); setCode(''); }}
                  placeholder="alex@example.com"
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold">Telegram handle (optional)</label>
                <input
                  type="text"
                  value={telegramHandle}
                  onChange={(e) => setTelegramHandle(e.target.value)}
                  placeholder="@alex_fiber"
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm outline-none focus:ring-2"
                />
              </div>

              {sent && <label className="block text-sm">Check your email for a six-digit code
                <input required autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" maxLength={6}
                  className="mt-2 w-full rounded-xl border p-3 font-mono" value={code} onChange={e => setCode(e.target.value)} />
                <button type="button" onClick={() => { setSent(false); setCode(''); }} className="py-3 underline">Request another code</button>
              </label>}
              <button
                type="submit"
                disabled={submitting || isCancelled}
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="flex w-full items-center justify-center gap-2 rounded-2xl px-5 py-3 text-sm font-semibold transition-transform hover:-translate-y-0.5 disabled:opacity-50"
              >
                <LockSimple size={16} weight="duotone" />
                {submitting
                  ? 'Please wait…'
                  : verified !== email.trim() && !sent ? 'Email me a code'
                  : isFull
                    ? 'Join Waitlist'
                    : 'Reserve my seat'}
              </button>
            </form>

            {tgStatus?.configured && (
              <div
                style={{
                  backgroundColor: 'var(--hasp-surface-muted)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="mt-5 flex items-center justify-between gap-3 rounded-2xl border p-3.5 text-xs"
              >
                <div className="flex items-center gap-2.5">
                  <PaperPlaneTilt size={18} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                  <div>
                    <div className="font-semibold">Prefer Telegram?</div>
                    <div style={{ color: 'var(--hasp-text-muted)' }}>
                      Send <code className="font-mono">/rsvp {slug}</code> to the Hasp bot.
                    </div>
                  </div>
                </div>
                {tgStatus.username ? (
                  <a
                    href={`https://t.me/${tgStatus.username.replace(/^@/, '')}?start=${slug}`}
                    target="_blank"
                    rel="noreferrer"
                    style={{ color: 'var(--hasp-locked)' }}
                    className="font-semibold underline"
                  >
                    Open Bot
                  </a>
                ) : (
                  <Link href="/me" style={{ color: 'var(--hasp-locked)' }} className="font-semibold underline">
                    Manage Alerts
                  </Link>
                )}
              </div>
            )}
          </MotionSurface>
        </FadeInView>
      </div>
    </main>
  );
}
