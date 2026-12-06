'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Bell,
  CheckCircle,
  EyeSlash,
  MagnifyingGlass,
  PaperPlaneTilt,
  ShieldCheck,
  Sparkle,
  Ticket,
  Trophy,
  WarningCircle,
} from '@phosphor-icons/react';
import {
  apiFetch,
  formatAssetAmount,
  formatDateRange,
  getSavedAttendeeIdentifier,
  saveAttendeeIdentifier,
  shortHash,
} from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface, StaggerContainer, StaggerItem, StatusPill } from '@/components/MotionPrimitives';

interface AttendeeDashboard {
  identifier: string;
  subjectHash: string;
  reliability: {
    band: 'hidden' | 'new' | 'building' | 'reliable' | 'trusted';
    scorePct: number | null;
    showsCount: number;
    noshowsCount: number;
    optedOut: boolean;
  };
  preferences: {
    subject_key: string;
    email_enabled: boolean;
    telegram_enabled: boolean;
    reminders_enabled: boolean;
    digest_enabled: boolean;
    reliability_opted_out: boolean;
  };
  commitments: Array<{
    commitment_id: string;
    state: string;
    release_latency_ms: number | null;
    created_at: string;
    event_starts_at: string;
    event_ends_at: string;
    attendee_name: string;
    attendee_email: string | null;
    telegram_handle: string | null;
    deposit_waived: boolean;
    waiver_reason: string | null;
    experiment_arm: string | null;
    event_slug: string;
    event_title: string;
    deposit_amount_shannons: string;
    asset: string;
    location_or_url: string;
  }>;
}

const BAND_CONFIG: Record<string, { label: string; desc: string; bg: string; fg: string }> = {
  trusted: {
    label: 'Trusted Regular',
    desc: 'Eligible for automatic deposit waivers where hosts enable loyalty rules.',
    bg: 'var(--hasp-released-soft)',
    fg: 'var(--hasp-released)',
  },
  reliable: {
    label: 'Reliable',
    desc: 'Strong show-up track record — close to unlocking automatic deposit waivers.',
    bg: 'var(--hasp-locked-soft)',
    fg: 'var(--hasp-locked)',
  },
  building: {
    label: 'Building Record',
    desc: 'Show up on time with a check-in to build your attendance band.',
    bg: 'var(--hasp-surface-muted)',
    fg: 'var(--hasp-text)',
  },
  new: {
    label: 'New Passport',
    desc: 'No settled events yet for this email or handle.',
    bg: 'var(--hasp-surface-muted)',
    fg: 'var(--hasp-text-muted)',
  },
  hidden: {
    label: 'Privacy Opt-Out Active',
    desc: 'Your attendance history is not scored or used for organiser reliability bands.',
    bg: 'var(--hasp-forfeited-soft)',
    fg: 'var(--hasp-forfeited)',
  },
};

export default function AttendeePassportPage() {
  const [identifierInput, setIdentifierInput] = useState('');
  const [dashboard, setDashboard] = useState<AttendeeDashboard | null>(null);
  const [loading, setLoading] = useState(false);
  const [savingPref, setSavingPref] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const fetchDashboard = useCallback(async (ident: string) => {
    const cleaned = ident.trim();
    if (!cleaned) return;
    setLoading(true);
    setError(null);
    try {
      saveAttendeeIdentifier(cleaned);
      const data = await apiFetch<AttendeeDashboard>(
        `/api/attendees/dashboard?identifier=${encodeURIComponent(cleaned)}`,
      );
      setDashboard(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const saved = getSavedAttendeeIdentifier();
    if (saved) {
      setIdentifierInput(saved);
      void fetchDashboard(saved);
    }
  }, [fetchDashboard]);

  async function handleLookup(e: React.FormEvent) {
    e.preventDefault();
    await fetchDashboard(identifierInput);
  }

  async function togglePreference(
    field:
      | 'emailEnabled'
      | 'telegramEnabled'
      | 'remindersEnabled'
      | 'digestEnabled'
      | 'reliabilityOptedOut',
    nextVal: boolean,
  ) {
    if (!dashboard) return;
    setSavingPref(field);
    setError(null);
    try {
      const updated = await apiFetch<AttendeeDashboard>('/api/attendees/preferences', {
        method: 'PUT',
        body: JSON.stringify({
          identifier: dashboard.identifier,
          emailEnabled: field === 'emailEnabled' ? nextVal : dashboard.preferences.email_enabled,
          telegramEnabled:
            field === 'telegramEnabled' ? nextVal : dashboard.preferences.telegram_enabled,
          remindersEnabled:
            field === 'remindersEnabled' ? nextVal : dashboard.preferences.reminders_enabled,
          digestEnabled: field === 'digestEnabled' ? nextVal : dashboard.preferences.digest_enabled,
          reliabilityOptedOut:
            field === 'reliabilityOptedOut'
              ? nextVal
              : dashboard.preferences.reliability_opted_out,
        }),
      });
      setDashboard(updated);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setSavingPref(null);
    }
  }

  const bandMeta = dashboard ? BAND_CONFIG[dashboard.reliability.band] ?? BAND_CONFIG.new : null;

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div
              style={{ color: 'var(--hasp-locked)' }}
              className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase tracking-wider"
            >
              <Ticket size={15} weight="duotone" />
              Attendee Passport & Privacy Controls
            </div>
            <h1 className="mt-1 font-display text-3xl tracking-tight sm:text-4xl">
              My Tickets & Reliability
            </h1>
            <p className="mt-1 text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
              View your active reservations, unlock automatic loyalty waivers, and control notification channels.
            </p>
          </div>

          <form onSubmit={handleLookup} className="flex w-full max-w-md gap-2">
            <div className="relative flex-1">
              <MagnifyingGlass
                size={16}
                weight="duotone"
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60"
              />
              <input
                type="text"
                value={identifierInput}
                onChange={(e) => setIdentifierInput(e.target.value)}
                placeholder="Email or @telegram handle"
                style={{
                  backgroundColor: 'var(--hasp-surface)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="w-full rounded-2xl border py-2.5 pl-9 pr-3 text-sm outline-none focus:ring-2"
              />
            </div>
            <button
              type="submit"
              disabled={loading || !identifierInput.trim()}
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="rounded-2xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
            >
              {loading ? 'Loading...' : 'Load Passport'}
            </button>
          </form>
        </div>
      </FadeInView>

      {error && (
        <div
          style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
          className="mt-5 flex items-center gap-2 rounded-2xl p-3.5 text-xs font-medium"
        >
          <WarningCircle size={16} weight="duotone" />
          <span>{error}</span>
        </div>
      )}

      {!dashboard ? (
        <MotionSurface className="mt-8 p-8 text-center">
          <div className="mx-auto flex w-fit flex-col items-center">
            <HaspAvatar role="attendee" size={64} />
            <h2 className="mt-4 font-display text-2xl">Enter your RSVP email or Telegram handle</h2>
            <p className="mt-2 max-w-md text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
              Hasp hashes your identifier locally via salted SHA-256 to compute your attendance tier without exposing raw history across hosts.
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const sample = 'judge@hasp.demo';
                  setIdentifierInput(sample);
                  void fetchDashboard(sample);
                }}
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  color: 'var(--hasp-locked)',
                }}
                className="inline-flex items-center gap-1.5 rounded-2xl px-4 py-2 text-xs font-semibold"
              >
                <Sparkle size={14} weight="duotone" />
                Inspect sample passport (judge@hasp.demo)
              </button>
              <Link
                href="/sandbox"
                style={{
                  borderColor: 'var(--hasp-border)',
                  backgroundColor: 'var(--hasp-surface-muted)',
                }}
                className="inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2 text-xs font-semibold"
              >
                Try 3-min Sandbox Flow
              </Link>
            </div>
          </div>
        </MotionSurface>
      ) : (
        <div className="mt-8 grid gap-6 lg:grid-cols-12">
          {/* Left Column: Reliability Passport + Preferences */}
          <div className="space-y-6 lg:col-span-5">
            <MotionSurface className="p-6">
              <div className="flex items-start justify-between gap-3">
                <div className="flex items-center gap-3.5">
                  <HaspAvatar role="attendee" size={56} alt={dashboard.identifier} />
                  <div>
                    <div className="font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                      HASHED PASSPORT
                    </div>
                    <div className="font-display text-xl break-all">{dashboard.identifier}</div>
                    <div className="mt-0.5 font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                      id: {shortHash(dashboard.subjectHash, 10, 8)}
                    </div>
                  </div>
                </div>
                <Trophy size={24} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              </div>

              {bandMeta && (
                <div
                  style={{ backgroundColor: bandMeta.bg, color: bandMeta.fg }}
                  className="mt-5 rounded-2xl p-4"
                >
                  <div className="flex items-center justify-between">
                    <span className="font-display text-lg">{bandMeta.label}</span>
                    {dashboard.reliability.scorePct !== null && (
                      <span className="font-mono text-lg font-bold">
                        {dashboard.reliability.scorePct}% show rate
                      </span>
                    )}
                  </div>
                  <p className="mt-1 text-xs leading-relaxed opacity-90">{bandMeta.desc}</p>
                </div>
              )}

              <div className="mt-4 grid grid-cols-3 gap-2.5 text-center">
                <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-3">
                  <div className="text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                    Show-ups
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold" style={{ color: 'var(--hasp-released)' }}>
                    {dashboard.reliability.showsCount}
                  </div>
                </div>
                <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-3">
                  <div className="text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                    No-shows
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold">
                    {dashboard.reliability.noshowsCount}
                  </div>
                </div>
                <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-3">
                  <div className="text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                    Tickets
                  </div>
                  <div className="mt-0.5 font-mono text-lg font-bold">
                    {dashboard.commitments.length}
                  </div>
                </div>
              </div>
            </MotionSurface>

            {/* Preferences Card */}
            <MotionSurface className="p-6">
              <div className="flex items-center gap-2 font-display text-lg">
                <Bell size={19} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                Notification & Privacy Controls
              </div>
              <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                Changes persist immediately per attendee identifier.
              </p>

              <div className="mt-4 space-y-3">
                {[
                  {
                    field: 'emailEnabled' as const,
                    label: 'Email confirmations & release receipts',
                    val: dashboard.preferences.email_enabled,
                  },
                  {
                    field: 'telegramEnabled' as const,
                    label: 'Telegram bot notifications & quick lock alerts',
                    val: dashboard.preferences.telegram_enabled,
                  },
                  {
                    field: 'remindersEnabled' as const,
                    label: 'T-24h / T-3h lock & check-in reminders',
                    val: dashboard.preferences.reminders_enabled,
                  },
                  {
                    field: 'digestEnabled' as const,
                    label: 'Post-event summaries & series updates',
                    val: dashboard.preferences.digest_enabled,
                  },
                ].map((item) => (
                  <label
                    key={item.field}
                    style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                    className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl px-4 py-3 text-xs font-medium"
                  >
                    <span>{item.label}</span>
                    <input
                      type="checkbox"
                      checked={Boolean(item.val)}
                      disabled={savingPref !== null}
                      onChange={(e) => togglePreference(item.field, e.target.checked)}
                      className="h-4 w-4 accent-[#6D48C5]"
                    />
                  </label>
                ))}

                <label
                  style={{
                    backgroundColor: dashboard.preferences.reliability_opted_out
                      ? 'var(--hasp-locked-soft)'
                      : 'var(--hasp-surface-muted)',
                    borderColor: dashboard.preferences.reliability_opted_out
                      ? 'var(--hasp-locked)'
                      : 'transparent',
                  }}
                  className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-xs font-semibold"
                >
                  <span className="flex items-center gap-2">
                    <EyeSlash size={16} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                    Opt out of reliability scoring (hide attendance band)
                  </span>
                  <input
                    type="checkbox"
                    checked={Boolean(dashboard.preferences.reliability_opted_out)}
                    disabled={savingPref !== null}
                    onChange={(e) => togglePreference('reliabilityOptedOut', e.target.checked)}
                    className="h-4 w-4 accent-[#6D48C5]"
                  />
                </label>
              </div>
            </MotionSurface>
          </div>

          {/* Right Column: Ticket History */}
          <div className="lg:col-span-7">
            <MotionSurface className="p-6">
              <div className="flex items-center justify-between">
                <h2 className="font-display text-xl">Commitment History</h2>
                <Link
                  href="/"
                  style={{ color: 'var(--hasp-locked)' }}
                  className="inline-flex items-center gap-1 text-xs font-semibold hover:underline"
                >
                  Browse events <ArrowRight size={13} weight="duotone" />
                </Link>
              </div>

              {dashboard.commitments.length === 0 ? (
                <div className="py-10 text-center text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
                  No commitments found for <span className="font-semibold">{dashboard.identifier}</span> yet.
                </div>
              ) : (
                <StaggerContainer className="mt-4 space-y-3">
                  {dashboard.commitments.map((c) => (
                    <StaggerItem key={c.commitment_id}>
                      <Link
                        href={`/commitments/${c.commitment_id}`}
                        style={{
                          backgroundColor: 'var(--hasp-surface-muted)',
                          borderColor: 'var(--hasp-border)',
                        }}
                        className="block rounded-2xl border p-4 transition-transform hover:-translate-y-0.5"
                      >
                        <div className="flex flex-wrap items-start justify-between gap-2">
                          <div>
                            <div className="font-display text-lg leading-snug">{c.event_title}</div>
                            <div className="mt-0.5 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                              {formatDateRange(c.event_starts_at, c.event_ends_at)} · {c.location_or_url}
                            </div>
                          </div>
                          <StatusPill state={c.state} />
                        </div>

                        <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                          <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-semibold" style={{ color: 'var(--hasp-locked)' }}>
                              {formatAssetAmount(c.deposit_amount_shannons, c.asset)}
                            </span>
                            {c.deposit_waived && (
                              <span
                                style={{
                                  backgroundColor: 'var(--hasp-released-soft)',
                                  color: 'var(--hasp-released)',
                                }}
                                className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-semibold"
                              >
                                <CheckCircle size={12} weight="duotone" /> Deposit Waived
                              </span>
                            )}
                            {c.experiment_arm === 'reminder_only' && (
                              <span className="rounded-full bg-white/60 px-2.5 py-0.5 font-medium dark:bg-black/25">
                                Control Arm (No Lock)
                              </span>
                            )}
                            {c.release_latency_ms !== null && (
                              <span className="font-mono" style={{ color: 'var(--hasp-released)' }}>
                                Released in {c.release_latency_ms} ms
                              </span>
                            )}
                          </div>

                          <span className="inline-flex items-center gap-1 font-semibold" style={{ color: 'var(--hasp-locked)' }}>
                            Open ticket <ArrowRight size={13} weight="duotone" />
                          </span>
                        </div>
                      </Link>
                    </StaggerItem>
                  ))}
                </StaggerContainer>
              )}
            </MotionSurface>
          </div>
        </div>
      )}
    </main>
  );
}
