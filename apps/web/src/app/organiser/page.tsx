'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowUpRight,
  CalendarPlus,
  Coins,
  SignOut,
  UserCircle,
  Wallet,
} from '@phosphor-icons/react';
import {
  apiFetch,
  clearSessionToken,
  formatShannonsAsCkb,
  saveSessionToken,
} from '@/lib/api';

interface EventItem {
  id: string;
  slug: string;
  title: string;
  organisation_name: string;
  starts_at: string;
  capacity: number;
  deposit_amount_shannons: string;
  registered_count: string;
  waitlisted_count: string;
  status: string;
}

interface PayoutSummary {
  settledTotalRaw: string;
  paidOutTotalRaw: string;
  availableBalanceRaw: string;
  payouts: Array<{
    id: string;
    destination: string;
    amount_raw: string;
    status: string;
    fiber_payment_hash: string | null;
    created_at: string;
  }>;
}

export default function OrganiserDashboardPage() {
  const [user, setUser] = useState<{ email: string; displayName: string; role: string } | null>(
    null,
  );
  const [events, setEvents] = useState<EventItem[]>([]);
  const [payouts, setPayouts] = useState<PayoutSummary | null>(null);
  const [destInvoice, setDestInvoice] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [sess, evs, pay] = await Promise.all([
        apiFetch<{ authenticated: boolean; user: typeof user }>('/api/auth/session'),
        apiFetch<{ events: EventItem[] }>('/api/events'),
        apiFetch<PayoutSummary>('/api/organiser/payouts'),
      ]);
      setUser(sess.authenticated ? sess.user : null);
      setEvents(evs.events);
      setPayouts(pay);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

  async function handleQuickSandboxLogin() {
    setBusy('login');
    try {
      const res = await apiFetch<{ sessionToken: string }>('/api/auth/sandbox-login', {
        method: 'POST',
        body: '{}',
      });
      saveSessionToken(res.sessionToken);
      await loadAll();
    } finally {
      setBusy(null);
    }
  }

  async function handleLogout() {
    await apiFetch('/api/auth/logout', { method: 'POST', body: '{}' }).catch(() => undefined);
    clearSessionToken();
    setUser(null);
  }

  async function handlePayout(sandboxPayout: boolean) {
    setBusy('payout');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ payoutId: string; amountRaw: string; fiberPaymentHash: string }>(
        '/api/organiser/payouts',
        {
          method: 'POST',
          body: JSON.stringify({
            sandboxPayout,
            ...(destInvoice.trim() ? { destinationInvoice: destInvoice.trim() } : {}),
          }),
        },
      );
      setMsg(
        `Payout ${formatShannonsAsCkb(res.amountRaw)} settled over Fiber! tx=${res.fiberPaymentHash.slice(0, 16)}...`,
      );
      setDestInvoice('');
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Organiser Dashboard</h1>
          <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
            Create events, manage check-ins & no-show resolutions, and withdraw settled forfeits (S8).
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {user ? (
            <div
              style={{
                backgroundColor: 'var(--hasp-surface)',
                borderColor: 'var(--hasp-border)',
              }}
              className="flex items-center gap-2 rounded-xl border px-3 py-2 text-xs"
            >
              <UserCircle size={16} weight="duotone" />
              <span className="font-medium">{user.email}</span>
              <span className="font-mono opacity-60">({user.role})</span>
              <button type="button" onClick={handleLogout} title="Sign out">
                <SignOut size={15} weight="duotone" />
              </button>
            </div>
          ) : (
            <>
              <button
                type="button"
                onClick={handleQuickSandboxLogin}
                disabled={busy !== null}
                style={{ borderColor: 'var(--hasp-border)', backgroundColor: 'var(--hasp-surface)' }}
                className="rounded-xl border px-3.5 py-2 text-xs font-semibold"
              >
                Demo Sign-In
              </button>
              <Link
                href="/organiser/login"
                style={{ borderColor: 'var(--hasp-border)', backgroundColor: 'var(--hasp-surface)' }}
                className="rounded-xl border px-3.5 py-2 text-xs font-semibold"
              >
                Magic Link Login
              </Link>
            </>
          )}

          <Link
            href="/organiser/new"
            style={{
              backgroundColor: 'var(--hasp-primary)',
              color: 'var(--hasp-primary-text)',
            }}
            className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold"
          >
            <CalendarPlus size={16} weight="duotone" /> New Event
          </Link>
        </div>
      </div>

      {/* Balance & Payouts Card (`P2-09`) */}
      <section
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="mt-6 rounded-2xl border p-6"
      >
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-locked)' }}>
          <Wallet size={16} weight="duotone" /> Settlement Balance & Testnet Payouts (ADR-4 / S8)
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-3">
          <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-xl p-4">
            <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">
              Settled Forfeits
            </div>
            <div className="mt-1 font-mono text-lg font-bold">
              {payouts ? formatShannonsAsCkb(payouts.settledTotalRaw) : '0 CKB'}
            </div>
          </div>
          <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-xl p-4">
            <div style={{ color: 'var(--hasp-text-muted)' }} className="text-xs">
              Paid Out
            </div>
            <div className="mt-1 font-mono text-lg font-bold">
              {payouts ? formatShannonsAsCkb(payouts.paidOutTotalRaw) : '0 CKB'}
            </div>
          </div>
          <div style={{ backgroundColor: 'var(--hasp-released-soft)' }} className="rounded-xl p-4">
            <div style={{ color: 'var(--hasp-released)' }} className="text-xs font-semibold">
              Available to Withdraw
            </div>
            <div style={{ color: 'var(--hasp-released)' }} className="mt-1 font-mono text-lg font-bold">
              {payouts ? formatShannonsAsCkb(payouts.availableBalanceRaw) : '0 CKB'}
            </div>
          </div>
        </div>

        <div className="mt-4 flex flex-col gap-2 sm:flex-row">
          <input
            value={destInvoice}
            onChange={(e) => setDestInvoice(e.target.value)}
            placeholder="Optional external Fiber invoice (or leave blank for 2-hop Sandbox Payout)"
            style={{
              backgroundColor: 'var(--hasp-bg)',
              borderColor: 'var(--hasp-border)',
              color: 'var(--hasp-text)',
            }}
            className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs"
          />
          <button
            type="button"
            disabled={busy !== null || !payouts || BigInt(payouts.availableBalanceRaw) <= 0n}
            onClick={() => handlePayout(!destInvoice.trim())}
            style={{
              backgroundColor: 'var(--hasp-primary)',
              color: 'var(--hasp-primary-text)',
            }}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl px-4 py-2 text-xs font-semibold disabled:opacity-40"
          >
            <Coins size={15} weight="duotone" />
            {busy === 'payout' ? 'Sending payout...' : 'Withdraw via Fiber'}
          </button>
        </div>

        {msg && (
          <div
            style={{
              backgroundColor: 'var(--hasp-released-soft)',
              color: 'var(--hasp-released)',
            }}
            className="mt-3 rounded-xl p-3 text-xs font-medium"
          >
            {msg}
          </div>
        )}
        {error && (
          <div className="mt-3 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}
      </section>

      {/* Events List */}
      <section className="mt-8 grid gap-4 sm:grid-cols-2">
        {events.map((ev) => (
          <div
            key={ev.id}
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="flex flex-col justify-between rounded-2xl border p-5"
          >
            <div>
              <div className="flex items-center justify-between text-xs">
                <span style={{ color: 'var(--hasp-text-muted)' }}>{ev.organisation_name}</span>
                <span className="font-mono uppercase opacity-70">{ev.status}</span>
              </div>
              <h2 className="mt-1.5 text-lg font-bold">{ev.title}</h2>
              <div style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
                {new Date(ev.starts_at).toLocaleString()} · {ev.registered_count}/{ev.capacity} filled
              </div>
            </div>
            <div className="mt-4 flex flex-wrap gap-2">
              <Link
                href={`/organiser/${ev.slug}`}
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="inline-flex items-center gap-1 rounded-xl px-3.5 py-2 text-xs font-semibold"
              >
                Open Event Console <ArrowUpRight size={14} weight="duotone" />
              </Link>
              <Link
                href={`/organiser/${ev.slug}/qr`}
                style={{ borderColor: 'var(--hasp-border)' }}
                className="rounded-xl border px-3.5 py-2 text-xs font-medium"
              >
                Venue QR
              </Link>
              <Link
                href={`/events/${ev.slug}`}
                style={{ color: 'var(--hasp-text-muted)' }}
                className="px-2 py-2 text-xs underline"
              >
                Public page
              </Link>
            </div>
          </div>
        ))}
      </section>
    </main>
  );
}
