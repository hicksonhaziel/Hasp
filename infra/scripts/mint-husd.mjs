import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { ccc } from '@ckb-ccc/core';

if (existsSync('/home/hickson/Hasp/.env')) {
  process.loadEnvFile('/home/hickson/Hasp/.env');
}

const issuerKey = process.env.HASP_UDT_ISSUER_KEY;
if (!issuerKey) {
  throw new Error('HASP_UDT_ISSUER_KEY missing in .env');
}

async function getNodeLockScript(rpcUrl) {
  const res = await fetch(rpcUrl, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'node_info', params: [] }),
  });
  const json = await res.json();
  if (json.error || !json.result?.default_funding_lock_script) {
    throw new Error(`node_info failed for ${rpcUrl}: ${JSON.stringify(json)}`);
  }
  const s = json.result.default_funding_lock_script;
  return ccc.Script.from({
    codeHash: s.code_hash,
    hashType: s.hash_type,
    args: s.args,
  });
}

const client = new ccc.ClientPublicTestnet();
const signer = new ccc.SignerCkbPrivateKey(client, issuerKey);
const issuerObj = await signer.getRecommendedAddressObj();
const issuerLock = issuerObj.script;
const xudtArgs = `${issuerLock.hash()}00000000`;

const xudtType = await ccc.Script.fromKnownScript(client, ccc.KnownScript.XUdt, xudtArgs);
const knownInfo = await client.getKnownScript(ccc.KnownScript.XUdt);

const [hubLock, orgLock, attLock] = await Promise.all([
  getNodeLockScript(process.env.FIBER_HUB_RPC_URL ?? 'http://127.0.0.1:8227'),
  getNodeLockScript(process.env.FIBER_ORGANISER_RPC_URL ?? 'http://127.0.0.1:8327'),
  getNodeLockScript(process.env.FIBER_ATTENDEE_RPC_URL ?? 'http://127.0.0.1:8427'),
]);

// Mint 50,000.00 HUSD (8 decimals -> 5_000_000_000_000 raw units) per node across two UTXO cells of 300 CKB each
const trancheAmount = 2_500_000_000_000n;
const encodedAmount = ccc.hexFrom(ccc.numLeToBytes(trancheAmount, 16));
const cellCap = ccc.fixedPointFrom('300');

const recipients = [
  { role: 'attendee', lock: attLock },
  { role: 'attendee', lock: attLock },
  { role: 'hub', lock: hubLock },
  { role: 'hub', lock: hubLock },
  { role: 'organiser', lock: orgLock },
  { role: 'organiser', lock: orgLock },
];

const tx = ccc.Transaction.from({
  outputs: recipients.map((r) => ({
    lock: r.lock,
    type: xudtType,
    capacity: cellCap,
  })),
  outputsData: recipients.map(() => encodedAmount),
});

await tx.addCellDepsOfKnownScripts(client, ccc.KnownScript.XUdt);
await tx.completeInputsByCapacity(signer);
await tx.completeFeeBy(signer, 1500);

console.log('Submitting HUSD xUDT issuance transaction to Pudge Testnet...');
const txHash = await signer.sendTransaction(tx);
console.log('Broadcasted txHash:', txHash);

const deadline = Date.now() + 120_000;
let status = 'pending';
while (Date.now() < deadline) {
  const res = await client.getTransaction(txHash);
  if (res?.status === 'committed') {
    status = 'committed';
    break;
  }
  await new Promise((r) => setTimeout(r, 3000));
}

if (status !== 'committed') {
  throw new Error(`Issuance tx ${txHash} did not commit within 120s (last=${status})`);
}

console.log(
  JSON.stringify(
    {
      status: 'COMMITTED',
      txHash,
      ticker: 'HUSD',
      decimals: 8,
      mintedPerNodeRaw: (trancheAmount * 2n).toString(),
      script: {
        code_hash: xudtType.codeHash,
        hash_type: xudtType.hashType,
        args: xudtType.args,
      },
      typeIdCellDep: knownInfo.cellDeps[0]?.type,
      path: resolve(process.cwd(), 'infra/scripts/mint-husd.mjs'),
    },
    null,
    2,
  ),
);
process.exit(0);
