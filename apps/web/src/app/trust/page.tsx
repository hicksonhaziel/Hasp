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
            title: 'Who controls the payment?',
            body: 'Your Fiber wallet locks the deposit. In demo mode Hasp controls the funded test node. Hasp resolves the hold under the published event policy.',
          },
          {
            icon: LockSimpleOpen,
            title: 'When you arrive',
            body: 'Check in or cancel before the cutoff and Hasp requests cancellation. A missed check-in after grace may lead to settlement. Contact your host if a scan fails.',
          },
          {
            icon: ClockCountdown,
            title: 'If service stops',
            body: 'Your balance may remain locked past the invoice deadline. Network timeouts can take days. Check your paying wallet and contact the host before trying again.',
          },
          {
            icon: Wallet,
            title: 'Test funds only',
            body: 'HUSD is a simulated stablecoin on CKB testnet. It cannot be redeemed for dollars. The demo never requires real funds.',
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
          href="/"
          style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
          className="rounded-2xl px-5 py-3 font-semibold"
        >
          Browse Open Events
        </Link>
        <Link
          href="/organiser/new"
          style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
          className="rounded-2xl border px-5 py-3 font-semibold"
        >
          Host an Event
        </Link>
      </div>
    </main>
  );
}
