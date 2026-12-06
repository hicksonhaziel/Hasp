'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { CheckCircle, CurrencyCircleDollar, Lightning, Pulse, ShieldCheck } from '@phosphor-icons/react';
import { apiFetch, shortHash } from '@/lib/api';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';

interface PublicStatusPayload {
  status: 'operational' | 'degraded';
  nodes: Array<{
    id: string;
    label: string;
    healthy: boolean;
    version: string | null;
    pubkey: string | null;
    channelCount: number;
  }>;
  channelsCount: number;
  killSwitch: { enabled: boolean; reason: string };
  featureFlags: Array<{ key: string; enabled: boolean; description: string }>;
  latestReconciliation: {
    ran_at: string;
    checked_commitments: number;
    drift_count: number;
  } | null;
  releaseStats: {
    avg_ms: string | null;
    cnt: number;
  };
}

export default function PublicStatusPage() {
  const [statusData, setStatusData] = useState<PublicStatusPayload | null>(null);

  useEffect(() => {
    apiFetch<PublicStatusPayload>('/api/status')
      .then(setStatusData)
      .catch(() => undefined);
  }, []);

  const isHealthy = statusData?.status === 'operational';

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <div className="inline-flex items-center gap-1.5 font-mono text-xs font-semibold uppercase" style={{ color: 'var(--hasp-locked)' }}>
              <Pulse size={16} weight="duotone" />
              Public Live Telemetry · Pudge Testnet
            </div>
            <h1 className="mt-1 font-display text-3xl tracking-tight sm:text-4xl">
              Hasp Protocol & Fiber Network Status
            </h1>
          </div>

          <span
            style={{
              backgroundColor: isHealthy ? 'var(--hasp-released-soft)' : 'var(--hasp-danger-soft)',
              color: isHealthy ? 'var(--hasp-released)' : 'var(--hasp-danger)',
            }}
            className="inline-flex items-center gap-2 rounded-full px-4 py-2 font-mono text-xs font-bold uppercase"
          >
            <CheckCircle size={16} weight="duotone" />
            {statusData ? (isHealthy ? 'All Systems Operational' : 'Degraded') : 'Checking...'}
          </span>
        </div>
      </FadeInView>

      {/* Summary Telemetry KPIs */}
      <div className="mt-7 grid grid-cols-2 gap-4 sm:grid-cols-4">
        <MotionSurface className="p-5">
          <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Fiber Nodes Online
          </div>
          <div className="mt-1 font-display text-3xl" style={{ color: 'var(--hasp-released)' }}>
            {statusData ? `${statusData.nodes.filter((n) => n.healthy).length}/${statusData.nodes.length}` : '—'}
          </div>
        </MotionSurface>

        <MotionSurface className="p-5">
          <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Active Channels
          </div>
          <div className="mt-1 font-display text-3xl">{statusData?.channelsCount ?? '—'}</div>
        </MotionSurface>

        <MotionSurface className="p-5">
          <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Avg Hold Release Speed
          </div>
          <div className="mt-1 font-display text-3xl" style={{ color: 'var(--hasp-locked)' }}>
            {statusData?.releaseStats?.avg_ms ? `${statusData.releaseStats.avg_ms} ms` : '—'}
          </div>
        </MotionSurface>

        <MotionSurface className="p-5">
          <div className="text-xs" style={{ color: 'var(--hasp-text-muted)' }}>
            Ledger Drift Count
          </div>
          <div className="mt-1 font-display text-3xl" style={{ color: 'var(--hasp-released)' }}>
            {statusData?.latestReconciliation ? statusData.latestReconciliation.drift_count : 0}
          </div>
        </MotionSurface>
      </div>

      {/* Node Health */}
      <MotionSurface className="mt-6 p-6">
        <h2 className="font-display text-xl">Connected `fnn` Node Matrix</h2>
        <div className="mt-4 grid gap-3 sm:grid-cols-3 text-xs">
          {(statusData?.nodes ?? []).map((n) => (
            <div
              key={n.id}
              style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
              className="rounded-2xl border p-4"
            >
              <div className="flex items-center justify-between">
                <span className="font-semibold text-sm">{n.label}</span>
                <span
                  style={{
                    color: n.healthy ? 'var(--hasp-released)' : 'var(--hasp-danger)',
                  }}
                  className="font-mono font-bold"
                >
                  {n.healthy ? 'UP' : 'DOWN'}
                </span>
              </div>
              <div className="mt-2 font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                <div>Version: {n.version ?? 'unknown'}</div>
                <div>Channels: {n.channelCount}</div>
                <div>Pubkey: {shortHash(n.pubkey)}</div>
              </div>
            </div>
          ))}
        </div>
      </MotionSurface>

      {/* Feature Flags & Upstream Asset Notice */}
      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <MotionSurface className="p-6 text-xs">
          <div className="flex items-center gap-2 font-display text-xl">
            <Lightning size={19} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
            Active Capabilities
          </div>
          <div className="mt-4 space-y-2">
            {(statusData?.featureFlags ?? []).map((flag) => (
              <div
                key={flag.key}
                style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                className="flex items-center justify-between rounded-xl px-3.5 py-2.5"
              >
                <div>
                  <div className="font-mono font-semibold">{flag.key}</div>
                  <div style={{ color: 'var(--hasp-text-muted)' }}>{flag.description}</div>
                </div>
                <span
                  style={{
                    color: flag.enabled ? 'var(--hasp-released)' : 'var(--hasp-text-muted)',
                  }}
                  className="font-mono font-bold"
                >
                  {flag.enabled ? 'ENABLED' : 'PAUSED'}
                </span>
              </div>
            ))}
          </div>
        </MotionSurface>

        <MotionSurface className="p-6 text-xs space-y-3">
          <div className="flex items-center gap-2 font-display text-xl">
            <CurrencyCircleDollar size={20} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
            Asset Liquidity Transparency
          </div>
          <div style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }} className="rounded-2xl p-4">
            <div className="font-semibold">CKB &amp; HUSD (xUDT) Hold Invoices — Operational</div>
            <p className="mt-1 opacity-90">
              Verified end-to-end across `fnn v0.11.0-rc2` Hub, Organiser, and Attendee channels in both native CKB and Pudge testnet `HUSD` simulated stablecoin, plus live CKB L1 tip attestations.
            </p>
          </div>
          <div style={{ backgroundColor: 'var(--hasp-surface-muted)' }} className="rounded-2xl p-4">
            <div className="font-semibold">Official RUSD Faucet Discontinued Upstream</div>
            <p className="mt-1" style={{ color: 'var(--hasp-text-muted)' }}>
              Legacy `TESTNET_RUSD_UDT_SCRIPT` remains whitelisted; per the Fiber team recommendation, Hasp issued our own Pudge testnet xUDT (`HUSD`) so stablecoin flows test live without waiting on external faucets.
            </p>
          </div>
          <div className="pt-1 flex items-center gap-2" style={{ color: 'var(--hasp-text-muted)' }}>
            <ShieldCheck size={15} weight="duotone" />
            <span>
              Want deep operational controls? Open <Link href="/admin" className="underline">Admin Console</Link>.
            </span>
          </div>
        </MotionSurface>
      </div>
    </main>
  );
}
