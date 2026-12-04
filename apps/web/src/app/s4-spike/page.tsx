'use client';

import { useRef, useState } from 'react';
import Link from 'next/link';
import { bootBrowserFiberNode, type WasmSpikeResult } from '@/lib/wasm-wallet';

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
        prev
          ? { ...prev, peersCount: peerRes.peers.length, peers: peerRes.peers }
          : prev,
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  async function handleRefreshPeers() {
    if (!fiberRef.current) return;
    const peerRes = await fiberRef.current.listPeers();
    setMetrics((prev) =>
      prev
        ? { ...prev, peersCount: peerRes.peers.length, peers: peerRes.peers }
        : prev,
    );
  }

  async function handleStop() {
    if (!fiberRef.current) return;
    await fiberRef.current.stop();
    fiberRef.current = null;
    setStatus('stopped');
  }

  return (
    <main className="mx-auto max-w-2xl px-6 py-10">
      <div className="mb-6 flex items-center justify-between">
        <Link href="/" className="text-sm text-zinc-500 hover:text-zinc-900">
          ← Back to Hasp
        </Link>
        <span className="rounded-full bg-zinc-100 px-3 py-1 text-xs font-medium text-zinc-700">
          Spike S4 · fiber-js 0.11.0-rc2
        </span>
      </div>

      <h1 className="text-2xl font-bold text-zinc-900">Browser WASM Node Spike (S4)</h1>
      <p className="mt-2 text-sm text-zinc-600">
        Scoped COOP/COEP headers are active on this route to enable multi-threaded WASM (`SharedArrayBuffer`) and IndexedDB persistence without breaking wallet pop-ups on other pages.
      </p>

      <div className="mt-6 flex flex-wrap gap-3">
        <button
          onClick={handleStart}
          disabled={status === 'booting' || status === 'running'}
          className="rounded-xl bg-zinc-900 px-4 py-2.5 text-sm font-medium text-white disabled:opacity-50"
        >
          {status === 'booting' ? 'Booting WASM node...' : 'Start Browser WASM Node'}
        </button>

        <button
          onClick={handleRefreshPeers}
          disabled={status !== 'running'}
          className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-900 disabled:opacity-50"
        >
          Refresh Peers
        </button>

        <button
          onClick={handleStop}
          disabled={status !== 'running'}
          className="rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm font-medium text-zinc-900 disabled:opacity-50"
        >
          Stop Node (Flush IDB)
        </button>
      </div>

      <div className="mt-6 rounded-2xl border border-zinc-200 bg-white p-5">
        <div className="text-xs font-semibold uppercase tracking-wide text-zinc-500">
          Connect to Local Hub WebSocket
        </div>
        <div className="mt-2 flex gap-2">
          <input
            value={hubWsMultiaddr}
            onChange={(e) => setHubWsMultiaddr(e.target.value)}
            className="flex-1 rounded-lg border border-zinc-300 px-3 py-2 font-mono text-xs"
          />
          <button
            onClick={handleConnectHub}
            disabled={status !== 'running'}
            className="rounded-lg bg-amber-600 px-4 py-2 text-xs font-medium text-white disabled:opacity-50"
          >
            Connect WS
          </button>
        </div>
      </div>

      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-700">
          {error}
        </div>
      )}

      {metrics && (
        <div className="mt-6 space-y-2 rounded-2xl border border-emerald-200 bg-emerald-50/50 p-5 text-sm">
          <div className="font-semibold text-emerald-900">WASM Node Running</div>
          <div>
            <span className="text-zinc-500">crossOriginIsolated:</span>{' '}
            <code className="font-mono">{String(metrics.crossOriginIsolated)}</code>
          </div>
          <div>
            <span className="text-zinc-500">Boot duration:</span>{' '}
            <strong className="font-mono">{metrics.bootDurationMs} ms</strong>
          </div>
          <div>
            <span className="text-zinc-500">Version:</span>{' '}
            <code className="font-mono">{metrics.version}</code>
          </div>
          <div className="break-all">
            <span className="text-zinc-500">Pubkey:</span>{' '}
            <code className="font-mono text-xs">{metrics.pubkey}</code>
          </div>
          <div>
            <span className="text-zinc-500">Persistent storage granted:</span>{' '}
            <code className="font-mono">{String(metrics.persistedStorage)}</code>
          </div>
          <div>
            <span className="text-zinc-500">Connected peers ({metrics.peersCount}):</span>
            <pre className="mt-2 max-h-48 overflow-auto rounded-lg bg-white p-3 font-mono text-xs text-zinc-800">
              {JSON.stringify(metrics.peers, null, 2)}
            </pre>
          </div>
        </div>
      )}
    </main>
  );
}
