'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CalendarPlus, Check, ShieldCheck, WarningCircle } from '@phosphor-icons/react';
import { apiFetch } from '@/lib/api';

function toLocalDateTimeInput(date: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

export default function CreateEventStepperPage() {
  const router = useRouter();
  const now = Date.now();
  const [step, setStep] = useState<1 | 2 | 3>(1);

  const [organisationName, setOrganisationName] = useState('Hasp Demo Collective');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [eventType, setEventType] = useState<'in_person' | 'online' | 'cohort'>('in_person');
  const [locationOrUrl, setLocationOrUrl] = useState('Main Hall + Livestream');
  const [startsAtLocal, setStartsAtLocal] = useState(() =>
    toLocalDateTimeInput(new Date(now + 4 * 3600_000)),
  );
  const [endsAtLocal, setEndsAtLocal] = useState(() =>
    toLocalDateTimeInput(new Date(now + 6 * 3600_000)),
  );
  const [capacity, setCapacity] = useState(40);

  const [mode, setMode] = useState<'confirm_to_lock' | 'lock_at_rsvp' | 'soft_gating' | 'baseline_off'>(
    'confirm_to_lock',
  );
  const [depositCkb, setDepositCkb] = useState('2');
  const [asset, setAsset] = useState<'CKB' | 'RUSD'>('CKB');
  const [lockWindowHours, setLockWindowHours] = useState(36);
  const [graceMinutes, setGraceMinutes] = useState(30);
  const [cancelCutoffHours, setCancelCutoffHours] = useState(2);
  const [forfeitPolicy, setForfeitPolicy] = useState<'organiser' | 'kickback' | 'donation'>('organiser');
  const [experimentEnabled, setExperimentEnabled] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const startsMs = new Date(startsAtLocal).getTime();
  const endsMs = new Date(endsAtLocal).getTime();
  const sevenDaysMs = 7 * 24 * 3600_000;
  const lockAtRsvpTooFar = mode === 'lock_at_rsvp' && endsMs - Date.now() > sevenDaysMs;

  async function handlePublish() {
    setSubmitting(true);
    setError(null);
    try {
      const res = await apiFetch<{ event: { slug: string } }>('/api/events', {
        method: 'POST',
        body: JSON.stringify({
          organisationName,
          title,
          description,
          eventType,
          locationOrUrl,
          startsAtIso: new Date(startsAtLocal).toISOString(),
          endsAtIso: new Date(endsAtLocal).toISOString(),
          capacity: Number(capacity),
          mode,
          depositCkb,
          asset,
          lockWindowHours: Number(lockWindowHours),
          graceMinutes: Number(graceMinutes),
          cancelCutoffHours: Number(cancelCutoffHours),
          forfeitPolicy,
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
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex items-center justify-between text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
        <Link href="/organiser" className="underline">
          ← Organiser Dashboard
        </Link>
        <span className="font-mono">Step {step} of 3</span>
      </div>

      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="rounded-3xl border p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-locked)' }}>
          <CalendarPlus size={16} weight="duotone" /> Create Event
        </div>
        <h1 className="font-display mt-2 text-2xl font-bold">
          {step === 1 ? 'Event details & schedule' : step === 2 ? 'Deposit & Fiber bounds' : 'Policy & publish'}
        </h1>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {[1, 2, 3].map((s) => (
            <div
              key={s}
              style={{
                backgroundColor: s <= step ? 'var(--hasp-locked)' : 'var(--hasp-border)',
              }}
              className="h-1.5 rounded-full"
            />
          ))}
        </div>

        {step === 1 && (
          <div className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold">Event Title</label>
              <input
                value={title}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="e.g. CKB Builders Monthly Meetup"
                style={{
                  backgroundColor: 'var(--hasp-bg)',
                  borderColor: 'var(--hasp-border)',
                  color: 'var(--hasp-text)',
                }}
                className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm"
              />
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Organisation</label>
                <input
                  value={organisationName}
                  onChange={(e) => setOrganisationName(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Event Format</label>
                <select
                  value={eventType}
                  onChange={(e) => setEventType(e.target.value as typeof eventType)}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm"
                >
                  <option value="in_person">In-person</option>
                  <option value="online">Online session</option>
                  <option value="cohort">Multi-session cohort</option>
                </select>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Location or Meeting URL</label>
                <input
                  value={locationOrUrl}
                  onChange={(e) => setLocationOrUrl(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Seat Capacity</label>
                <input
                  type="number"
                  min={1}
                  max={500}
                  value={capacity}
                  onChange={(e) => setCapacity(Number(e.target.value))}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3.5 py-2.5 font-mono text-sm"
                />
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Starts at</label>
                <input
                  type="datetime-local"
                  value={startsAtLocal}
                  onChange={(e) => setStartsAtLocal(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Ends at</label>
                <input
                  type="datetime-local"
                  value={endsAtLocal}
                  onChange={(e) => setEndsAtLocal(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-semibold">Description</label>
              <textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="What to expect + why deposits keep seats from going unused"
                style={{
                  backgroundColor: 'var(--hasp-bg)',
                  borderColor: 'var(--hasp-border)',
                  color: 'var(--hasp-text)',
                }}
                className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm"
              />
            </div>

            <button
              type="button"
              disabled={!title.trim() || endsMs <= startsMs}
              onClick={() => setStep(2)}
              style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
              className="w-full rounded-xl py-3 text-sm font-semibold disabled:opacity-50"
            >
              Next: Commitment Settings →
            </button>
          </div>
        )}

        {step === 2 && (
          <div className="mt-6 space-y-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div>
                <label className="block text-xs font-semibold">Commitment Mode</label>
                <select
                  value={mode}
                  onChange={(e) => setMode(e.target.value as typeof mode)}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2.5 text-sm"
                >
                  <option value="confirm_to_lock">Confirm-to-lock (recommended)</option>
                  <option value="lock_at_rsvp">Lock at RSVP (max 7d ahead)</option>
                  <option value="soft_gating">Soft gating</option>
                  <option value="baseline_off">Baseline (free / reminders only)</option>
                </select>
              </div>
              <div>
                <label className="block text-xs font-semibold">Deposit ({asset})</label>
                <div className="mt-1 flex gap-2">
                  <input
                    value={depositCkb}
                    onChange={(e) => setDepositCkb(e.target.value)}
                    disabled={mode === 'baseline_off'}
                    style={{
                      backgroundColor: 'var(--hasp-bg)',
                      borderColor: 'var(--hasp-border)',
                      color: 'var(--hasp-text)',
                    }}
                    className="flex-1 rounded-xl border px-3 py-2.5 font-mono text-sm disabled:opacity-50"
                  />
                  <select
                    value={asset}
                    onChange={(e) => setAsset(e.target.value as 'CKB' | 'RUSD')}
                    style={{
                      backgroundColor: 'var(--hasp-bg)',
                      borderColor: 'var(--hasp-border)',
                      color: 'var(--hasp-text)',
                    }}
                    className="rounded-xl border px-3 py-2.5 font-mono text-xs"
                  >
                    <option value="CKB">CKB</option>
                    <option value="RUSD">RUSD</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid gap-3 sm:grid-cols-3">
              <div>
                <label className="block text-xs font-semibold">Lock window (1–168h)</label>
                <input
                  type="number"
                  min={1}
                  max={168}
                  value={lockWindowHours}
                  onChange={(e) => setLockWindowHours(Number(e.target.value))}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Check-in grace (m)</label>
                <input
                  type="number"
                  min={0}
                  max={240}
                  value={graceMinutes}
                  onChange={(e) => setGraceMinutes(Number(e.target.value))}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2 font-mono text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold">Cancel cutoff (h)</label>
                <input
                  type="number"
                  min={0}
                  max={168}
                  value={cancelCutoffHours}
                  onChange={(e) => setCancelCutoffHours(Number(e.target.value))}
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="mt-1 w-full rounded-xl border px-3 py-2 font-mono text-sm"
                />
              </div>
            </div>

            <div
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="flex items-start gap-2 rounded-xl border p-3 text-xs"
            >
              <ShieldCheck size={18} weight="duotone" className="mt-0.5 shrink-0" />
              <div style={{ color: 'var(--hasp-text-muted)' }}>
                Validated against Fiber Spike S3 limits: minimum hold 160m, multi-hop route limit
                168h (7 days). Holds release via <code className="font-mono">cancel_invoice</code>{' '}
                immediately on check-in.
              </div>
            </div>

            {lockAtRsvpTooFar && (
              <div className="flex items-center gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
                <WarningCircle size={16} weight="duotone" />
                Lock-at-RSVP is capped at 7 days ahead on Fiber v0.11.0-rc2. Switch to Confirm-to-lock.
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep(1)}
                style={{ borderColor: 'var(--hasp-border)' }}
                className="flex-1 rounded-xl border py-3 text-sm font-medium"
              >
                ← Back
              </button>
              <button
                type="button"
                disabled={lockAtRsvpTooFar}
                onClick={() => setStep(3)}
                style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
                className="flex-1 rounded-xl py-3 text-sm font-semibold disabled:opacity-50"
              >
                Next: Policy & Review →
              </button>
            </div>
          </div>
        )}

        {step === 3 && (
          <div className="mt-6 space-y-4">
            <div>
              <label className="block text-xs font-semibold">Forfeit Destination Policy</label>
              <select
                value={forfeitPolicy}
                onChange={(e) => setForfeitPolicy(e.target.value as typeof forfeitPolicy)}
                style={{
                  backgroundColor: 'var(--hasp-bg)',
                  borderColor: 'var(--hasp-border)',
                  color: 'var(--hasp-text)',
                }}
                className="mt-1 w-full rounded-xl border px-3.5 py-2.5 text-sm"
              >
                <option value="organiser">Organiser (covers event food/venue costs)</option>
                <option value="kickback">Kickback pool to checked-in attendees (Phase 3)</option>
                <option value="donation">Community donation pool</option>
              </select>
            </div>

            <label className="flex items-center gap-2.5 text-xs">
              <input
                type="checkbox"
                checked={experimentEnabled}
                onChange={(e) => setExperimentEnabled(e.target.checked)}
              />
              <span>Enable 50/50 reminder-only A/B baseline split (ORG-16)</span>
            </label>

            <div
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="space-y-1.5 rounded-2xl border p-4 text-xs"
            >
              <div className="font-semibold">Summary</div>
              <div>
                <strong>{title}</strong> ({capacity} seats · {eventType})
              </div>
              <div style={{ color: 'var(--hasp-text-muted)' }}>
                {mode === 'baseline_off' ? 'Free (reminders only)' : `${depositCkb} ${asset} refundable hold`} ·{' '}
                lock opens {lockWindowHours}h out · {graceMinutes}m grace
              </div>
            </div>

            {error && (
              <div className="rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
                {error}
              </div>
            )}

            <div className="flex gap-3">
              <button
                type="button"
                onClick={() => setStep(2)}
                style={{ borderColor: 'var(--hasp-border)' }}
                className="flex-1 rounded-xl border py-3 text-sm font-medium"
              >
                ← Back
              </button>
              <button
                type="button"
                onClick={handlePublish}
                disabled={submitting}
                style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
                className="flex flex-1 items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold disabled:opacity-50"
              >
                <Check size={16} weight="duotone" />
                {submitting ? 'Publishing...' : 'Publish Event'}
              </button>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
