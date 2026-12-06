import { randomBytes } from 'node:crypto';
import { FiberClient, fromHex, toHex } from '../../packages/fiber-client/dist/index.js';

export const TESTNET_HUSD_UDT_SCRIPT = {
  code_hash: '0x25c29dc317811a6f6f3985a7a9ebc4838bd388d19d0feeecf0bcd60f6c0975bb',
  hash_type: 'type',
  args: '0x28986647160d6398e3e7c064ae381f78b96178ff479c9510088dcca15bc8111300000000',
};

const hub = new FiberClient({ rpcUrl: process.env.FIBER_HUB_RPC_URL ?? 'http://127.0.0.1:8227', nodeLabel: 'hub' });
const organiser = new FiberClient({ rpcUrl: process.env.FIBER_ORGANISER_RPC_URL ?? 'http://127.0.0.1:8327', nodeLabel: 'organiser' });
const attendee = new FiberClient({ rpcUrl: process.env.FIBER_ATTENDEE_RPC_URL ?? 'http://127.0.0.1:8427', nodeLabel: 'attendee' });

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

function channelStateName(ch) {
  return typeof ch.state === 'string' ? ch.state : ch.state?.state_name ?? 'Unknown';
}

function isHusdChannel(ch) {
  return ch.funding_udt_type_script?.args?.toLowerCase() === TESTNET_HUSD_UDT_SCRIPT.args.toLowerCase();
}

async function ensurePeer(node, address, pubkey) {
  const res = await node.listPeers();
  if (!res.peers.some((p) => p.pubkey === pubkey)) {
    await node.connectPeer({ address, save: true });
    await sleep(1000);
  }
}

async function waitForHusdReady(node, peerPubkey, label) {
  const deadline = Date.now() + 210_000;
  while (Date.now() < deadline) {
    const chs = await node.listChannels({ pubkey: peerPubkey });
    const match = chs.channels.find((c) => isHusdChannel(c) && channelStateName(c) === 'ChannelReady');
    if (match) return match;
    await sleep(4000);
  }
  throw new Error(`Timed out waiting for HUSD ChannelReady on ${label}`);
}

const [hubInfo, orgInfo, attInfo] = await Promise.all([
  hub.nodeInfo(),
  organiser.nodeInfo(),
  attendee.nodeInfo(),
]);

await ensurePeer(attendee, '/ip4/172.28.0.10/tcp/8228', hubInfo.pubkey);
await ensurePeer(hub, '/ip4/172.28.0.11/tcp/8228', orgInfo.pubkey);

const fundingHusdRaw = 1_000_000_000_000n; // 10,000.00 HUSD (8 decimals)

const existingAttCh = (await attendee.listChannels({ pubkey: hubInfo.pubkey })).channels.find(
  (c) => isHusdChannel(c),
);
if (!existingAttCh) {
  console.log('Opening attendee -> hub HUSD channel (10,000 HUSD)...');
  await attendee.openChannel({
    pubkey: hubInfo.pubkey,
    funding_amount: toHex(fundingHusdRaw),
    public: true,
    funding_udt_type_script: TESTNET_HUSD_UDT_SCRIPT,
  });
} else {
  console.log('attendee -> hub HUSD channel already exists:', existingAttCh.channel_id);
}

const existingHubOrgCh = (await hub.listChannels({ pubkey: orgInfo.pubkey })).channels.find(
  (c) => isHusdChannel(c),
);
if (!existingHubOrgCh) {
  console.log('Opening hub -> organiser HUSD channel (10,000 HUSD)...');
  await hub.openChannel({
    pubkey: orgInfo.pubkey,
    funding_amount: toHex(fundingHusdRaw),
    public: true,
    funding_udt_type_script: TESTNET_HUSD_UDT_SCRIPT,
  });
} else {
  console.log('hub -> organiser HUSD channel already exists:', existingHubOrgCh.channel_id);
}

console.log('Waiting for both HUSD channels to confirm on Pudge L1 (~70-90s)...');
const chAtt = await waitForHusdReady(attendee, hubInfo.pubkey, 'attendee->hub');
const chHub = await waitForHusdReady(hub, orgInfo.pubkey, 'hub->organiser');
console.log('HUSD channels READY:', { attendeeToHub: chAtt.channel_id, hubToOrganiser: chHub.channel_id });

// Warm up reverse HUSD liquidity (1,000.00 HUSD) if organiser local_balance < 500 HUSD
const orgChs = await organiser.listChannels({ pubkey: hubInfo.pubkey });
const orgHusdCh = orgChs.channels.find((c) => isHusdChannel(c));
const orgLocal = orgHusdCh ? fromHex(orgHusdCh.local_balance) : 0n;

if (orgLocal < 50_000_000_000n) {
  console.log('Sending 1,000.00 HUSD warm-up payment attendee -> hub -> organiser to balance bidirectional liquidity...');
  await sleep(3000); // allow gossip graph sync briefly
  const warmInv = await organiser.newInvoice({
    amount: toHex(100_000_000_000n), // 1,000.00 HUSD
    currency: 'Fibt',
    description: 'HUSD bidirectional channel warmup',
    payment_preimage: `0x${randomBytes(32).toString('hex')}`,
    hash_algorithm: 'sha256',
    udt_type_script: TESTNET_HUSD_UDT_SCRIPT,
    allow_mpp: false,
  });

  // Retry payment a few times if gossip graph is still indexing the brand-new UDT channels
  let terminal;
  for (let attempt = 1; attempt <= 6; attempt++) {
    const pay = await attendee.sendPayment({ invoice: warmInv.invoice_address });
    const deadline = Date.now() + 20_000;
    terminal = pay;
    while (Date.now() < deadline && (terminal.status === 'Created' || terminal.status === 'Inflight')) {
      await sleep(250);
      terminal = await attendee.getPayment(pay.payment_hash);
    }
    if (terminal.status === 'Success') break;
    console.log(`Warmup attempt ${attempt} status=${terminal.status} (${terminal.failed_error}), waiting 4s...`);
    await sleep(4000);
  }
  if (terminal?.status !== 'Success') {
    throw new Error(`HUSD warmup payment failed: ${terminal?.failed_error ?? terminal?.status}`);
  }
  console.log('HUSD warmup succeeded! payment_hash:', terminal.payment_hash);
}

const finalSummary = await Promise.all([
  attendee.listChannels({ pubkey: hubInfo.pubkey }),
  organiser.listChannels({ pubkey: hubInfo.pubkey }),
]);
console.log(
  JSON.stringify(
    {
      attendeeHusd: finalSummary[0].channels.filter(isHusdChannel).map((c) => ({
        channelId: c.channel_id,
        localHusd: (Number(fromHex(c.local_balance)) / 1e8).toFixed(2),
        remoteHusd: (Number(fromHex(c.remote_balance)) / 1e8).toFixed(2),
      })),
      organiserHusd: finalSummary[1].channels.filter(isHusdChannel).map((c) => ({
        channelId: c.channel_id,
        localHusd: (Number(fromHex(c.local_balance)) / 1e8).toFixed(2),
        remoteHusd: (Number(fromHex(c.remote_balance)) / 1e8).toFixed(2),
      })),
    },
    null,
    2,
  ),
);
process.exit(0);
