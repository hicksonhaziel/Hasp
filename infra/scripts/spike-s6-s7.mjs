import { createHash, randomBytes } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { resolve } from 'node:path';
import {
  FiberClient,
  JsonlEvidenceSink,
  ckbToShannons,
  fromHex,
  toHex,
} from '../../packages/fiber-client/dist/index.js';

const execFileAsync = promisify(execFile);
const EVIDENCE_FILE = resolve(process.cwd(), 'evidence/raw/spikes-s6-s7-2026-12-04.jsonl');
const sink = new JsonlEvidenceSink(EVIDENCE_FILE);

const hub = new FiberClient({
  rpcUrl: process.env.FIBER_HUB_RPC_URL ?? 'http://127.0.0.1:8227',
  nodeLabel: 'hub',
  evidenceSink: sink,
});
const organiser = new FiberClient({
  rpcUrl: process.env.FIBER_ORGANISER_RPC_URL ?? 'http://127.0.0.1:8327',
  nodeLabel: 'organiser',
  evidenceSink: sink,
});
const attendee = new FiberClient({
  rpcUrl: process.env.FIBER_ATTENDEE_RPC_URL ?? 'http://127.0.0.1:8427',
  nodeLabel: 'attendee',
  evidenceSink: sink,
});

function sha256Hex(buf) {
  return `0x${createHash('sha256').update(buf).digest('hex')}`;
}

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function waitForInvoiceStatus(client, paymentHash, targetStatuses, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const inv = await client.getInvoice({ payment_hash: paymentHash });
    if (targetStatuses.includes(inv.status)) return inv;
    await sleep(150);
  }
  const last = await client.getInvoice({ payment_hash: paymentHash });
  throw new Error(`Timed out waiting for invoice ${paymentHash}; last=${last.status}`);
}

async function waitForNodeReady(client, timeoutMs = 45_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      return await client.nodeInfo();
    } catch {
      await sleep(500);
    }
  }
  throw new Error('Timed out waiting for node RPC after restart');
}

/** S6: Ramp concurrent in-flight hold invoices on attendee -> hub -> organiser up to targetCount. */
async function runS6(targetCount = 130) {
  const heldHashes = [];
  let firstError = null;
  let maxConcurrent = 0;

  // Use small 1 CKB holds so 500 CKB channel balance can hold up to 500 concurrent TLCs if protocol allows
  const amountHex = toHex(ckbToShannons('1'));
  const deltaHex = toHex(16 * 3600 * 1000);

  console.log(`S6: Ramping concurrent hold invoices up to ${targetCount} (attendee -> hub -> organiser)...`);

  for (let i = 0; i < targetCount; i++) {
    const hash = sha256Hex(randomBytes(32));
    try {
      const inv = await organiser.newInvoice({
        amount: amountHex,
        currency: 'Fibt',
        description: `S6 TLC #${i + 1}`,
        payment_hash: hash,
        hash_algorithm: 'sha256',
        final_expiry_delta: deltaHex,
        allow_mpp: false,
      });
      await attendee.sendPayment({ invoice: inv.invoice_address });
      await waitForInvoiceStatus(organiser, hash, ['Received'], 15_000);
      heldHashes.push(hash);
      maxConcurrent = heldHashes.length;
      if ((i + 1) % 25 === 0) {
        console.log(`  reached ${heldHashes.length} concurrent Received holds`);
      }
    } catch (err) {
      firstError = {
        atIndex: i + 1,
        heldBeforeError: heldHashes.length,
        message: err instanceof Error ? err.message : String(err),
      };
      console.log('S6 hit cap/error:', firstError);
      break;
    }
  }

  // Clean up all held invoices via cancel_invoice
  let cleaned = 0;
  for (const h of heldHashes) {
    try {
      await organiser.cancelInvoice({ payment_hash: h });
      cleaned++;
    } catch (err) {
      console.error('S6 cleanup error for', h, err instanceof Error ? err.message : err);
    }
  }

  console.log('S6 summary:', {
    targetCount,
    maxConcurrentHeld: maxConcurrent,
    cleaned,
    firstError,
  });
}

/** S7: Kill -9 nodes mid-hold, restart, reconnect, then test both cancel_invoice and settle_invoice. */
async function runS7() {
  const preimageCancel = randomBytes(32);
  const hashCancel = sha256Hex(preimageCancel);

  const preimageSettle = randomBytes(32);
  const hashSettle = sha256Hex(preimageSettle);

  const amountHex = toHex(ckbToShannons('2'));
  const deltaHex = toHex(16 * 3600 * 1000);

  const invCancel = await organiser.newInvoice({
    amount: amountHex,
    currency: 'Fibt',
    description: 'S7 cancel after kill -9',
    payment_hash: hashCancel,
    hash_algorithm: 'sha256',
    final_expiry_delta: deltaHex,
    allow_mpp: false,
  });
  const invSettle = await organiser.newInvoice({
    amount: amountHex,
    currency: 'Fibt',
    description: 'S7 settle after kill -9',
    payment_hash: hashSettle,
    hash_algorithm: 'sha256',
    final_expiry_delta: deltaHex,
    allow_mpp: false,
  });

  await attendee.sendPayment({ invoice: invCancel.invoice_address });
  await attendee.sendPayment({ invoice: invSettle.invoice_address });

  await waitForInvoiceStatus(organiser, hashCancel, ['Received']);
  await waitForInvoiceStatus(organiser, hashSettle, ['Received']);
  console.log('S7: Both hold invoices are Received. Killing hub and organiser with SIGKILL...');

  await execFileAsync('docker', ['kill', '--signal=SIGKILL', 'hasp-fnn-hub', 'hasp-fnn-organiser']);
  await sleep(1500);
  console.log('S7: Restarting hub and organiser...');
  await execFileAsync('docker', ['start', 'hasp-fnn-hub', 'hasp-fnn-organiser']);

  const [hubInfo, orgInfo] = await Promise.all([waitForNodeReady(hub), waitForNodeReady(organiser)]);
  console.log('S7: Nodes restarted:', { hub: hubInfo.version, organiser: orgInfo.version });

  // Reconnect peers explicitly
  await attendee.connectPeer({ address: '/ip4/172.28.0.10/tcp/8228', save: true });
  await hub.connectPeer({ address: '/ip4/172.28.0.11/tcp/8228', save: true });
  await sleep(3000);

  const invCancelAfter = await organiser.getInvoice({ payment_hash: hashCancel });
  const invSettleAfter = await organiser.getInvoice({ payment_hash: hashSettle });
  console.log('S7 invoice statuses post-restart:', {
    cancelHold: invCancelAfter.status,
    settleHold: invSettleAfter.status,
  });

  const cancelResult = await organiser.cancelInvoice({ payment_hash: hashCancel });
  await organiser.settleInvoice({
    payment_hash: hashSettle,
    payment_preimage: `0x${preimageSettle.toString('hex')}`,
  });
  const settleFinal = await organiser.getInvoice({ payment_hash: hashSettle });

  await sleep(1500);
  const payCancel = await attendee.getPayment(hashCancel);
  const paySettle = await attendee.getPayment(hashSettle);

  console.log('S7 post-restart resolution:', {
    cancelledInvoiceStatus: cancelResult.status,
    cancelledPaymentStatus: payCancel.status,
    settledInvoiceStatus: settleFinal.status,
    settledPaymentStatus: paySettle.status,
  });
}

const cmd = process.argv[2];
if (cmd === 's6') {
  await runS6(Number(process.argv[3] ?? '130'));
} else if (cmd === 's7') {
  await runS7();
} else {
  console.error('Usage: node infra/scripts/spike-s6-s7.mjs <s6|s7>');
  process.exit(1);
}
