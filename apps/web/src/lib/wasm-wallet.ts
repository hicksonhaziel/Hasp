'use client';

import { parseDocument } from 'yaml';

export interface WasmSpikeResult {
  crossOriginIsolated: boolean;
  bootDurationMs: number;
  pubkey: string;
  version: string;
  peersCount: number;
  peers: unknown[];
  persistedStorage: boolean | null;
}

const FIBER_KEY_STORAGE = 'hasp.s4.fiberKeyHex';
const CKB_KEY_STORAGE = 'hasp.s4.ckbKeyHex';

function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((b) => b.toString(16).padStart(2, '0'))
    .join('');
}

function fromHex(hex: string): Uint8Array {
  const out = new Uint8Array(hex.length / 2);
  for (let i = 0; i < out.length; i++) {
    out[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
  }
  return out;
}

/**
 * Boot (or resume from IndexedDB) the browser WASM Fiber node for Spike S4.
 */
export async function bootBrowserFiberNode(options?: {
  localHubWsAddr?: string;
  dbPrefix?: string;
}) {
  const { Fiber, randomSecretKey } = await import('@nervosnetwork/fiber-js');

  const fiber = new Fiber();
  const config = parseDocument(
    fiber.getDefaultConfig('testnet', 'https://testnet.ckbapp.dev/'),
    { schema: 'failsafe' },
  );

  const bootnodes = [
    '/dns4/thrall.fiber.channel/tcp/443/wss/p2p/Qmes1EBD4yNo9Ywkfe6eRw9tG1nVNGLDmMud1xJMsoYFKy',
    '/dns4/onyxia.fiber.channel/tcp/443/wss/p2p/QmdyQWjPtbK4NWWsvy8s69NGJaQULwgeQDT5ZpNDrTNaeV',
  ];
  if (options?.localHubWsAddr) {
    bootnodes.unshift(options.localHubWsAddr);
  }

  config.setIn(['fiber', 'listening_addr'], '/ip4/127.0.0.1/tcp/8228');
  config.setIn(['fiber', 'bootnode_addrs'], bootnodes);
  config.setIn(['fiber', 'announce_listening_addr'], 'false');
  config.setIn(['fiber', 'announced_addrs'], []);

  let fiberHex = window.localStorage.getItem(FIBER_KEY_STORAGE);
  let ckbHex = window.localStorage.getItem(CKB_KEY_STORAGE);
  if (!fiberHex || !ckbHex) {
    fiberHex = toHex(randomSecretKey());
    ckbHex = toHex(randomSecretKey());
    window.localStorage.setItem(FIBER_KEY_STORAGE, fiberHex);
    window.localStorage.setItem(CKB_KEY_STORAGE, ckbHex);
  }

  let persistedStorage: boolean | null = null;
  if (navigator.storage?.persist) {
    try {
      persistedStorage = await navigator.storage.persist();
    } catch {
      persistedStorage = null;
    }
  }

  const t0 = performance.now();
  await fiber.start(
    config.toString({ lineWidth: 0 }),
    fromHex(fiberHex),
    fromHex(ckbHex),
    undefined,
    'info',
    options?.dbPrefix ?? '/hasp-wasm-s4',
  );
  const bootDurationMs = Number((performance.now() - t0).toFixed(1));

  const info = await fiber.nodeInfo();
  const peerRes = await fiber.listPeers();

  return {
    fiber,
    metrics: {
      crossOriginIsolated: window.crossOriginIsolated,
      bootDurationMs,
      pubkey: info.pubkey,
      version: info.version,
      peersCount: peerRes.peers.length,
      peers: peerRes.peers,
      persistedStorage,
    } satisfies WasmSpikeResult,
  };
}
