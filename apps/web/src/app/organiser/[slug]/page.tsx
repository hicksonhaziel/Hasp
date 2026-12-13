'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  BellRinging,
  ChartBar,
  Check,
  CheckCircle,
  Copy,
  CopySimple,
  DownloadSimple,
  EnvelopeSimple,
  FileText,
  Flask,
  Gavel,
  Key,
  Laptop,
  MagnifyingGlass,
  PaperPlaneTilt,
  QrCode,
  Receipt,
  ShieldWarning,
  UsersThree,
  WifiSlash,
  XCircle,
} from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import {
  API_BASE,
  apiFetch,
  formatAssetAmount,
  formatDateRange,
  shortHash,
} from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface, StatusPill } from '@/components/MotionPrimitives';
import { QrScanner } from '@/components/QrScanner';

import { RoomBoard, type RoomCounts } from '@/components/RoomBoard';

interface AttendeeRow {
  registration_id: string;
  attendee_name: string;
  attendee_email: string | null;
  telegram_handle: string | null;
  registration_status: string;
  waitlist_position: number | null;
  commitment_id: string;
  commitment_state: string;
  grace_ends_at: string;
  release_latency_ms: number | null;
}

interface EventMeta {
  capacity: number;
  id: string;
  slug: string;
  title: string;
  status: string;
  asset: string;
  forfeit_policy: string;
  starts_at: string;
  ends_at: string;
  location_or_url: string;
  deposit_amount_shannons: string;
  credit_toward_bill?: boolean;
  experiment_enabled?: boolean;
  online_checkin_code?: string | null;
}

interface AnalyticsPayload {
  analytics: RoomCounts & {
    completedLockCohort: number;
    totalCommitments: number;
    totalRegistered: number;
    waitlisted: number;
    currentlyLocked: number;
    checkedInReleasedCount: number;
    forfeitCount: number;
    paidOutCount: number;
    lockConversionPct: number;
    showUpRatePct: number;
    avgReleaseMs: number | null;
    lockedShannons: string;
    releasedShannons: string;
    forfeitedShannons: string;
  };
  experimentComparison?: {
    deposit: { total: number; showedCount: number; noShowCount: number; showUpRatePct: number | null };
    reminderOnly: { total: number; showedCount: number; noShowCount: number; showUpRatePct: number | null };
    upliftPctPoints: number | null;
  };
}

interface OfflineCheckinItem {
  personalToken: string;
  queuedAt: string;
}

export default function OrganiserEventWorkbenchPage() {
  const { slug } = useParams<{ slug: string }>();
  const [tab, setTab] = useState<'attendees' | 'checkin' | 'resolution' | 'analytics'>('attendees');
  const [eventMeta, setEventMeta] = useState<EventMeta | null>(null);
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [updated, setUpdated] = useState('');
  const [analyticsData, setAnalyticsData] = useState<AnalyticsPayload | null>(null);
  const [venueQr, setVenueQr] = useState<{ token: string; expiresAtMs: number } | null>(null);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [staffTokenInput, setStaffTokenInput] = useState('');
  const [staffLink, setStaffLink] = useState<string | null>(null);
  const [customOnlineCode, setCustomOnlineCode] = useState('');
  const [revealedOnlineCode, setRevealedOnlineCode] = useState<string | null>(null);
  const [donationInvoice, setDonationInvoice] = useState('');
  const [digestEmail, setDigestEmail] = useState('');
  const [offlineQueue, setOfflineQueue] = useState<OfflineCheckinItem[]>([]);
  const [copiedToken, setCopiedToken] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const queueStorageKey = `hasp-offline-queue:${slug}`;

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (stateFilter !== 'ALL') qs.set('state', stateFilter);
      const [evDetail, attRes, qrRes, anaRes] = await Promise.all([
        apiFetch<{ event: EventMeta }>(`/api/events/${slug}`),
        apiFetch<{ attendees: AttendeeRow[] }>(`/api/events/${slug}/attendees?${qs.toString()}`),
        apiFetch<{ token: string; expiresAtMs: number }>(`/api/events/${slug}/venue-qr`),
        apiFetch<AnalyticsPayload>(`/api/events/${slug}/analytics`),
      ]);
      setEventMeta(evDetail.event);
      if (evDetail.event.online_checkin_code) {
        setRevealedOnlineCode(evDetail.event.online_checkin_code);
      }
      setAttendees(attRes.attendees);
      setVenueQr(qrRes);
      setAnalyticsData(anaRes);
      setUpdated(new Date().toLocaleTimeString());
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [slug, search, stateFilter]);

  useEffect(() => {
    void loadData();
    const timer = setInterval(() => void loadData(), 10_000);
    return () => clearInterval(timer);
  }, [loadData]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const raw = window.localStorage.getItem(queueStorageKey);
      if (raw) setOfflineQueue(JSON.parse(raw) as OfflineCheckinItem[]);
    } catch {
      // ignore storage errors
    }
  }, [queueStorageKey]);

  function persistQueue(items: OfflineCheckinItem[]) {
    setOfflineQueue(items);
    if (typeof window !== 'undefined') {
      window.localStorage.setItem(queueStorageKey, JSON.stringify(items));
    }
  }

  async function handleStaffScan(tokenValue: string) {
    const cleaned = tokenValue.trim();
    if (!cleaned.startsWith('hasp1.')) {
      setError('Invalid personal pass QR token (expected prefix hasp1.)');
      return;
    }
    const cmtId = cleaned.split('.')[1];
    setBusyId('staff-scan');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ releaseLatencyMs?: number }>(`/api/commitments/${cmtId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({
          method: 'staff_scan',
          personalToken: cleaned,
          staffId: 'organiser-workbench',
        }),
      });
      setMsg(`Checked in & released deposit in ${res.releaseLatencyMs ?? '—'} ms.`);
      setStaffTokenInput('');
      await loadData();
    } catch (err) {
      const isNetworkFailure =
        typeof navigator !== 'undefined' && (!navigator.onLine || String(err).includes('Failed to fetch'));
      if (isNetworkFailure) {
        persistQueue([...offlineQueue, { personalToken: cleaned, queuedAt: new Date().toISOString() }]);
        setMsg('Offline detected — queued check-in locally to sync later.');
      } else {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSyncQueue() {
    if (offlineQueue.length === 0) return;
    setBusyId('sync-queue');
    setError(null);
    try {
      const res = await apiFetch<{ processed: number }>(`/api/events/${slug}/checkin-batch`, {
        method: 'POST',
        body: JSON.stringify({ items: offlineQueue }),
      });
      persistQueue([]);
      setMsg(`Synced ${res.processed} queued check-ins.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleManualCheckin(commitmentId: string) {
    const reason = window.prompt('Enter mandatory override reason (audited):', 'Verified ID at door');
    if (!reason?.trim()) return;
    setBusyId(commitmentId);
    setError(null);
    try {
      await apiFetch(`/api/commitments/${commitmentId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ method: 'manual_override', overrideReason: reason.trim() }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleApplyCredit(commitmentId: string) {
    const billCkb = window.prompt('Enter total booking bill in CKB:', '5');
    if (!billCkb?.trim()) return;
    setBusyId(commitmentId);
    setError(null);
    try {
      const res = await apiFetch<{ creditAppliedRaw: string; remainingDueRaw: string }>(
        `/api/commitments/${commitmentId}/apply-credit`,
        { method: 'POST', body: JSON.stringify({ billTotalCkb: billCkb.trim() }) },
      );
      setMsg(
        `Applied ${formatAssetAmount(res.creditAppliedRaw, eventMeta?.asset ?? 'CKB')} deposit toward bill (remaining due: ${formatAssetAmount(res.remainingDueRaw, eventMeta?.asset ?? 'CKB')}).`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleForfeit(commitmentId: string) {
    setBusyId(commitmentId);
    setError(null);
    try {
      await apiFetch(`/api/commitments/${commitmentId}/forfeit`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'No-show settled after grace window' }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleForgive(commitmentId: string) {
    const reason = window.prompt('Reason for forgiving hold:', 'Attended online / excused');
    if (!reason?.trim()) return;
    setBusyId(commitmentId);
    setError(null);
    try {
      await apiFetch(`/api/commitments/${commitmentId}/forgive`, {
        method: 'POST',
        body: JSON.stringify({ reason: reason.trim() }),
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleBatchSettle() {
    setBusyId('batch-settle');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ settledCount: number; skippedCount: number }>(
        `/api/events/${slug}/settle-noshows`,
        { method: 'POST', body: '{}' },
      );
      setMsg(`Batch settle complete: ${res.settledCount} settled, ${res.skippedCount} skipped.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handlePolicyPayout() {
    setBusyId('policy-payout');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ policy: string; payoutsCreated: Array<{ kind: string; amountRaw: string }> }>(
        `/api/events/${slug}/policy-payout`,
        {
          method: 'POST',
          body: JSON.stringify(donationInvoice.trim() ? { donationInvoice: donationInvoice.trim() } : {}),
        },
      );
      setMsg(`Policy "${res.policy}" executed ${res.payoutsCreated.length} real Fiber payouts.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendDigest() {
    setBusyId('digest');
    setError(null);
    try {
      const res = await apiFetch<{ recipient: string }>(`/api/events/${slug}/digest`, {
        method: 'POST',
        body: JSON.stringify(digestEmail.trim() ? { email: digestEmail.trim() } : {}),
      });
      setMsg(`Post-event digest recorded & dispatched to ${res.recipient}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleGenerateStaffLink() {
    setBusyId('staff-link');
    setError(null);
    try {
      const res = await apiFetch<{ staffUrl: string; token: string }>(`/api/events/${slug}/staff-links`, {
        method: 'POST',
        body: JSON.stringify({ label: 'Door Team' }),
      });
      const fullUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}/organiser/staff?token=${res.token}`
          : res.staffUrl;
      setStaffLink(fullUrl);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleRevealOnlineCode() {
    setBusyId('online-code');
    setError(null);
    try {
      const res = await apiFetch<{ online_checkin_code: string }>(`/api/events/${slug}/online-code`, {
        method: 'POST',
        body: JSON.stringify(customOnlineCode.trim() ? { code: customOnlineCode.trim() } : {}),
      });
      setRevealedOnlineCode(res.online_checkin_code);
      setMsg(`Online check-in secret code active: ${res.online_checkin_code}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleSendReminders() {
    setBusyId('reminders');
    setError(null);
    try {
      const res = await apiFetch<{ remindersLogged: number }>(`/api/events/${slug}/reminders`, {
        method: 'POST',
        body: '{}',
      });
      setMsg(`Queued ${res.remindersLogged} attendee lock & check-in reminders.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleClone() {
    setBusyId('clone');
    setError(null);
    try {
      const res = await apiFetch<{ slug: string; title: string }>(`/api/events/${slug}/clone`, {
        method: 'POST',
        body: JSON.stringify({ shiftDays: 7 }),
      });
      setMsg(`Created recurring clone: ${res.title}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleCancelEvent() {
    if (!window.confirm('Cancel entire event and immediately release all locked Fiber holds?')) return;
    setBusyId('cancel-event');
    setError(null);
    try {
      const res = await apiFetch<{ releasedCount: number }>(`/api/events/${slug}/cancel`, {
        method: 'POST',
        body: JSON.stringify({ reason: 'Cancelled by organiser' }),
      });
      setMsg(`Event cancelled cleanly: ${res.releasedCount} holds released.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  const analytics = analyticsData?.analytics;
  const exp = analyticsData?.experimentComparison;
  const asset = eventMeta?.asset ?? 'CKB';

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs">
        <Link href="/organiser" style={{ color: 'var(--hasp-text-muted)' }} className="inline-flex items-center gap-1.5 hover:underline">
          <ArrowLeft size={14} weight="duotone" /> All Host Events
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <Link
            href={`/events/${slug}`}
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="rounded-xl border px-3 py-1.5 font-semibold"
          >
            Public Page
          </Link>
          <Link
            href={`/organiser/${slug}/qr`}
            style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
            className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold"
          >
            <QrCode size={14} weight="duotone" /> Fullscreen Door QR
          </Link>
          <Link
            href={`/organiser/${slug}/report`}
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
          >
            <FileText size={14} weight="duotone" /> Print Field Report
          </Link>
          <a
            href={`${API_BASE}/api/events/${slug}/export.csv`}
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
          >
            <DownloadSimple size={14} weight="duotone" /> Export CSV
          </a>
        </div>
      </div>

      <FadeInView>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <HaspAvatar role="organiser" size={46} />
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-mono text-xs font-semibold uppercase" style={{ color: 'var(--hasp-locked)' }}>
                  {eventMeta?.status ?? 'published'} · POLICY: {eventMeta?.forfeit_policy ?? 'organiser'}
                </span>
              </div>
              <h1 className="font-display text-2xl sm:text-3xl">{eventMeta?.title || slug}</h1>
              {eventMeta && (
                <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                  {formatDateRange(eventMeta.starts_at, eventMeta.ends_at)} ·{' '}
                  {formatAssetAmount(eventMeta.deposit_amount_shannons, asset)}
                </div>
              )}
            </div>
          </div>

          <button
            type="button"
            disabled={busyId !== null}
            onClick={handleClone}
            style={{
              backgroundColor: 'var(--hasp-surface)',
              borderColor: 'var(--hasp-border)',
            }}
            className="inline-flex items-center gap-1.5 rounded-2xl border px-4 py-2 text-xs font-semibold"
          >
            <CopySimple size={15} weight="duotone" /> Clone +7d Instance
          </button>
        </div>

        {analytics && eventMeta && <RoomBoard capacity={eventMeta.capacity} room={analytics} updated={updated} />}
        {analytics && (
          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MotionSurface className="p-4">
              <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                Locked Holds
              </div>
              <div className="mt-1 font-display text-2xl">{analytics.currentlyLocked}</div>
              <div className="font-mono text-[11px]" style={{ color: 'var(--hasp-locked)' }}>
                {formatAssetAmount(analytics.lockedShannons, asset)}
              </div>
            </MotionSurface>
            <MotionSurface className="p-4">
              <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                Checked in
              </div>
              <div className="mt-1 font-display text-2xl" style={{ color: 'var(--hasp-released)' }}>
                {analytics.checkedInReleasedCount}
              </div>
              <div className="font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                {analytics.showUpRatePct}% attendance · cancel RPC {analytics.avgReleaseMs ?? '—'} ms
              </div>
            </MotionSurface>
            <MotionSurface className="p-4">
              <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                Forfeits / Settled
              </div>
              <div className="mt-1 font-display text-2xl">{analytics.forfeitCount}</div>
              <div className="font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                {formatAssetAmount(analytics.forfeitedShannons, asset)}
              </div>
            </MotionSurface>
            <MotionSurface className="p-4">
              <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                Waitlist / Conv
              </div>
              <div className="mt-1 font-display text-2xl">{analytics.waitlisted}</div>
              <div className="font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                {analytics.lockConversionPct}% RSVP -&gt; Lock
              </div>
            </MotionSurface>
          </div>
        )}
      </FadeInView>

      {error && (
        <div style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }} className="mt-4 rounded-2xl p-3 text-xs font-medium">
          {error}
        </div>
      )}
      {msg && (
        <div style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }} className="mt-4 rounded-2xl p-3 text-xs font-semibold">
          {msg}
        </div>
      )}

      {/* Workbench Tabs */}
      <div
        style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
        className="mt-6 grid grid-cols-2 gap-1.5 rounded-2xl p-1.5 text-xs font-semibold sm:grid-cols-4"
      >
        {[
          { key: 'attendees' as const, label: 'Attendees', icon: UsersThree },
          { key: 'checkin' as const, label: 'Door & Online Check-In', icon: QrCode },
          { key: 'resolution' as const, label: 'Policies & Settlement', icon: Gavel },
          { key: 'analytics' as const, label: 'Analytics & A/B Study', icon: ChartBar },
        ].map((item) => {
          const Icon = item.icon;
          const active = tab === item.key;
          return (
            <button
              key={item.key}
              type="button"
              onClick={() => setTab(item.key)}
              style={{
                backgroundColor: active ? 'var(--hasp-surface)' : 'transparent',
                color: active ? 'var(--hasp-locked)' : 'var(--hasp-text-muted)',
              }}
              className="flex items-center justify-center gap-1.5 rounded-xl px-3 py-2.5"
            >
              <Icon size={15} weight="duotone" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>

      <AnimatePresence mode="wait">
        {tab === 'attendees' && (
          <motion.div
            key="attendees"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="mt-5"
          >
            <MotionSurface className="p-5">
              <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                <div className="relative flex-1">
                  <MagnifyingGlass size={15} weight="duotone" className="absolute left-3.5 top-1/2 -translate-y-1/2 opacity-60" />
                  <input
                    type="text"
                    value={search}
                    onChange={(e) => setSearch(e.target.value)}
                    placeholder="Search attendee name or email..."
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="w-full rounded-2xl border py-2 pl-9 pr-3 text-xs outline-none"
                  />
                </div>
                <select
                  value={stateFilter}
                  onChange={(e) => setStateFilter(e.target.value)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="rounded-2xl border px-3 py-2 text-xs font-medium"
                >
                  <option value="ALL">All States</option>
                  <option value="LOCKED">Locked</option>
                  <option value="RELEASED">Released</option>
                  <option value="FORFEITED">Forfeited</option>
                  <option value="PAID_OUT">Paid Out</option>
                  <option value="WAITLISTED">Waitlisted</option>
                </select>
              </div>

              <div className="mt-4 space-y-2.5">
                {attendees.length === 0 ? (
                  <div className="py-8 text-center text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                    No matching registrations found.
                  </div>
                ) : (
                  attendees.map((a) => (
                    <div
                      key={a.commitment_id}
                      style={{
                        backgroundColor: 'var(--hasp-surface-muted)',
                        borderColor: 'var(--hasp-border)',
                      }}
                      className="flex flex-col justify-between gap-3 rounded-2xl border p-3.5 sm:flex-row sm:items-center"
                    >
                      <div>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-sm">{a.attendee_name}</span>
                          <StatusPill state={a.commitment_state} />
                        </div>
                        <div className="mt-0.5 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                          {a.attendee_email || a.telegram_handle || 'No contact'} · Ticket{' '}
                          <Link href={`/commitments/${a.commitment_id}`} className="font-mono underline">
                            {shortHash(a.commitment_id, 6, 4)}
                          </Link>
                          {a.release_latency_ms !== null && ` · Released ${a.release_latency_ms} ms`}
                        </div>
                      </div>

                      <div className="flex flex-wrap gap-1.5 text-xs">
                        {a.commitment_state === 'LOCKED' && (
                          <>
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => handleManualCheckin(a.commitment_id)}
                              style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-semibold"
                            >
                              <CheckCircle size={14} weight="duotone" /> Check-In
                            </button>
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => handleForgive(a.commitment_id)}
                              style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
                              className="rounded-xl border px-2.5 py-1.5 font-semibold"
                            >
                              Forgive
                            </button>
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => handleForfeit(a.commitment_id)}
                              style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
                              className="rounded-xl px-2.5 py-1.5 font-semibold"
                            >
                              Forfeit
                            </button>
                          </>
                        )}
                        {eventMeta?.credit_toward_bill &&
                          ['LOCKED', 'CHECKED_IN', 'RELEASED'].includes(a.commitment_state) && (
                            <button
                              type="button"
                              disabled={busyId !== null}
                              onClick={() => handleApplyCredit(a.commitment_id)}
                              style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                              className="inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-semibold"
                            >
                              <Receipt size={14} weight="duotone" /> Apply Credit
                            </button>
                          )}
                      </div>
                    </div>
                  ))
                )}
              </div>
            </MotionSurface>
          </motion.div>
        )}

        {tab === 'checkin' && (
          <motion.div
            key="checkin"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="mt-5 grid gap-5 lg:grid-cols-2"
          >
            {/* Rotating Venue QR & Staff Scanner */}
            <MotionSurface className="p-5 space-y-4">
              <div className="flex items-center justify-between">
                <div className="font-display text-xl">Rotating Venue Door QR</div>
                <Link href={`/organiser/${slug}/qr`} style={{ color: 'var(--hasp-locked)' }} className="text-xs font-semibold underline">
                  Open Kiosk
                </Link>
              </div>
              {venueQr && (
                <div className="flex flex-col items-center gap-3 sm:flex-row">
                  <div className="rounded-2xl bg-white p-3 shadow-sm">
                    <QRCodeSVG value={venueQr.token} size={130} />
                  </div>
                  <div className="flex-1 text-xs space-y-2">
                    <div className="break-all rounded-xl p-2 font-mono text-[10px]" style={{ backgroundColor: 'var(--hasp-surface-muted)' }}>
                      {venueQr.token}
                    </div>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(venueQr.token).catch(() => undefined);
                        setCopiedToken(true);
                        setTimeout(() => setCopiedToken(false), 1500);
                      }}
                      style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                      className="inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-semibold"
                    >
                      {copiedToken ? <Check size={14} weight="duotone" /> : <Copy size={14} weight="duotone" />}
                      {copiedToken ? 'Copied Token' : 'Copy Rotating Token'}
                    </button>
                  </div>
                </div>
              )}

              <div className="border-t pt-4 space-y-3" style={{ borderColor: 'var(--hasp-border)' }}>
                <div className="font-semibold text-xs">Scan Attendee Personal QR</div>
                <QrScanner onScan={(val) => void handleStaffScan(val)} buttonLabel="Camera Scan Personal Pass" />
                <div className="flex gap-2">
                  <input
                    type="text"
                    value={staffTokenInput}
                    onChange={(e) => setStaffTokenInput(e.target.value)}
                    placeholder="Paste attendee hasp1... token"
                    style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                    className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs"
                  />
                  <button
                    type="button"
                    disabled={!staffTokenInput.trim()}
                    onClick={() => handleStaffScan(staffTokenInput)}
                    style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
                    className="rounded-xl px-4 py-2 text-xs font-semibold"
                  >
                    Scan
                  </button>
                </div>
                {offlineQueue.length > 0 && (
                  <button
                    type="button"
                    onClick={handleSyncQueue}
                    style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-xs font-semibold"
                  >
                    <WifiSlash size={15} weight="duotone" />
                    Sync {offlineQueue.length} Queued Check-In(s)
                  </button>
                )}
              </div>
            </MotionSurface>

            {/* Online Code, Scoped Staff Links & Reminders */}
            <div className="space-y-5">
              <MotionSurface className="p-5 space-y-3">
                <div className="flex items-center gap-2 font-display text-xl">
                  <Laptop size={19} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                  Online Session Check-In Code
                </div>
                <p className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                  Reveal a short code mid-stream so remote attendees unlock their deposit without scanning a physical door QR.
                </p>
                {revealedOnlineCode && (
                  <div
                    style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                    className="rounded-2xl px-4 py-3 text-center font-mono text-xl font-bold tracking-widest"
                  >
                    {revealedOnlineCode}
                  </div>
                )}
                <div className="flex gap-2 text-xs">
                  <input
                    type="text"
                    value={customOnlineCode}
                    onChange={(e) => setCustomOnlineCode(e.target.value.toUpperCase())}
                    placeholder="Custom code (blank = auto)"
                    style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                    className="flex-1 rounded-xl border px-3 py-2 font-mono uppercase"
                  />
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={handleRevealOnlineCode}
                    style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                    className="rounded-xl px-4 py-2 font-semibold"
                  >
                    Reveal / Rotate
                  </button>
                </div>
              </MotionSurface>

              <MotionSurface className="p-5 space-y-3 text-xs">
                <div className="flex items-center gap-2 font-display text-lg">
                  <Key size={18} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                  Scoped Staff Link & Reminders
                </div>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={handleGenerateStaffLink}
                    style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                    className="rounded-xl border px-3.5 py-2 font-semibold"
                  >
                    Generate Door Staff Token Link
                  </button>
                  <button
                    type="button"
                    disabled={busyId !== null}
                    onClick={handleSendReminders}
                    style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                    className="inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 font-semibold"
                  >
                    <BellRinging size={14} weight="duotone" /> Send Bulk Reminders
                  </button>
                </div>
                {staffLink && (
                  <div className="break-all rounded-xl p-2.5 font-mono text-[11px]" style={{ backgroundColor: 'var(--hasp-surface-muted)' }}>
                    <Link href={staffLink.replace(window.location.origin, '')} className="underline">
                      {staffLink}
                    </Link>
                  </div>
                )}
              </MotionSurface>
            </div>
          </motion.div>
        )}

        {tab === 'resolution' && (
          <motion.div
            key="resolution"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="mt-5 grid gap-5 lg:grid-cols-2"
          >
            <MotionSurface className="p-6 space-y-4 text-xs">
              <div className="flex items-center gap-2 font-display text-xl">
                <Gavel size={20} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                No-Show Settlement & Policy Payouts
              </div>
              <p style={{ color: 'var(--hasp-text-muted)' }}>
                Step 1: Settle expired no-show Fiber hold invoices. Step 2: Automatically route settled forfeits under policy{' '}
                <span className="font-mono font-semibold">{eventMeta?.forfeit_policy}</span> (organiser, kickbacks, or donation pool).
              </p>

              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={handleBatchSettle}
                  style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
                  className="rounded-2xl px-4 py-2.5 font-semibold"
                >
                  Settle Expired No-Shows
                </button>
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={handlePolicyPayout}
                  style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                  className="inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 font-semibold"
                >
                  <PaperPlaneTilt size={15} weight="duotone" />
                  Execute Policy Payouts ({eventMeta?.forfeit_policy})
                </button>
              </div>

              <div>
                <label className="font-semibold">Optional Explicit Donation Destination Invoice</label>
                <input
                  type="text"
                  value={donationInvoice}
                  onChange={(e) => setDonationInvoice(e.target.value)}
                  placeholder="Optional fibt1... invoice (blank uses sandbox pool)"
                  style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                  className="mt-1.5 w-full rounded-xl border px-3 py-2 font-mono"
                />
              </div>
            </MotionSurface>

            <MotionSurface className="p-6 space-y-4 text-xs">
              <div className="flex items-center gap-2 font-display text-xl">
                <EnvelopeSimple size={20} weight="duotone" style={{ color: 'var(--hasp-released)' }} />
                Post-Event Digest & Emergency Cancel
              </div>
              <div className="flex gap-2">
                <input
                  type="email"
                  value={digestEmail}
                  onChange={(e) => setDigestEmail(e.target.value)}
                  placeholder="Recipient email (optional, defaults to host)"
                  style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                  className="flex-1 rounded-xl border px-3 py-2"
                />
                <button
                  type="button"
                  disabled={busyId !== null}
                  onClick={handleSendDigest}
                  style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                  className="rounded-xl px-4 py-2 font-semibold"
                >
                  Send Digest
                </button>
              </div>

              <div className="border-t pt-4" style={{ borderColor: 'var(--hasp-border)' }}>
                <div className="font-semibold flex items-center gap-1.5" style={{ color: 'var(--hasp-danger)' }}>
                  <ShieldWarning size={16} weight="duotone" />
                  Cancel Event & Release All Holds
                </div>
                <p className="mt-1" style={{ color: 'var(--hasp-text-muted)' }}>
                  Cancels every locked Fiber Hold Invoice immediately so 100% of funds unlock back to attendees.
                </p>
                <button
                  type="button"
                  disabled={busyId !== null || eventMeta?.status === 'cancelled'}
                  onClick={handleCancelEvent}
                  style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
                  className="mt-3 inline-flex items-center gap-1.5 rounded-2xl px-4 py-2.5 font-semibold disabled:opacity-45"
                >
                  <XCircle size={15} weight="duotone" />
                  Cancel Event Now
                </button>
              </div>
            </MotionSurface>
          </motion.div>
        )}

        {tab === 'analytics' && (
          <motion.div
            key="analytics"
            initial={{ opacity: 0, y: 6 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -4 }}
            className="mt-5 grid gap-5 lg:grid-cols-2"
          >
            <MotionSurface className="p-6 space-y-4">
              <div className="font-display text-xl">Commitment Conversion Funnel</div>
              {analytics && (
                <div className="space-y-3 text-xs">
                  {[
                    { label: 'Total Registered', count: analytics.totalRegistered, pct: 100 },
                    {
                      label: 'Locked / Settled Cohort',
                      count: analytics.completedLockCohort,
                      pct: analytics.lockConversionPct,
                    },
                    {
                      label: 'Checked In & Released',
                      count: analytics.checkedInReleasedCount,
                      pct: analytics.showUpRatePct,
                    },
                  ].map((bar) => (
                    <div key={bar.label}>
                      <div className="flex justify-between font-medium">
                        <span>{bar.label}</span>
                        <span className="font-mono">{bar.count} ({bar.pct}%)</span>
                      </div>
                      <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="mt-1.5 h-2.5 overflow-hidden rounded-full">
                        <motion.div
                          initial={{ width: 0 }}
                          animate={{ width: `${bar.pct}%` }}
                          transition={{ duration: 0.6 }}
                          className="h-full rounded-full hasp-spectrum-bar"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </MotionSurface>

            <MotionSurface className="p-6 space-y-4">
              <div className="flex items-center gap-2 font-display text-xl">
                <Flask size={20} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                A/B Attendance Study
              </div>
              {exp && (exp.deposit.total > 0 || exp.reminderOnly.total > 0) ? (
                <div className="space-y-3 text-xs">
                  <div className="grid grid-cols-2 gap-3">
                    <div style={{ backgroundColor: 'var(--hasp-locked-soft)' }} className="rounded-2xl p-4">
                      <div className="font-semibold">Deposit Arm (Treatment)</div>
                      <div className="mt-1 font-display text-2xl">{exp.deposit.showUpRatePct === null ? 'No assignments' : exp.deposit.showUpRatePct + '%'}</div>
                      <div style={{ color: 'var(--hasp-text-muted)' }}>
                        {exp.deposit.showedCount}/{exp.deposit.total} showed
                      </div>
                    </div>
                    <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-4">
                      <div className="font-semibold">Reminder-Only Control</div>
                      <div className="mt-1 font-display text-2xl">{exp.reminderOnly.showUpRatePct === null ? 'No assignments' : exp.reminderOnly.showUpRatePct + '%'}</div>
                      <div style={{ color: 'var(--hasp-text-muted)' }}>
                        {exp.reminderOnly.showedCount}/{exp.reminderOnly.total} showed
                      </div>
                    </div>
                  </div>
                  <div style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }} className="rounded-2xl p-3 font-mono font-semibold">
                    {exp.upliftPctPoints === null ? 'Waiting for assignments in both groups.' :
                      `Observed difference of ${exp.upliftPctPoints} percentage points. Includes everyone assigned.`}
                  </div>
                </div>
              ) : (
                <p className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                  Enable the 50/50 A/B Study toggle when creating an event to measure show-up lift between refundable holds and reminder-only seats.
                </p>
              )}
            </MotionSurface>
          </motion.div>
        )}
      </AnimatePresence>
    </main>
  );
}
