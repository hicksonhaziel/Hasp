'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  BellRinging,
  ChartBar,
  CheckCircle,
  Key,
  MagnifyingGlass,
  QrCode,
  ShieldWarning,
  UsersThree,
  WifiSlash,
  XCircle,
} from '@phosphor-icons/react';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch, formatShannonsAsCkb } from '@/lib/api';
import { QrScanner } from '@/components/QrScanner';

interface AttendeeRow {
  registration_id: string;
  attendee_name: string;
  attendee_email: string | null;
  registration_status: string;
  waitlist_position: number | null;
  commitment_id: string;
  commitment_state: string;
  grace_ends_at: string;
  release_latency_ms: number | null;
}

interface AnalyticsPayload {
  analytics: {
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
}

interface OfflineCheckinItem {
  personalToken: string;
  queuedAt: string;
}

export default function OrganiserConsolePage() {
  const { slug } = useParams<{ slug: string }>();
  const [tab, setTab] = useState<'attendees' | 'checkin' | 'resolution' | 'analytics'>('attendees');
  const [eventTitle, setEventTitle] = useState('');
  const [eventStatus, setEventStatus] = useState('published');
  const [attendees, setAttendees] = useState<AttendeeRow[]>([]);
  const [analytics, setAnalytics] = useState<AnalyticsPayload['analytics'] | null>(null);
  const [venueQr, setVenueQr] = useState<{ token: string; expiresAtMs: number } | null>(null);
  const [search, setSearch] = useState('');
  const [stateFilter, setStateFilter] = useState('ALL');
  const [staffTokenInput, setStaffTokenInput] = useState('');
  const [staffLink, setStaffLink] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineCheckinItem[]>([]);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const queueStorageKey = `hasp-offline-queue:${slug}`;

  const loadData = useCallback(async () => {
    try {
      const qs = new URLSearchParams();
      if (search.trim()) qs.set('q', search.trim());
      if (stateFilter !== 'ALL') qs.set('state', stateFilter);
      const [attRes, qrRes, anaRes] = await Promise.all([
        apiFetch<{ event: { title: string; status: string }; attendees: AttendeeRow[] }>(
          `/api/events/${slug}/attendees?${qs.toString()}`,
        ),
        apiFetch<{ token: string; expiresAtMs: number }>(`/api/events/${slug}/venue-qr`),
        apiFetch<AnalyticsPayload>(`/api/events/${slug}/analytics`),
      ]);
      setEventTitle(attRes.event.title);
      setEventStatus(attRes.event.status);
      setAttendees(attRes.attendees);
      setVenueQr(qrRes);
      setAnalytics(anaRes.analytics);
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
    try {
      const raw = window.localStorage.getItem(queueStorageKey);
      if (raw) setOfflineQueue(JSON.parse(raw) as OfflineCheckinItem[]);
    } catch {
      // ignore storage errors
    }
  }, [queueStorageKey]);

  function persistQueue(next: OfflineCheckinItem[]) {
    setOfflineQueue(next);
    window.localStorage.setItem(queueStorageKey, JSON.stringify(next));
  }

  async function handlePersonalTokenCheckin(token: string) {
    const clean = token.trim();
    if (!clean.startsWith('hasp1.')) {
      setError('Invalid ticket QR format (expected hasp1.<commitmentId>.<sig>)');
      return;
    }
    const cmtId = clean.split('.')[1];
    setBusyId('scanner');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ releaseLatencyMs: number }>(`/api/commitments/${cmtId}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ method: 'staff_scan', personalToken: clean }),
      });
      setMsg(`Checked in & released deposit in ${res.releaseLatencyMs} ms!`);
      setStaffTokenInput('');
      await loadData();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      if (!navigator.onLine || message.includes('Failed to fetch')) {
        persistQueue([...offlineQueue, { personalToken: clean, queuedAt: new Date().toISOString() }]);
        setMsg('Offline mode: scan saved to local queue. Sync once back online.');
      } else {
        setError(message);
      }
    } finally {
      setBusyId(null);
    }
  }

  async function handleSyncOfflineQueue() {
    if (offlineQueue.length === 0) return;
    setBusyId('sync-queue');
    setError(null);
    try {
      const res = await apiFetch<{ processed: number }>(`/api/events/${slug}/checkin-batch`, {
        method: 'POST',
        body: JSON.stringify({ items: offlineQueue }),
      });
      persistQueue([]);
      setMsg(`Synced ${res.processed} queued offline check-ins.`);
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleManualCheckin(commitmentId: string) {
    const reason = window.prompt('Enter mandatory override reason (logged in audit trail):', 'Verified ID at door');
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
    const reason = window.prompt('Mandatory reason for forgiving hold:', 'Attended online / excused');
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
      setMsg(`Batch settle finished: ${res.settledCount} settled, ${res.skippedCount} skipped.`);
      await loadData();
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
    setMsg(null);
    try {
      const res = await apiFetch<{ releasedCount: number; cancelledUnpaidCount: number }>(
        `/api/events/${slug}/cancel`,
        { method: 'POST', body: JSON.stringify({ reason: 'Cancelled by organiser' }) },
      );
      setMsg(
        `Event cancelled: ${res.releasedCount} locked holds released on Fiber, ${res.cancelledUnpaidCount} unpaid RSVPs cleared.`,
      );
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleBulkReminders() {
    setBusyId('reminders');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ sentCount: number }>(`/api/events/${slug}/reminders`, {
        method: 'POST',
        body: '{}',
      });
      setMsg(`Queued ${res.sentCount} confirmation reminder emails.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  async function handleGenerateStaffLink() {
    setBusyId('staff-link');
    try {
      const res = await apiFetch<{ url: string }>(`/api/events/${slug}/staff-links`, {
        method: 'POST',
        body: JSON.stringify({ label: 'Door Volunteer' }),
      });
      setStaffLink(res.url);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusyId(null);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
        <Link href="/organiser" className="underline">
          ← Organiser Dashboard
        </Link>
        <div className="flex items-center gap-3">
          <Link href={`/organiser/${slug}/qr`} className="font-semibold underline">
            Full-Screen Projector QR
          </Link>
          <Link href={`/events/${slug}`} className="underline">
            Public RSVP page
          </Link>
        </div>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">{eventTitle || 'Organiser Console'}</h1>
          <div style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 font-mono text-xs">
            status: {eventStatus} · {attendees.length} matching records
          </div>
        </div>
        <button
          type="button"
          onClick={handleBulkReminders}
          disabled={busyId !== null}
          style={{ borderColor: 'var(--hasp-border)', backgroundColor: 'var(--hasp-surface)' }}
          className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
        >
          <BellRinging size={15} weight="duotone" />
          {busyId === 'reminders' ? 'Sending...' : 'Remind Unlocked'}
        </button>
      </div>

      {/* Console Sub-Nav Tabs */}
      <div className="mt-6 flex flex-wrap gap-2">
        {[
          { id: 'attendees', label: 'Attendees', icon: UsersThree },
          { id: 'checkin', label: 'Door Scanner & QR', icon: QrCode },
          { id: 'resolution', label: 'Resolution & Cancel', icon: ShieldWarning },
          { id: 'analytics', label: 'Analytics & Staff', icon: ChartBar },
        ].map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id as typeof tab)}
              style={{
                backgroundColor: active ? 'var(--hasp-primary)' : 'var(--hasp-surface)',
                color: active ? 'var(--hasp-primary-text)' : 'var(--hasp-text)',
                borderColor: 'var(--hasp-border)',
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold"
            >
              <Icon size={15} weight="duotone" />
              {t.label}
            </button>
          );
        })}
      </div>

      {msg && (
        <div
          style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
          className="mt-4 rounded-xl p-3 text-xs font-medium"
        >
          {msg}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {tab === 'attendees' && (
        <section
          style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
          className="mt-6 rounded-2xl border p-5"
        >
          <div className="flex flex-col gap-3 sm:flex-row">
            <div className="relative flex-1">
              <MagnifyingGlass
                size={15}
                weight="duotone"
                className="absolute left-3 top-2.5 opacity-60"
              />
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search attendee name or email..."
                style={{
                  backgroundColor: 'var(--hasp-bg)',
                  borderColor: 'var(--hasp-border)',
                  color: 'var(--hasp-text)',
                }}
                className="w-full rounded-xl border py-2 pl-9 pr-3 text-xs"
              />
            </div>
            <select
              value={stateFilter}
              onChange={(e) => setStateFilter(e.target.value)}
              style={{
                backgroundColor: 'var(--hasp-bg)',
                borderColor: 'var(--hasp-border)',
                color: 'var(--hasp-text)',
              }}
              className="rounded-xl border px-3 py-2 text-xs font-medium"
            >
              <option value="ALL">All states</option>
              <option value="LOCKED">Locked</option>
              <option value="WAITLISTED">Waitlisted</option>
              <option value="INVITED_TO_LOCK">Confirming</option>
              <option value="RELEASED">Released</option>
              <option value="NO_SHOW">No-show</option>
              <option value="FORFEITED">Forfeited</option>
            </select>
          </div>

          <div className="mt-4 divide-y" style={{ borderColor: 'var(--hasp-border)' }}>
            {attendees.map((a) => (
              <div
                key={a.commitment_id}
                className="flex flex-col justify-between gap-3 py-3 sm:flex-row sm:items-center"
              >
                <div>
                  <div className="font-semibold">{a.attendee_name}</div>
                  <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">
                    {a.attendee_email ?? 'No email'}
                    {a.waitlist_position ? ` · Waitlist #${a.waitlist_position}` : ''} ·{' '}
                    <a href={`/commitments/${a.commitment_id}`} className="underline">
                      Ticket
                    </a>
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="rounded-full border px-2.5 py-1 font-mono text-[11px] font-semibold"
                  >
                    {a.commitment_state}
                  </span>
                  {a.release_latency_ms && (
                    <span style={{ color: 'var(--hasp-released)' }} className="font-mono text-xs">
                      {a.release_latency_ms}ms
                    </span>
                  )}
                  {a.commitment_state === 'LOCKED' && (
                    <button
                      type="button"
                      onClick={() => handleManualCheckin(a.commitment_id)}
                      disabled={busyId === a.commitment_id}
                      style={{
                        backgroundColor: 'var(--hasp-released)',
                        color: '#FFFFFF',
                      }}
                      className="rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50"
                    >
                      Manual Check-in
                    </button>
                  )}
                  {(a.commitment_state === 'LOCKED' || a.commitment_state === 'NO_SHOW') && (
                    <button
                      type="button"
                      onClick={() => handleForfeit(a.commitment_id)}
                      disabled={busyId === a.commitment_id}
                      style={{ borderColor: 'var(--hasp-border)' }}
                      className="rounded-lg border px-3 py-1.5 text-xs font-medium disabled:opacity-50"
                    >
                      Forfeit
                    </button>
                  )}
                </div>
              </div>
            ))}
            {attendees.length === 0 && (
              <div style={{ color: 'var(--hasp-text-muted)' }} className="py-8 text-center text-xs">
                No attendees match this filter.
              </div>
            )}
          </div>
        </section>
      )}

      {tab === 'checkin' && (
        <div className="mt-6 grid gap-6 md:grid-cols-2">
          <section
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="space-y-4 rounded-2xl border p-5"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold">Scan Attendee Personal QR</h2>
              {offlineQueue.length > 0 && (
                <button
                  type="button"
                  onClick={handleSyncOfflineQueue}
                  className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900"
                >
                  <WifiSlash size={13} weight="duotone" /> Sync {offlineQueue.length} offline
                </button>
              )}
            </div>

            <QrScanner
              buttonLabel="Open Staff Camera Scanner"
              onScan={(val) => void handlePersonalTokenCheckin(val)}
            />

            <form
              onSubmit={(e) => {
                e.preventDefault();
                void handlePersonalTokenCheckin(staffTokenInput);
              }}
              className="flex gap-2"
            >
              <input
                value={staffTokenInput}
                onChange={(e) => setStaffTokenInput(e.target.value)}
                placeholder="Or paste hasp1.<id>.<sig>"
                style={{
                  backgroundColor: 'var(--hasp-bg)',
                  borderColor: 'var(--hasp-border)',
                  color: 'var(--hasp-text)',
                }}
                className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs"
              />
              <button
                type="submit"
                disabled={busyId !== null || !staffTokenInput.trim()}
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                <CheckCircle size={15} weight="duotone" /> Scan
              </button>
            </form>
          </section>

          {venueQr && (
            <section
              style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
              className="flex flex-col items-center justify-center gap-3 rounded-2xl border p-5 text-center"
            >
              <div className="text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-locked)' }}>
                Rotating 30s Venue QR (CHK-01)
              </div>
              <div className="rounded-2xl bg-white p-3">
                <QRCodeSVG value={venueQr.token} size={170} />
              </div>
              <code className="font-mono text-xs font-bold">{venueQr.token}</code>
              <Link href={`/organiser/${slug}/qr`} className="text-xs underline">
                Open full-screen projector display →
              </Link>
            </section>
          )}
        </div>
      )}

      {tab === 'resolution' && (
        <section className="mt-6 space-y-6">
          <div
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="rounded-2xl border p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="text-sm font-semibold">No-Show Resolution Centre</h2>
                <p style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">
                  Review commitments past grace window. Settle forfeit or forgive with mandatory audit reason.
                </p>
              </div>
              <button
                type="button"
                onClick={handleBatchSettle}
                disabled={busyId !== null}
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
              >
                {busyId === 'batch-settle' ? 'Settling...' : 'Batch Settle Eligible No-Shows'}
              </button>
            </div>

            <div className="mt-4 divide-y" style={{ borderColor: 'var(--hasp-border)' }}>
              {attendees
                .filter((a) => ['LOCKED', 'NO_SHOW', 'DISPUTED', 'FORFEITED'].includes(a.commitment_state))
                .map((a) => (
                  <div key={a.commitment_id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                    <div>
                      <div className="text-sm font-semibold">{a.attendee_name}</div>
                      <div style={{ color: 'var(--hasp-text-muted)' }} className="font-mono text-[11px]">
                        {a.commitment_state} · grace ended {new Date(a.grace_ends_at).toLocaleString()}
                      </div>
                    </div>
                    <div className="flex gap-2">
                      {(a.commitment_state === 'LOCKED' || a.commitment_state === 'NO_SHOW') && (
                        <>
                          <button
                            type="button"
                            onClick={() => handleForgive(a.commitment_id)}
                            disabled={busyId !== null}
                            style={{
                              backgroundColor: 'var(--hasp-released-soft)',
                              color: 'var(--hasp-released)',
                            }}
                            className="rounded-lg px-3 py-1.5 text-xs font-semibold"
                          >
                            Forgive & Release
                          </button>
                          <button
                            type="button"
                            onClick={() => handleForfeit(a.commitment_id)}
                            disabled={busyId !== null}
                            style={{ borderColor: 'var(--hasp-border)' }}
                            className="rounded-lg border px-3 py-1.5 text-xs font-semibold"
                          >
                            Settle Forfeit
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
            </div>
          </div>

          <div
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5"
          >
            <div>
              <h2 className="text-sm font-semibold text-red-600">Emergency / Event Cancellation</h2>
              <p style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">
                Cancels the event and triggers immediate <code className="font-mono">cancel_invoice</code> on all active Fiber holds.
              </p>
            </div>
            <button
              type="button"
              onClick={handleCancelEvent}
              disabled={busyId !== null || eventStatus === 'cancelled'}
              className="inline-flex items-center gap-1.5 rounded-xl border border-red-300 bg-red-50 px-4 py-2 text-xs font-semibold text-red-700 disabled:opacity-40"
            >
              <XCircle size={16} weight="duotone" />
              {eventStatus === 'cancelled' ? 'Event Cancelled' : 'Cancel Event & Release All Holds'}
            </button>
          </div>
        </section>
      )}

      {tab === 'analytics' && (
        <section className="mt-6 space-y-6">
          {analytics && (
            <div className="grid gap-4 sm:grid-cols-4">
              <div style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }} className="rounded-2xl border p-4">
                <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">Lock Conversion</div>
                <div className="mt-1 font-mono text-2xl font-bold">{analytics.lockConversionPct}%</div>
              </div>
              <div style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }} className="rounded-2xl border p-4">
                <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">Show-Up Rate</div>
                <div className="mt-1 font-mono text-2xl font-bold">{analytics.showUpRatePct}%</div>
              </div>
              <div style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }} className="rounded-2xl border p-4">
                <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">Currently Locked</div>
                <div className="mt-1 font-mono text-2xl font-bold">{formatShannonsAsCkb(analytics.lockedShannons)}</div>
              </div>
              <div style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }} className="rounded-2xl border p-4">
                <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">Avg Release</div>
                <div className="mt-1 font-mono text-2xl font-bold">
                  {analytics.avgReleaseMs !== null ? `${analytics.avgReleaseMs}ms` : '—'}
                </div>
              </div>
            </div>
          )}

          <div
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="rounded-2xl border p-5"
          >
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div>
                <h2 className="flex items-center gap-1.5 text-sm font-semibold">
                  <Key size={16} weight="duotone" /> Door Staff Check-In Link (No Financial Access)
                </h2>
                <p style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">
                  Share with volunteers to run check-in only. Financial settle/cancel/payouts stay blocked (`403`).
                </p>
              </div>
              <button
                type="button"
                onClick={handleGenerateStaffLink}
                disabled={busyId !== null}
                style={{ borderColor: 'var(--hasp-border)', backgroundColor: 'var(--hasp-surface-muted)' }}
                className="rounded-xl border px-3.5 py-2 text-xs font-semibold"
              >
                Generate Staff Link
              </button>
            </div>
            {staffLink && (
              <div
                style={{ backgroundColor: 'var(--hasp-bg)', borderColor: 'var(--hasp-border)' }}
                className="mt-3 break-all rounded-xl border p-3 font-mono text-xs"
              >
                {staffLink}
              </div>
            )}
          </div>
        </section>
      )}
    </main>
  );
}
