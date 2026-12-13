'use client';

import Link from 'next/link';
import { CalendarCheck, CheckCircle, ClipboardText, QrCode, UsersThree } from '@phosphor-icons/react';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';
import { HaspAvatar } from '@/components/HaspAvatar';

export default function PilotKitPage() {
  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div className="flex items-center gap-3.5">
          <HaspAvatar role="organiser" size={50} alt="Host pilot avatar" />
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase" style={{ color: 'var(--hasp-locked)' }}>
              <ClipboardText size={15} weight="duotone" />
              Community Organiser Playbook
            </div>
            <h1 className="font-display text-3xl tracking-tight sm:text-4xl">Hasp Host Pilot Kit</h1>
          </div>
        </div>
        <p className="mt-3 max-w-2xl text-sm leading-relaxed sm:text-base" style={{ color: 'var(--hasp-text-muted)' }}>
          Launch a low-friction pilot with your local builder meetup, study cohort, or online workshop — and prove attendance lift cleanly using Hasp&apos;s built-in 50/50 A/B comparison.
        </p>
      </FadeInView>

      <div className="mt-8 grid gap-4 md:grid-cols-2">
        {[
          {
            icon: CalendarCheck,
            step: '1. Configure Fair Policies',
            body: 'Publish the amount, cancellation cutoff and grace period. Explain who receives a missed deposit. HUSD is a simulated testnet asset.',
          },
          {
            icon: UsersThree,
            step: '2. Turn On 50/50 A/B Measurement',
            body: 'If participants agree, compare all assigned guests in each group. Record who leaves before locking. Small testnet groups can reveal friction, but cannot prove a financial effect.',
          },
          {
            icon: QrCode,
            step: '3. Put Door QR on TV or Laptop',
            body: 'Open the venue code on a staff device. Have a host available to help anyone who cannot scan it.',
          },
          {
            icon: CheckCircle,
            step: '4. Export CSV & Field Report',
            body: 'Count verified check-ins, early cancellations and guests who came from the waitlist. Keep exports private and share only aggregate results.',
          },
        ].map((item) => {
          const Icon = item.icon;
          return (
            <MotionSurface key={item.step} className="p-6">
              <Icon size={22} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              <h2 className="mt-3 font-display text-xl">{item.step}</h2>
              <p className="mt-2 text-xs leading-relaxed sm:text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
                {item.body}
              </p>
            </MotionSurface>
          );
        })}
      </div>

      <MotionSurface className="mt-6 flex flex-wrap items-center justify-between gap-4 p-6">
        <div>
          <div className="font-display text-xl">Ready to host your first pilot?</div>
          <p className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Sign in via 1-Click Sandbox or Magic Link and publish in under a minute.
          </p>
        </div>
        <div className="flex flex-wrap gap-3 text-xs font-semibold">
          <Link
            href="/organiser/new"
            style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
            className="rounded-2xl px-5 py-3"
          >
            Create Event Now
          </Link>
          <Link
            href="/embed/fiber-demo-meetup"
            style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
            className="rounded-2xl px-5 py-3"
          >
            Preview Embed Widget
          </Link>
        </div>
      </MotionSurface>
    </main>
  );
}
