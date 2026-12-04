'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { QRCodeSVG } from 'qrcode.react';
import { apiFetch, formatShannonsAsCkb } from '@/lib/api';

interface CommitmentBundle {
  commitment: {
    id: string;
    state: string;
    attendee_name: string;
    event_slug: string;
    event_title: string;
    deposit_amount_shannons: string;
    event_starts_at: string;
    event_ends_at: string;
    invoice_expires_at: string | null;
    payment_hash: string | null;
    release_latency_ms: number | null;
    location_or_url: string;
  };
  invoice: {
    payment_hash: string;
    invoice_address: string;
    fiber_status: string;
    final_expiry_at: string;
  } | null;
  auditLog: Array<{
    id: number;
    from_state: string;
    to_state: string;
    action: string;
    occurred_at: string;
  }>;
}

export default function CommitmentPage() {
  const { id } = useParams<{ id: string }>();
  const [data, setData] = useState<CommitmentBundle | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [venueToken, setVenueToken] = useState('');
  const [showHood, setShowHood] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<CommitmentBundle>(`/api/commitments/${id}`);
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, [id]);

  useEffect(() => {
    void load();
    const timer = setInterval(() => {
      void load();
    }, 3000);
    return () => clearInterval(timer);
  }, [load]);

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

  async function handleCheckin() {
    setBusy('checkin');
    setError(null);
    try {
      await apiFetch(`/api/commitments/${id}/checkin`, {
        method: 'POST',
        body: JSON.stringify({ method: 'venue_qr', venueToken }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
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

  if (!data) {
    return (
      <main className="mx-auto max-w-lg px-6 py-12 text-sm text-zinc-500">
        {error ? `Error: ${error}` : 'Loading commitment...'}
      </main>
    );
  }

  const { commitment: c, invoice, auditLog } = data;
  const depositLabel = formatShannonsAsCkb(c.deposit_amount_shannons);
  const autoReturnDate = c.invoice_expires_at
    ? new Date(c.invoice_expires_at).toLocaleString()
    : 'after event grace';

  return (
    <main className="mx-auto max-w-lg px-6 py-10">
      <div className="mb-5 flex items-center justify-between text-xs text-zinc-500">
        <Link href={`/events/${c.event_slug}`} className="hover:text-zinc-900">
          ← Event page
        </Link>
        <Link href={`/organiser/${c.event_slug}`} className="underline hover:text-zinc-900">
          Organiser console
        </Link>
      </div>

      <div className="rounded-2xl border border-zinc-200 bg-white p-6 shadow-sm">
        <div className="flex items-center justify-between">
          <span className="text-xs font-medium text-zinc-500">{c.event_title}</span>
          <span
            className={`rounded-full px-3 py-1 text-xs font-semibold ${
              c.state === 'RELEASED'
                ? 'bg-emerald-100 text-emerald-800'
                : c.state === 'LOCKED'
                  ? 'bg-amber-100 text-amber-800'
                  : c.state === 'FORFEITED'
                    ? 'bg-zinc-200 text-zinc-800'
                    : 'bg-zinc-100 text-zinc-700'
            }`}
          >
            {c.state}
          </span>
        </div>

        <h1 className="mt-2 text-2xl font-bold text-zinc-900">
          {c.state === 'RELEASED'
            ? `Deposit returned (${depositLabel})`
            : c.state === 'LOCKED'
              ? `${depositLabel} locked for your spot`
              : c.state === 'FORFEITED'
                ? `Deposit forfeited (${depositLabel})`
                : `Confirm your seat (${depositLabel})`}
        </h1>

        {c.state === 'RELEASED' && (
          <div className="mt-4 rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            <strong>Latch open!</strong> Returned with zero network fee
            {c.release_latency_ms ? ` in ${c.release_latency_ms} ms` : ''}.
          </div>
        )}

        {(c.state === 'INVITED_TO_LOCK' || c.state === 'LOCK_PENDING') && (
          <div className="mt-5 space-y-4">
            {!invoice ? (
              <button
                onClick={handleGetLockInvoice}
                disabled={busy !== null}
                className="w-full rounded-xl bg-zinc-900 py-3 text-sm font-semibold text-white disabled:opacity-50"
              >
                {busy === 'invoice' ? 'Generating hold...' : `Lock ${depositLabel} to confirm`}
              </button>
            ) : (
              <div className="space-y-4 rounded-xl border border-zinc-200 bg-zinc-50 p-4">
                <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
                  Path B: Pay from any Fiber wallet
                </div>
                <div className="flex justify-center rounded-xl bg-white p-4">
                  <QRCodeSVG value={invoice.invoice_address} size={180} />
                </div>
                <div className="break-all rounded-lg bg-white p-2 font-mono text-[11px] text-zinc-700">
                  {invoice.invoice_address}
                </div>
              </div>
            )}

            <button
              onClick={handleSandboxPay}
              disabled={busy !== null}
              className="w-full rounded-xl bg-amber-600 py-3 text-sm font-semibold text-white hover:bg-amber-700 disabled:opacity-50"
            >
              {busy === 'sandbox-pay'
                ? 'Locking on Fiber testnet...'
                : 'Path C: One-Click Sandbox Lock (Real Testnet)'}
            </button>
          </div>
        )}

        {c.state === 'LOCKED' && (
          <div className="mt-5 space-y-4">
            <div className="rounded-xl border border-amber-200 bg-amber-50/60 p-4 text-xs text-amber-900">
              If anything goes wrong, your deposit returns automatically at{' '}
              <strong>{autoReturnDate}</strong>.
            </div>

            <div className="rounded-xl border border-zinc-200 p-4">
              <div className="text-xs font-semibold text-zinc-700">
                Check in with venue QR code
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  value={venueToken}
                  onChange={(e) => setVenueToken(e.target.value)}
                  placeholder="Paste rotating venue token"
                  className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
                />
                <button
                  onClick={handleCheckin}
                  disabled={busy !== null || !venueToken.trim()}
                  className="rounded-lg bg-emerald-600 px-4 py-2 text-xs font-semibold text-white disabled:opacity-50"
                >
                  {busy === 'checkin' ? 'Releasing...' : 'Check In'}
                </button>
              </div>
            </div>

            <button
              onClick={handleEarlyCancel}
              disabled={busy !== null}
              className="w-full rounded-xl border border-zinc-300 py-2.5 text-xs font-medium text-zinc-700 hover:bg-zinc-50 disabled:opacity-50"
            >
              Cancel RSVP early (instant zero-fee release)
            </button>
          </div>
        )}

        {error && (
          <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6 border-t border-zinc-100 pt-4">
          <button
            onClick={() => setShowHood((v) => !v)}
            className="text-xs font-medium text-zinc-500 hover:text-zinc-900"
          >
            {showHood ? '▾ Hide under the hood' : '▸ Under the hood (Fiber hold invoice & audit)'}
          </button>
          {showHood && (
            <div className="mt-3 space-y-2 overflow-x-auto rounded-xl bg-zinc-50 p-3 font-mono text-[11px] text-zinc-700">
              <div className="break-all">commitment_id: {c.id}</div>
              <div className="break-all">payment_hash: {c.payment_hash ?? 'none'}</div>
              <div>fiber_invoice_status: {invoice?.fiber_status ?? 'none'}</div>
              <div className="pt-1 font-semibold">Audit trail:</div>
              {auditLog.map((a) => (
                <div key={a.id}>
                  {a.from_state} → {a.to_state} ({a.action})
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </main>
  );
}
