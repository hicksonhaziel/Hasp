import { execFile } from 'node:child_process';
import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { promisify } from 'node:util';

const execFileAsync = promisify(execFile);
const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4000';

async function req(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json' },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, data: await res.json() };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Crash recovery assertion failed: ${msg}`);
}

// 1. Lock a fresh hold before crash
const now = Date.now();
const ev = await req('/api/events', 'POST', {
  organisationName: 'Crash Recovery Org',
  title: 'SIGKILL Recovery Verification',
  startsAtIso: new Date(now + 2 * 3600_000).toISOString(),
  endsAtIso: new Date(now + 4 * 3600_000).toISOString(),
  capacity: 5,
  mode: 'confirm_to_lock',
  depositCkb: '2',
});
assert(ev.status === 201, `Create event failed: ${JSON.stringify(ev)}`);
const rsvp = await req(`/api/events/${ev.data.event.slug}/rsvp`, 'POST', {
  name: 'Crash Test Attendee',
  email: 'crash@example.com',
});
const cmtId = rsvp.data.commitment.id;
const locked = await req(`/api/commitments/${cmtId}/sandbox-pay`, 'POST', {});
assert(locked.status === 200 && locked.data.status === 'Received', 'Hold failed to lock before crash');

// 2. Hard SIGKILL both Hub and Organiser Fiber nodes mid-hold (`P2-14` / S7)
console.log('Killing hasp-fnn-hub and hasp-fnn-organiser mid-hold...');
await execFileAsync('docker', ['kill', '--signal=SIGKILL', 'hasp-fnn-hub', 'hasp-fnn-organiser']);
await new Promise((r) => setTimeout(r, 1500));

console.log('Restarting Docker nodes staggered (avoiding simultaneous upstream CKB RPC spike)...');
await execFileAsync('docker', ['start', 'hasp-fnn-hub']);
await new Promise((r) => setTimeout(r, 2500));
await execFileAsync('docker', ['start', 'hasp-fnn-organiser']);

// 3. Wait up to 120s until /health reports both nodes healthy (allows Docker restart backoff on transient upstream CKB RPC blips)
const deadline = Date.now() + 120_000;
let healthy = false;
while (Date.now() < deadline) {
  try {
    const h = await req('/health');
    if (h.status === 200 && h.data.ok) {
      healthy = true;
      break;
    }
  } catch {
    // wait for RPC socket or container auto-restart
  }
  await new Promise((r) => setTimeout(r, 1500));
}
assert(healthy, 'Nodes did not recover to /health ok within 120s');
await new Promise((r) => setTimeout(r, 4000));

// 4. Run reconciliation after crash recovery -> must report 0 drift on our held commitment
const recon = await req('/api/admin/reconcile', 'POST', {});
assert(recon.status === 200 && recon.data.driftCount === 0, `Unexpected drift post-crash: ${JSON.stringify(recon.data.drifts)}`);

// 5. Release held invoice post-crash via cancel_invoice
const qr = await req(`/api/events/${ev.data.event.slug}/venue-qr`);
const checkin = await req(`/api/commitments/${cmtId}/checkin`, 'POST', {
  method: 'venue_qr',
  venueToken: qr.data.token,
});
assert(
  checkin.status === 200 && checkin.data.invoiceStatus === 'Cancelled',
  `Post-crash release failed: ${JSON.stringify(checkin)}`,
);

const finalState = await req(`/api/commitments/${cmtId}`);
assert(finalState.data.commitment.state === 'RELEASED', 'Post-crash final state must be RELEASED');

const summary = {
  ranAt: new Date().toISOString(),
  commitmentId: cmtId,
  driftAfterSigkill: recon.data.driftCount,
  postCrashReleaseLatencyMs: checkin.data.releaseLatencyMs,
  finalState: finalState.data.commitment.state,
};

await mkdir(resolve(process.cwd(), 'evidence/raw'), { recursive: true });
await writeFile(resolve(process.cwd(), 'evidence/raw/crash-recovery-phase2.json'), JSON.stringify(summary, null, 2));
console.log('Phase 2 Crash Recovery PASSED:', summary);
