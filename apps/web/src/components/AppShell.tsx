'use client';

import { useState } from 'react';
import Link from 'next/link';
import {
  CalendarCheck,
  List,
  MoonStars,
  ShieldCheck,
  Sparkle,
  SunDim,
  TerminalWindow,
  X,
} from '@phosphor-icons/react';
import { tokens } from '@hasp/ui';
import { HaspMarkA } from './HaspMarkA';
import { useTheme } from './ThemeProvider';

export function AppShell({
  children,
  hideChrome = false,
}: {
  children: React.ReactNode;
  hideChrome?: boolean;
}) {
  const { mode, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  if (hideChrome) {
    return <>{children}</>;
  }

  return (
    <div className="flex min-h-screen flex-col">
      {/* Subtle brand 5-stripe hairline at top */}
      <div className="grid h-1 w-full grid-cols-5" aria-hidden="true">
        {tokens.brand.stripes.map((hex) => (
          <div key={hex} style={{ backgroundColor: hex }} />
        ))}
      </div>

      <header
        style={{
          backgroundColor: 'var(--hasp-surface)',
          borderColor: 'var(--hasp-border)',
        }}
        className="sticky top-0 z-30 border-b backdrop-blur-md"
      >
        <div className="mx-auto flex max-w-5xl items-center justify-between px-4 py-3 sm:px-6">
          <Link href="/" className="flex items-center gap-2.5">
            <HaspMarkA state="locked" size={26} />
            <span
              style={{ color: 'var(--hasp-text)' }}
              className="font-display text-xl font-bold tracking-tight"
            >
              hasp
            </span>
            <span
              style={{
                backgroundColor: 'var(--hasp-locked-soft)',
                color: 'var(--hasp-locked)',
              }}
              className="hidden rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold sm:inline-block"
            >
              TESTNET
            </span>
          </Link>

          <nav className="hidden items-center gap-5 text-sm font-medium md:flex">
            <Link href="/sandbox" className="flex items-center gap-1.5 opacity-80 hover:opacity-100">
              <Sparkle size={16} weight="duotone" />
              Judge Sandbox
            </Link>
            <Link href="/organiser" className="flex items-center gap-1.5 opacity-80 hover:opacity-100">
              <CalendarCheck size={16} weight="duotone" />
              Organiser
            </Link>
            <Link href="/trust" className="flex items-center gap-1.5 opacity-80 hover:opacity-100">
              <ShieldCheck size={16} weight="duotone" />
              Trust & Terms
            </Link>
            <Link href="/admin" className="flex items-center gap-1.5 opacity-80 hover:opacity-100">
              <TerminalWindow size={16} weight="duotone" />
              Admin
            </Link>
          </nav>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={toggle}
              aria-label={`Switch to ${mode === 'light' ? 'dark' : 'light'} mode`}
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl border"
            >
              {mode === 'light' ? (
                <MoonStars size={18} weight="duotone" />
              ) : (
                <SunDim size={18} weight="duotone" />
              )}
            </button>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Toggle menu"
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl border md:hidden"
            >
              {menuOpen ? <X size={18} weight="duotone" /> : <List size={18} weight="duotone" />}
            </button>
          </div>
        </div>

        {menuOpen && (
          <nav
            style={{
              backgroundColor: 'var(--hasp-surface)',
              borderColor: 'var(--hasp-border)',
            }}
            className="flex flex-col gap-3 border-t px-4 py-4 text-sm font-medium md:hidden"
          >
            <Link href="/sandbox" onClick={() => setMenuOpen(false)}>
              Judge Sandbox (3-min demo)
            </Link>
            <Link href="/organiser" onClick={() => setMenuOpen(false)}>
              Organiser Console
            </Link>
            <Link href="/organiser/new" onClick={() => setMenuOpen(false)}>
              Create Event
            </Link>
            <Link href="/trust" onClick={() => setMenuOpen(false)}>
              Trust Model & Terms
            </Link>
            <Link href="/pilot" onClick={() => setMenuOpen(false)}>
              Pilot Protocol
            </Link>
            <Link href="/admin" onClick={() => setMenuOpen(false)}>
              Admin & Nodes
            </Link>
          </nav>
        )}
      </header>

      <div className="flex-1">{children}</div>

      <footer
        style={{
          borderColor: 'var(--hasp-border)',
          color: 'var(--hasp-text-muted)',
        }}
        className="border-t px-4 py-6 text-xs sm:px-6"
      >
        <div className="mx-auto flex max-w-5xl flex-col justify-between gap-3 sm:flex-row sm:items-center">
          <div>
            Deposits stay in your Fiber channel as a hold invoice — never pooled. Testnet build (fnn v0.11.0-rc2).
          </div>
          <div className="flex flex-wrap gap-4 font-medium">
            <Link href="/trust" className="underline">
              Trust & Terms
            </Link>
            <Link href="/pilot" className="underline">
              Pilot Kit
            </Link>
            <Link href="/ui" className="underline">
              Design System
            </Link>
            <Link href="/s4-spike" className="underline">
              WASM Lab
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
