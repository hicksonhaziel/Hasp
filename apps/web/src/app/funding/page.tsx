'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  Check,
  Copy,
  CurrencyCircleDollar,
  Info,
  PlugsConnected,
  ShieldCheck,
  Sparkle,
  Wallet,
} from '@phosphor-icons/react';
import { apiFetch, shortHash } from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';

interface StatusTopology {
  nodes: Array<{
    id: string;
    label: string;
    healthy: boolean;
    pubkey: string | null;
    version: string | null;
    peerCount: number;
    channelCount: number;
  }>;
}

export default function FundingGuidePage() {
  const [topology, setTopology] = useState<StatusTopology | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  useEffect(() => {
    apiFetch<StatusTopology>('/api/status')
      .then(setTopology)
      .catch(() => undefined);
  }, []);

  function copyValue(key: string, value: string) {
    navigator.clipboard?.writeText(value).catch(() => undefined);
    setCopiedId(key);
    setTimeout(() => setCopiedId(null), 1600);
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div
          style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
          className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold"
        >
          <Wallet size={15} weight="duotone" />
          Pudge Testnet Onboarding & Channel Funding
        </div>
        <h1 className="mt-3 font-display text-3xl tracking-tight sm:text-4xl">
          Fund & prepare your Fiber wallet
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base" style={{ color: 'var(--hasp-text-muted)' }}>
          Want to lock commitments directly from your own Fiber or WASM browser node? Follow these three steps, or skip straight to the zero-setup Judge Sandbox.
        </p>
      </FadeInView>

      {/* Zero-setup shortcut */}
      <FadeInView delay={0.08} className="mt-6">
        <MotionSurface
          style={{
            backgroundColor: 'var(--hasp-surface)',
            borderColor: 'var(--hasp-border)',
          }}
          className="flex flex-col justify-between gap-4 p-5 sm:flex-row sm:items-center"
        >
          <div className="flex items-center gap-3.5">
            <HaspAvatar role="builder" size={44} alt="Builder avatar" />
            <div>
              <div className="font-display text-lg">Just evaluating Hasp?</div>
              <p className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                Use Path C on any ticket pass (or open the{' '}
                <Link href="/sandbox" className="font-semibold underline">
                  Judge Sandbox
                </Link>
                ) to pay real Fiber hold invoices with Hasp&apos;s pre-funded testnet attendee node — zero faucet wait required.
              </p>
            </div>
          </div>
          <Link
            href="/sandbox"
            style={{
              backgroundColor: 'var(--hasp-primary)',
              color: 'var(--hasp-primary-text)',
            }}
            className="inline-flex shrink-0 items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold"
          >
            <Sparkle size={15} weight="duotone" />
            Launch Sandbox <ArrowRight size={14} weight="duotone" />
          </Link>
        </MotionSurface>
      </FadeInView>

      {/* 3-step funding flow */}
      <div className="mt-8 grid gap-5 md:grid-cols-3">
        {[
          {
            step: '01',
            title: 'Claim Pudge Testnet CKB',
            body: 'Get free testnet CKB (at least 500 CKB recommended to cover channel reserve cells + deposits) from the official Nervos Pudge faucet.',
            ctaHref: 'https://faucet.nervos.org',
            ctaLabel: 'Open Nervos Faucet',
          },
          {
            step: '02',
            title: 'Connect to Hasp Hub Node',
            body: 'Copy the live Hasp Hub pubkey below, open a bidirectional Fiber channel with at least 20 CKB outbound capacity, and wait ~4 confirmations.',
            ctaHref: '/status',
            ctaLabel: 'Check Live Node Health',
          },
          {
            step: '03',
            title: 'Lock Directly from Ticket',
            body: 'Return to any commitment pass and choose Browser Node (WASM) or Scan QR Invoice. Your CKB remains inside your channel under your key.',
            ctaHref: '/',
            ctaLabel: 'Browse Open Events',
          },
        ].map((item) => (
          <MotionSurface key={item.step} className="flex flex-col justify-between p-5">
            <div>
              <div className="font-mono text-xs font-semibold" style={{ color: 'var(--hasp-locked)' }}>
                STEP {item.step}
              </div>
              <h2 className="mt-1.5 font-display text-xl">{item.title}</h2>
              <p className="mt-2 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
                {item.body}
              </p>
            </div>
            {item.ctaHref.startsWith('http') ? (
              <a
                href={item.ctaHref}
                target="_blank"
                rel="noreferrer"
                style={{ color: 'var(--hasp-locked)' }}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold underline"
              >
                {item.ctaLabel} <ArrowRight size={13} weight="duotone" />
              </a>
            ) : (
              <Link
                href={item.ctaHref}
                style={{ color: 'var(--hasp-locked)' }}
                className="mt-4 inline-flex items-center gap-1.5 text-xs font-semibold underline"
              >
                {item.ctaLabel} <ArrowRight size={13} weight="duotone" />
              </Link>
            )}
          </MotionSurface>
        ))}
      </div>

      {/* Live Fiber Node Pubkeys */}
      <MotionSurface className="mt-8 p-6">
        <div className="flex items-center gap-2 font-display text-xl">
          <PlugsConnected size={20} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
          Live Testnet Fiber Topology
        </div>
        <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
          Direct peer pubkeys queried from live node status. Connect to Hasp Hub to route commitments cleanly to all organiser events.
        </p>

        <div className="mt-4 grid gap-3 md:grid-cols-3">
          {(topology?.nodes ?? []).map((n) => (
            <div
              key={n.id}
              style={{
                backgroundColor: 'var(--hasp-surface-muted)',
                borderColor: 'var(--hasp-border)',
              }}
              className="rounded-2xl border p-4 text-xs"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold">{n.label}</span>
                <span
                  style={{
                    backgroundColor: n.healthy ? 'var(--hasp-released-soft)' : 'var(--hasp-danger-soft)',
                    color: n.healthy ? 'var(--hasp-released)' : 'var(--hasp-danger)',
                  }}
                  className="rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold"
                >
                  {n.healthy ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>
              <div className="mt-2 font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                {n.version ?? 'fnn'} · {n.channelCount} channels · {n.peerCount} peers
              </div>
              {n.pubkey && (
                <button
                  type="button"
                  onClick={() => copyValue(n.id, n.pubkey ?? '')}
                  style={{
                    backgroundColor: 'var(--hasp-surface)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="mt-3 flex w-full items-center justify-between gap-2 rounded-xl border px-3 py-1.5 font-mono text-[11px]"
                >
                  <span>{shortHash(n.pubkey, 10, 8)}</span>
                  {copiedId === n.id ? <Check size={14} weight="duotone" /> : <Copy size={14} weight="duotone" />}
                </button>
              )}
            </div>
          ))}
        </div>
      </MotionSurface>

      {/* Honest Testnet Stablecoin Status Box */}
      <MotionSurface className="mt-6 p-6">
        <div className="flex items-start gap-3">
          <CurrencyCircleDollar size={24} weight="duotone" className="shrink-0" style={{ color: 'var(--hasp-locked)' }} />
          <div>
            <div className="font-display text-lg">Live Testnet Stablecoin (HUSD) &amp; Legacy RUSD Status</div>
            <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
              Because the external RUSD testnet faucet is discontinued upstream, Hasp issued a live Pudge testnet simulated stablecoin (HUSD, 8-decimal Nervos xUDT) and whitelisted it across our Hub, Organiser, and Attendee Fiber nodes. Both native CKB and HUSD run real Fiber hold invoices, check-in cancels, and split payouts end-to-end.
            </p>
            <div className="mt-3 flex items-center gap-2 text-xs font-medium" style={{ color: 'var(--hasp-released)' }}>
              <ShieldCheck size={15} weight="duotone" />
              <span>Hasp never simulates or mocks payments — CKB &amp; HUSD commitments settle live on Fiber Testnet.</span>
            </div>
          </div>
        </div>
      </MotionSurface>
    </main>
  );
}
