'use client';

import Link from 'next/link';
import { ClockCountdown, LockSimple, LockSimpleOpen, ShieldCheck, Wallet } from '@phosphor-icons/react';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';
import { HowLockWorksExplainer } from '@/components/HowLockWorksExplainer';

export default function TrustAndTermsPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div
          style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
          className="inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 font-mono text-xs font-semibold"
        >
          <ShieldCheck size={15} weight="duotone" />
          Trust Model & Custody Boundaries
        </div>
        <h1 className="mt-3 font-display text-3xl tracking-tight sm:text-4xl">
          How Hasp protects every deposit
        </h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed sm:text-base" style={{ color: 'var(--hasp-text-muted)' }}>
          Traditional ticketing and event apps pool customer money into an escrow bank account or smart contract. Hasp uses Fiber Network HTLC Hold Invoices instead — keeping funds inside your own payment channel until an explicit outcome happens.
        </p>
      </FadeInView>

      <div className="mt-8 grid gap-4 sm:grid-cols-2">
        {[
          {
            icon: LockSimple,
            title: 'Your deposit never sits in a pool',
            body: 'When you lock a commitment, your Fiber node places an unresolved HTLC hold inside your channel for the exact event deposit. Neither Hasp nor the organiser can touch settled funds unless an explicit forfeit occurs after the grace window.',
          },
          {
            icon: LockSimpleOpen,
            title: 'Cancel Hold = Zero-Fee Instant Return',
            body: 'Checking in (via venue QR, personal pass, door staff scan, or online code) or cancelling before the host cutoff triggers `cancel_invoice`, cancelling the pending HTLC instantly with zero on-chain fee.',
          },
          {
            icon: ClockCountdown,
            title: 'Hard Expiry Auto-Fail-Safe',
            body: 'Every hold invoice carries a hard cryptographic expiry bound. If the Hasp server ever disappears or the event host fails to settle within expiry, the Fiber protocol returns 100% of funds automatically.',
          },
          {
            icon: Wallet,
            title: 'Privacy-Preserving Loyalty Passport',
            body: 'Attendance counters are keyed by salted SHA-256 hash (`REL-01`) rather than leaking attendee identities across unrelated organisations. Guests can opt out of scoring anytime on `/me`.',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <MotionSurface key={item.title} className="p-6">
              <Icon size={24} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              <h2 className="mt-3 font-display text-xl">{item.title}</h2>
              <p className="mt-2 text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
                {item.body}
              </p>
            </MotionSurface>
          );
        })}
      </div>

      <div className="mt-8">
        <HowLockWorksExplainer />
      </div>

      <div className="mt-8 flex flex-wrap gap-3 text-xs">
        <Link
          href="/sandbox"
          style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
          className="rounded-2xl px-5 py-3 font-semibold"
        >
          Try 3-Min Judge Sandbox
        </Link>
        <Link
          href="/status"
          style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
          className="rounded-2xl border px-5 py-3 font-semibold"
        >
          Inspect Live Protocol Status
        </Link>
      </div>
    </main>
  );
}
