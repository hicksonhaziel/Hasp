'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  CheckCircle,
  Cpu,
  PlugsConnected,
  StopCircle,
  WarningCircle,
} from '@phosphor-icons/react';
import { bootBrowserFiberNode, type WasmSpikeResult } from '@/lib/wasm-wallet';
import { HaspAvatar } from '@/components/HaspAvatar';
import { FadeInView, MotionSurface } from '@/components/MotionPrimitives';

export default function S4SpikePage() {
  const [status, setStatus] = useState<'idle' | 'booting' | 'running' | 'stopped' | 'error'>('idle');
  const [metrics, setMetrics] = useState<WasmSpikeResult | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [hubWsMultiaddr, setHubWsMultiaddr] = useState('/ip4/127.0.0.1/tcp/8228/ws');
  const fiberRef = useRef<{
    nodeInfo: () => Promise<unknown>;
    listPeers: () => Promise<{ peers: unknown[] }>;
    connectPeer: (params: { address: string; save?: boolean }) => Promise<void>;
    stop: () => Promise<void>;
  } | null>(null);

  async function handleStart() {
    setStatus('booting');
    setError(null);
    try {
      const res = await bootBrowserFiberNode();
      fiberRef.current = res.fiber;
      setMetrics(res.metrics);
      setStatus('running');
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setStatus('error');
    }
  }

  async function handleConnectHub() {
    if (!fiberRef.current) return;
    setError(null);
    try {
      await fiberRef.current.connectPeer({ address: hubWsMultiaddr, save: false });
      const peerRes = await fiberRef.current.listPeers();
      setMetrics((prev) =>
        prev ? { ...prev, peersCount: peerRes.peers.length, peers: peerRes.peers } : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRefreshPeers() {
    if (!fiberRef.current) return;
    const peerRes = await fiberRef.current.listPeers();
    setMetrics((prev) =>
      prev ? { ...prev, peersCount: peerRes.peers.length, peers: peerRes.peers } : prev,
    );
  }

  async function handleStop() {
    if (!fiberRef.current) return;
    await fiberRef.current.stop();
    fiberRef.current = null;
    setStatus('stopped');
  }

  return (
    <main className="mx-auto max-w-4xl px-4 py-8 sm:px-6">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3 text-xs">
        <Link href="/" style={{ color: 'var(--hasp-text-muted)' }} className="inline-flex items-center gap-1.5 hover:underline">
          <ArrowLeft size={14} weight="duotone" /> Back to Hasp
        </Link>
        <span
          style={{
            backgroundColor: 'var(--hasp-locked-soft)',
            color: 'var(--hasp-locked)',
          }}
          className="rounded-full px-3 py-1 font-mono font-semibold"
        >
          WASM Lab · fiber-js 0.11.0-rc2
        </span>
      </div>

      <FadeInView>
        <MotionSurface className="p-6 sm:p-8">
          <div className="flex items-center gap-3.5">
            <HaspAvatar role="builder" size={48} alt="WASM lab avatar" />
            <div>
              <h1 className="font-display text-2xl sm:text-3xl">Browser WASM Node Lab</h1>
              <p className="mt-1 text-xs leading-relaxed" style={{ color: 'var(--hasp-text-muted)' }}>
                Scoped cross-origin isolation is active on this route to enable multi-threaded WebAssembly (SharedArrayBuffer) and IndexedDB storage cleanly inside your browser.
              </p>
            </div>
          </div>

          <div className="mt-6 flex flex-wrap gap-3 text-xs font-semibold">
            <button
              type="button"
              onClick={handleStart}
              disabled={status === 'booting' || status === 'running'}
              style={{
                backgroundColor: 'var(--hasp-primary)',
                color: 'var(--hasp-primary-text)',
              }}
              className="inline-flex items-center gap-2 rounded-2xl px-4 py-2.5 disabled:opacity-45"
            >
              <Cpu size={16} weight="duotone" />
              {status === 'booting' ? 'Booting WASM node...' : 'Start Browser WASM Node'}
            </button>

            <button
              type="button"
              onClick={handleRefreshPeers}
              disabled={status !== 'running'}
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 disabled:opacity-45"
            >
              <PlugsConnected size={16} weight="duotone" />
              Refresh Peers
            </button>

            <button
              type="button"
              onClick={handleStop}
              disabled={status !== 'running'}
              style={{
                borderColor: 'var(--hasp-border)',
                backgroundColor: 'var(--hasp-surface-muted)',
              }}
              className="inline-flex items-center gap-2 rounded-2xl border px-4 py-2.5 disabled:opacity-45"
            >
              <StopCircle size={16} weight="duotone" />
              Stop Node (Flush IDB)
            </button>
          </div>

          <div
            style={{
              backgroundColor: 'var(--hasp-surface-muted)',
              borderColor: 'var(--hasp-border)',
            }}
            className="mt-6 rounded-2xl border p-4 text-xs"
          >
            <div className="font-semibold uppercase tracking-wide" style={{ color: 'var(--hasp-text-muted)' }}>
              Connect to Local Hub WebSocket
            </div>
            <div className="mt-2 flex flex-col gap-2 sm:flex-row">
              <input
                value={hubWsMultiaddr}
                onChange={(e) => setHubWsMultiaddr(e.target.value)}
                style={{
                  backgroundColor: 'var(--hasp-surface)',
                  borderColor: 'var(--hasp-border)',
                }}
                className="flex-1 rounded-xl border px-3 py-2 font-mono text-xs outline-none"
              />
              <button
                type="button"
                onClick={handleConnectHub}
                disabled={status !== 'running'}
                style={{
                  backgroundColor: 'var(--hasp-locked-soft)',
                  color: 'var(--hasp-locked)',
                }}
                className="rounded-xl px-4 py-2 font-semibold disabled:opacity-45"
              >
                Connect WS
              </button>
            </div>
          </div>

          {error && (
            <div
              style={{
                backgroundColor: 'var(--hasp-danger-soft)',
                color: 'var(--hasp-danger)',
              }}
              className="mt-4 flex items-center gap-2 rounded-2xl p-3.5 text-xs font-medium"
            >
              <WarningCircle size={17} weight="duotone" />
              <span>{error}</span>
            </div>
          )}

          {metrics && (
            <div
              style={{
                backgroundColor: 'var(--hasp-released-soft)',
                color: 'var(--hasp-released)',
              }}
              className="mt-6 space-y-2 rounded-2xl p-5 text-xs"
            >
              <div className="flex items-center gap-2 font-display text-base">
                <CheckCircle size={19} weight="duotone" />
                WASM Node Running
              </div>
              <div className="grid gap-1 font-mono text-[11px]">
                <div>crossOriginIsolated: {String(metrics.crossOriginIsolated)}</div>
                <div>Boot duration: {metrics.bootDurationMs} ms</div>
                <div>Version: {metrics.version}</div>
                <div className="break-all">Pubkey: {metrics.pubkey}</div>
                <div>Persistent storage: {String(metrics.persistedStorage)}</div>
              </div>
              <div className="pt-2">
                <div className="font-semibold">Connected peers ({metrics.peersCount})</div>
                <pre
                  style={{ backgroundColor: 'var(--hasp-surface)', color: 'var(--hasp-text)' }}
                  className="mt-1.5 max-h-48 overflow-auto rounded-xl p-3 font-mono text-[11px]"
                >
                  {JSON.stringify(metrics.peers, null, 2)}
                </pre>
              </div>
            </div>
          )}
        </MotionSurface>
      </FadeInView>
    </main>
  );
}
