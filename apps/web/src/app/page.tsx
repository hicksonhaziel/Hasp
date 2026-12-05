'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  CalendarBlank,
  CalendarPlus,
  CheckCircle,
  LockSimple,
  LockSimpleOpen,
  ShieldCheck,
  Sparkle,
  UsersThree,
} from '@phosphor-icons/react';
import { apiFetch, formatShannonsAsCkb } from '@/lib/api';
import { HaspMarkA } from '@/components/HaspMarkA';

interface EventItem {
  id: string;
  slug: string;
  title: string;
  description: string;
  organisation_name: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  deposit_amount_shannons: string;
  registered_count: string;
  waitlisted_count: string;
  mode: string;
  status: string;
}

export default function HomePage() {
  const [events, setEvents] = useState<EventItem[]>([]);
  const [previewReleased, setPreviewReleased] = useState(false);

  useEffect(() => {
    apiFetch<{ events: EventItem[] }>('/api/events')
      .then((res) => setEvents(res.events))
      .catch(() => undefined);
  }, []);

  return (
    <main className="mx-auto max-w-5xl px-4 py-10 sm:px-6 sm:py-14">
      <section
        style={{
          backgroundColor: 'var(--hasp-surface)',
          borderColor: 'var(--hasp-border)',
        }}
        className="grid gap-8 rounded-3xl border p-6 shadow-sm sm:p-10 lg:grid-cols-[1.2fr,0.8fr] lg:items-center"
      >
        <div>
          <div
            style={{
              backgroundColor: 'var(--hasp-locked-soft)',
              color: 'var(--hasp-locked)',
            }}
            className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold"
          >
            <Sparkle size={14} weight="duotone" />
            Built on Nervos Fiber Testnet · fnn v0.11.0-rc2
          </div>

          <h1 className="font-display mt-4 text-3xl font-bold tracking-tight sm:text-5xl">
            Lock your spot. Get it back when you show up.
          </h1>

          <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-4 text-base leading-relaxed sm:text-lg">
            Hasp turns a free RSVP into a real commitment. Deposits are never pooled — they stay in
            your own Fiber payment channel as a hold and return automatically at check-in with zero fee.
          </p>

          <div className="mt-7 flex flex-wrap gap-3">
            <Link
              href="/sandbox"
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="inline-flex items-center gap-2 rounded-xl px-5 py-3 text-sm font-semibold transition-opacity hover:opacity-90"
            >
              <Sparkle size={18} weight="duotone" />
              Try 3-Min Judge Sandbox
              <ArrowRight size={16} weight="duotone" />
            </Link>
            <Link
              href="/organiser/new"
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="inline-flex items-center gap-2 rounded-xl border px-5 py-3 text-sm font-semibold"
            >
              <CalendarPlus size={18} weight="duotone" />
              Create Event
            </Link>
          </div>
        </div>

        {/* Interactive signature lock/release latch widget */}
        <div
          style={{
            backgroundColor: '#11131A',
            borderColor: '#272D40',
          }}
          className="flex flex-col items-center justify-between rounded-2xl border p-6 text-center text-[#F6F9FF]"
        >
          <div className="text-xs font-medium uppercase tracking-wider text-[#A1AAC2]">
            Interactive Latch Preview
          </div>
          <div className="my-5 flex h-28 items-center justify-center">
            <HaspMarkA state={previewReleased ? 'released' : 'locked'} size={78} />
          </div>
          <div className="font-mono text-sm font-semibold">
            {previewReleased ? (
              <span className="text-[#5EEAD4]">Released in 180 ms · 0 fee</span>
            ) : (
              <span className="text-[#D7B2FF]">2.00 CKB locked in channel</span>
            )}
          </div>
          <button
            type="button"
            onClick={() => setPreviewReleased((v) => !v)}
            className="mt-4 inline-flex items-center gap-2 rounded-xl bg-[#D4EAFF] px-4 py-2 text-xs font-semibold text-[#11131A] transition-opacity hover:opacity-90"
          >
            {previewReleased ? (
              <>
                <LockSimple size={15} weight="duotone" /> Snap Latch Shut
              </>
            ) : (
              <>
                <LockSimpleOpen size={15} weight="duotone" /> Simulate Check-in Release
              </>
            )}
          </button>
        </div>
      </section>

      <section className="mt-8 grid gap-4 sm:grid-cols-3">
        <div
          style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
          className="rounded-2xl border p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <UsersThree size={20} weight="duotone" /> 1. Free RSVP upfront
          </div>
          <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1.5 text-xs leading-relaxed">
            No wallet required just to register. Lock requests open 24–36h before the event.
          </p>
        </div>
        <div
          style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
          className="rounded-2xl border p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <LockSimple size={20} weight="duotone" /> 2. Hold in your channel
          </div>
          <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1.5 text-xs leading-relaxed">
            Use our built-in WASM node, scan with any Fiber wallet, or click Sandbox Lock on testnet.
          </p>
        </div>
        <div
          style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
          className="rounded-2xl border p-5"
        >
          <div className="flex items-center gap-2 text-sm font-semibold">
            <CheckCircle size={20} weight="duotone" /> 3. Instant 0-fee return
          </div>
          <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1.5 text-xs leading-relaxed">
            Scan at the door and Hasp cancels the hold invoice immediately. No card refund fees lost.
          </p>
        </div>
      </section>

      <section className="mt-10">
        <div className="flex items-center justify-between">
          <h2 className="font-display text-xl font-bold">Upcoming Events</h2>
          <Link href="/organiser" className="text-xs font-semibold underline">
            Manage in Organiser Console
          </Link>
        </div>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {events.map((ev) => (
            <div
              key={ev.id}
              style={{
                backgroundColor: 'var(--hasp-surface)',
                borderColor: 'var(--hasp-border)',
              }}
              className="flex flex-col justify-between rounded-2xl border p-5 transition-shadow hover:shadow-sm"
            >
              <div>
                <div className="flex items-center justify-between gap-2">
                  <span style={{ color: 'var(--hasp-text-muted)' }} className="text-xs font-medium">
                    {ev.organisation_name}
                  </span>
                  <span
                    style={{
                      backgroundColor:
                        ev.status === 'cancelled'
                          ? 'var(--hasp-forfeited-soft)'
                          : 'var(--hasp-locked-soft)',
                      color:
                        ev.status === 'cancelled' ? 'var(--hasp-forfeited)' : 'var(--hasp-locked)',
                    }}
                    className="rounded-full px-2.5 py-0.5 font-mono text-[11px] font-semibold"
                  >
                    {ev.status === 'cancelled'
                      ? 'Cancelled'
                      : ev.mode === 'baseline_off'
                        ? 'Free'
                        : `${formatShannonsAsCkb(ev.deposit_amount_shannons)} hold`}
                  </span>
                </div>
                <h3 className="mt-2 text-lg font-bold">{ev.title}</h3>
                <div
                  style={{ color: 'var(--hasp-text-muted)' }}
                  className="mt-1.5 flex items-center gap-1.5 text-xs"
                >
                  <CalendarBlank size={14} weight="duotone" />
                  {new Date(ev.starts_at).toLocaleString()}
                </div>
                <div style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
                  {ev.registered_count}/{ev.capacity} spots filled
                  {Number(ev.waitlisted_count) > 0 ? ` · ${ev.waitlisted_count} waitlisted` : ''}
                </div>
              </div>

              <div className="mt-5 flex items-center justify-between gap-3">
                <Link
                  href={`/events/${ev.slug}`}
                  style={{
                    backgroundColor: 'var(--hasp-primary)',
                    color: 'var(--hasp-primary-text)',
                  }}
                  className="rounded-xl px-4 py-2 text-xs font-semibold"
                >
                  Open Event & RSVP
                </Link>
                <Link href={`/organiser/${ev.slug}`} className="text-xs font-medium underline">
                  Console
                </Link>
              </div>
            </div>
          ))}

          {events.length === 0 && (
            <div
              style={{
                backgroundColor: 'var(--hasp-surface)',
                borderColor: 'var(--hasp-border)',
                color: 'var(--hasp-text-muted)',
              }}
              className="col-span-full rounded-2xl border border-dashed p-8 text-center text-sm"
            >
              No events loaded yet. Make sure the API server is running or use the{' '}
              <Link href="/sandbox" className="underline">
                Judge Sandbox
              </Link>
              .
            </div>
          )}
        </div>
      </section>

      <section
        style={{
          backgroundColor: 'var(--hasp-surface-muted)',
          borderColor: 'var(--hasp-border)',
        }}
        className="mt-10 flex items-start gap-3 rounded-2xl border p-4 text-xs"
      >
        <ShieldCheck size={20} weight="duotone" className="mt-0.5 shrink-0" />
        <p style={{ color: 'var(--hasp-text-muted)' }}>
          <strong style={{ color: 'var(--hasp-text)' }}>Honest trust model:</strong> Deposits are not
          pooled and stay in your own Fiber channel as a locked payment. Hasp&apos;s resolution service
          releases or settles holds per event policy.{' '}
          <Link href="/trust" className="underline">
            Read plain-language trust details
          </Link>
          .
        </p>
      </section>
    </main>
  );
}
