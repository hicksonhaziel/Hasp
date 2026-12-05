import { createHash, randomBytes } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import {
  FiberClient,
  JsonlEvidenceSink,
  ckbToShannons,
  fromHex,
  shannonsToCkb,
  toHex,
} from '../../packages/fiber-client/dist/index.js';

const EVIDENCE_FILE = resolve(process.cwd(), 'evidence/raw/spikes-2026-12-04.jsonl');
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

function channelStateName(ch) {
  return typeof ch.state === 'string' ? ch.state : ch.state?.state_name ?? 'UNKNOWN';
}

function isChannelReady(ch) {
  const name = channelStateName(ch).toLowerCase();
  return name === 'channelready' || name === 'channel_ready';
}

async function waitForChannelReady(client, peerPubkey, timeoutMs = 180_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const res = await client.listChannels({ pubkey: peerPubkey });
    const ready = res.channels.find((c) => isChannelReady(c));
    if (ready) return ready;
    await sleep(3000);
  }
  throw new Error(`Timed out waiting for ChannelReady with peer ${peerPubkey}`);
}

async function waitForInvoiceStatus(client, paymentHash, targetStatuses, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const inv = await client.getInvoice({ payment_hash: paymentHash });
    if (targetStatuses.includes(inv.status)) return inv;
    await sleep(100);
  }
  const last = await client.getInvoice({ payment_hash: paymentHash });
  throw new Error(
    `Timed out waiting for invoice ${paymentHash} to reach ${targetStatuses.join('|')}; last=${last.status}`,
  );
}

async function waitForPaymentTerminal(client, paymentHash, timeoutMs = 30_000) {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    const p = await client.getPayment(paymentHash);
    if (p.status === 'Success' || p.status === 'Failed') return p;
    await sleep(150);
  }
  return client.getPayment(paymentHash);
}

async function cmdConnect() {
  const [hubInfo, orgInfo, attInfo] = await Promise.all([
    hub.nodeInfo(),
    organiser.nodeInfo(),
    attendee.nodeInfo(),
  ]);
  console.log('Node versions:', {
    hub: hubInfo.version,
    organiser: orgInfo.version,
    attendee: attInfo.version,
  });

  const hubAddr = `/ip4/172.28.0.10/tcp/8228`;
  const orgAddr = `/ip4/172.28.0.11/tcp/8228`;

  await attendee.connectPeer({ address: hubAddr, save: true });
  await hub.connectPeer({ address: orgAddr, save: true });
  await sleep(1000);

  const [attPeers, hubPeers] = await Promise.all([attendee.listPeers(), hub.listPeers()]);
  console.log('Attendee peers:', attPeers.peers.length, 'Hub peers:', hubPeers.peers.length);
}

async function cmdOpenChannels(amountCkbStr = '250') {
  const [hubInfo, orgInfo, attInfo] = await Promise.all([
    hub.nodeInfo(),
    organiser.nodeInfo(),
    attendee.nodeInfo(),
  ]);
  await cmdConnect();

  const fundingHex = toHex(ckbToShannons(amountCkbStr));

  // 1. attendee -> hub
  const attChannels = await attendee.listChannels({ pubkey: hubInfo.pubkey });
  if (!attChannels.channels.some((c) => isChannelReady(c))) {
    if (attChannels.channels.length === 0) {
      console.log(`Opening channel attendee -> hub (${amountCkbStr} CKB)...`);
      await attendee.openChannel({
        pubkey: hubInfo.pubkey,
        funding_amount: fundingHex,
        public: true,
      });
    } else {
      console.log('Channel attendee -> hub already pending, waiting for ChannelReady...');
    }
    await waitForChannelReady(attendee, hubInfo.pubkey);
    console.log('Channel attendee <-> hub is ChannelReady!');
  } else {
    console.log('Channel attendee <-> hub already ChannelReady.');
  }

  // 2. hub -> organiser
  const hubChannels = await hub.listChannels({ pubkey: orgInfo.pubkey });
  if (!hubChannels.channels.some((c) => isChannelReady(c))) {
    if (hubChannels.channels.length === 0) {
      console.log(`Opening channel hub -> organiser (${amountCkbStr} CKB)...`);
      await hub.openChannel({
        pubkey: orgInfo.pubkey,
        funding_amount: fundingHex,
        public: true,
      });
    } else {
      console.log('Channel hub -> organiser already pending, waiting for ChannelReady...');
    }
    await waitForChannelReady(hub, orgInfo.pubkey);
    console.log('Channel hub <-> organiser is ChannelReady!');
  } else {
    console.log('Channel hub <-> organiser already ChannelReady.');
  }

  console.log('Topology ready:', {
    attendee: attInfo.pubkey,
    hub: hubInfo.pubkey,
    organiser: orgInfo.pubkey,
  });
}

async function cmdS1() {
  const [hubInfo, orgInfo] = await Promise.all([hub.nodeInfo(), organiser.nodeInfo()]);
  console.log('Hub features:', hubInfo.features);

  // 1-hop plain payment: attendee -> hub
  const preimage1 = randomBytes(32);
  const hash1 = sha256Hex(preimage1);
  const inv1 = await hub.newInvoice({
    amount: toHex(ckbToShannons('1')),
    currency: 'Fibt',
    description: 'S1 1-hop plain payment',
    payment_preimage: `0x${preimage1.toString('hex')}`,
    hash_algorithm: 'sha256',
    allow_mpp: false,
  });
  await attendee.sendPayment({ invoice: inv1.invoice_address });
  const pay1 = await waitForPaymentTerminal(attendee, inv1.invoice.data.payment_hash);
  console.log('S1 1-hop payment:', { status: pay1.status, fee: pay1.fee, error: pay1.failed_error });

  // 2-hop plain payment: attendee -> hub -> organiser (wait briefly for gossip sync if just opened)
  const preimage2 = randomBytes(32);
  const hash2 = sha256Hex(preimage2);
  const inv2 = await organiser.newInvoice({
    amount: toHex(ckbToShannons('1')),
    currency: 'Fibt',
    description: 'S1 2-hop plain payment',
    payment_preimage: `0x${preimage2.toString('hex')}`,
    hash_algorithm: 'sha256',
    allow_mpp: false,
  });
  await attendee.sendPayment({ invoice: inv2.invoice_address });
  const pay2 = await waitForPaymentTerminal(attendee, inv2.invoice.data.payment_hash);
  console.log('S1 2-hop payment:', { status: pay2.status, fee: pay2.fee, error: pay2.failed_error });
}

async function runCancelBatch(label, payer, payee, count) {
  const latencies = [];
  let exactRestores = 0;
  const failures = [];

  for (let i = 0; i < count; i++) {
    const preimage = randomBytes(32); // stays in memory only
    const paymentHash = sha256Hex(preimage);
    const amount = toHex(ckbToShannons('2'));

    const beforeChannels = await payer.listChannels({});
    const beforeLocalSum = beforeChannels.channels.reduce((acc, c) => acc + fromHex(c.local_balance), 0n);

    const inv = await payee.newInvoice({
      amount,
      currency: 'Fibt',
      description: `S2 ${label} #${i + 1}`,
      payment_hash: paymentHash,
      hash_algorithm: 'sha256',
      final_expiry_delta: toHex(16 * 3600 * 1000),
      allow_mpp: false,
    });

    await payer.sendPayment({ invoice: inv.invoice_address });
    await waitForInvoiceStatus(payee, paymentHash, ['Received']);

    const t0 = performance.now();
    const cancelRes = await payee.cancelInvoice({ payment_hash: paymentHash });
    const payTerminal = await waitForPaymentTerminal(payer, paymentHash);
    const elapsedMs = performance.now() - t0;

    const afterChannels = await payer.listChannels({});
    const afterLocalSum = afterChannels.channels.reduce((acc, c) => acc + fromHex(c.local_balance), 0n);

    if (
      cancelRes.status === 'Cancelled' &&
      payTerminal.status === 'Failed' &&
      afterLocalSum === beforeLocalSum
    ) {
      exactRestores++;
      latencies.push(elapsedMs);
    } else {
      failures.push({
        i,
        cancelStatus: cancelRes.status,
        payStatus: payTerminal.status,
        deltaShannons: (afterLocalSum - beforeLocalSum).toString(),
      });
    }
  }

  latencies.sort((a, b) => a - b);
  const p50 = latencies[Math.floor(latencies.length * 0.5)] ?? null;
  const p95 = latencies[Math.floor(latencies.length * 0.95)] ?? null;
  const max = latencies[latencies.length - 1] ?? null;

  console.log(`S2 [${label}] summary:`, {
    count,
    exactRestores,
    p50Ms: p50 ? Number(p50.toFixed(1)) : null,
    p95Ms: p95 ? Number(p95.toFixed(1)) : null,
    maxMs: max ? Number(max.toFixed(1)) : null,
    failures,
  });
}

async function cmdS2(countPerHop = 15) {
  await runCancelBatch('1-hop', attendee, hub, countPerHop);
  await runCancelBatch('2-hop', attendee, organiser, countPerHop);
}

async function cmdS3Probe() {
  const durationsHours = [1, 4, 12, 16, 24, 36, 48, 72, 24 * 7, 24 * 14, 24 * 15];
  const results = [];
  for (const h of durationsHours) {
    const ms = BigInt(h) * 3600n * 1000n;
    const hash = sha256Hex(randomBytes(32));
    try {
      await organiser.newInvoice({
        amount: toHex(ckbToShannons('1')),
        currency: 'Fibt',
        description: `S3 probe ${h}h`,
        payment_hash: hash,
        hash_algorithm: 'sha256',
        final_expiry_delta: toHex(ms),
        allow_mpp: false,
      });
      results.push({ hours: h, accepted: true });
    } catch (err) {
      results.push({
        hours: h,
        accepted: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  console.table(results);
}

async function cmdS3StartLong() {
  const targets = [
    { label: '16h', ms: 16n * 3600n * 1000n },
    { label: '36h', ms: 36n * 3600n * 1000n },
  ];
  const started = [];
  for (const t of targets) {
    const preimage = randomBytes(32); // discarded after computing hash so we CANNOT accidentally settle
    const paymentHash = sha256Hex(preimage);
    const inv = await organiser.newInvoice({
      amount: toHex(ckbToShannons('2')),
      currency: 'Fibt',
      description: `S3 long hold ${t.label}`,
      payment_hash: paymentHash,
      hash_algorithm: 'sha256',
      final_expiry_delta: toHex(t.ms),
      expiry: toHex(Number(t.ms / 1000n)),
      allow_mpp: false,
    });
    await attendee.sendPayment({ invoice: inv.invoice_address });
    const received = await waitForInvoiceStatus(organiser, paymentHash, ['Received']);
    started.push({
      label: t.label,
      paymentHash,
      status: received.status,
      startedAt: new Date().toISOString(),
      expectedExpiryAt: new Date(Date.now() + Number(t.ms)).toISOString(),
    });
  }
  const outPath = resolve(process.cwd(), 'evidence/raw/s3-long-holds.json');
  await mkdir(dirname(outPath), { recursive: true });
  await writeFile(outPath, JSON.stringify(started, null, 2));
  console.log('Started S3 long holds:', started);
}

async function cmdS3SendProbe() {
  const durationsHours = [24, 36, 48, 72, 24 * 7, 24 * 14];
  const results = [];
  for (const h of durationsHours) {
    const ms = BigInt(h) * 3600n * 1000n;
    const hash = sha256Hex(randomBytes(32));
    try {
      const inv = await organiser.newInvoice({
        amount: toHex(ckbToShannons('1')),
        currency: 'Fibt',
        description: `S3 send probe ${h}h`,
        payment_hash: hash,
        hash_algorithm: 'sha256',
        final_expiry_delta: toHex(ms),
        allow_mpp: false,
      });
      await attendee.sendPayment({ invoice: inv.invoice_address });
      const rec = await waitForInvoiceStatus(organiser, hash, ['Received'], 10_000);
      await organiser.cancelInvoice({ payment_hash: hash });
      results.push({ hours: h, defaultSendAccepted: true, status: rec.status });
    } catch (err) {
      results.push({
        hours: h,
        defaultSendAccepted: false,
        error: err instanceof Error ? err.message : String(err),
      });
    }
  }
  console.table(results);
}

async function cmdS3Check() {
  const path = resolve(process.cwd(), 'evidence/raw/s3-long-holds.json');
  const records = JSON.parse(await readFile(path, 'utf8'));
  const checkedAt = new Date().toISOString();
  const updated = [];
  for (const r of records) {
    const [inv, pay] = await Promise.all([
      organiser.getInvoice({ payment_hash: r.paymentHash }),
      attendee.getPayment(r.paymentHash),
    ]);
    updated.push({
      ...r,
      lastCheckedAt: checkedAt,
      invoiceStatus: inv.status,
      paymentStatus: pay.status,
      failedError: pay.failed_error ?? null,
    });
  }
  const [attCh, hubCh, orgCh] = await Promise.all([
    attendee.listChannels({}),
    hub.listChannels({}),
    organiser.listChannels({}),
  ]);
  const channelSummary = (label, res) =>
    res.channels.map((c) => ({
      node: label,
      channelId: c.channel_id,
      state: channelStateName(c),
      localCkb: shannonsToCkb(fromHex(c.local_balance)),
      remoteCkb: shannonsToCkb(fromHex(c.remote_balance)),
      offeredTlc: shannonsToCkb(fromHex(c.offered_tlc_balance)),
      receivedTlc: shannonsToCkb(fromHex(c.received_tlc_balance)),
    }));
  console.log('S3 long holds status at', checkedAt);
  console.table(updated.map(({ label, paymentHash, invoiceStatus, paymentStatus, failedError, expectedExpiryAt }) => ({
    label,
    paymentHash: `${paymentHash.slice(0, 14)}...`,
    invoiceStatus,
    paymentStatus,
    failedError,
    expectedExpiryAt,
  })));
  console.table([
    ...channelSummary('attendee', attCh),
    ...channelSummary('hub', hubCh),
    ...channelSummary('organiser', orgCh),
  ]);
  await writeFile(path, JSON.stringify(updated, null, 2));
}

async function cmdS8Payout() {
  // Test payout from organiser -> hub -> attendee (reverse direction)
  const preimage = randomBytes(32);
  const amount = toHex(ckbToShannons('1'));
  const inv = await attendee.newInvoice({
    amount,
    currency: 'Fibt',
    description: 'S8 organiser payout test',
    payment_preimage: `0x${preimage.toString('hex')}`,
    hash_algorithm: 'sha256',
    allow_mpp: false,
  });
  await organiser.sendPayment({ invoice: inv.invoice_address });
  const pay = await waitForPaymentTerminal(organiser, inv.invoice.data.payment_hash);
  console.log('S8 organiser->attendee payout:', { status: pay.status, fee: pay.fee, error: pay.failed_error });
}

const cmd = process.argv[2];
switch (cmd) {
  case 'connect':
    await cmdConnect();
    break;
  case 'open-channels':
    await cmdOpenChannels(process.argv[3] ?? '250');
    break;
  case 's1':
    await cmdS1();
    break;
  case 's2':
    await cmdS2(Number(process.argv[3] ?? '15'));
    break;
  case 's3-probe':
    await cmdS3Probe();
    break;
  case 's3-long':
    await cmdS3StartLong();
    break;
  case 's3-send':
    await cmdS3SendProbe();
    break;
  case 's3-check':
    await cmdS3Check();
    break;
  case 's8-payout':
    await cmdS8Payout();
    break;
  default:
    console.error('Usage: node infra/scripts/run-spikes.mjs <connect|open-channels|s1|s2|s3-probe|s3-long|s3-send|s3-check|s8-payout>');
    process.exit(1);
}
