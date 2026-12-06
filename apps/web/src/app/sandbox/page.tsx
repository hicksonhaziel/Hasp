'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowCounterClockwise,
  ArrowRight,
  CheckCircle,
  EnvelopeSimple,
  PaperPlaneTilt,
  QrCode,
  Robot,
  Sparkle,
} from '@phosphor-icons/react';
import { apiFetch, saveSessionToken } from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';

interface NotificationRow {
  id: string;
  channel: string;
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
  const [tgStatus, setTgStatus] = useState<{ configured: boolean; username: string | null; linksCount: number } | null>(null);
  const [tgCommand, setTgCommand] = useState('/start fiber-demo-meetup');
  const [tgUsername, setTgUsername] = useState('sandbox_judge');
  const [tgReply, setTgReply] = useState<{ replyText: string; deliveryStatus: string; commitmentId?: string } | null>(null);
  const [resetBusy, setResetBusy] = useState(false);
  const [tgBusy, setTgBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const loadAll = useCallback(async () => {
    try {
      const [notifRes, tgRes] = await Promise.all([
        apiFetch<{ notifications: NotificationRow[] }>('/api/notifications/preview'),
        apiFetch<{ configured: boolean; username: string | null; linksCount: number }>('/api/telegram/status'),
      ]);
      setOutbox(notifRes.notifications);
      setTgStatus(tgRes);
    } catch {
      // ignore if offline
    }
  }, []);

  useEffect(() => {
    void loadAll();
  }, [loadAll]);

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
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setResetBusy(false);
    }
  }

  async function handleSimulateTelegram(cmdText: string) {
    setTgBusy(true);
    setError(null);
    setTgCommand(cmdText);
    try {
      const res = await apiFetch<{
        handled: boolean;
        replyText: string;
        deliveryStatus: string;
        commitmentId?: string;
      }>('/api/telegram/webhook', {
        method: 'POST',
        body: JSON.stringify({
          update_id: Date.now(),
          message: {
            chat: { id: 999001 },
            from: {
              id: 999001,
              username: tgUsername.replace(/^@/, ''),
              first_name: 'Judge',
            },
            text: cmdText,
          },
        }),
      });
      setTgReply(res);
      await loadAll();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setTgBusy(false);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <HaspAvatar role="builder" size={50} alt="Judge sandbox avatar" />
            <div>
              <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase" style={{ color: 'var(--hasp-locked)' }}>
                <Sparkle size={15} weight="duotone" />
                Zero-Setup Interactive Demo
              </div>
              <h1 className="font-display text-3xl tracking-tight">3-Minute Judge Sandbox</h1>
            </div>
          </div>

          <button
            type="button"
            disabled={resetBusy}
            onClick={handleResetSandbox}
            style={{
              backgroundColor: 'var(--hasp-primary)',
              color: 'var(--hasp-primary-text)',
            }}
            className="inline-flex items-center gap-2 rounded-2xl px-5 py-3 text-xs font-semibold shadow-sm"
          >
            <ArrowCounterClockwise size={16} weight="duotone" />
            {resetBusy ? 'Resetting & Seeding...' : 'Reset Demo & Auto-Sign-In Host'}
          </button>
        </div>
      </FadeInView>

      {error && (
        <div style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }} className="mt-4 rounded-2xl p-3.5 text-xs font-medium">
          {error}
        </div>
      )}
      {statusMsg && (
        <div style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }} className="mt-4 flex items-center gap-2 rounded-2xl p-3.5 text-xs font-semibold">
          <CheckCircle size={17} weight="duotone" />
          <span>{statusMsg}</span>
        </div>
      )}

      {/* 3-Step Walkthrough Grid */}
      <div className="mt-7 grid gap-4 md:grid-cols-3">
        {[
          {
            step: 'STEP 01',
            title: 'RSVP & Pay Real Fiber Hold',
            body: 'Register on the seeded meetup and click "Pay Hold Invoice via Testnet Faucet" (Path C) to route a live hold across real Fiber nodes.',
            href: '/events/fiber-demo-meetup',
            cta: 'Open Demo Meetup',
          },
          {
            step: 'STEP 02',
            title: 'Check In -> Instant Unlock',
            body: 'Open the Fullscreen Door QR or copy the rotating token, paste it on your ticket, and watch Fiber cancel the hold with 0 fee.',
            href: '/organiser/fiber-demo-meetup/qr',
            cta: 'Launch Door QR Kiosk',
          },
          {
            step: 'STEP 03',
            title: 'No-Show Split Payout & CKB Proof',
            body: 'Explore no-show settlement across organiser/kickback/donation split policies, A/B comparison, and CKB Layer-1 attestations.',
            href: '/organiser/fiber-demo-meetup',
            cta: 'Open Host Workbench',
          },
        ].map((card) => (
          <MotionSurface key={card.step} interactive className="flex flex-col justify-between p-5">
            <div>
              <div className="font-mono text-xs font-semibold" style={{ color: 'var(--hasp-locked)' }}>
                {card.step}
              </div>
              <h2 className="mt-1.5 font-display text-xl">{card.title}</h2>
              <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
                {card.body}
              </p>
            </div>
            <Link
              href={card.href}
              style={{ color: 'var(--hasp-locked)' }}
              className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold underline"
            >
              {card.cta} <ArrowRight size={13} weight="duotone" />
            </Link>
          </MotionSurface>
        ))}
      </div>

      {/* Telegram Bot Simulator + Notifications Outbox */}
      <div className="mt-8 grid gap-6 lg:grid-cols-12">
        <MotionSurface className="p-6 lg:col-span-5">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display text-xl">
              <Robot size={22} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              Telegram Bot Simulator
            </div>
            <span
              style={{
                backgroundColor: tgStatus?.configured ? 'var(--hasp-released-soft)' : 'var(--hasp-surface-muted)',
                color: tgStatus?.configured ? 'var(--hasp-released)' : 'var(--hasp-text-muted)',
              }}
              className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold"
            >
              {tgStatus?.configured ? 'BOT KEY CONFIGURED' : 'LOCAL SIMULATOR'}
            </span>
          </div>
          <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Exercises `POST /api/telegram/webhook` (`/start`, `/rsvp`, `/lock`, `/status`) cleanly without leaving the browser.
          </p>

          <div className="mt-4 flex flex-wrap gap-1.5">
            {[
              '/start fiber-demo-meetup',
              '/rsvp fiber-demo-meetup',
              '/lock',
              '/status',
              '/help',
            ].map((cmd) => (
              <button
                key={cmd}
                type="button"
                disabled={tgBusy}
                onClick={() => void handleSimulateTelegram(cmd)}
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  color: 'var(--hasp-locked)',
                }}
                className="rounded-xl px-2.5 py-1 font-mono text-[11px] font-semibold"
              >
                {cmd}
              </button>
            ))}
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleSimulateTelegram(tgCommand);
            }}
            className="mt-4 space-y-2 text-xs"
          >
            <input
              type="text"
              value={tgUsername}
              onChange={(e) => setTgUsername(e.target.value)}
              placeholder="Telegram handle"
              style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
              className="w-full rounded-xl border px-3 py-2 font-mono"
            />
            <div className="flex gap-2">
              <input
                type="text"
                value={tgCommand}
                onChange={(e) => setTgCommand(e.target.value)}
                style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                className="flex-1 rounded-xl border px-3 py-2 font-mono"
              />
              <button
                type="submit"
                disabled={tgBusy}
                style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
                className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold"
              >
                <PaperPlaneTilt size={14} weight="duotone" /> Send
              </button>
            </div>
          </form>

          {tgReply && (
            <div
              style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
              className="mt-4 rounded-2xl border p-4 text-xs"
            >
              <div className="flex items-center justify-between font-mono text-[10px]" style={{ color: 'var(--hasp-released)' }}>
                <span>BOT REPLY</span>
                <span>DELIVERY: {tgReply.deliveryStatus}</span>
              </div>
              <pre className="mt-2 whitespace-pre-wrap font-sans leading-relaxed">{tgReply.replyText}</pre>
              {tgReply.commitmentId && (
                <Link
                  href={`/commitments/${tgReply.commitmentId}`}
                  style={{ color: 'var(--hasp-locked)' }}
                  className="mt-2 inline-block font-semibold underline"
                >
                  Open Created Ticket -&gt;
                </Link>
              )}
            </div>
          )}
        </MotionSurface>

        {/* Outbox Inspector */}
        <MotionSurface className="p-6 lg:col-span-7">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display text-xl">
              <EnvelopeSimple size={21} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              Recent Email & Telegram Outbox
            </div>
            <button
              type="button"
              onClick={() => void loadAll()}
              style={{ color: 'var(--hasp-locked)' }}
              className="text-xs font-semibold underline"
            >
              Refresh
            </button>
          </div>
          <div className="mt-4 max-h-[380px] space-y-2.5 overflow-y-auto pr-1 text-xs">
            {outbox.length === 0 ? (
              <div className="py-8 text-center" style={{ color: 'var(--hasp-text-muted)' }}>
                Trigger an RSVP, reminder, or Telegram bot command to inspect logged notifications.
              </div>
            ) : (
              outbox.map((n) => (
                <div
                  key={n.id}
                  style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                  className="rounded-2xl border p-3.5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-mono font-semibold">
                      [{n.channel}] {n.template}
                    </span>
                    <span className="font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                      {n.status} · {n.recipient}
                    </span>
                  </div>
                  {n.payload?.subject && <div className="mt-1 font-semibold">{n.payload.subject}</div>}
                  {n.payload?.text && (
                    <p className="mt-1 line-clamp-2" style={{ color: 'var(--hasp-text-muted)' }}>
                      {n.payload.text}
                    </p>
                  )}
                </div>
              ))
            )}
          </div>
        </MotionSurface>
      </div>
    </main>
  );
}
