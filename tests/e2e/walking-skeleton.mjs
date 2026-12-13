import { resolve } from 'node:path';
import { mkdir, writeFile } from 'node:fs/promises';

const API_BASE = process.env.API_BASE ?? 'http://127.0.0.1:4000';

const auth = {};
async function req(path, method = 'GET', body) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { ...auth, ...(body ? { 'Content-Type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const data = await res.json();
  return { status: res.status, data };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const tStart = Date.now();
const health = await req('/health');
assert(health.status === 200 && health.data.ok, `API health check failed: ${JSON.stringify(health)}`);
console.log('Health OK:', health.data.nodes);

const openapi = await req('/openapi.json');
assert(openapi.status === 200 && openapi.data.openapi === '3.0.3', 'OpenAPI doc check failed');

const login = await req('/api/auth/sandbox-login', 'POST', {});
assert(login.data.sessionToken, 'Start an isolated local demo server for this scenario');
auth['x-hasp-session'] = login.data.sessionToken;

// 1. Scenario A: lock -> check-in (venue_qr) -> release
const now = Date.now();
const evA = await req('/api/events', 'POST', {
  demo: true,
  asset: process.env.HASP_SCENARIO_ASSET ?? 'CKB',
  organisationName: 'E2E Test Org',
  title: 'E2E Release Test Event',
  startsAtIso: new Date(now + 2 * 3600_000).toISOString(),
  endsAtIso: new Date(now + 4 * 3600_000).toISOString(),
  capacity: 10,
  mode: 'confirm_to_lock',
  depositCkb: '2',
  lockWindowHours: 36,
  graceMinutes: 30,
});
assert(evA.status === 201, `Create event A failed: ${JSON.stringify(evA)}`);
const slugA = evA.data.event.slug;

const rsvpA = await req(`/api/events/${slugA}/rsvp`, 'POST', {
  name: 'Alice Testnet',
  email: 'alice@example.com',
});
assert(rsvpA.status === 201, `RSVP A failed: ${JSON.stringify(rsvpA)}`);
const cmtA = rsvpA.data.commitment.id;
assert(rsvpA.data.commitment.state === 'INVITED_TO_LOCK', `Expected INVITED_TO_LOCK, got ${rsvpA.data.commitment.state}`);

const tPayA = performance.now();
const payA = await req(`/api/commitments/${cmtA}/sandbox-pay`, 'POST', {});
const payAMs = Math.round(performance.now() - tPayA);
assert(payA.status === 200 && payA.data.status === 'Received', `Sandbox pay A failed: ${JSON.stringify(payA)}`);

// Verify pre-grace forfeit is blocked by @hasp/engine guard
const earlyForfeit = await req(`/api/commitments/${cmtA}/forfeit`, 'POST', {});
assert(earlyForfeit.status === 400, `Expected early forfeit guard rejection, got ${earlyForfeit.status}`);

const venueQr = await req(`/api/events/${slugA}/venue-qr`);
assert(venueQr.status === 200 && venueQr.data.token, 'Venue QR failed');

const checkinA = await req(`/api/commitments/${cmtA}/checkin`, 'POST', {
  method: 'venue_qr',
  venueToken: venueQr.data.token,
});
assert(checkinA.status === 200 && checkinA.data.invoiceStatus === 'Cancelled', `Checkin A failed: ${JSON.stringify(checkinA)}`);
assert(checkinA.data.releaseLatencyMs < 3000, `Release latency exceeded 3s: ${checkinA.data.releaseLatencyMs}`);

const finalA = await req(`/api/commitments/${cmtA}`);
assert(finalA.data.commitment.state === 'RELEASED', `Expected RELEASED, got ${finalA.data.commitment.state}`);
console.log(`Scenario A (lock -> release) PASSED in ${Date.now() - tStart}ms (lock=${payAMs}ms, release=${checkinA.data.releaseLatencyMs}ms)`);

// 2. Scenario B: lock -> event & grace end -> no-show forfeit (settle_invoice)
const evBStart = Date.now();
const evB = await req('/api/events', 'POST', {
  demo: true,
  asset: process.env.HASP_SCENARIO_ASSET ?? 'CKB',
  organisationName: 'E2E Test Org',
  title: 'E2E Forfeit Test Event',
  startsAtIso: new Date(evBStart - 60_000).toISOString(),
  endsAtIso: new Date(evBStart + 3500).toISOString(),
  capacity: 10,
  mode: 'lock_at_rsvp',
  depositCkb: '2',
  graceMinutes: 0,
});
assert(evB.status === 201, `Create event B failed: ${JSON.stringify(evB)}`);
const slugB = evB.data.event.slug;

const rsvpB = await req(`/api/events/${slugB}/rsvp`, 'POST', {
  name: 'Bob NoShow',
  email: 'bob@example.com',
});
const cmtB = rsvpB.data.commitment.id;

const payB = await req(`/api/commitments/${cmtB}/sandbox-pay`, 'POST', {});
assert(payB.status === 200 && payB.data.status === 'Received', `Sandbox pay B failed: ${JSON.stringify(payB)}`);

// Wait until event end + grace (0m) has elapsed so MARK_NO_SHOW / BEGIN_SETTLE guards pass naturally
const waitMs = Math.max(0, evBStart + 4000 - Date.now());
if (waitMs > 0) await new Promise((r) => setTimeout(r, waitMs));

const tForfeit = performance.now();
const forfeitB = await req(`/api/commitments/${cmtB}/forfeit`, 'POST', {
  reason: 'Did not check in before grace end',
});
const forfeitMs = Math.round(performance.now() - tForfeit);
assert(forfeitB.status === 200 && forfeitB.data.invoiceStatus === 'Paid', `Forfeit B failed: ${JSON.stringify(forfeitB)}`);

const finalB = await req(`/api/commitments/${cmtB}`);
assert(finalB.data.commitment.state === 'FORFEITED', `Expected FORFEITED, got ${finalB.data.commitment.state}`);
console.log(`Scenario B (lock -> forfeit) PASSED (settle=${forfeitMs}ms)`);

const summary = {
  ranAt: new Date().toISOString(),
  scenarioA: {
    commitmentId: cmtA,
    finalState: finalA.data.commitment.state,
    lockMs: payAMs,
    releaseMs: checkinA.data.releaseLatencyMs,
    auditTransitions: finalA.data.auditLog.map((a) => `${a.from_state}->${a.to_state}`),
  },
  scenarioB: {
    commitmentId: cmtB,
    finalState: finalB.data.commitment.state,
    settleMs: forfeitMs,
    auditTransitions: finalB.data.auditLog.map((a) => `${a.from_state}->${a.to_state}`),
  },
};

const outDir = resolve(process.cwd(), 'evidence/raw');
await mkdir(outDir, { recursive: true });
await writeFile(resolve(outDir, process.env.HASP_SCENARIO_FILE ?? 'e2e-walking-skeleton.json'), JSON.stringify(summary, null, 2));
console.log('Saved E2E evidence summary:', summary);
