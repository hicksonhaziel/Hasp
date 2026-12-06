'use client';

import { useCallback, useEffect, useState } from 'react';
import {
  ArrowsClockwise,
  Bell,
  CheckCircle,
  FlagBanner,
  HardDrives,
  Power,
  ShieldWarning,
} from '@phosphor-icons/react';
import { apiFetch, formatAssetAmount, shortHash } from '@/lib/api';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';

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
  killSwitch: { enabled: boolean; reason: string };
  reconciliationRuns: Array<{
    id: string;
    ran_at: string;
    checked_commitments: number;
    drift_count: number;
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

interface LiquidityReport {
  assessments: Array<{
    nodeLabel: string;
    channelId: string;
    sufficient: boolean;
    tlcUtilizationPct: number;
    reason?: string;
  }>;
  shardPlan: {
    selectedChannelIds: string[];
    totalAvailableRaw: string;
    sufficient: boolean;
  };
}

interface FeatureFlag {
  key: string;
  enabled: boolean;
  description: string;
}

interface OpsAlertRow {
  id: string;
  severity: string;
  source: string;
  message: string;
  webhook_status: string;
  created_at: string;
}

export default function AdminConsolePage() {
  const [data, setData] = useState<AdminOverview | null>(null);
  const [liquidity, setLiquidity] = useState<LiquidityReport | null>(null);
  const [flags, setFlags] = useState<FeatureFlag[]>([]);
  const [alerts, setAlerts] = useState<OpsAlertRow[]>([]);
  const [killReason, setKillReason] = useState('Scheduled node maintenance');
  const [alertMessage, setAlertMessage] = useState('Operator diagnostic ping');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const [ov, liq, fl, al] = await Promise.all([
        apiFetch<AdminOverview>('/api/admin/overview'),
        apiFetch<LiquidityReport>('/api/admin/liquidity').catch(() => null),
        apiFetch<{ flags: FeatureFlag[] }>('/api/admin/flags').catch(() => ({ flags: [] })),
        apiFetch<{ alerts: OpsAlertRow[] }>('/api/admin/alerts').catch(() => ({ alerts: [] })),
      ]);
      setData(ov);
      setLiquidity(liq);
      setFlags(fl.flags);
      setAlerts(al.alerts);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleReconcile() {
    setBusy('recon');
    setError(null);
    setMsg(null);
    try {
      const res = await apiFetch<{ checkedCommitments: number; driftCount: number }>(
        '/api/admin/reconcile',
        { method: 'POST', body: '{}' },
      );
      setMsg(`Reconciliation complete: checked ${res.checkedCommitments}, drifts ${res.driftCount}.`);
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
      const next = !data.killSwitch.enabled;
      await apiFetch('/api/admin/kill-switch', {
        method: 'POST',
        body: JSON.stringify({ enabled: next, reason: killReason }),
      });
      setMsg(next ? 'Kill switch ACTIVATED — new lock invoices paused.' : 'Kill switch cleared.');
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleToggleFlag(flag: FeatureFlag) {
    setBusy(`flag:${flag.key}`);
    setError(null);
    try {
      await apiFetch('/api/admin/flags', {
        method: 'POST',
        body: JSON.stringify({ key: flag.key, enabled: !flag.enabled }),
      });
      setMsg(`Feature flag "${flag.key}" set to ${!flag.enabled}.`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleSendTestAlert(e: React.FormEvent) {
    e.preventDefault();
    setBusy('alert');
    setError(null);
    try {
      const res = await apiFetch<{ webhookStatus: string }>('/api/admin/alerts', {
        method: 'POST',
        body: JSON.stringify({ severity: 'INFO', source: 'admin-ui', message: alertMessage }),
      });
      setMsg(`Ops alert recorded (${res.webhookStatus}).`);
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  async function handleRetryJob(id: string) {
    setBusy(id);
    setError(null);
    try {
      await apiFetch(`/api/admin/jobs/${id}/retry`, { method: 'POST', body: '{}' });
      await load();
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setBusy(null);
    }
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <FadeInView>
        <div className="flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3.5">
            <HaspAvatar role="builder" size={48} alt="Operator console avatar" />
            <div>
              <div className="font-mono text-xs font-semibold uppercase" style={{ color: 'var(--hasp-locked)' }}>
                SYSTEM OPERATIONS & NODE TELEMETRY
              </div>
              <h1 className="font-display text-3xl tracking-tight">Admin & Nodes Console</h1>
            </div>
          </div>

          <button
            type="button"
            disabled={busy !== null}
            onClick={handleReconcile}
            style={{ backgroundColor: 'var(--hasp-primary)', color: 'var(--hasp-primary-text)' }}
            className="inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 text-xs font-semibold"
          >
            <ArrowsClockwise size={15} weight="duotone" />
            {busy === 'recon' ? 'Reconciling...' : 'Run Live Reconciliation'}
          </button>
        </div>
      </FadeInView>

      {error && (
        <div style={{ backgroundColor: 'var(--hasp-danger-soft)', color: 'var(--hasp-danger)' }} className="mt-4 rounded-2xl p-3 text-xs font-medium">
          {error}
        </div>
      )}
      {msg && (
        <div style={{ backgroundColor: 'var(--hasp-released-soft)', color: 'var(--hasp-released)' }} className="mt-4 flex items-center gap-2 rounded-2xl p-3 text-xs font-semibold">
          <CheckCircle size={16} weight="duotone" />
          <span>{msg}</span>
        </div>
      )}

      {/* Nodes */}
      <div className="mt-6 grid gap-4 md:grid-cols-3">
        {(data?.nodes ?? []).map((n) => (
          <MotionSurface key={n.id} className="p-5 text-xs">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-semibold text-sm">
                <HardDrives size={18} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
                {n.label}
              </div>
              <span
                style={{
                  backgroundColor: n.healthy ? 'var(--hasp-released-soft)' : 'var(--hasp-danger-soft)',
                  color: n.healthy ? 'var(--hasp-released)' : 'var(--hasp-danger)',
                }}
                className="rounded-full px-2.5 py-0.5 font-mono text-[10px] font-semibold"
              >
                {n.healthy ? 'HEALTHY' : 'OFFLINE'}
              </span>
            </div>
            <div className="mt-3 space-y-1 font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
              <div>Version: {n.version ?? '—'}</div>
              <div>Channels: {n.channelCount ?? 0}</div>
              <div>Pubkey: {shortHash(n.pubkey)}</div>
            </div>
          </MotionSurface>
        ))}
      </div>

      {/* Kill Switch & Channel Liquidity + S6 TLC Caps */}
      <div className="mt-6 grid gap-6 lg:grid-cols-12">
        <MotionSurface className="p-6 lg:col-span-5 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2 font-display text-xl">
              <Power size={20} weight="duotone" style={{ color: data?.killSwitch.enabled ? 'var(--hasp-danger)' : 'var(--hasp-released)' }} />
              Emergency Kill Switch
            </div>
            <span className="font-mono font-semibold">
              {data?.killSwitch.enabled ? 'LOCK CREATION PAUSED' : 'NORMAL'}
            </span>
          </div>
          <p style={{ color: 'var(--hasp-text-muted)' }}>
            Suspends creation of new Fiber hold invoices across all events while allowing check-in releases to proceed.
          </p>
          <input
            type="text"
            value={killReason}
            onChange={(e) => setKillReason(e.target.value)}
            style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
            className="w-full rounded-xl border px-3 py-2"
          />
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleToggleKillSwitch}
            style={{
              backgroundColor: data?.killSwitch.enabled ? 'var(--hasp-released-soft)' : 'var(--hasp-danger-soft)',
              color: data?.killSwitch.enabled ? 'var(--hasp-released)' : 'var(--hasp-danger)',
            }}
            className="inline-flex items-center gap-2 rounded-xl px-4 py-2.5 font-semibold"
          >
            <ShieldWarning size={15} weight="duotone" />
            {data?.killSwitch.enabled ? 'Clear Kill Switch' : 'Activate Kill Switch'}
          </button>

          {/* Feature Flags */}
          <div className="border-t pt-4" style={{ borderColor: 'var(--hasp-border)' }}>
            <div className="flex items-center gap-2 font-display text-lg">
              <FlagBanner size={18} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              Runtime Feature Flags (`OPS-06`)
            </div>
            <div className="mt-3 space-y-2">
              {flags.map((f) => (
                <div
                  key={f.key}
                  style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                  className="flex items-center justify-between gap-2 rounded-xl px-3 py-2"
                >
                  <div>
                    <div className="font-mono font-semibold text-[11px]">{f.key}</div>
                    <div className="text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                      {f.description}
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={busy !== null}
                    onClick={() => void handleToggleFlag(f)}
                    style={{
                      backgroundColor: f.enabled ? 'var(--hasp-released-soft)' : 'var(--hasp-surface)',
                      color: f.enabled ? 'var(--hasp-released)' : 'var(--hasp-text-muted)',
                    }}
                    className="rounded-lg px-2.5 py-1 font-mono text-[10px] font-bold"
                  >
                    {f.enabled ? 'ON' : 'OFF'}
                  </button>
                </div>
              ))}
            </div>
          </div>
        </MotionSurface>

        {/* Fiber Channels & Multi-Hop Liquidity */}
        <MotionSurface className="p-6 lg:col-span-7 space-y-4 text-xs">
          <div className="flex items-center justify-between">
            <div className="font-display text-xl">Channels, S6 TLC Headroom & Sharding</div>
            {liquidity?.shardPlan && (
              <span
                style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                className="rounded-full px-3 py-1 font-mono text-[11px] font-semibold"
              >
                Shard pool: {formatAssetAmount(liquidity.shardPlan.totalAvailableRaw, 'CKB')}
              </span>
            )}
          </div>

          <div className="space-y-2.5">
            {(data?.channels ?? []).map((ch) => (
              <div
                key={`${ch.nodeId}:${ch.channelId}`}
                style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                className="rounded-2xl border p-3.5"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="font-semibold">
                    {ch.nodeLabel} · {ch.stateName}
                  </span>
                  <span className="font-mono text-[11px]" style={{ color: 'var(--hasp-locked)' }}>
                    TLCs: {ch.pendingTlcCount}/{ch.tlcLimit} (soft cap {ch.softRouteCap})
                  </span>
                </div>
                <div className="mt-1.5 grid gap-2 sm:grid-cols-2 font-mono text-[11px]" style={{ color: 'var(--hasp-text-muted)' }}>
                  <div>Local: {formatAssetAmount(ch.localRaw, 'CKB')}</div>
                  <div>Remote: {formatAssetAmount(ch.remoteRaw, 'CKB')}</div>
                </div>
              </div>
            ))}
          </div>

          {/* Ops Alerts */}
          <div className="border-t pt-4 space-y-3" style={{ borderColor: 'var(--hasp-border)' }}>
            <div className="flex items-center gap-2 font-display text-lg">
              <Bell size={18} weight="duotone" style={{ color: 'var(--hasp-locked)' }} />
              Operational Alerts (`OPS-05`)
            </div>
            <form onSubmit={handleSendTestAlert} className="flex gap-2">
              <input
                type="text"
                value={alertMessage}
                onChange={(e) => setAlertMessage(e.target.value)}
                style={{ backgroundColor: 'var(--hasp-surface-muted)', borderColor: 'var(--hasp-border)' }}
                className="flex-1 rounded-xl border px-3 py-2"
              />
              <button
                type="submit"
                disabled={busy !== null}
                style={{ backgroundColor: 'var(--hasp-locked-soft)', color: 'var(--hasp-locked)' }}
                className="rounded-xl px-4 py-2 font-semibold"
              >
                Dispatch Alert
              </button>
            </form>
            <div className="space-y-1.5">
              {alerts.slice(0, 4).map((al) => (
                <div
                  key={al.id}
                  style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                  className="flex items-center justify-between rounded-xl px-3 py-2 font-mono text-[11px]"
                >
                  <span>
                    [{al.severity}] {al.message}
                  </span>
                  <span style={{ color: 'var(--hasp-text-muted)' }}>{al.webhook_status}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Reconciliation & Jobs */}
          <div className="border-t pt-4 grid gap-4 sm:grid-cols-2" style={{ borderColor: 'var(--hasp-border)' }}>
            <div>
              <div className="font-semibold">Recent Reconciliation Runs</div>
              <div className="mt-2 space-y-1.5">
                {(data?.reconciliationRuns ?? []).slice(0, 3).map((r) => (
                  <div
                    key={r.id}
                    style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                    className="rounded-xl px-3 py-2 font-mono text-[11px]"
                  >
                    Checked {r.checked_commitments} · Drift {r.drift_count}
                  </div>
                ))}
              </div>
            </div>
            <div>
              <div className="font-semibold">Recent Background Jobs</div>
              <div className="mt-2 space-y-1.5">
                {(data?.recentJobs ?? []).slice(0, 3).map((j) => (
                  <div
                    key={j.id}
                    style={{ backgroundColor: 'var(--hasp-surface-muted)' }}
                    className="flex items-center justify-between rounded-xl px-3 py-2 font-mono text-[11px]"
                  >
                    <span>
                      {j.job_type} ({j.status})
                    </span>
                    <button
                      type="button"
                      onClick={() => void handleRetryJob(j.id)}
                      style={{ color: 'var(--hasp-locked)' }}
                      className="underline"
                    >
                      Retry
                    </button>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </MotionSurface>
      </div>
    </main>
  );
}
