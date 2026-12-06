'use client';

import { useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { motion } from 'framer-motion';
import {
  ArrowRight,
  CalendarBlank,
  CheckCircle,
  Compass,
  CurrencyCircleDollar,
  LockSimple,
  MapPin,
  Ticket,
  UsersThree,
} from '@phosphor-icons/react';
import { apiFetch, formatAssetAmount, formatDateRange, getSavedAttendeeIdentifier } from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface, StaggerContainer, StaggerItem } from '@/components/MotionPrimitives';

interface EventRow {
  id: string;
  slug: string;
  title: string;
  description: string;
  event_type: string;
  location_or_url: string;
  starts_at: string;
  ends_at: string;
  capacity: number;
  deposit_amount_shannons: string;
  asset: string;
  forfeit_policy: string;
  waiver_min_shows: number | null;
  experiment_enabled: boolean;
  credit_toward_bill: boolean;
  status: string;
  organisation_name: string;
  registered_count: string;
  waitlisted_count: string;
}

const TYPE_FILTERS = [
  { key: 'all', label: 'All events' },
  { key: 'meetup', label: 'In-Person & Meetups' },
  { key: 'workshop', label: 'Workshops & Cohorts' },
  { key: 'online', label: 'Online' },
];

const POLICY_LABELS: Record<string, string> = {
  organiser: 'Host settlement',
  kickback: 'Attendee kickback',
  donation: 'Community pool',
  split: 'Split policy',
};

export default function HomePage() {
  const [events, setEvents] = useState<EventRow[]>([]);
  const [filter, setFilter] = useState('all');
  const [loading, setLoading] = useState(true);
  const [savedIdent, setSavedIdent] = useState('');

  useEffect(() => {
    setSavedIdent(getSavedAttendeeIdentifier());
    apiFetch<{ events: EventRow[] }>('/api/events')
      .catch(() => ({ events: [] }))
      .then((evRes) => {
        setEvents(evRes.events);
        setLoading(false);
      });
  }, []);

  const filteredEvents = useMemo(() => {
    const active = events.filter((e) => e.status !== 'cancelled');
    if (filter === 'all') return active;
    if (filter === 'meetup') {
      return active.filter((e) => ['meetup', 'in_person', 'appointment'].includes(e.event_type));
    }
    if (filter === 'workshop') {
      return active.filter((e) => ['workshop', 'cohort', 'series'].includes(e.event_type));
    }
    return active.filter((e) => e.event_type === filter);
  }, [events, filter]);

  return (
    <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
      {/* Hero section */}
      <section className="grid items-center gap-10 pt-10 pb-16 sm:pt-16 sm:pb-24 lg:grid-cols-12 lg:gap-14 lg:pt-20 lg:pb-28">
        <FadeInView className="lg:col-span-7">
          <h1 className="font-display text-4xl leading-[1.1] tracking-tight sm:text-5xl lg:text-[3.5rem]">
            Lock your spot.{' '}
            <span className="relative inline-block">
              <span style={{ color: 'var(--hasp-locked)' }}>Get it back</span>
              <motion.span
                aria-hidden="true"
                initial={{ scaleX: 0 }}
                animate={{ scaleX: 1 }}
                transition={{ duration: 0.45, delay: 0.15, ease: [0.22, 1, 0.36, 1] }}
                style={{
                  backgroundColor: 'var(--hasp-accent-periwinkle)',
                  transformOrigin: 'left',
                }}
                className="absolute inset-x-0 -bottom-1 h-1 rounded-full opacity-85"
              />
            </span>{' '}
            when you show up.
          </h1>

          <p
            style={{ color: 'var(--hasp-text-muted)' }}
            className="mt-6 max-w-xl text-base leading-relaxed sm:text-lg"
          >
            Refundable commitment deposits for meetups, cohorts, online sessions, and bookings.
            Your deposit stays under your own key — and releases the moment you check in.
          </p>

          <div className="mt-8 flex flex-wrap items-center gap-3.5">
            <a
              href="#events"
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="inline-flex items-center gap-2 rounded-2xl px-6 py-3.5 text-sm font-semibold shadow-sm transition-transform hover:-translate-y-0.5"
            >
              <Compass size={18} weight="duotone" />
              Browse open events
            </a>

            <Link
              href="/organiser/new"
              style={{
                backgroundColor: 'var(--hasp-surface)',
                borderColor: 'var(--hasp-border)',
                color: 'var(--hasp-text)',
              }}
              className="inline-flex items-center gap-2 rounded-2xl border px-6 py-3.5 text-sm font-semibold transition-transform hover:-translate-y-0.5"
            >
              Host an event <ArrowRight size={15} weight="duotone" />
            </Link>
          </div>

          <div className="mt-10 flex flex-wrap items-center gap-4">
            <div className="flex -space-x-2.5">
              <HaspAvatar role="organiser" size={38} alt="Community host" />
              <HaspAvatar role="attendee" size={38} alt="Verified attendee" />
              <HaspAvatar role="builder" size={38} alt="Fiber builder" />
            </div>
            <div className="text-xs leading-snug" style={{ color: 'var(--hasp-text-muted)' }}>
              <div className="font-semibold" style={{ color: 'var(--hasp-text)' }}>
                Built for community hosts &amp; attendees
              </div>
              <div>
                Zero fee to lock or release · Instant door QR verification
              </div>
            </div>
          </div>
        </FadeInView>

        {/* Right Hero Character Illustration */}
        <FadeInView delay={0.12} className="lg:col-span-5">
          <div className="relative mx-auto flex max-w-md items-center justify-center">
            <div
              aria-hidden="true"
              style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
              className="absolute h-72 w-72 rounded-full sm:h-80 sm:w-80"
            />
            <motion.img
              src="/brand/hero-attendee-phone.png"
              alt="Attendee holding smartphone showing verified check-in lock pass"
              initial={{ opacity: 0, scale: 0.96, y: 8 }}
              animate={{ opacity: 1, scale: 1, y: [0, -6, 0] }}
              transition={{
                opacity: { duration: 0.45 },
                scale: { duration: 0.45 },
                y: { duration: 5, repeat: Infinity, ease: 'easeInOut' },
              }}
              className="relative z-10 h-auto w-full max-w-[360px] object-contain drop-shadow-sm sm:max-w-[400px]"
            />
          </div>
        </FadeInView>
      </section>

      {/* Returning attendee banner */}
      {savedIdent && (
        <FadeInView delay={0.16} className="mt-8">
          <div
            style={{
              backgroundColor: 'var(--hasp-surface)',
              borderColor: 'var(--hasp-border)',
            }}
            className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm"
          >
            <div className="flex items-center gap-3">
              <HaspAvatar role="attendee" size={32} />
              <div>
                Welcome back, <span className="font-semibold">{savedIdent}</span>. Check your active
                passes and Reliability Passport anytime.
              </div>
            </div>
            <Link
              href="/me"
              style={{ color: 'var(--hasp-locked)' }}
              className="inline-flex items-center gap-1.5 font-semibold hover:underline"
            >
              <Ticket size={16} weight="duotone" />
              Open My Tickets <ArrowRight size={14} weight="duotone" />
            </Link>
          </div>
        </FadeInView>
      )}

      {/* Public Events Directory */}
      <section id="events" className="mt-12">
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
          <div>
            <div
              style={{ color: 'var(--hasp-locked)' }}
              className="font-mono text-xs font-semibold uppercase tracking-wider"
            >
              OPEN SCHEDULE
            </div>
            <h2 className="mt-1 font-display text-2xl tracking-tight sm:text-3xl">
              Upcoming events & programmes
            </h2>
          </div>

          <div className="flex flex-wrap gap-1.5">
            {TYPE_FILTERS.map((t) => {
              const active = filter === t.key;
              return (
                <button
                  key={t.key}
                  type="button"
                  onClick={() => setFilter(t.key)}
                  style={{
                    backgroundColor: active ? 'var(--hasp-primary)' : 'var(--hasp-surface)',
                    color: active ? 'var(--hasp-primary-text)' : 'var(--hasp-text-muted)',
                    borderColor: 'var(--hasp-border)',
                  }}
                  className="rounded-full border px-3.5 py-1.5 text-xs font-semibold transition-colors"
                >
                  {t.label}
                </button>
              );
            })}
          </div>
        </div>

        {loading ? (
          <div className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                style={{
                  backgroundColor: 'var(--hasp-surface)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="h-72 animate-pulse rounded-3xl border"
              />
            ))}
          </div>
        ) : filteredEvents.length === 0 ? (
          <MotionSurface className="mt-6 p-8 text-center">
            <div className="font-display text-lg">No events in this category yet</div>
            <p className="mt-1 text-sm" style={{ color: 'var(--hasp-text-muted)' }}>
              Publish a new event in 30 seconds or switch filters to see all open sessions.
            </p>
            <div className="mt-4 flex justify-center gap-3">
              <Link
                href="/organiser/new"
                style={{
                  backgroundColor: 'var(--hasp-primary)',
                  color: 'var(--hasp-primary-text)',
                }}
                className="rounded-2xl px-4 py-2 text-xs font-semibold"
              >
                Create Event
              </Link>
              <button
                type="button"
                onClick={() => setFilter('all')}
                style={{ borderColor: 'var(--hasp-border)' }}
                className="rounded-2xl border px-4 py-2 text-xs font-semibold"
              >
                Show all events
              </button>
            </div>
          </MotionSurface>
        ) : (
          <StaggerContainer className="mt-6 grid gap-5 sm:grid-cols-2 lg:grid-cols-3">
            {filteredEvents.map((ev) => {
              const registered = Number(ev.registered_count ?? 0);
              const pctFilled = Math.min(100, Math.round((registered / Math.max(1, ev.capacity)) * 100));
              const spotsLeft = Math.max(0, ev.capacity - registered);
              const depositText = formatAssetAmount(ev.deposit_amount_shannons, ev.asset);

              return (
                <StaggerItem key={ev.id}>
                  <MotionSurface interactive className="flex h-full flex-col overflow-hidden">
                    <div className="relative h-28 overflow-hidden">
                      <img
                        src="/brand/event-cover-fiber.jpg"
                        alt=""
                        className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-105"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-[#11131A]/80 via-[#11131A]/30 to-transparent" />
                      <div className="absolute inset-x-4 top-3 flex items-center justify-between">
                        <span className="rounded-full bg-white/90 px-2.5 py-0.5 font-mono text-[10px] font-semibold uppercase text-[#171A21]">
                          {ev.event_type}
                        </span>
                        <span className="rounded-full bg-[#11131A]/80 px-2.5 py-0.5 font-mono text-[11px] font-semibold text-[#D4EAFF] backdrop-blur-sm">
                          {depositText} hold
                        </span>
                      </div>
                      <div className="absolute inset-x-4 bottom-2.5 flex items-center gap-2 text-xs text-white/90">
                        <HaspAvatar role="organiser" size={22} alt={ev.organisation_name} />
                        <span className="truncate font-medium">{ev.organisation_name}</span>
                      </div>
                    </div>

                    <div className="flex flex-1 flex-col p-5">
                      <h3 className="font-display text-lg leading-snug">{ev.title}</h3>
                      <p
                        style={{ color: 'var(--hasp-text-muted)' }}
                        className="mt-1.5 line-clamp-2 text-xs leading-relaxed"
                      >
                        {ev.description}
                      </p>

                      <div className="mt-4 space-y-1.5 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
                        <div className="flex items-center gap-2">
                          <CalendarBlank size={14} weight="duotone" className="shrink-0" />
                          <span className="truncate">{formatDateRange(ev.starts_at, ev.ends_at)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <MapPin size={14} weight="duotone" className="shrink-0" />
                          <span className="truncate">{ev.location_or_url}</span>
                        </div>
                      </div>

                      {/* Policy + Differentiator pills */}
                      <div className="mt-4 flex flex-wrap gap-1.5">
                        <span
                          style={{
                            backgroundColor: 'var(--hasp-surface-muted)',
                            color: 'var(--hasp-text-muted)',
                          }}
                          className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                        >
                          <CurrencyCircleDollar size={12} weight="duotone" />
                          {POLICY_LABELS[ev.forfeit_policy] ?? ev.forfeit_policy}
                        </span>
                        {ev.waiver_min_shows ? (
                          <span
                            style={{
                              backgroundColor: 'var(--hasp-released-soft)',
                              color: 'var(--hasp-released)',
                            }}
                            className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          >
                            <CheckCircle size={12} weight="duotone" />
                            Trusted waiver ({ev.waiver_min_shows}+)
                          </span>
                        ) : null}
                        {ev.experiment_enabled && (
                          <span
                            style={{
                              backgroundColor: 'var(--hasp-locked-soft)',
                              color: 'var(--hasp-locked)',
                            }}
                            className="rounded-full px-2.5 py-0.5 text-[11px] font-medium"
                          >
                            A/B Study
                          </span>
                        )}
                      </div>

                      {/* Capacity bar */}
                      <div className="mt-4 pt-3 border-t" style={{ borderColor: 'var(--hasp-border)' }}>
                        <div className="flex items-center justify-between text-[11px]">
                          <span className="inline-flex items-center gap-1 font-medium">
                            <UsersThree size={13} weight="duotone" />
                            {registered}/{ev.capacity} committed
                          </span>
                          <span
                            className="font-mono font-semibold"
                            style={{
                              color: spotsLeft === 0 ? 'var(--hasp-locked)' : 'var(--hasp-released)',
                            }}
                          >
                            {spotsLeft === 0
                              ? `${ev.waitlisted_count} waitlisted`
                              : `${spotsLeft} seats open`}
                          </span>
                        </div>
                        <div
                          style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                          className="mt-1.5 h-1.5 overflow-hidden rounded-full"
                        >
                          <motion.div
                            initial={{ width: 0 }}
                            animate={{ width: `${pctFilled}%` }}
                            transition={{ duration: 0.65, ease: 'easeOut' }}
                            className="h-full rounded-full hasp-spectrum-bar"
                          />
                        </div>

                        <Link
                          href={`/events/${ev.slug}`}
                          style={{
                            backgroundColor: 'var(--hasp-primary)',
                            color: 'var(--hasp-primary-text)',
                          }}
                          className="mt-4 flex w-full items-center justify-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold transition-opacity hover:opacity-90"
                        >
                          <LockSimple size={14} weight="duotone" />
                          {spotsLeft === 0 ? 'Join Waitlist' : 'Reserve Spot'}
                          <ArrowRight size={14} weight="duotone" />
                        </Link>
                      </div>
                    </div>
                  </MotionSurface>
                </StaggerItem>
              );
            })}
          </StaggerContainer>
        )}
      </section>
    </main>
  );
}
