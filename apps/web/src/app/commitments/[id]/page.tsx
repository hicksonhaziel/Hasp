'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  CalendarPlus,
  CaretDown,
  CaretRight,
  CheckCircle,
  ClockCountdown,
  Copy,
  Info,
  LockSimple,
  LockSimpleOpen,
  QrCode,
  Sparkle,
  Ticket,
  Wallet,
  WarningCircle,
} from '@phosphor-icons/react';
import { getStatusMeta } from '@hasp/ui';
import { QRCodeSVG } from 'qrcode.react';
import { API_BASE, apiFetch, formatShannonsAsCkb } from '@/lib/api';
import { bootBrowserFiberNode } from '@/lib/wasm-wallet';
import { HaspMarkA } from '@/components/HaspMarkA';
import { QrScanner } from '@/components/QrScanner';

interface CommitmentResponse {
  commitment: {
    id: string;
    state: string;
    registration_status: string;
    waitlist_position: number | null;
    claim_expires_at: string | null;
    attendee_name: string;
    attendee_email: string | null;
    event_slug: string;
    event_title: string;
    event_status: string;
    event_starts_at: string;
    event_ends_at: string;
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
    fiber_status: string;
    final_expiry_at: string;
  } | null;
  auditLog: Array<{
    id: number;
    from_state: string;
    to_state: string;
    action: string;
    reason: string | null;
    occurred_at: string;
  }>;
}

export default function CommitmentTicketPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<CommitmentResponse | null>(null);
  const [venueToken, setVenueToken] = useState('');
  const [showHood, setShowHood] = useState(false);
  const [showPersonalQr, setShowPersonalQr] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [copiedInv, setCopiedInv] = useState(false);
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
    try {
      await apiFetch(`/api/commitments/${id}/lock-invoice`, { method: 'POST', body: '{}' });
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
    try {
      await apiFetch(`/api/commitments/${id}/sandbox-pay`, { method: 'POST', body: '{}' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function submitVenueTokenCheckin(tokenValue: string) {
    setBusy('checkin');
    setError(null);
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

  async function handleEarlyCancel() {
    setBusy('cancel');
    setError(null);
    try {
      await apiFetch(`/api/commitments/${id}/cancel-early`, { method: 'POST', body: '{}' });
      await load();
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
        `Browser wallet payment failed: ${err instanceof Error ? err.message : String(err)}. (Open a funded channel first or use Path B / Path C below.)`,
      );
    } finally {
      setBusy(null);
    }
  }

  if (!data) {
    return (
      <main className="mx-auto max-w-xl px-4 py-12 text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
        {error ? `Error: ${error}` : 'Loading commitment ticket...'}
      </main>
    );
  }

  const { commitment: c, personalCheckinToken, invoice, auditLog } = data;
  const statusMeta = getStatusMeta(c.state);
  const depositLabel = formatShannonsAsCkb(c.deposit_amount_shannons);
  const autoReturnDate = c.invoice_expires_at
    ? new Date(c.invoice_expires_at).toLocaleString()
    : 'after event expiry';
  const markState: 'locked' | 'released' =
    c.state === 'RELEASED' || c.state === 'CANCELLED_EARLY' || c.state === 'EXPIRED'
      ? 'released'
      : 'locked';

  return (
    <main className="mx-auto max-w-xl px-4 py-8 sm:px-6">
      <div
        className="mb-5 flex flex-wrap items-center justify-between gap-2 text-xs"
        style={{ color: 'var(--hasp-text-muted)' }}
      >
        <Link href={`/events/${c.event_slug}`} className="hover:underline">
          ← Event page
        </Link>
        <div className="flex items-center gap-3">
          <a
            href={`${API_BASE}/api/events/${c.event_slug}/calendar.ics`}
            className="inline-flex items-center gap-1 underline"
          >
            <CalendarPlus size={14} weight="duotone" /> Add .ics
          </a>
          <Link href={`/organiser/${c.event_slug}`} className="underline">
            Organiser console
          </Link>
        </div>
      </div>

      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="rounded-3xl border p-6 shadow-sm sm:p-8"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div
              style={{ backgroundColor: '#11131A' }}
              className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl"
            >
              <HaspMarkA state={markState} size={26} />
            </div>
            <div>
              <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs font-medium">
                {c.event_title} · {c.attendee_name}
              </div>
              <div className="text-xs font-semibold">
                {new Date(c.event_starts_at).toLocaleString()}
              </div>
            </div>
          </div>

          <span
            style={{
              backgroundColor:
                c.state === 'RELEASED' || c.state === 'EXPIRED'
                  ? 'var(--hasp-released-soft)'
                  : c.state === 'LOCKED'
                    ? 'var(--hasp-locked-soft)'
                    : 'var(--hasp-forfeited-soft)',
              color:
                c.state === 'RELEASED' || c.state === 'EXPIRED'
                  ? 'var(--hasp-released)'
                  : c.state === 'LOCKED'
                    ? 'var(--hasp-locked)'
                    : 'var(--hasp-forfeited)',
            }}
            className="shrink-0 whitespace-nowrap rounded-full px-3 py-1 font-mono text-xs font-semibold"
          >
            {statusMeta.label}
          </span>
        </div>

        <h1 className="font-display mt-5 text-2xl font-bold sm:text-3xl">
          {c.state === 'RELEASED'
            ? `Deposit returned (${depositLabel})`
            : c.state === 'LOCKED'
              ? `${depositLabel} locked for your spot`
              : c.state === 'FORFEITED' || c.state === 'PAID_OUT'
                ? `Deposit settled (${depositLabel})`
                : `${statusMeta.headline} (${depositLabel})`}
        </h1>

        {c.refund_fallback_used && (
          <div className="mt-3 rounded-xl border border-amber-300/70 bg-amber-50/70 p-3 text-xs text-amber-900">
            <strong>Refund fallback active (ENG-07):</strong> Released via return Fiber payment.
          </div>
        )}

        {/* RELEASED signature state */}
        {c.state === 'RELEASED' && (
          <div
            style={{
              backgroundColor: 'var(--hasp-released-soft)',
              borderColor: 'var(--hasp-released)',
              color: 'var(--hasp-released)',
            }}
            className="mt-4 flex items-start gap-3 rounded-2xl border p-4 text-sm"
          >
            <LockSimpleOpen size={22} weight="duotone" className="mt-0.5 shrink-0" />
            <div>
              <strong>Latch swung open!</strong> Returned with zero network fee
              {c.release_latency_ms ? ` in ${c.release_latency_ms} ms` : ''}.
            </div>
          </div>
        )}

        {/* WAITLISTED state */}
        {c.state === 'WAITLISTED' && (
          <div
            style={{
              backgroundColor: 'var(--hasp-surface-muted)',
              borderColor: 'var(--hasp-border)',
            }}
            className="mt-4 rounded-2xl border p-4 text-xs"
          >
            <div className="flex items-center gap-2 font-semibold">
              <ClockCountdown size={18} weight="duotone" />
              Waitlist position #{c.waitlist_position ?? '?'}
            </div>
            <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1">
              No wallet needed yet. If another seat opens, we promote you automatically with a 2-hour
              claim window.
            </p>
          </div>
        )}

        {/* REGISTERED (before lock window opens) */}
        {c.state === 'REGISTERED' && (
          <div className="mt-4 space-y-3">
            <div
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="rounded-2xl border p-4 text-xs"
            >
              <div className="font-semibold">Seat reserved cleanly!</div>
              <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1">
                Your confirmation & lock window will open shortly before the event. You can drop this
                unpaid seat anytime so someone on the waitlist can take it.
              </p>
            </div>
            <button
              type="button"
              onClick={handleDropSeat}
              disabled={busy !== null}
              style={{ borderColor: 'var(--hasp-border)' }}
              className="w-full rounded-xl border py-2.5 text-xs font-medium disabled:opacity-50"
            >
              {busy === 'drop' ? 'Releasing seat...' : 'Cancel RSVP (free spot for waitlist)'}
            </button>
          </div>
        )}

        {/* INVITED_TO_LOCK / LOCK_PENDING / LOCK_FAILED (3 Wallet Paths) */}
        {(c.state === 'INVITED_TO_LOCK' ||
          c.state === 'LOCK_PENDING' ||
          c.state === 'LOCK_FAILED') && (
          <div className="mt-5 space-y-4">
            {c.registration_status === 'PROMOTED' && c.claim_expires_at && (
              <div
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  borderColor: 'var(--hasp-locked)',
                  color: 'var(--hasp-locked)',
                }}
                className="rounded-xl border p-3 text-xs font-medium"
              >
                Waitlist promotion active! Lock before{' '}
                <span className="font-mono">{new Date(c.claim_expires_at).toLocaleTimeString()}</span>{' '}
                to claim your spot.
              </div>
            )}

            {/* Path C (Sandbox Demo) */}
            <button
              type="button"
              onClick={handleSandboxPay}
              disabled={busy !== null}
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="flex w-full items-center justify-center gap-2 rounded-xl py-3 text-sm font-semibold transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <Sparkle size={18} weight="duotone" />
              {busy === 'sandbox-pay'
                ? 'Locking on Fiber testnet...'
                : 'Path C: One-Click Sandbox Lock (Real Testnet)'}
            </button>

            {/* Path A (Browser WASM) */}
            <div
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="rounded-2xl border p-4"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide">
                  <Wallet size={16} weight="duotone" />
                  Path A: Built-in Browser Fiber Wallet (WASM)
                </div>
                {wasmStatus === 'ready' && (
                  <span
                    style={{
                      backgroundColor: 'var(--hasp-released-soft)',
                      color: 'var(--hasp-released)',
                    }}
                    className="rounded-full px-2 py-0.5 text-[10px] font-semibold"
                  >
                    Node Ready ({Math.round(wasmInfo?.bootTimeMs ?? 0)} ms)
                  </span>
                )}
              </div>

              {wasmStatus !== 'ready' ? (
                <button
                  type="button"
                  onClick={handleStartWasmWallet}
                  disabled={wasmStatus === 'booting' || busy !== null}
                  style={{
                    backgroundColor: 'var(--hasp-surface)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-3 w-full rounded-xl border py-2.5 text-xs font-semibold disabled:opacity-50"
                >
                  {wasmStatus === 'booting'
                    ? 'Starting Browser WASM Node (~6s)...'
                    : 'Boot Built-in WASM Wallet'}
                </button>
              ) : (
                <div className="mt-3 space-y-2 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                  <div className="break-all font-mono text-[11px]">
                    pubkey: {wasmInfo?.pubkey}
                  </div>
                  <div>
                    Open channels: {wasmInfo?.channelsCount ?? 0} · Persistent storage:{' '}
                    {wasmInfo?.persistentStorage ? 'enabled' : 'session'}
                  </div>
                  <button
                    type="button"
                    onClick={handleWasmPay}
                    disabled={busy !== null}
                    style={{
                      backgroundColor: 'var(--hasp-primary)',
                      color: 'var(--hasp-primary-text)',
                    }}
                    className="w-full rounded-xl py-2.5 text-xs font-semibold disabled:opacity-50"
                  >
                    {busy === 'wasm-pay'
                      ? 'Paying from Browser Node...'
                      : `Lock ${depositLabel} from Browser Wallet`}
                  </button>
                </div>
              )}
            </div>

            {/* Path B (Standard Invoice QR) */}
            {!invoice ? (
              <button
                type="button"
                onClick={handleGetLockInvoice}
                disabled={busy !== null}
                style={{ borderColor: 'var(--hasp-border)' }}
                className="w-full rounded-xl border py-2.5 text-xs font-semibold disabled:opacity-50"
              >
                {busy === 'invoice' ? 'Generating hold invoice...' : 'Path B: Generate Hold Invoice QR'}
              </button>
            ) : (
              <div
                style={{
                  backgroundColor: 'var(--hasp-surface-muted)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="space-y-3 rounded-2xl border p-4"
              >
                <div className="flex items-center justify-between text-xs font-semibold uppercase tracking-wide">
                  <span className="flex items-center gap-1.5">
                    <QrCode size={16} weight="duotone" /> Path B: External Fiber Wallet
                  </span>
                  <button
                    type="button"
                    onClick={() => {
                      navigator.clipboard?.writeText(invoice.invoice_address).catch(() => undefined);
                      setCopiedInv(true);
                      setTimeout(() => setCopiedInv(false), 1800);
                    }}
                    className="inline-flex items-center gap-1 underline"
                  >
                    <Copy size={13} weight="duotone" /> {copiedInv ? 'Copied' : 'Copy'}
                  </button>
                </div>
                <div className="flex justify-center rounded-xl bg-white p-4">
                  <QRCodeSVG value={invoice.invoice_address} size={172} />
                </div>
                <div
                  style={{
                    backgroundColor: 'var(--hasp-surface)',
                    color: 'var(--hasp-text-muted)',
                  }}
                  className="break-all rounded-lg p-2.5 font-mono text-[11px]"
                >
                  {invoice.invoice_address}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={handleDropSeat}
              disabled={busy !== null}
              style={{ color: 'var(--hasp-text-muted)' }}
              className="w-full py-1 text-center text-xs underline disabled:opacity-50"
            >
              Drop unpaid seat so waitlist gets it
            </button>
          </div>
        )}

        {/* LOCKED Ticket & Check-in Controls */}
        {c.state === 'LOCKED' && (
          <div className="mt-5 space-y-4">
            <div
              style={{
                backgroundColor: 'var(--hasp-locked-soft)',
                borderColor: 'var(--hasp-locked)',
                color: 'var(--hasp-locked)',
              }}
              className="flex items-start gap-2.5 rounded-2xl border p-4 text-xs"
            >
              <LockSimple size={18} weight="duotone" className="mt-0.5 shrink-0" />
              <div>
                Your <strong>{depositLabel}</strong> stays in your channel. If anything goes wrong, it
                returns automatically around <strong>{autoReturnDate}</strong>.
              </div>
            </div>

            {/* Personal Signed QR for Staff Scan (`CHK-02`) */}
            <div
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="rounded-2xl border p-4"
            >
              <div className="flex items-center justify-between">
                <span className="flex items-center gap-1.5 text-xs font-semibold">
                  <Ticket size={16} weight="duotone" /> Your Personal Door QR (Show to Staff)
                </span>
                <button
                  type="button"
                  onClick={() => setShowPersonalQr((v) => !v)}
                  className="text-xs underline"
                >
                  {showPersonalQr ? 'Hide' : 'Show'}
                </button>
              </div>
              {showPersonalQr && (
                <div className="mt-3 flex flex-col items-center gap-2">
                  <div className="rounded-xl bg-white p-3">
                    <QRCodeSVG value={personalCheckinToken} size={150} />
                  </div>
                  <div
                    style={{ color: 'var(--hasp-text-muted)' }}
                    className="break-all font-mono text-[10px]"
                  >
                    {personalCheckinToken}
                  </div>
                </div>
              )}
            </div>

            {/* Self Check-in by scanning rotating Venue QR (`CHK-01`) */}
            <div
              style={{ borderColor: 'var(--hasp-border)' }}
              className="space-y-3 rounded-2xl border p-4"
            >
              <div className="text-xs font-semibold">Or scan the rotating Venue QR yourself</div>
              <QrScanner
                buttonLabel="Open Phone Camera"
                onScan={(val) => {
                  setVenueToken(val);
                  void submitVenueTokenCheckin(val);
                }}
              />
              <form onSubmit={handleCheckin} className="flex gap-2">
                <input
                  value={venueToken}
                  onChange={(e) => setVenueToken(e.target.value)}
                  placeholder="Paste rotating venue token"
                  style={{
                    backgroundColor: 'var(--hasp-bg)',
                    borderColor: 'var(--hasp-border)',
                    color: 'var(--hasp-text)',
                  }}
                  className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs"
                />
                <button
                  type="submit"
                  disabled={busy !== null || !venueToken.trim()}
                  style={{
                    backgroundColor: 'var(--hasp-primary)',
                    color: 'var(--hasp-primary-text)',
                  }}
                  className="inline-flex items-center gap-1 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-50"
                >
                  <CheckCircle size={15} weight="duotone" />
                  {busy === 'checkin' ? 'Releasing...' : 'Check In'}
                </button>
              </form>
            </div>

            {Date.now() <= new Date(c.cancel_cutoff_at).getTime() ? (
              <button
                type="button"
                onClick={handleEarlyCancel}
                disabled={busy !== null}
                style={{ borderColor: 'var(--hasp-border)' }}
                className="w-full rounded-xl border py-2.5 text-xs font-medium disabled:opacity-50"
              >
                {busy === 'cancel'
                  ? 'Releasing hold...'
                  : 'Cancel RSVP early (instant zero-fee release)'}
              </button>
            ) : (
              <div style={{ color: 'var(--hasp-text-muted)' }} className="text-center text-xs">
                Early cancel cutoff has passed; check in at the event to unlock your deposit.
              </div>
            )}
          </div>
        )}

        {/* Calm factual NO_SHOW / FORFEITED / PAID_OUT / LOCK_TIMEOUT / EXPIRED / DISPUTED states */}
        {(c.state === 'NO_SHOW' || c.state === 'FORFEITED' || c.state === 'PAID_OUT') && (
          <div
            style={{
              backgroundColor: 'var(--hasp-forfeited-soft)',
              borderColor: 'var(--hasp-border)',
            }}
            className="mt-4 flex items-start gap-2.5 rounded-2xl border p-4 text-xs"
          >
            <Info size={18} weight="duotone" className="mt-0.5 shrink-0" />
            <div>
              {c.state === 'NO_SHOW'
                ? 'The check-in grace window ended without a recorded check-in. An organiser may settle or review under dispute.'
                : 'Your deposit was settled according to the event policy because check-in was not completed during the grace window.'}
            </div>
          </div>
        )}

        {(c.state === 'LOCK_TIMEOUT' || c.state === 'EXPIRED' || c.state === 'DISPUTED') && (
          <div
            style={{
              backgroundColor: 'var(--hasp-surface-muted)',
              borderColor: 'var(--hasp-border)',
            }}
            className="mt-4 flex items-start gap-2.5 rounded-2xl border p-4 text-xs"
          >
            <Info size={18} weight="duotone" className="mt-0.5 shrink-0" />
            <div>{statusMeta.headline}. No funds are stuck in limbo.</div>
          </div>
        )}

        {error && (
          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
            <WarningCircle size={16} weight="duotone" className="mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}

        {/* Collapsible "Under the hood" inspector */}
        <div style={{ borderColor: 'var(--hasp-border)' }} className="mt-6 border-t pt-4">
          <button
            type="button"
            onClick={() => setShowHood((v) => !v)}
            style={{ color: 'var(--hasp-text-muted)' }}
            className="flex items-center gap-1 text-xs font-medium"
          >
            {showHood ? <CaretDown size={14} weight="duotone" /> : <CaretRight size={14} weight="duotone" />}
            Under the hood (Fiber hold invoice & audit log)
          </button>

          {showHood && (
            <div
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                color: 'var(--hasp-text-muted)',
              }}
              className="mt-3 space-y-2 rounded-2xl p-4 font-mono text-[11px]"
            >
              <div>state: {c.state}</div>
              <div>payment_hash: {c.payment_hash ?? 'none'}</div>
              <div>fiber_status: {invoice?.fiber_status ?? 'none'}</div>
              <div>final_expiry_at: {invoice?.final_expiry_at ?? 'n/a'}</div>
              <div className="pt-2 font-sans font-semibold" style={{ color: 'var(--hasp-text)' }}>
                Audit trail ({auditLog.length}):
              </div>
              {auditLog.map((a) => (
                <div key={a.id} className="truncate">
                  {new Date(a.occurred_at).toLocaleTimeString()} · {a.from_state} → {a.to_state} ({a.action})
                  {a.reason ? ` — ${a.reason}` : ''}
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
