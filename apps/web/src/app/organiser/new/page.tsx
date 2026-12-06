'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  CalendarPlus,
  CheckCircle,
  Flask,
  Sliders,
  Sparkle,
} from '@phosphor-icons/react';
import { apiFetch } from '@/lib/api';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';

export default function CreateEventPage() {
  const router = useRouter();
  const in36Hours = new Date(Date.now() + 36 * 3600_000).toISOString().slice(0, 16);
  const in38Hours = new Date(Date.now() + 38 * 3600_000).toISOString().slice(0, 16);

  const [title, setTitle] = useState('');
  const [description, setDescription] = useState(
    'Hands-on session secured with refundable Fiber Network hold commitments.',
  );
  const [organisationName, setOrganisationName] = useState('Hasp Community Hosts');
  const [eventType, setEventType] = useState<'meetup' | 'workshop' | 'online' | 'appointment' | 'series'>('meetup');
  const [locationOrUrl, setLocationOrUrl] = useState('Innovation Hub · Room 2B');
  const [startsAt, setStartsAt] = useState(in36Hours);
  const [endsAt, setEndsAt] = useState(in38Hours);
  const [capacity, setCapacity] = useState(30);
  const [asset, setAsset] = useState<'CKB' | 'HUSD' | 'RUSD'>('CKB');
  const [depositCkb, setDepositCkb] = useState('2');
  const [mode, setMode] = useState<'confirm_to_lock' | 'lock_at_rsvp' | 'per_session'>('confirm_to_lock');
  const [lockWindowHours, setLockWindowHours] = useState(48);
  const [graceMinutes, setGraceMinutes] = useState(30);
  const [cancelCutoffHours, setCancelCutoffHours] = useState(2);
  const [forfeitPolicy, setForfeitPolicy] = useState<'organiser' | 'kickback' | 'donation' | 'split'>('organiser');
  const [organiserPct, setOrganiserPct] = useState(50);
  const [kickbackPct, setKickbackPct] = useState(30);
  const [donationPct, setDonationPct] = useState(20);
  const [donationDestination, setDonationDestination] = useState('');
  const [waiverMinShows, setWaiverMinShows] = useState('');
  const [recurrenceRule, setRecurrenceRule] = useState<'none' | 'weekly' | 'monthly'>('none');
  const [shardChannelCount, setShardChannelCount] = useState(1);
  const [creditTowardBill, setCreditTowardBill] = useState(false);
  const [experimentEnabled, setExperimentEnabled] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (forfeitPolicy === 'split' && organiserPct + kickbackPct + donationPct !== 100) {
      setError('Split percentages must add up to exactly 100%.');
      return;
    }
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ event: { slug: string } }>('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          title,
          description,
          organisationName,
          eventType,
          locationOrUrl,
          timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC',
          startsAtIso: new Date(startsAt).toISOString(),
          endsAtIso: new Date(endsAt).toISOString(),
          capacity: Number(capacity),
          mode,
          asset,
          depositCkb,
          lockWindowHours: Number(lockWindowHours),
          graceMinutes: Number(graceMinutes),
          cancelCutoffHours: Number(cancelCutoffHours),
          forfeitPolicy,
          ...(forfeitPolicy === 'split'
            ? {
                forfeitSplitJson: {
                  organiserPct: Number(organiserPct),
                  kickbackPct: Number(kickbackPct),
                  donationPct: Number(donationPct),
                },
              }
            : {}),
          donationDestination,
          waiverMinShows: waiverMinShows.trim() ? Number(waiverMinShows) : null,
          recurrenceRule,
          shardChannelCount: Number(shardChannelCount),
          creditTowardBill,
          experimentEnabled,
        }),
      });
      router.push(`/organiser/${res.event.slug}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <Link
        href="/organiser"
        style={{ color: 'var(--hasp-text-muted)' }}
        className="mb-5 inline-flex items-center gap-1.5 text-xs font-medium hover:underline"
      >
        <ArrowLeft size={14} weight="duotone" /> Back to Organiser Console
      </Link>

      <FadeInView>
        <MotionSurface className="p-6 sm:p-8">
          <div className="flex items-center gap-2 font-mono text-xs font-semibold" style={{ color: 'var(--hasp-locked)' }}>
            <CalendarPlus size={16} weight="duotone" />
            EVENT CREATION WIZARD · ALL COMMITMENT MODES
          </div>
          <h1 className="mt-1 font-display text-3xl tracking-tight">Publish a Hasp Event</h1>
          <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Configure Fiber hold deposits, forfeit distribution rules, loyalty waivers, and A/B experiments.
          </p>

          {error && (
            <div
              style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
              className="mt-4 rounded-2xl p-3.5 text-xs font-medium"
            >
              {error}
            </div>
          )}

          <form onSubmit={handleSubmit} className="mt-6 space-y-6 text-xs">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="sm:col-span-2">
                <label className="font-semibold">Event Title *</label>
                <input
                  type="text"
                  required
                  value={title}
                  onChange={(e) => setTitle(e.target.value)}
                  placeholder="Fiber DeFi Study Group · Cohort #4"
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="font-semibold">Organisation Name</label>
                <input
                  type="text"
                  required
                  value={organisationName}
                  onChange={(e) => setOrganisationName(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="font-semibold">Format</label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as typeof eventType)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm"
                >
                  <option value="meetup">Meetup (in-person)</option>
                  <option value="workshop">Cohort Workshop</option>
                  <option value="online">Online Session (code + presence)</option>
                  <option value="appointment">1:1 Appointment (credit toward bill)</option>
                  <option value="series">Recurring Series</option>
                </select>
              </div>

              <div className="sm:col-span-2">
                <label className="font-semibold">Description</label>
                <textarea
                  rows={2}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="font-semibold">Venue or Meeting URL</label>
                <input
                  type="text"
                  required
                  value={locationOrUrl}
                  onChange={(e) => setLocationOrUrl(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm"
                />
              </div>

              <div>
                <label className="font-semibold">Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 font-mono text-sm"
                />
              </div>

              <div>
                <label className="font-semibold">Starts At</label>
                <input
                  type="datetime-local"
                  required
                  value={startsAt}
                  onChange={(e) => setStartsAt(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 font-mono text-sm"
                />
              </div>

              <div>
                <label className="font-semibold">Ends At</label>
                <input
                  type="datetime-local"
                  required
                  value={endsAt}
                  onChange={(e) => setEndsAt(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 font-mono text-sm"
                />
              </div>
            </div>

            {/* Commitment & Asset Config */}
            <div className="border-t pt-5" style={{ borderColor: 'var(--hasp-border)' }}>
              <div className="flex items-center gap-2 font-display text-lg">
                <Sliders size={18} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                Fiber Hold Deposit & Windows
              </div>

              <div className="mt-4 grid gap-4 sm:grid-cols-4">
                <div>
                  <label className="font-semibold">Asset</label>
                  <select
                    value={asset}
                    onChange={(e) => setAsset(e.target.value as 'CKB' | 'HUSD' | 'RUSD')}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2.5 font-mono text-sm"
                  >
                    <option value="CKB">CKB</option>
                    <option value="HUSD">HUSD (Testnet Stablecoin)</option>
                    <option value="RUSD">RUSD (Legacy UDT)</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold">Amount ({asset})</label>
                  <input
                    type="text"
                    required
                    value={depositCkb}
                    onChange={(e) => setDepositCkb(e.target.value)}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2.5 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="font-semibold">Lock Window (hrs)</label>
                  <input
                    type="number"
                    min={1}
                    max={168}
                    value={lockWindowHours}
                    onChange={(e) => setLockWindowHours(Number(e.target.value))}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2.5 font-mono text-sm"
                  />
                </div>

                <div>
                  <label className="font-semibold">Grace Window (min)</label>
                  <input
                    type="number"
                    min={5}
                    max={120}
                    value={graceMinutes}
                    onChange={(e) => setGraceMinutes(Number(e.target.value))}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2.5 font-mono text-sm"
                  />
                </div>
              </div>

              {asset === 'HUSD' && (
                <div
                  style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                  className="mt-3 rounded-2xl p-3 text-xs font-medium"
                >
                  HUSD is Hasp&apos;s simulated Pudge testnet stablecoin xUDT (8 decimals, minted via Nervos xUDT) with live bidirectional Fiber channels for hold locks and split payouts.
                </div>
              )}
              {asset === 'RUSD' && (
                <div
                  style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                  className="mt-3 rounded-2xl p-3 text-xs"
                >
                  Protocol note: official RUSD testnet faucet is discontinued upstream; select HUSD above for live testnet stablecoin testing or CKB for native channel holds.
                </div>
              )}
            </div>

            {/* Forfeit Distribution Policy & Phase 3 Differentiators */}
            <div className="border-t pt-5 space-y-4" style={{ borderColor: 'var(--hasp-border)' }}>
              <div className="font-display text-lg">No-Show Policy & Differentiators</div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label className="font-semibold">Forfeit Distribution Policy</label>
                  <select
                    value={forfeitPolicy}
                    onChange={(e) => setForfeitPolicy(e.target.value as typeof forfeitPolicy)}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2.5 text-sm"
                  >
                    <option value="organiser">Organiser Keeps Forfeits</option>
                    <option value="kickback">100% Kickback to Attendees Who Showed</option>
                    <option value="donation">100% Community Donation / Prize Pool</option>
                    <option value="split">Custom Split (Organiser + Kickback + Donation)</option>
                  </select>
                </div>

                <div>
                  <label className="font-semibold">Donation / Prize Destination Label</label>
                  <input
                    type="text"
                    value={donationDestination}
                    onChange={(e) => setDonationDestination(e.target.value)}
                    placeholder="e.g. Nervos Dev Grant Pool"
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3.5 py-2.5 text-sm"
                  />
                </div>
              </div>

              {forfeitPolicy === 'split' && (
                <div
                  style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                  className="grid gap-3 rounded-2xl p-4 sm:grid-cols-3"
                >
                  <div>
                    <label className="font-semibold">Organiser %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={organiserPct}
                      onChange={(e) => setOrganiserPct(Number(e.target.value))}
                      style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
                      className="mt-1 w-full rounded-xl border px-3 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold">Kickback %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={kickbackPct}
                      onChange={(e) => setKickbackPct(Number(e.target.value))}
                      style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
                      className="mt-1 w-full rounded-xl border px-3 py-1.5 font-mono"
                    />
                  </div>
                  <div>
                    <label className="font-semibold">Donation %</label>
                    <input
                      type="number"
                      min={0}
                      max={100}
                      value={donationPct}
                      onChange={(e) => setDonationPct(Number(e.target.value))}
                      style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
                      className="mt-1 w-full rounded-xl border px-3 py-1.5 font-mono"
                    />
                  </div>
                </div>
              )}

              <div className="grid gap-4 sm:grid-cols-3">
                <div>
                  <label className="font-semibold">Loyalty Waiver (min shows)</label>
                  <input
                    type="number"
                    min={1}
                    max={50}
                    value={waiverMinShows}
                    onChange={(e) => setWaiverMinShows(e.target.value)}
                    placeholder="Off (e.g. 3)"
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2 font-mono"
                  />
                </div>
                <div>
                  <label className="font-semibold">Recurrence</label>
                  <select
                    value={recurrenceRule}
                    onChange={(e) => setRecurrenceRule(e.target.value as typeof recurrenceRule)}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2"
                  >
                    <option value="none">Single Event</option>
                    <option value="weekly">Weekly Series</option>
                    <option value="monthly">Monthly Series</option>
                  </select>
                </div>
                <div>
                  <label className="font-semibold">Fiber Shards (TLC balance)</label>
                  <input
                    type="number"
                    min={1}
                    max={8}
                    value={shardChannelCount}
                    onChange={(e) => setShardChannelCount(Number(e.target.value))}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-1.5 w-full rounded-2xl border px-3 py-2 font-mono"
                  />
                </div>
              </div>

              <div className="grid gap-3 sm:grid-cols-2">
                <label
                  style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                  className="flex cursor-pointer items-center justify-between rounded-2xl p-3.5 font-semibold"
                >
                  <span className="flex items-center gap-2">
                    <Flask size={16} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                    Enable 50/50 A/B Study (Deposit vs Reminder-Only)
                  </span>
                  <input
                    type="checkbox"
                    checked={experimentEnabled}
                    onChange={(e) => setExperimentEnabled(e.target.checked)}
                    className="h-4 w-4 accent-[#6D48C5]"
                  />
                </label>

                <label
                  style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                  className="flex cursor-pointer items-center justify-between rounded-2xl p-3.5 font-semibold"
                >
                  <span className="flex items-center gap-2">
                    <CheckCircle size={16} weight="duotone" style={{ color: 'var(--hasp-released)' }} />
                    Appointment Mode (Apply Deposit Toward Bill)
                  </span>
                  <input
                    type="checkbox"
                    checked={creditTowardBill}
                    onChange={(e) => setCreditTowardBill(e.target.checked)}
                    className="h-4 w-4 accent-[#0F766E]"
                  />
                </label>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-end gap-3 pt-2">
              <Link
                href="/organiser"
                style={{ borderColor: 'var(--hasp-border)' }}
                className="rounded-2xl border px-4 py-2.5 font-semibold"
              >
                Cancel
              </Link>
              <button
                type="submit"
                disabled={submitting}
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="inline-flex items-center gap-2 rounded-2xl px-6 py-3 font-semibold"
              >
                <Sparkle size={16} weight="duotone" />
                {submitting ? 'Publishing...' : 'Publish Event'}
              </button>
            </div>
          </form>
        </MotionSurface>
      </FadeInView>
    </main>
  );
}
