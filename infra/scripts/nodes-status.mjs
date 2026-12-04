import { FiberClient, shannonsToCkb } from '../../packages/fiber-client/dist/index.js';

// Bech32m implementation (CKB Address Format 2021, HRP = "ckt" for testnet)
const BECH32_CHARSET = 'qpzry9x8gf2tvdw0s3jn54khce6mua7l';
const BECH32M_CONST = 0x2bc830a3;

function polymod(values) {
  const GEN = [0x3b6a57b2, 0x26508e6d, 0x1ea119fa, 0x3d4233dd, 0x2a1462b3];
  let chk = 1;
  for (const v of values) {
    const b = chk >> 25;
    chk = ((chk & 0x1ffffff) << 5) ^ v;
    for (let i = 0; i < 5; i++) {
      if ((b >> i) & 1) chk ^= GEN[i];
    }
  }
  return chk;
}

function hrpExpand(hrp) {
  const ret = [];
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) >> 5);
  ret.push(0);
  for (let i = 0; i < hrp.length; i++) ret.push(hrp.charCodeAt(i) & 31);
  return ret;
}

function convertBits(data, fromBits, toBits, pad) {
  let acc = 0;
  let bits = 0;
  const ret = [];
  const maxv = (1 << toBits) - 1;
  for (const value of data) {
    acc = (acc << fromBits) | value;
    bits += fromBits;
    while (bits >= toBits) {
      bits -= toBits;
      ret.push((acc >> bits) & maxv);
    }
  }
  if (pad && bits > 0) {
    ret.push((acc << (toBits - bits)) & maxv);
  }
  return ret;
}

function encodeCkbFullAddress(hrp, script) {
  const codeHashBytes = Buffer.from(script.code_hash.replace(/^0x/, ''), 'hex');
  const hashTypeByte = script.hash_type === 'data' ? 0x00 : script.hash_type === 'type' ? 0x01 : script.hash_type === 'data1' ? 0x02 : 0x04;
  const argsBytes = Buffer.from(script.args.replace(/^0x/, ''), 'hex');
  // CKB2021 full address payload: 0x00 || code_hash (32) || hash_type (1) || args
  const payload = Buffer.concat([Buffer.from([0x00]), codeHashBytes, Buffer.from([hashTypeByte]), argsBytes]);
  const words = convertBits(payload, 8, 5, true);
  const checksumInput = hrpExpand(hrp).concat(words).concat([0, 0, 0, 0, 0, 0]);
  const mod = polymod(checksumInput) ^ BECH32M_CONST;
  const checksum = [];
  for (let i = 0; i < 6; i++) checksum.push((mod >> (5 * (5 - i))) & 31);
  return `${hrp}1${words.concat(checksum).map((d) => BECH32_CHARSET[d]).join('')}`;
}

async function getCkbCapacity(ckbRpcUrl, lockScript) {
  const res = await fetch(ckbRpcUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      id: 1,
      jsonrpc: '2.0',
      method: 'get_cells_capacity',
      params: [{ script: lockScript, script_type: 'lock' }],
    }),
  });
  const json = await res.json();
  if (json.error) throw new Error(json.error.message);
  return BigInt(json.result.capacity);
}

const nodes = [
  { label: 'hub', rpcUrl: process.env.FIBER_HUB_RPC_URL ?? 'http://127.0.0.1:8227' },
  { label: 'organiser', rpcUrl: process.env.FIBER_ORGANISER_RPC_URL ?? 'http://127.0.0.1:8327' },
  { label: 'attendee', rpcUrl: process.env.FIBER_ATTENDEE_RPC_URL ?? 'http://127.0.0.1:8427' },
];

const ckbRpcUrl = process.env.CKB_RPC_URL ?? 'https://testnet.ckbapp.dev/';

for (const n of nodes) {
  const client = new FiberClient({ rpcUrl: n.rpcUrl, nodeLabel: n.label });
  try {
    const info = await client.nodeInfo();
    const address = encodeCkbFullAddress('ckt', info.default_funding_lock_script);
    const capacity = await getCkbCapacity(ckbRpcUrl, info.default_funding_lock_script);
    const channels = await client.listChannels({});
    console.log(
      JSON.stringify(
        {
          node: n.label,
          version: info.version,
          pubkey: info.pubkey,
          ckbTestnetAddress: address,
          ckbBalance: `${shannonsToCkb(capacity)} CKB`,
          peersCount: Number(BigInt(info.peers_count)),
          channelsCount: channels.channels.length,
          addresses: info.addresses,
        },
        null,
        2,
      ),
    );
  } catch (err) {
    console.error(`[${n.label}] unreachable or error:`, err instanceof Error ? err.message : err);
  }
}
