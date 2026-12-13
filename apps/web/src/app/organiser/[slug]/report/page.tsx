'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import { ArrowLeft, Printer } from '@phosphor-icons/react';
import { apiFetch, formatAssetAmount, formatDateRange } from '@/lib/api';
import { HaspMarkA } from '@/components/HaspMarkA';

interface ReportPayload {
  event: {
    title: string;
    organisation_name: string;
    starts_at: string;
    ends_at: string;
    location_or_url: string;
    deposit_amount_shannons: string;
    asset: string;
    forfeit_policy: string;
  };
  analytics: {
    totalRegistered: number;
    recoveredAttendees: number;
    promoted: number;
    earlyCancellations: number;
    checkedInReleasedCount: number;
    forfeitCount: number;
    showUpRatePct: number;
    avgReleaseMs: number | null;
    releasedShannons: string;
    forfeitedShannons: string;
  };
  attendees: Array<{
    attendee_name: string;
    commitment_state: string;
    release_latency_ms: number | null;
  }>;
}

/**
 * Clean printable Field Report (`RPT` / `OPS-07`) — hides chrome cleanly and renders print-ready layout.
 */
export default function EventSettlementReportPage() {
  const { slug } = useParams<{ slug: string }>();
  const [data, setData] = useState<ReportPayload | null>(null);

  useEffect(() => {
    Promise.all([
      apiFetch<{ event: ReportPayload['event'] }>(`/api/events/${slug}`),
      apiFetch<{ analytics: ReportPayload['analytics'] }>(`/api/events/${slug}/analytics`),
      apiFetch<{ attendees: ReportPayload['attendees'] }>(`/api/events/${slug}/attendees`),
    ])
      .then(([ev, ana, att]) => {
        setData({ event: ev.event, analytics: ana.analytics, attendees: att.attendees });
      })
      .catch(() => undefined);
  }, [slug]);

  if (!data) {
    return (
      <main className="mx-auto max-w-3xl px-6 py-12 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
        Loading settlement field report...
      </main>
    );
  }

  const { event, analytics, attendees } = data;
  const asset = event.asset || 'CKB';

  return (
    <main className="mx-auto max-w-4xl px-6 py-8">
      <div className="no-print mb-6 flex items-center justify-between text-xs">
        <Link href={`/organiser/${slug}`} style={{ color: 'var(--hasp-text-muted)' }} className="inline-flex items-center gap-1.5 hover:underline">
          <ArrowLeft size={14} weight="duotone" /> Back to Event Workbench
        </Link>
        <button
          type="button"
          onClick={() => window.print()}
          style={{
            backgroundColor: 'var(--hasp-primary)',
            color: 'var(--hasp-primary-text)',
          }}
          className="inline-flex items-center gap-1.5 rounded-xl px-4 py-2 font-semibold"
        >
          <Printer size={15} weight="duotone" /> Print / Save PDF
        </button>
      </div>

      <article
        style={{
          backgroundColor: 'var(--hasp-surface)',
          borderColor: 'var(--hasp-border)',
        }}
        className="rounded-3xl border p-8 shadow-sm"
      >
        <div className="flex items-start justify-between gap-4 border-b pb-6" style={{ borderColor: 'var(--hasp-border)' }}>
          <div>
            <div className="flex items-center gap-2">
              <HaspMarkA framed state="released" size={30} />
              <span className="font-mono text-xs font-semibold uppercase" style={{ color: 'var(--hasp-locked)' }}>
                HASP SETTLEMENT FIELD REPORT
              </span>
            </div>
            <h1 className="mt-2 font-display text-3xl">{event.title}</h1>
            <p className="mt-1 text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
              Hosted by {event.organisation_name} · {formatDateRange(event.starts_at, event.ends_at)} ·{' '}
              {event.location_or_url}
            </p>
          </div>
          <div className="text-right font-mono text-xs">
            <div className="font-semibold">Deposit: {formatAssetAmount(event.deposit_amount_shannons, asset)}</div>
            <div style={{ color: 'var(--hasp-text-muted)' }}>Policy: {event.forfeit_policy}</div>
          </div>
        </div>

        <div className="mt-6 grid grid-cols-2 gap-3 sm:grid-cols-4 text-xs">
          <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-4">
            <div style={{ color: 'var(--hasp-text-muted)' }}>Registered</div>
            <div className="mt-1 font-display text-2xl">{analytics.totalRegistered}</div>
          </div>
          <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-4">
            <div style={{ color: 'var(--hasp-text-muted)' }}>Show Rate</div>
            <div className="mt-1 font-display text-2xl" style={{ color: 'var(--hasp-released)' }}>
              {analytics.showUpRatePct}%
            </div>
          </div>
          <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-4">
            <div style={{ color: 'var(--hasp-text-muted)' }}>Released Value</div>
            <div className="mt-1 font-mono text-base font-bold">
              {formatAssetAmount(analytics.releasedShannons, asset)}
            </div>
          </div>
          <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-4">
            <div style={{ color: 'var(--hasp-text-muted)' }}>Mean cancellation RPC</div>
            <div className="mt-1 font-mono text-base font-bold">
              {analytics.avgReleaseMs !== null ? `${analytics.avgReleaseMs} ms` : '—'}
            </div>
          </div>
        </div>

        <p className="mt-6">{analytics.recoveredAttendees} guests checked in after a waitlist offer.
          {' '}{analytics.promoted} offers · {analytics.earlyCancellations} early cancellations.
          Attendance includes all registered guests in the denominator, including early cancellations.</p>
        <h2 className="mt-8 font-display text-xl">Commitment outcomes</h2>
        <div className="mt-3 divide-y rounded-2xl border text-xs" style={{ borderColor: 'var(--hasp-border)' }}>
          {attendees.map((a, idx) => (
            <div key={idx} className="flex items-center justify-between px-4 py-2.5">
              <span className="font-medium">{a.attendee_name}</span>
              <span className="font-mono">
                {a.commitment_state}
                {a.release_latency_ms !== null ? ` (${a.release_latency_ms} ms)` : ''}
              </span>
            </div>
          ))}
        </div>
      </article>
    </main>
  );
}
