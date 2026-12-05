'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  CheckCircle,
  LockSimple,
  LockSimpleOpen,
  QrCode,
  ShieldCheck,
  Sparkle,
} from '@phosphor-icons/react';
import { getStatusMeta, tokens } from '@hasp/ui';
import { HaspMarkA } from '@/components/HaspMarkA';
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

export default function UiShowcasePage() {
  const { mode, toggle } = useTheme();
  const [markState, setMarkState] = useState<'locked' | 'released'>('locked');
  const palette = tokens.color[mode];

  return (
    <main className="mx-auto max-w-4xl px-4 py-10 sm:px-6">
      <div className="mb-8 flex flex-wrap items-center justify-between gap-3">
        <Link href="/" style={{ color: palette.textMuted }} className="text-sm underline">
          ← Back to Hasp
        </Link>
        <div className="flex gap-2">
          <button
            onClick={() => setMarkState((s) => (s === 'locked' ? 'released' : 'locked'))}
            style={{
              borderColor: palette.border,
              backgroundColor: palette.surface,
              color: palette.text,
            }}
            className="rounded-xl border px-4 py-2 text-xs font-semibold"
          >
            Toggle Latch ({markState})
          </button>
          <button
            onClick={toggle}
            style={{
              backgroundColor: palette.primary,
              color: palette.primaryText,
            }}
            className="rounded-xl px-4 py-2 text-xs font-semibold"
          >
            Switch to {mode === 'light' ? 'Dark' : 'Light'} Mode
          </button>
        </div>
      </div>

      <div
        style={{ backgroundColor: palette.surface, borderColor: palette.border }}
        className="flex flex-col items-start gap-6 rounded-2xl border p-6 sm:flex-row sm:items-center"
      >
        <div
          style={{ backgroundColor: '#11131A' }}
          className="flex h-24 w-24 shrink-0 items-center justify-center rounded-2xl"
        >
          <HaspMarkA state={markState} size={56} />
        </div>
        <div>
          <h1 className="font-display text-3xl font-bold">Hasp Design System</h1>
          <p style={{ color: palette.textMuted }} className="mt-1.5 text-sm">
            5-stripe brand palette + Schibsted Grotesk / Bricolage Grotesque / Martian Mono + Phosphor Duotone icons.
          </p>
          <div className="mt-4 flex flex-wrap gap-2">
            {tokens.brand.stripes.map((hex) => (
              <div
                key={hex}
                style={{ borderColor: palette.border }}
                className="flex items-center gap-2 rounded-lg border px-2.5 py-1 font-mono text-xs"
              >
                <span className="h-3.5 w-3.5 rounded" style={{ backgroundColor: hex }} />
                <span>{hex}</span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="mt-6 grid gap-4 sm:grid-cols-3">
        <div
          style={{
            backgroundColor: palette.lockedSoft,
            borderColor: palette.locked,
          }}
          className="rounded-2xl border p-4"
        >
          <div style={{ color: palette.locked }} className="flex items-center gap-1.5 text-xs font-bold uppercase">
            <LockSimple size={16} weight="duotone" />
            Locked
          </div>
          <div className="mt-1 font-mono text-lg font-bold">2 CKB held</div>
          <div style={{ color: palette.textMuted }} className="mt-1 text-xs">
            Latch closed in your channel.
          </div>
        </div>

        <div
          style={{
            backgroundColor: palette.releasedSoft,
            borderColor: palette.released,
          }}
          className="rounded-2xl border p-4"
        >
          <div style={{ color: palette.released }} className="flex items-center gap-1.5 text-xs font-bold uppercase">
            <LockSimpleOpen size={16} weight="duotone" />
            Released
          </div>
          <div className="mt-1 font-mono text-lg font-bold">Back in 5 ms</div>
          <div style={{ color: palette.textMuted }} className="mt-1 text-xs">
            Latch swung open, zero fee.
          </div>
        </div>

        <div
          style={{
            backgroundColor: palette.forfeitedSoft,
            borderColor: palette.border,
          }}
          className="rounded-2xl border p-4"
        >
          <div style={{ color: palette.forfeited }} className="flex items-center gap-1.5 text-xs font-bold uppercase">
            <ShieldCheck size={16} weight="duotone" />
            Forfeited
          </div>
          <div className="mt-1 font-mono text-lg font-bold">Settled to host</div>
          <div style={{ color: palette.textMuted }} className="mt-1 text-xs">
            Grace period ended without check-in.
          </div>
        </div>
      </div>

      <section
        style={{
          backgroundColor: palette.surface,
          borderColor: palette.border,
        }}
        className="mt-6 rounded-2xl border p-6"
      >
        <div className="flex items-center gap-2">
          <Sparkle size={18} weight="duotone" />
          <h2 className="text-sm font-semibold">Iconography (Phosphor Duotone) & State Badges</h2>
        </div>
        <div style={{ color: palette.textMuted }} className="mt-2 flex items-center gap-4 text-xs">
          <span className="flex items-center gap-1">
            <QrCode size={16} weight="duotone" /> Rotating Venue QR
          </span>
          <span className="flex items-center gap-1">
            <CheckCircle size={16} weight="duotone" /> Instant Check-in
          </span>
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          {SAMPLE_STATES.map((s) => {
            const meta = getStatusMeta(s);
            return (
              <span
                key={s}
                style={{
                  backgroundColor: palette.surfaceMuted,
                  color: palette.text,
                  borderColor: palette.border,
                }}
                className="rounded-full border px-3 py-1.5 text-xs font-medium"
              >
                {meta.label} · {meta.headline}
              </span>
            );
          })}
        </div>
      </section>
    </main>
  );
}
