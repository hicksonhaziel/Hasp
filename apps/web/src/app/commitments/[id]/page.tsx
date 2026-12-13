'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  ArrowLeft,
  CalendarPlus,
  CaretDown,
  CaretRight,
  Certificate,
  Check,
  CheckCircle,
  ClockCountdown,
  Copy,
  Flask,
  Laptop,
  LockSimple,
  LockSimpleOpen,
  QrCode,
  Receipt,
  ShieldCheck,
  Sparkle,
  Wallet,
  WarningCircle,
} from '@phosphor-icons/react';
import { getStatusMeta } from '@hasp/ui';
import { QRCodeSVG } from 'qrcode.react';
import {
  API_BASE,
  apiFetch,
  formatAssetAmount,
  formatDateRange,
  shortHash,
} from '@/lib/api';
import { bootBrowserFiberNode } from '@/lib/wasm-wallet';
import { HaspAvatar } from '@/components/HaspAvatar';
import { HaspMarkA } from '@/components/HaspMarkA';
import { MotionSurface, StatusPill } from '@/components/MotionPrimitives';
import { QrScanner } from '@/components/QrScanner';

interface CommitmentResponse {
  commitment: {
    id: string;
    state: string;
    registration_status: string;
    waitlist_position: number | null;
    claim_expires_at: string | null;
    event_mode: string;
    demoPayment: boolean;
    checkin_id: string | null;
    attendee_name: string;
    attendee_email: string | null;
    telegram_handle: string | null;
    experiment_arm: string | null;
    deposit_waived: boolean;
    waiver_reason: string | null;
    credit_applied_shannons: string | null;
    credit_toward_bill: boolean;
    hasOnlineCode: boolean;
    event_slug: string;
    event_title: string;
    event_status: string;
    event_starts_at: string;
    event_ends_at: string;
    location_or_url: string;
    grace_minutes: number;
    cancel_cutoff_hours: number;
    grace_ends_at: string;
    cancel_cutoff_at: string;
    deposit_amount_shannons: string;
    asset: string;
    payment_hash: string | null;
    invoice_expires_at: string | null;
    release_latency_ms: number | null;
    refund_fallback_used: boolean;
  };
  personalCheckinToken: string;
  invoice: {
    payment_hash: string;
    invoice_address: string;
    amount_raw: string;
    asset: string;
    fiber_status: string;
    final_expiry_at: string;
    channel_ref?: string | null;
  } | null;
  auditLog: Array<{
    id: number;
    from_state: string;
    to_state: string;
    action: string;
    reason: string | null;
    occurred_at: string;
  }>;
  attestation: {
    id: string;
    chain: string;
    tip_block_number: string | null;
    tip_block_hash: string | null;
    attestation_digest: string;
    tx_hash: string | null;
    status: string;
    created_at: string;
  } | null;
}

type LockTab = 'sandbox' | 'qr' | 'wasm';

export default function CommitmentTicketPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<CommitmentResponse | null>(null);
  const [lockTab, setLockTab] = useState<LockTab>('qr');
  const [venueToken, setVenueToken] = useState('');
  const [onlineCode, setOnlineCode] = useState('');
  const [showHood, setShowHood] = useState(false);
  const [showPersonalQr, setShowPersonalQr] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [copiedInv, setCopiedInv] = useState(false);
  const [copiedPersonal, setCopiedPersonal] = useState(false);
  const [wasmStatus, setWasmStatus] = useState<'idle' | 'booting' | 'ready' | 'error'>('idle');
  const [wasmInfo, setWasmInfo] = useState<{
    pubkey: string;
    channelsCount: number;
    bootTimeMs?: number;
    persistentStorage?: boolean;
  } | null>(null);
  const wasmFiberRef = useRef<Awaited<ReturnType<typeof bootBrowserFiberNode>>['fiber'] | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<CommitmentResponse>(`/api/commitments/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!data) return;
    if (data.commitment.state === 'LOCK_PENDING' || data.commitment.state === 'RELEASING') {
      const timer = setInterval(() => {
        apiFetch(`/api/commitments/${id}/sync`, { method: 'POST', body: '{}' })
          .then(() => load())
          .catch(() => undefined);
      }, 2500);
      return () => clearInterval(timer);
    }
  }, [data, id, load]);

  async function handleGetLockInvoice() {
    setBusy('invoice');
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/commitments/${id}/lock-invoice`, { method: 'POST', body: '{}' });
      await load();
      setNotice('Choose how to lock your deposit below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSyncStatus() {
    setBusy('sync');
    setError(null);
    try {
      await apiFetch(`/api/commitments/${id}/sync`, { method: 'POST', body: '{}' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSandboxPay() {
    setBusy('sandbox-pay');
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/commitments/${id}/sandbox-pay`, { method: 'POST', body: '{}' });
      await load();
      setNotice('Hold deposit locked cleanly inside Fiber channel!');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function submitVenueTokenCheckin(tokenValue: string) {
    setBusy('checkin');
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/commitments/${id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({
          method: 'venue_qr',
          venueToken: tokenValue.trim(),
          softSignals: {
            source: 'attendee-ticket',
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : 'unknown',
          },
        }),
      });
      await load();
      setNotice('Check-in recorded. See your ticket for the payment outcome.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleCheckin(e: React.FormEvent) {
    e.preventDefault();
    if (!venueToken.trim()) return;
    await submitVenueTokenCheckin(venueToken);
  }

  async function handleOnlineCodeCheckin(e: React.FormEvent) {
    e.preventDefault();
    if (!onlineCode.trim()) return;
    setBusy('online-code');
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/commitments/${id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({
          method: 'online_code',
          onlineCode: onlineCode.trim().toUpperCase(),
          softSignals: { source: 'online-workshop-code' },
        }),
      });
      await load();
      setNotice('Online code verified! Hold released back to your Fiber balance.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleOnlineHeartbeat() {
    setBusy('heartbeat');
    setError(null);
    try {
      await apiFetch(`/api/commitments/${id}/online-signal`, {
        method: 'POST',
        body: JSON.stringify({ signal: 'heartbeat' }),
      });
      setNotice('Presence heartbeat recorded for online attendance proof.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleAnchorAttestation() {
    setBusy('attestation');
    setError(null);
    try {
      await apiFetch(`/api/commitments/${id}/attestation`, { method: 'POST', body: '{}' });
      await load();
      setNotice('Attendance record saved off-chain.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleEarlyCancel() {
    setBusy('cancel');
    setError(null);
    setNotice(null);
    try {
      await apiFetch(`/api/commitments/${id}/cancel-early`, { method: 'POST', body: '{}' });
      await load();
      setNotice('Early cancellation recorded. Check the payment status below.');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleDropSeat() {
    setBusy('drop');
    setError(null);
    try {
      await apiFetch(`/api/commitments/${id}/drop-seat`, { method: 'POST', body: '{}' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleStartWasmWallet() {
    if (typeof window !== 'undefined' && !window.crossOriginIsolated) {
      window.location.reload();
      return;
    }
    setWasmStatus('booting');
    setError(null);
    try {
      const { fiber, metrics } = await bootBrowserFiberNode();
      const localHubWs = process.env.NEXT_PUBLIC_HUB_WS_ADDR ?? '/ip4/127.0.0.1/tcp/8228/ws';
      await fiber.connectPeer({ address: localHubWs, save: false }).catch(() => undefined);
      const chRes = await fiber.listChannels({});
      wasmFiberRef.current = fiber;
      setWasmInfo({
        pubkey: metrics.pubkey,
        channelsCount: chRes.channels.length,
        bootTimeMs: metrics.bootDurationMs,
        persistentStorage: metrics.persistedStorage ?? undefined,
      });
      setWasmStatus('ready');
    } catch (err) {
      setWasmStatus('error');
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleWasmPay() {
    if (!wasmFiberRef.current) return;
    setBusy('wasm-pay');
    setError(null);
    try {
      const invRes = await apiFetch<{ invoice: { invoice_address: string } }>(
        `/api/commitments/${id}/lock-invoice`,
        { method: 'POST', body: '{}' },
      );
      await wasmFiberRef.current.sendPayment({ invoice: invRes.invoice.invoice_address });
      await apiFetch(`/api/commitments/${id}/sync`, { method: 'POST', body: '{}' });
      await load();
    } catch (err) {
      setError(
        `Browser wallet payment failed: ${err instanceof Error ? err.message : String(err)}. (Open a funded channel first or use another Fiber wallet.)`,
      );
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-2xl px-4 py-12 text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
        {error ? `Error: ${error}` : 'Loading commitment pass...'}
      </main>
    );
  }

  const { commitment: c, personalCheckinToken, invoice, auditLog, attestation } = data;
  const statusMeta = getStatusMeta(c.state);
  const depositLabel = formatAssetAmount(c.deposit_amount_shannons, c.asset);
  const isNoDepositFlow = Boolean(c.event_mode === 'baseline_off' || c.deposit_waived || c.experiment_arm === 'reminder_only');
  const markState: 'locked' | 'released' = ['RELEASED', 'CANCELLED_EARLY', 'EXPIRED'].includes(
    c.state,
  )
    ? 'released'
    : 'locked';

  const awaitingLockWindow =
    !isNoDepositFlow && c.state === 'REGISTERED' && c.registration_status !== 'WAITLISTED';
  const needsLock =
    !isNoDepositFlow &&
    ['INVITED_TO_LOCK', 'LOCK_PENDING', 'LOCK_FAILED'].includes(c.state);
  const canCheckIn =
    c.state === 'LOCKED' ||
    (isNoDepositFlow && ['REGISTERED', 'INVITED_TO_LOCK'].includes(c.state));
  const isCheckedOrReleased = Boolean(c.checkin_id) && ['CHECKED_IN', 'RELEASING', 'RELEASED'].includes(c.state);
  const isTerminal = ['RELEASED', 'CANCELLED_EARLY', 'PAID_OUT', 'FORFEITED', 'EXPIRED'].includes(
    c.state,
  );
  const isOnlineEvent =
    c.hasOnlineCode ||
    c.location_or_url.toLowerCase().startsWith('http') ||
    c.location_or_url.toLowerCase().includes('zoom') ||
    c.location_or_url.toLowerCase().includes('meet');

  return (
    <main className="mx-auto max-w-2xl px-4 py-8 sm:px-6">
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs"
        style={{ color: 'var(--hasp-text-muted)' }}
      >
        <Link href={`/events/${c.event_slug}`} className="inline-flex items-center gap-1 hover:underline">
          <ArrowLeft size={14} weight="duotone" /> Event page
        </Link>
        <div className="flex flex-wrap items-center gap-3">
          <Link href="/me" className="underline">
            My Passport
          </Link>
          <a
            href={`${API_BASE}/api/events/${c.event_slug}/calendar.ics`}
            className="inline-flex items-center gap-1 underline"
          >
            <CalendarPlus size={14} weight="duotone" /> Add .ics
          </a>
          <Link href={`/organiser/${c.event_slug}`} className="underline">
            Host Console
          </Link>
        </div>
      </div>

      {/* Hero Ticket Status Card */}
      <MotionSurface className="overflow-hidden">
        <div className="h-1.5 w-full hasp-spectrum-bar" />
        <div className="p-6 sm:p-8">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <HaspMarkA framed state={markState} size={64} />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <StatusPill state={c.state} />
                  <span
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      color: 'var(--hasp-text-muted)',
                    }}
                    className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold"
                  >
                    {isNoDepositFlow ? 'No deposit' : depositLabel}
                  </span>
                </div>
                <h1 className="mt-2 font-display text-2xl leading-tight sm:text-3xl">
                  {isCheckedOrReleased && !invoice ? 'You checked in' : c.state === 'RELEASED' ? 'Deposit released' : statusMeta.headline}
                </h1>
              </div>
            </div>

            <div className="flex items-center gap-2.5">
              <HaspAvatar role="attendee" size={38} alt={c.attendee_name} />
              <div className="text-right text-xs">
                <div className="font-semibold">{c.attendee_name}</div>
                <div style={{ color: 'var(--hasp-text-muted)' }}>
                  {c.attendee_email || c.telegram_handle || 'Verified pass'}
                </div>
              </div>
            </div>
          </div>

          <div
            style={{
              backgroundColor: 'var(--hasp-surface-muted)',
              borderColor: 'var(--hasp-border)',
            }}
            className="mt-5 rounded-2xl border p-4 text-xs"
          >
            <div className="font-semibold text-sm">{c.event_title}</div>
            <div className="mt-1" style={{ color: 'var(--hasp-text-muted)' }}>
              {formatDateRange(c.event_starts_at, c.event_ends_at)} · {c.location_or_url}
            </div>
            <p className="mt-2 text-xs">Fiber testnet{c.asset === 'HUSD' ? ' · HUSD is a simulated stablecoin' : ''}</p>
            {c.demoPayment && <p className="mt-2 font-semibold">Demo event · Hasp can fund this lock with test tokens.</p>}
          </div>
          {c.state === 'RELEASED' && (
            <section className="ticket-stub text-sm" aria-label="Commitment receipt" aria-live="polite">
              <strong>{c.checkin_id ? 'You showed up.' : 'Your reservation was resolved.'}</strong>
              <p className="mt-2">{!invoice ? 'No deposit was required.' : invoice.fiber_status === 'Cancelled'
                ? `${depositLabel} hold cancelled. No payment was collected on this invoice.`
                : 'Check your wallet for the final payment outcome.'}</p>
              {invoice && <details>
                <summary>Payment details</summary>
                <p>Invoice status · {invoice.fiber_status}</p>
                {invoice.fiber_status === 'Cancelled' && c.release_latency_ms !== null &&
                  <p>Cancellation acknowledgement · {c.release_latency_ms} ms</p>}
                <p>Balance availability and fees are shown by the paying wallet.</p>
                <code className="text-xs">{invoice.payment_hash}</code>
              </details>}
            </section>
          )}

          {/* Differentiator notices */}
          <div className="mt-4 space-y-2.5">
            {c.deposit_waived && (
              <div
                style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                className="flex items-start gap-2.5 rounded-2xl p-3.5 text-xs font-medium"
              >
                <CheckCircle size={18} weight="duotone" className="shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">Loyalty Deposit Waiver Applied</div>
                  <div>{c.waiver_reason || 'Your high show-up record waived the deposit hold automatically.'}</div>
                </div>
              </div>
            )}

            {c.experiment_arm === 'reminder_only' && !c.deposit_waived && (
              <div
                style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                className="flex items-start gap-2.5 rounded-2xl p-3.5 text-xs font-medium"
              >
                <Flask size={18} weight="duotone" className="shrink-0 mt-0.5" />
                <div>
                  <div className="font-semibold">A/B Study: Reminder-Only Control Seat</div>
                  <div>No deposit lock is needed for this seat — just check in when you arrive.</div>
                </div>
              </div>
            )}

            {c.registration_status === 'WAITLISTED' && (
              <div
                style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                className="flex items-start gap-2.5 rounded-2xl p-3.5 text-xs"
              >
                <ClockCountdown size={18} weight="duotone" className="shrink-0 mt-0.5" style={{ color: 'var(--hasp-locked)' }} />
                <div>
                  <div className="font-semibold">
                    Waitlist Position #{c.waitlist_position ?? '—'}
                  </div>
                  <div style={{ color: 'var(--hasp-text-muted)' }}>
                    When a seat opens, Hasp automatically invites you with a timed claim link.
                  </div>
                </div>
              </div>
            )}

            {c.credit_applied_shannons && BigInt(c.credit_applied_shannons) > 0n && (
              <div
                style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
                className="flex items-center gap-2 rounded-2xl p-3.5 text-xs font-semibold"
              >
                <Receipt size={17} weight="duotone" />
                Appointment credit applied: {formatAssetAmount(c.credit_applied_shannons, c.asset)} toward your bill.
              </div>
            )}
          </div>

          {error && (
            <div
              style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }}
              className="mt-4 flex items-start gap-2 rounded-2xl p-3.5 text-xs font-medium"
            >
              <WarningCircle size={17} weight="duotone" className="shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {notice && (
            <div
              style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
              className="mt-4 flex items-start gap-2 rounded-2xl p-3.5 text-xs font-semibold"
            >
              <CheckCircle size={17} weight="duotone" className="shrink-0 mt-0.5" />
              <span>{notice}</span>
            </div>
          )}

          {/* AWAITING LOCK WINDOW NOTICE */}
          {awaitingLockWindow && (
            <div
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="mt-6 rounded-2xl border p-4 text-xs leading-relaxed"
            >
              <div className="font-semibold text-sm">Seat Reserved · Deposit Lock Opens Before Start</div>
              <p className="mt-1" style={{ color: 'var(--hasp-text-muted)' }}>
                Your reservation is saved! This event opens its refundable {depositLabel} lock window later before start time — watch for your email/Telegram reminder or refresh once the lock window opens.
              </p>
            </div>
          )}

          {/* LOCK STEP */}
          {needsLock && (
            <div className="mt-6 border-t pt-6" style={{ borderColor: 'var(--hasp-border)' }}>
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h2 className="font-display text-xl">Lock your refundable {depositLabel}</h2>
                  <p className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                    Pick how you want to settle the Fiber hold invoice — funds remain in your channel.
                  </p>
                </div>
              </div>

              {/* Lock Method Tabs */}
              <div
                style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                className="mt-4 flex flex-wrap gap-1.5 rounded-2xl p-1.5 text-xs font-semibold"
              >
                {[
                  { key: 'qr' as const, label: 'Fiber wallet', icon: QrCode },
                  ...(c.demoPayment ? [{ key: 'sandbox' as const, label: 'Demo funds', icon: Sparkle }] : []),
                  ...(process.env.NODE_ENV === 'development' && process.env.NEXT_PUBLIC_ENABLE_WALLET === 'true'
                    ? [{ key: 'wasm' as const, label: 'Browser wallet', icon: Wallet }] : []),
                ].map((tab) => {
                  const Icon = tab.icon;
                  const active = lockTab === tab.key;
                  return (
                    <button
                      key={tab.key}
                      type="button"
                      onClick={() => setLockTab(tab.key)}
                      style={{
                        backgroundColor: active ? 'var(--hasp-surface)' : 'transparent',
                        color: active ? 'var(--hasp-locked)' : 'var(--hasp-text-muted)',
                      }}
                      className="flex items-center justify-center gap-1.5 rounded-xl px-2 py-2 shadow-none transition-all"
                    >
                      <Icon size={15} weight="duotone" />
                      <span>{tab.label}</span>
                    </button>
                  );
                })}
              </div>

              <AnimatePresence mode="wait">
                {c.demoPayment && lockTab === 'sandbox' && (
                  <motion.div
                    key="sandbox"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-4 rounded-2xl border p-5"
                  >
                    <div className="font-semibold text-sm">Use Hasp’s test funds</div>
                    <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
                      Hasp controls the paying node. This uses real Fiber testnet payments and no personal funds.
                    </p>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={handleSandboxPay}
                      style={{
                        backgroundColor: 'var(--hasp-primary)',
                        color: 'var(--hasp-primary-text)',
                      }}
                      className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold disabled:opacity-50"
                    >
                      <LockSimple size={16} weight="duotone" />
                      {busy === 'sandbox-pay'
                        ? 'Routing hold payment across Fiber...'
                        : `Lock ${depositLabel} with demo funds`}
                    </button>
                  </motion.div>
                )}

                {lockTab === 'qr' && (
                  <motion.div
                    key="qr"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-4 rounded-2xl border p-5"
                  >
                    <div className="flex items-center justify-between gap-2">
                      <div className="font-semibold text-sm">Scan or copy into a compatible Fiber wallet</div>
                      {invoice?.channel_ref && (
                        <span className="font-mono text-[11px]" style={{ color: 'var(--hasp-locked)' }}>
                          {invoice.channel_ref}
                        </span>
                      )}
                    </div>

                    {!invoice ? (
                      <button
                        type="button"
                        disabled={busy !== null}
                        onClick={handleGetLockInvoice}
                        style={{
                          backgroundColor: 'var(--hasp-primary)',
                          color: 'var(--hasp-primary-text)',
                        }}
                        className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-3 text-xs font-semibold"
                      >
                        <QrCode size={16} weight="duotone" />
                        {busy === 'invoice' ? 'Generating hold invoice...' : 'Generate Fiber Hold Invoice'}
                      </button>
                    ) : (
                      <div className="mt-4 flex flex-col items-center gap-4 sm:flex-row">
                        <div className="rounded-2xl bg-white p-3 shadow-sm">
                          <QRCodeSVG value={invoice.invoice_address} size={148} />
                        </div>
                        <div className="w-full flex-1 space-y-2.5 text-xs">
                          <div className="break-all rounded-xl bg-white/60 p-2.5 font-mono text-[11px] dark:bg-black/30">
                            {invoice.invoice_address}
                          </div>
                          <div className="flex flex-wrap gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                navigator.clipboard?.writeText(invoice.invoice_address).catch(() => undefined);
                                setCopiedInv(true);
                                setTimeout(() => setCopiedInv(false), 1600);
                              }}
                              style={{
                                backgroundColor: 'var(--hasp-surface)',
                                borderColor: 'var(--hasp-border)',
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-2 font-semibold"
                            >
                              {copiedInv ? <Check size={14} weight="duotone" /> : <Copy size={14} weight="duotone" />}
                              {copiedInv ? 'Copied' : 'Copy Invoice'}
                            </button>
                            <button
                              type="button"
                              disabled={busy !== null}
                              onClick={handleSyncStatus}
                              style={{
                                backgroundColor: 'var(--hasp-locked-soft)',
                                color: 'var(--hasp-locked)',
                              }}
                              className="inline-flex items-center gap-1.5 rounded-xl px-3 py-2 font-semibold"
                            >
                              {busy === 'sync' ? 'Checking...' : 'Check Lock Status'}
                            </button>
                          </div>
                          <div style={{ color: 'var(--hasp-text-muted)' }}>
                            Auto-expires: {new Date(invoice.final_expiry_at).toLocaleString()}
                          </div>
                        </div>
                      </div>
                    )}
                  </motion.div>
                )}

                {lockTab === 'wasm' && (
                  <motion.div
                    key="wasm"
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    exit={{ opacity: 0, y: -4 }}
                    style={{
                      backgroundColor: 'var(--hasp-surface-muted)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="mt-4 rounded-2xl border p-5 text-xs"
                  >
                    <div className="font-semibold text-sm">Experimental browser wallet</div>
                    <p className="mt-1 leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
                      Run an isolated in-browser Fiber node right inside this tab and pay non-custodially from local storage.
                    </p>

                    {wasmStatus === 'idle' || wasmStatus === 'error' ? (
                      <button
                        type="button"
                        onClick={handleStartWasmWallet}
                        style={{
                          backgroundColor: 'var(--hasp-locked-soft)',
                          color: 'var(--hasp-locked)',
                        }}
                        className="mt-4 inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-semibold"
                      >
                        <Wallet size={15} weight="duotone" />
                        Boot Browser Fiber Node
                      </button>
                    ) : wasmStatus === 'booting' ? (
                      <div className="mt-4 font-mono">Booting @nervosnetwork/fiber-js WASM runtime...</div>
                    ) : (
                      <div className="mt-4 space-y-2.5">
                        <div className="rounded-xl bg-white/70 p-3 font-mono text-[11px] dark:bg-black/30">
                          <div>Pubkey: {shortHash(wasmInfo?.pubkey, 10, 8)}</div>
                          <div>
                            Boot: {wasmInfo?.bootTimeMs} ms · Channels: {wasmInfo?.channelsCount} · Persistent:{' '}
                            {String(wasmInfo?.persistentStorage ?? 'unknown')}
                          </div>
                        </div>
                        <button
                          type="button"
                          disabled={busy !== null}
                          onClick={handleWasmPay}
                          style={{
                            backgroundColor: 'var(--hasp-primary)',
                            color: 'var(--hasp-primary-text)',
                          }}
                          className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-semibold"
                        >
                          <LockSimple size={15} weight="duotone" />
                          {busy === 'wasm-pay' ? 'Paying from WASM...' : `Lock ${depositLabel} from WASM Node`}
                        </button>
                      </div>
                    )}
                  </motion.div>
                )}
              </AnimatePresence>
            </div>
          )}

          {/* CHECK-IN SECTION */}
          {canCheckIn && (
            <div className="mt-6 space-y-4 border-t pt-6" style={{ borderColor: 'var(--hasp-border)' }}>
              <div className="flex items-center justify-between">
                <div>
                  <h2 className="font-display text-xl">Check in at event → instant release</h2>
                  <p className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                    Grace window until {new Date(c.grace_ends_at).toLocaleTimeString()}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setShowPersonalQr((s) => !s)}
                  style={{ color: 'var(--hasp-locked)' }}
                  className="text-xs font-semibold underline"
                >
                  {showPersonalQr ? 'Hide my QR pass' : 'Show my QR pass'}
                </button>
              </div>

              {showPersonalQr && (
                <div
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="flex flex-col items-center gap-4 rounded-2xl border p-4 sm:flex-row"
                >
                  <div className="rounded-2xl bg-white p-3 shadow-sm">
                    <QRCodeSVG value={personalCheckinToken} size={136} />
                  </div>
                  <div className="flex-1 text-xs">
                    <div className="font-semibold text-sm">Personal Door Pass QR</div>
                    <p className="mt-1" style={{ color: 'var(--hasp-text-muted)' }}>
                      Show this code to door staff at check-in for instant one-scan deposit release.
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard?.writeText(personalCheckinToken).catch(() => undefined);
                        setCopiedPersonal(true);
                        setTimeout(() => setCopiedPersonal(false), 1600);
                      }}
                      style={{
                        backgroundColor: 'var(--hasp-surface)',
                        borderColor: 'var(--hasp-border)',
                      }}
                      className="mt-3 inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
                    >
                      {copiedPersonal ? <Check size={14} weight="duotone" /> : <Copy size={14} weight="duotone" />}
                      {copiedPersonal ? 'Copied Pass Token' : 'Copy Pass Token'}
                    </button>
                  </div>
                </div>
              )}

              {/* Venue QR scanner + paste */}
              <div
                style={{
                  backgroundColor: 'var(--hasp-surface-muted)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="rounded-2xl border p-4 space-y-3"
              >
                <div className="font-semibold text-xs">Scan Venue Door Kiosk QR (self check-in)</div>
                <QrScanner
                  buttonLabel="Open Camera to Scan Venue QR"
                  onScan={(val) => {
                    setVenueToken(val);
                    void submitVenueTokenCheckin(val);
                  }}
                />
                <form onSubmit={handleCheckin} className="flex flex-col gap-2 sm:flex-row">
                  <input
                    type="text"
                    value={venueToken}
                    onChange={(e) => setVenueToken(e.target.value)}
                    placeholder="Or paste rotating venue token..."
                    style={{
                      backgroundColor: 'var(--hasp-surface)',
                      borderColor: 'var(--hasp-border)',
                    }}
                    className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs outline-none"
                  />
                  <button
                    type="submit"
                    disabled={busy !== null || !venueToken.trim()}
                    style={{
                      backgroundColor: 'var(--hasp-primary)',
                      color: 'var(--hasp-primary-text)',
                    }}
                    className="rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    Verify & Release
                  </button>
                </form>
              </div>

              {/* Online Code & Presence Heartbeat (`CHK-08`) */}
              {isOnlineEvent && (
                <div
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="rounded-2xl border p-4 space-y-3"
                >
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 font-semibold text-xs">
                      <Laptop size={16} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                      Online Session Check-In Code
                    </div>
                    <button
                      type="button"
                      disabled={busy !== null}
                      onClick={handleOnlineHeartbeat}
                      style={{ color: 'var(--hasp-locked)' }}
                      className="text-xs font-semibold underline"
                    >
                      Signal active presence
                    </button>
                  </div>
                  <form onSubmit={handleOnlineCodeCheckin} className="flex flex-col gap-2 sm:flex-row">
                    <input
                      type="text"
                      value={onlineCode}
                      onChange={(e) => setOnlineCode(e.target.value.toUpperCase())}
                      placeholder="Enter host secret code (e.g. FIBER-92)"
                      style={{
                        backgroundColor: 'var(--hasp-surface)',
                        borderColor: 'var(--hasp-border)',
                      }}
                      className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs uppercase outline-none"
                    />
                    <button
                      type="submit"
                      disabled={busy !== null || !onlineCode.trim()}
                      style={{
                        backgroundColor: 'var(--hasp-locked-soft)',
                        color: 'var(--hasp-locked)',
                      }}
                      className="rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                    >
                      Submit Code
                    </button>
                  </form>
                </div>
              )}
            </div>
          )}

          {/* Off-chain attendance record Card */}
          {isCheckedOrReleased && (
            <div
              style={{
                backgroundColor: 'var(--hasp-released-soft)',
                color: 'var(--hasp-released)',
              }}
              className="mt-6 rounded-2xl p-4 text-xs"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2 font-semibold">
                  <Certificate size={18} weight="duotone" />
                  Off-chain attendance record
                </div>
                {!attestation && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={handleAnchorAttestation}
                    className="rounded-xl bg-white/80 px-3 py-1.5 font-semibold text-[#0F766E] shadow-sm"
                  >
                    {busy === 'attestation' ? 'Saving...' : 'Save record'}
                  </button>
                )}
              </div>
              {attestation ? (
                <div className="mt-2 space-y-1 font-mono text-[11px] opacity-90">
                  <div>
                    Tip Block: {attestation.tip_block_number ?? 'unavailable'} ({shortHash(attestation.tip_block_hash)})
                  </div>
                  <div>Digest: {shortHash(attestation.attestation_digest, 12, 10)}</div>
                </div>
              ) : (
                <p className="mt-1 opacity-90">
                  Save a digest with a CKB testnet block reference when available. No transaction is published.
                </p>
              )}
            </div>
          )}

          {/* Early Cancel & Drop Seat */}
          {!isTerminal && (
            <div
              style={{ borderColor: 'var(--hasp-border)' }}
              className="mt-6 flex flex-wrap items-center justify-between gap-3 border-t pt-5 text-xs"
            >
              <span style={{ color: 'var(--hasp-text-muted)' }}>
                Early cancel cutoff: {new Date(c.cancel_cutoff_at).toLocaleString()}
              </span>
              <div className="flex flex-wrap gap-2">
                {c.state === 'LOCKED' && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={handleEarlyCancel}
                    style={{
                      borderColor: 'var(--hasp-border)',
                      backgroundColor: 'var(--hasp-surface-muted)',
                    }}
                    className="inline-flex items-center gap-1.5 rounded-xl border px-3 py-1.5 font-semibold"
                  >
                    <LockSimpleOpen size={14} weight="duotone" />
                    Cancel Early & Release Deposit
                  </button>
                )}
                {c.registration_status === 'REGISTERED' && (c.state === 'REGISTERED' || c.state === 'INVITED_TO_LOCK') && (
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={handleDropSeat}
                    style={{
                      borderColor: 'var(--hasp-border)',
                      backgroundColor: 'var(--hasp-surface-muted)',
                    }}
                    className="rounded-xl border px-3 py-1.5 font-semibold"
                  >
                    Drop Reservation
                  </button>
                )}
              </div>
            </div>
          )}
        </div>
      </MotionSurface>

      {/* Expandable Technical Audit Log Drawer */}
      <MotionSurface className="mt-5 overflow-hidden">
        <button
          type="button"
          onClick={() => setShowHood((s) => !s)}
          className="flex w-full items-center justify-between px-6 py-4 text-left text-xs font-semibold"
        >
          <span className="flex items-center gap-2">
            <ShieldCheck size={17} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
            Under the Hood · Cryptographic Hold & Audit Trail
          </span>
          {showHood ? <CaretDown size={15} weight="duotone" /> : <CaretRight size={15} weight="duotone" />}
        </button>

        <AnimatePresence>
          {showHood && (
            <motion.div
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              className="overflow-hidden border-t px-6 py-4 text-xs"
              style={{ borderColor: 'var(--hasp-border)' }}
            >
              <div className="grid gap-2 font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                <div>Commitment ID: {c.id}</div>
                <div>Payment Hash: {c.payment_hash ?? 'Pending hold invoice'}</div>
                <div>Invoice Status: {invoice?.fiber_status ?? 'Not yet created'}</div>
                <div>Refund Fallback Used: {String(c.refund_fallback_used)}</div>
              </div>

              <div className="mt-4 space-y-2">
                <div className="font-semibold">State Transitions ({auditLog.length})</div>
                {auditLog.map((entry) => (
                  <div
                    key={entry.occurred_at + entry.action}
                    style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl px-3 py-2 font-mono text-[11px]"
                  >
                    <span>
                      {entry.from_state} -&gt; <strong>{entry.to_state}</strong> ({entry.action})
                    </span>
                    <span style={{ color: 'var(--hasp-text-muted)' }}>
                      {new Date(entry.occurred_at).toLocaleTimeString()}
                    </span>
                  </div>
                ))}
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </MotionSurface>
    </main>
  );
}
