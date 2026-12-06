'use client';

import { useState } from 'react';
import Link from 'next/link';
import { tokens } from '@hasp/ui';
import { HaspAvatar } from '@/components/HaspAvatar';
import { HaspMarkA } from '@/components/HaspMarkA';
import { FadeInView, MotionSurface, StatusPill } from '@/components/MotionPrimitives';
import { useTheme } from '@/components/ThemeProvider';

const SAMPLE_STATES = [
  'REGISTERED',
  'WAITLISTED',
  'INVITED_TO_LOCK',
  'LOCK_PENDING',
  'LOCKED',
  'RELEASED',
  'NO_SHOW',
  'FORFEITED',
  'PAID_OUT',
  'EXPIRED',
  'DISPUTED',
];

export default function DesignSystemShowcasePage() {
  const { mode, toggle } = useTheme();
  const [markState, setMarkState] = useState<'locked' | 'released'>('locked');

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6">
      <FadeInView>
        <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
          <div>
            <Link href="/" style={{ color: 'var(--hasp-text-muted)' }} className="text-xs underline">
              &larr; Back to Hasp
            </Link>
            <h1 className="mt-1 font-display text-3xl tracking-tight">Hasp Design System</h1>
            <p className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
              Alata Display · Instrument Sans UI · Red Hat Mono · Phosphor Duotone · Spring Motion
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setMarkState((s) => (s === 'locked' ? 'released' : 'locked'))}
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface)',
              }}
              className="rounded-xl border px-4 py-2 text-xs font-semibold"
            >
              Toggle Latch ({markState})
            </button>
            <button
              type="button"
              onClick={toggle}
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="rounded-xl px-4 py-2 text-xs font-semibold"
            >
              Mode: {mode}
            </button>
          </div>
        </div>
      </FadeInView>

      <div className="grid gap-6 md:grid-cols-2">
        <MotionSurface className="p-6">
          <div className="font-display text-xl">Interactive Hinged Latch Mark</div>
          <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Driven by Framer Motion spring physics matching commitment state transitions.
          </p>
          <div className="mt-6 flex items-center gap-6">
            <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-3xl p-5">
              <HaspMarkA state={markState} size={64} />
            </div>
            <div className="flex items-center gap-3">
              <HaspAvatar role="organiser" size={48} />
              <HaspAvatar role="attendee" size={48} />
              <HaspAvatar role="builder" size={48} />
            </div>
          </div>
        </MotionSurface>

        <MotionSurface className="p-6">
          <div className="font-display text-xl">5-Stripe Hasp Gradient Spectrum</div>
          <div className="mt-4 grid h-14 grid-cols-5 overflow-hidden rounded-2xl">
            {tokens.brand.stripes.map((hex) => (
              <div key={hex} style={{ backgroundColor: hex }} className="flex items-end p-2 font-mono text-[10px] font-bold text-[#171A21]">
                {hex}
              </div>
            ))}
          </div>
          <div className="mt-4 space-y-1 text-xs">
            <div className="font-display text-xl">Display Headline (Alata)</div>
            <div className="font-sans">UI Body Copy & Controls (Instrument Sans)</div>
            <div className="font-mono">0x7f9a...e312 · 2.00 CKB · 142 ms (Red Hat Mono)</div>
          </div>
        </MotionSurface>
      </div>

      <MotionSurface className="mt-6 p-6">
        <div className="font-display text-xl">Commitment Lifecycle Status Badges</div>
        <div className="mt-4 flex flex-wrap gap-2.5">
          {SAMPLE_STATES.map((st) => (
            <StatusPill key={st} state={st} />
          ))}
        </div>
      </MotionSurface>
    </main>
  );
}
