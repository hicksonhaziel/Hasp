'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowCounterClockwise,
  ArrowRight,
  CheckCircle,
  EnvelopeSimple,
  Sparkle,
} from '@phosphor-icons/react';
import { apiFetch, saveSessionToken } from '@/lib/api';

interface NotificationRow {
  id: string;
  template: string;
  recipient: string;
  status: string;
  created_at: string;
  payload: {
    subject?: string;
    text?: string;
    hasIcs?: boolean;
  };
}

export default function JudgeSandboxPage() {
  const [outbox, setOutbox] = useState<NotificationRow[]>([]);
  const [resetBusy, setResetBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadOutbox = useCallback(async () => {
    try {
      const res = await apiFetch<{ notifications: NotificationRow[] }>('/api/notifications/preview');
      setOutbox(res.notifications);
    } catch {
      // keep silent during initial load if API offline
    }
  }, []);

  useEffect(() => {
    void loadOutbox();
  }, [loadOutbox]);

  async function handleResetSandbox() {
    setResetBusy(true);
    setError(null);
    setStatusMsg(null);
    try {
      const res = await apiFetch<{
        reset: boolean;
        seed: { eventSlug: string };
        demoSession: { sessionToken: string; user: { email: string } };
      }>('/api/sandbox/reset', { method: 'POST', body: '{}' });
      saveSessionToken(res.demoSession.sessionToken);
      setStatusMsg(
        `Sandbox reset cleanly! Demo event "${res.seed.eventSlug}" is fresh and you are signed in as ${res.demoSession.user.email}.`,
      );
      await loadOutbox();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResetBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="rounded-3xl border p-6 shadow-sm sm:p-8"
      >
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-locked)' }}>
              <Sparkle size={16} weight="duotone" /> Judge Sandbox (Under 3 Minutes)
            </div>
            <h1 className="font-display mt-2 text-2xl font-bold sm:text-3xl">
              Try Hasp on real Fiber testnet nodes
            </h1>
            <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
              Every payment lock, check-in cancel (0 fee), and forfeit runs on live Fiber testnet nodes
              (hasp-fnn-attendee ↔ hasp-fnn-hub ↔ hasp-fnn-organiser).
            </p>
          </div>

          <button
            type="button"
            onClick={handleResetSandbox}
            disabled={resetBusy}
            style={{
              backgroundColor: 'var(--hasp-primary)',
              color: 'var(--hasp-primary-text)',
            }}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-3 text-xs font-semibold disabled:opacity-50"
          >
            <ArrowCounterClockwise size={16} weight="duotone" />
            {resetBusy ? 'Resetting Demo...' : 'Reset Sandbox & Sign In'}
          </button>
        </div>

        {statusMsg && (
          <div
            style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
            className="mt-4 flex items-center gap-2 rounded-xl p-3 text-xs font-medium"
          >
            <CheckCircle size={16} weight="duotone" />
            <span>{statusMsg}</span>
          </div>
        )}
        {error && (
          <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
            {error}
          </div>
        )}

        <div className="mt-6 grid gap-4 sm:grid-cols-3">
          <div
            style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
            className="flex flex-col justify-between rounded-2xl border p-4"
          >
            <div>
              <div className="font-mono text-xs font-bold">STEP 1 · ATTENDEE</div>
              <h2 className="mt-1 font-semibold">RSVP & Lock 2 CKB</h2>
              <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
                Register without a wallet, then click One-Click Sandbox Lock or boot the browser WASM wallet.
              </p>
            </div>
            <Link
              href="/events/fiber-demo-meetup"
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold underline"
            >
              Open Demo Event <ArrowRight size={14} weight="duotone" />
            </Link>
          </div>

          <div
            style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
            className="flex flex-col justify-between rounded-2xl border p-4"
          >
            <div>
              <div className="font-mono text-xs font-bold">STEP 2 · DOOR CHECK-IN</div>
              <h2 className="mt-1 font-semibold">Unlock in Under 1 Second</h2>
              <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
                Copy the rotating venue QR token or scan your ticket QR in the Organiser Console to see the latch open cleanly.
              </p>
            </div>
            <Link
              href="/organiser/fiber-demo-meetup"
              className="mt-4 inline-flex items-center gap-1 text-xs font-semibold underline"
            >
              Open Organiser Console <ArrowRight size={14} weight="duotone" />
            </Link>
          </div>

          <div
            style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
            className="flex flex-col justify-between rounded-2xl border p-4"
          >
            <div>
              <div className="font-mono text-xs font-bold">STEP 3 · OPERATIONS</div>
              <h2 className="mt-1 font-semibold">Create Event & Reconcile</h2>
              <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
                Launch a custom event, verify S3 limits, or inspect live Hub channels and reconciliation drift.
              </p>
            </div>
            <div className="mt-4 flex gap-3 text-xs font-semibold underline">
              <Link href="/organiser/new">Create Event</Link>
              <Link href="/admin">Admin Nodes</Link>
            </div>
          </div>
        </div>
      </div>

      {/* Email & ICS Outbox Inspector (`P2-12`) */}
      <section
        style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
        className="mt-6 rounded-2xl border p-6"
      >
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 text-sm font-semibold">
            <EnvelopeSimple size={18} weight="duotone" />
            Email & Calendar (.ics) Outbox Log
          </div>
          <button type="button" onClick={() => void loadOutbox()} className="text-xs underline">
            Refresh
          </button>
        </div>
        <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
          Emails dispatch over SMTP when configured, and are always captured here cleanly for testing.
        </p>

        <div className="mt-4 divide-y" style={{ borderColor: 'var(--hasp-border)' }}>
          {outbox.map((n) => (
            <div key={n.id} className="py-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-semibold">{n.payload.subject ?? n.template}</span>
                <span className="font-mono text-[11px] opacity-70">
                  {n.status} · {n.recipient} {n.payload.hasIcs ? '· [.ics]' : ''}
                </span>
              </div>
              <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1">
                {n.payload.text}
              </p>
            </div>
          ))}
          {outbox.length === 0 && (
            <div style={{ color: 'var(--hasp-text-muted)' }} className="py-6 text-center text-xs">
              No emails sent yet. RSVP or click Reset Sandbox to test email generation.
            </div>
          )}
        </div>
      </section>
    </main>
  );
}
