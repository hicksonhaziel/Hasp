'use client';

import { useState } from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { AnimatePresence, motion } from 'framer-motion';
import {
  CalendarCheck,
  Compass,
  List,
  MoonStars,
  Pulse,
  SlidersHorizontal,
  Sparkle,
  SunDim,
  Ticket,
  Wallet,
  X,
} from '@phosphor-icons/react';
import { tokens } from '@hasp/ui';
import { HaspAvatar } from './HaspAvatar';
import { HaspMarkA } from './HaspMarkA';
import { useTheme } from './ThemeProvider';

const NAV_LINKS = [
  { href: '/', label: 'Explore', icon: Compass, match: (p: string) => p === '/' || p.startsWith('/events') },
  { href: '/me', label: 'My Tickets', icon: Ticket, match: (p: string) => p === '/me' || p.startsWith('/commitments') },
  { href: '/funding', label: 'Get CKB', icon: Wallet, match: (p: string) => p.startsWith('/funding') },
  { href: '/organiser', label: 'Organiser', icon: CalendarCheck, match: (p: string) => p.startsWith('/organiser') },
  { href: '/sandbox', label: 'Sandbox', icon: Sparkle, match: (p: string) => p.startsWith('/sandbox') },
  { href: '/status', label: 'Status', icon: Pulse, match: (p: string) => p.startsWith('/status') },
];

export function isFocusedRoutePath(pathname: string | null): boolean {
  if (!pathname) return false;
  if (pathname.startsWith('/embed/')) return true;
  if (pathname.startsWith('/organiser/login')) return true;
  if (pathname.startsWith('/organiser/staff')) return true;
  if (pathname.endsWith('/qr')) return true;
  if (pathname.endsWith('/report')) return true;
  return false;
}

export function AppShell({
  children,
  hideChrome = false,
}: {
  children: React.ReactNode;
  hideChrome?: boolean;
}) {
  const pathname = usePathname();
  const { mode, toggle } = useTheme();
  const [menuOpen, setMenuOpen] = useState(false);

  const focusedRoute = hideChrome || isFocusedRoutePath(pathname);

  if (focusedRoute) {
    return <div className="min-h-screen">{children}</div>;
  }

  return (
    <div className="flex min-h-screen flex-col hasp-gradient-mesh">
      {/* Subtle 5-stripe Hasp palette spectrum hairline */}
      <div className="grid h-1 w-full grid-cols-5" aria-hidden="true">
        {tokens.brand.stripes.map((hex) => (
          <div key={hex} style={{ backgroundColor: hex }} />
        ))}
      </div>

      <header
        style={{
          backgroundColor: mode === 'dark' ? 'rgba(22, 25, 35, 0.86)' : 'rgba(255, 255, 255, 0.88)',
          borderColor: 'var(--hasp-border)',
        }}
        className="sticky top-0 z-40 border-b backdrop-blur-lg"
      >
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <Link href="/" className="group flex items-center gap-2.5">
            <HaspMarkA state="locked" size={26} />
            <span
              style={{ color: 'var(--hasp-text)' }}
              className="font-display text-xl tracking-tight"
            >
              hasp
            </span>
            <span
              style={{
                backgroundColor: 'var(--hasp-locked-soft)',
                color: 'var(--hasp-locked)',
              }}
              className="hidden rounded-full px-2 py-0.5 font-mono text-[10px] font-semibold tracking-wide sm:inline-block"
            >
              TESTNET
            </span>
          </Link>

          <nav className="hidden items-center gap-1 text-sm font-medium lg:flex" aria-label="Main navigation">
            {NAV_LINKS.map((item) => {
              const Icon = item.icon;
              const active = item.match(pathname ?? '/');
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className="relative flex items-center gap-1.5 rounded-full px-3.5 py-1.5 transition-opacity hover:opacity-100"
                  style={{
                    color: active ? 'var(--hasp-locked)' : 'var(--hasp-text)',
                    opacity: active ? 1 : 0.78,
                  }}
                >
                  {active && (
                    <motion.span
                      layoutId="hasp-nav-pill"
                      transition={{ type: 'spring', stiffness: 420, damping: 32 }}
                      style={{ backgroundColor: 'var(--hasp-locked-soft)' }}
                      className="absolute inset-0 -z-10 rounded-full"
                    />
                  )}
                  <Icon size={16} weight="duotone" />
                  <span>{item.label}</span>
                </Link>
              );
            })}
          </nav>

          <div className="flex items-center gap-2">
            <Link
              href="/admin"
              title="Ops & Nodes Console"
              aria-label="Ops and Nodes Console"
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: pathname?.startsWith('/admin')
                  ? 'var(--hasp-locked-soft)'
                  : 'var(--hasp-surface-muted)',
                color: pathname?.startsWith('/admin') ? 'var(--hasp-locked)' : 'var(--hasp-text)',
              }}
              className="hidden h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-semibold sm:inline-flex"
            >
              <SlidersHorizontal size={16} weight="duotone" />
              <span className="hidden xl:inline">Ops</span>
            </Link>

            <motion.button
              type="button"
              whileTap={{ scale: 0.92 }}
              onClick={toggle}
              aria-label={`Switch to ${mode === 'light' ? 'dark' : 'light'} mode`}
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl border"
            >
              <motion.span
                key={mode}
                initial={{ rotate: -25, opacity: 0.6 }}
                animate={{ rotate: 0, opacity: 1 }}
                transition={{ duration: 0.2 }}
              >
                {mode === 'light' ? (
                  <MoonStars size={18} weight="duotone" />
                ) : (
                  <SunDim size={18} weight="duotone" />
                )}
              </motion.span>
            </motion.button>

            <Link
              href="/me"
              title="Your Attendee Passport"
              className="hidden items-center gap-2 rounded-full pr-1 sm:inline-flex"
            >
              <HaspAvatar role="attendee" size={32} alt="Attendee passport avatar" />
            </Link>

            <button
              type="button"
              onClick={() => setMenuOpen((o) => !o)}
              aria-label="Toggle navigation menu"
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="flex h-9 w-9 items-center justify-center rounded-xl border lg:hidden"
            >
              {menuOpen ? <X size={18} weight="duotone" /> : <List size={18} weight="duotone" />}
            </button>
          </div>
        </div>

        <AnimatePresence>
          {menuOpen && (
            <motion.nav
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: 'auto', opacity: 1 }}
              exit={{ height: 0, opacity: 0 }}
              transition={{ duration: 0.22 }}
              style={{
                backgroundColor: 'var(--hasp-surface)',
                borderColor: 'var(--hasp-border)',
              }}
              className="overflow-hidden border-t lg:hidden"
              aria-label="Mobile navigation"
            >
              <div className="grid grid-cols-2 gap-2 px-4 py-4 text-sm font-medium sm:grid-cols-3">
                {NAV_LINKS.map((item) => {
                  const Icon = item.icon;
                  const active = item.match(pathname ?? '/');
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      onClick={() => setMenuOpen(false)}
                      style={{
                        backgroundColor: active ? 'var(--hasp-locked-soft)' : 'var(--hasp-surface-muted)',
                        color: active ? 'var(--hasp-locked)' : 'var(--hasp-text)',
                      }}
                      className="flex items-center gap-2 rounded-2xl px-3 py-2.5"
                    >
                      <Icon size={16} weight="duotone" />
                      <span>{item.label}</span>
                    </Link>
                  );
                })}
                <Link
                  href="/admin"
                  onClick={() => setMenuOpen(false)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    color: 'var(--hasp-text)',
                  }}
                  className="flex items-center gap-2 rounded-2xl px-3 py-2.5"
                >
                  <SlidersHorizontal size={16} weight="duotone" />
                  <span>Ops & Nodes</span>
                </Link>
                <Link
                  href="/organiser/new"
                  onClick={() => setMenuOpen(false)}
                  style={{
                    backgroundColor: 'var(--hasp-surface-muted)',
                    color: 'var(--hasp-text)',
                  }}
                  className="flex items-center gap-2 rounded-2xl px-3 py-2.5"
                >
                  <Sparkle size={16} weight="duotone" />
                  <span>Create Event</span>
                </Link>
              </div>
            </motion.nav>
          )}
        </AnimatePresence>
      </header>

      <div className="flex-1">{children}</div>

      <footer
        style={{
          backgroundColor: mode === 'dark' ? 'rgba(22, 25, 35, 0.72)' : 'rgba(255, 255, 255, 0.75)',
          borderColor: 'var(--hasp-border)',
          color: 'var(--hasp-text-muted)',
        }}
        className="mt-14 border-t px-4 py-6 text-xs backdrop-blur-md sm:px-6"
      >
        <div className="mx-auto flex max-w-6xl flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-2.5">
            <HaspMarkA state="released" size={18} />
            <span>
              Deposits stay in your Fiber channel as a hold invoice — never pooled or held in escrow. Testnet build (fnn v0.11.0-rc2).
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-4 font-medium">
            <Link href="/trust" className="hover:underline">
              Trust & Terms
            </Link>
            <Link href="/pilot" className="hover:underline">
              Pilot Kit
            </Link>
            <Link href="/status" className="hover:underline">
              Public Status
            </Link>
            <Link href="/ui" className="hover:underline">
              Design System
            </Link>
            <Link href="/s4-spike" className="hover:underline">
              WASM Lab
            </Link>
          </div>
        </div>
      </footer>
    </div>
  );
}
