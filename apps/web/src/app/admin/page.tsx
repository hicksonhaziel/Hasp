'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowsClockwise,
  CheckCircle,
  HardDrives,
  Power,
  ShieldWarning,
} from '@phosphor-icons/react';
import { apiFetch, formatShannonsAsCkb } from '@/lib/api';

interface AdminOverview {
  nodes: Array<{
    id: string;
    label: string;
    pubkey?: string;
    version?: string;
    healthy: boolean;
    channelCount?: number;
    error?: string;
  }>;
  channels: Array<{
    nodeId: string;
    nodeLabel: string;
    channelId: string;
    peerPubkey: string;
    stateName: string;
    localRaw: string;
    remoteRaw: string;
    pendingTlcCount: number;
    tlcLimit: number;
    softRouteCap: number;
  }>;
  killSwitch: { enabled: boolean; reason: string; updatedAt?: string };
  reconciliationRuns: Array<{
    id: string;
    ran_at: string;
    checked_commitments: number;
    drift_count: number;
    drifts: Array<{ commitmentId: string; severity: string; reason: string }>;
  }>;
  recentJobs: Array<{
    id: string;
    job_type: string;
    status: string;
    attempts: number;
    last_error: string | null;
    created_at: string;
  }>;
}

export default function AdminConsolePage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [killReason, setKillReason] = useState('Scheduled node maintenance');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<AdminOverview>('/api/admin/overview');
      setData(res);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleReconcile() {
    setBusy('reconcile');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ checkedCommitments: number; driftCount: number }>(
        '/api/admin/reconcile',
        { method: 'POST', body: '{}' },
      );
      setMsg(
        `Reconciliation ran: checked ${res.checkedCommitments} commitments, ${res.driftCount} drift(s) detected.`,
      );
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleToggleKillSwitch() {
    if (!data) return;
    setBusy('kill');
    setError(null);
    try {
      await apiFetch('/api/admin/kill-switch', {
        method: 'POST',
        body: JSON.stringify({
          enabled: !data.killSwitch.enabled,
          reason: !data.killSwitch.enabled ? killReason : '',
        }),
      });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto max-w-5xl px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="font-display text-2xl font-bold sm:text-3xl">Operations & Admin Console</h1>
          <p style={{ color: 'var(--hasp-text-muted)' }} className="mt-1 text-xs">
            Live Fiber node health, channel TLC slots (S6 cap monitor), drift reconciliation, and kill switch.
          </p>
        </div>

        <button
          type="button"
          onClick={handleReconcile}
          disabled={busy !== null}
          style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
          className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 text-xs font-semibold disabled:opacity-50"
        >
          <ArrowsClockwise size={16} weight="duotone" />
          {busy === 'reconcile' ? 'Reconciling...' : 'Run Drift Reconciliation'}
        </button>
      </div>

      {msg && (
        <div
          style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }}
          className="mt-4 flex items-center gap-2 rounded-xl p-3 text-xs font-medium"
        >
          <CheckCircle size={16} weight="duotone" /> {msg}
        </div>
      )}
      {error && (
        <div className="mt-4 rounded-xl border border-red-300 bg-red-50 p-3 text-xs text-red-700">
          {error}
        </div>
      )}

      {data && (
        <div className="mt-6 space-y-6">
          {/* Emergency Kill Switch */}
          <section
            style={{
              backgroundColor: data.killSwitch.enabled ? '#FEE2E2' : 'var(--hasp-surface)',
              borderColor: data.killSwitch.enabled ? '#FCA5A5' : 'var(--hasp-border)',
            }}
            className="flex flex-wrap items-center justify-between gap-4 rounded-2xl border p-5"
          >
            <div>
              <div className="flex items-center gap-1.5 text-sm font-semibold">
                <Power size={18} weight="duotone" />
                Deposit & Payout Kill Switch: {data.killSwitch.enabled ? 'PAUSED' : 'NORMAL'}
              </div>
              <p className="mt-1 text-xs opacity-80">
                Pausing blocks new lock invoices and payouts while allowing check-in releases to continue safely.
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!data.killSwitch.enabled && (
                <input
                  value={killReason}
                  onChange={(e) => setKillReason(e.target.value)}
                  style={{ backgroundColor: 'var(--hasp-bg)', borderColor: 'var(--hasp-border)' }}
                  className="rounded-xl border px-3 py-1.5 text-xs"
                />
              )}
              <button
                type="button"
                onClick={handleToggleKillSwitch}
                disabled={busy !== null}
                className="rounded-xl border border-red-400 bg-white px-4 py-2 text-xs font-semibold text-red-700"
              >
                {data.killSwitch.enabled ? 'Resume Operations' : 'Enable Kill Switch'}
              </button>
            </div>
          </section>

          {/* Nodes */}
          <section className="grid gap-4 sm:grid-cols-3">
            {data.nodes.map((n) => (
              <div
                key={n.id}
                style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
                className="rounded-2xl border p-4"
              >
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1.5 text-xs font-semibold">
                    <HardDrives size={16} weight="duotone" /> {n.label}
                  </span>
                  <span
                    style={{
                      backgroundColor: n.healthy ? 'var(--hasp-released-soft)' : '#FEE2E2',
                      color: n.healthy ? 'var(--hasp-released)' : '#B91C1C',
                    }}
                    className="rounded-full px-2 py-0.5 text-[10px] font-bold"
                  >
                    {n.healthy ? `UP · ${n.version}` : 'DOWN'}
                  </span>
                </div>
                <div style={{ color: 'var(--hasp-text-muted)' }} className="mt-2 truncate font-mono text-[11px]">
                  {n.pubkey ?? n.error}
                </div>
                <div className="mt-1 text-xs font-medium">Channels: {n.channelCount ?? 0}</div>
              </div>
            ))}
          </section>

          {/* Channels & TLC Cap Monitor */}
          <section
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="rounded-2xl border p-5"
          >
            <h2 className="text-sm font-semibold">Live Channels & In-Flight TLC Slots (S6 Monitor)</h2>
            <div className="mt-4 divide-y" style={{ borderColor: 'var(--hasp-border)' }}>
              {data.channels.map((ch) => (
                <div key={`${ch.nodeId}-${ch.channelId}`} className="flex flex-wrap items-center justify-between gap-3 py-3 text-xs">
                  <div>
                    <div className="font-semibold">
                      {ch.nodeLabel} · <span className="font-mono">{ch.channelId.slice(0, 14)}...</span>
                    </div>
                    <div style={{ color: 'var(--hasp-text-muted)' }} className="font-mono text-[11px]">
                      local {formatShannonsAsCkb(ch.localRaw)} / remote {formatShannonsAsCkb(ch.remoteRaw)}
                    </div>
                  </div>
                  <div className="font-mono text-xs">
                    TLCs: <strong>{ch.pendingTlcCount}</strong> / {ch.tlcLimit}{' '}
                    {ch.pendingTlcCount >= ch.softRouteCap && (
                      <span className="ml-1 rounded bg-amber-100 px-1.5 py-0.5 text-[10px] text-amber-800">
                        Near S6 30-route cap
                      </span>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </section>

          {/* Reconciliation History */}
          <section
            style={{ backgroundColor: 'var(--hasp-surface)', borderColor: 'var(--hasp-border)' }}
            className="rounded-2xl border p-5"
          >
            <h2 className="flex items-center gap-1.5 text-sm font-semibold">
              <ShieldWarning size={16} weight="duotone" /> Reconciliation Runs
            </h2>
            <div className="mt-3 divide-y" style={{ borderColor: 'var(--hasp-border)' }}>
              {data.reconciliationRuns.map((run) => (
                <div key={run.id} className="py-2.5 text-xs">
                  <div className="flex justify-between">
                    <span className="font-mono">{new Date(run.ran_at).toLocaleString()}</span>
                    <span>
                      checked {run.checked_commitments} ·{' '}
                      <strong className={run.drift_count > 0 ? 'text-amber-600' : ''}>
                        {run.drift_count} drift(s)
                      </strong>
                    </span>
                  </div>
                  {run.drifts.map((d, i) => (
                    <div key={i} className="mt-1 font-mono text-[11px] text-amber-700">
                      [{d.severity}] {d.commitmentId.slice(0, 8)}: {d.reason}
                    </div>
                  ))}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}
    </main>
  );
}
