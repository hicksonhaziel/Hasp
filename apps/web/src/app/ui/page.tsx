'use client';

import { useState } from 'react';
import Link from 'next/link';
import { getStatusMeta, getThemeStyleVars, tokens, type ThemeMode } from '@hasp/ui';

const SAMPLE_STATES = [
  'REGISTERED',
  'WAITLISTED',
  'INVITED_TO_LOCK',
  'LOCK_PENDING',
  'LOCKED',
  'RELEASED',
  'NO_SHOW',
  'FORFEITED',
  'EXPIRED',
  'DISPUTED',
];

export default function UiShowcasePage() {
  const [mode, setMode] = useState<ThemeMode>('light');
  const vars = getThemeStyleVars(mode);
  const palette = tokens.color[mode];

  return (
    <main
      style={{
        backgroundColor: vars['--hasp-bg'],
        color: vars['--hasp-text'],
        minHeight: '100vh',
      }}
      className="px-6 py-10 transition-colors"
    >
      <div className="mx-auto max-w-3xl">
        <div className="mb-8 flex items-center justify-between">
          <Link href="/" style={{ color: vars['--hasp-text-muted'] }} className="text-sm underline">
            ← Back to Hasp
          </Link>
          <button
            onClick={() => setMode((m) => (m === 'light' ? 'dark' : 'light'))}
            style={{
              backgroundColor: palette.primary,
              color: palette.primaryText,
            }}
            className="rounded-xl px-4 py-2 text-xs font-semibold"
          >
            Switch to {mode === 'light' ? 'Dark' : 'Light'} Mode
          </button>
        </div>

        <h1 className="text-3xl font-bold">Hasp Design System (`@hasp/ui`)</h1>
        <p style={{ color: vars['--hasp-text-muted'] }} className="mt-2 text-sm">
          Semantic colour tokens for Lock (amber), Release (emerald), and Forfeit (neutral), plus all mandatory commitment states.
        </p>

        <div className="mt-8 grid gap-4 sm:grid-cols-3">
          <div
            style={{
              backgroundColor: palette.lockedSoft,
              borderColor: palette.locked,
            }}
            className="rounded-2xl border p-4"
          >
            <div style={{ color: palette.locked }} className="text-xs font-bold uppercase">
              Locked
            </div>
            <div className="mt-1 text-lg font-bold">2 CKB held</div>
            <div style={{ color: vars['--hasp-text-muted'] }} className="mt-1 text-xs">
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
            <div style={{ color: palette.released }} className="text-xs font-bold uppercase">
              Released
            </div>
            <div className="mt-1 text-lg font-bold">Back in 5 ms</div>
            <div style={{ color: vars['--hasp-text-muted'] }} className="mt-1 text-xs">
              Latch swung open, zero fee.
            </div>
          </div>

          <div
            style={{
              backgroundColor: palette.forfeitedSoft,
              borderColor: vars['--hasp-border'],
            }}
            className="rounded-2xl border p-4"
          >
            <div style={{ color: palette.forfeited }} className="text-xs font-bold uppercase">
              Forfeited
            </div>
            <div className="mt-1 text-lg font-bold">Settled to host</div>
            <div style={{ color: vars['--hasp-text-muted'] }} className="mt-1 text-xs">
              Grace period ended without check-in.
            </div>
          </div>
        </div>

        <section
          style={{
            backgroundColor: vars['--hasp-surface'],
            borderColor: vars['--hasp-border'],
          }}
          className="mt-8 rounded-2xl border p-6"
        >
          <h2 className="text-sm font-semibold">State Badges</h2>
          <div className="mt-4 flex flex-wrap gap-2">
            {SAMPLE_STATES.map((s) => {
              const meta = getStatusMeta(s);
              return (
                <span
                  key={s}
                  style={{
                    backgroundColor: vars['--hasp-surface-muted'],
                    color: vars['--hasp-text'],
                  }}
                  className="rounded-full px-3 py-1.5 text-xs font-medium"
                >
                  {meta.label} · {meta.headline}
                </span>
              );
            })}
          </div>
        </section>
      </div>
    </main>
  );
}
