import { mkdir, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { rehearse } from './rehearsal.mjs';

await rehearse(async ({config,pool,service}) => {
const API_BASE = process.env.API_BASE;

async function req(path, method = 'GET', body, headers = {}) {
  const res = await fetch(`${API_BASE}${path}`, {
    method,
    headers: { 'Content-Type': 'application/json',
      ...(/^\/api\/(admin\/|notifications\/preview|sandbox\/reset)/.test(path)
          ? {'x-hasp-admin-key':config.adminKey} : {}), ...headers },
    body: body !== undefined ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

function assert(cond, msg) {
  if (!cond) throw new Error(`Assertion failed: ${msg}`);
}

const report = { ranAt: new Date().toISOString(), steps: {} };

// 1. Auth: magic link -> verify -> session + staff-role RBAC enforcement
const magic = await req('/api/auth/magic-link', 'POST', { email: 'e2e-org@example.com' });
assert(magic.status === 200 && magic.data.previewToken, `Magic link failed: ${magic.status}`);
const verified = await req('/api/auth/verify', 'POST', { token: magic.data.previewToken });
assert(verified.status === 200 && verified.data.sessionToken, 'Magic link verify failed');
const sessionHeaders = { 'x-hasp-session': verified.data.sessionToken };
const sessCheck = await req('/api/auth/session', 'GET', undefined, sessionHeaders);
assert(sessCheck.data.authenticated === true, 'Session check failed');
report.steps.auth = 'PASS';

// 2. Reject invalid S3 bounds (`lock_at_rsvp` > 7d) + create valid event (`capacity=2`)
const now = Date.now();
const badEv = await req(
  '/api/events',
  'POST',
  {
    demo:true, asset:'HUSD', organisationName: 'P2 E2E Org',
    title: 'Invalid 10d Lock Event',
    startsAtIso: new Date(now + 10 * 24 * 3600_000).toISOString(),
    endsAtIso: new Date(now + 10 * 24 * 3600_000 + 2 * 3600_000).toISOString(),
    mode: 'lock_at_rsvp',
    depositCkb: '2',
  },
  sessionHeaders,
);
assert(badEv.status === 400, `Expected S3 7-day cap rejection, got ${badEv.status}`);

const evRes = await req(
  '/api/events',
  'POST',
  {
    demo:true, asset:'HUSD', organisationName: 'P2 E2E Org',
    title: 'Phase 2 Full Test Meetup',
    startsAtIso: new Date(now + 2 * 3600_000).toISOString(),
    endsAtIso: new Date(now + 4 * 3600_000).toISOString(),
    capacity: 2,
    mode: 'confirm_to_lock',
    depositCkb: '2',
    lockWindowHours: 36,
    graceMinutes: 30,
  },
  sessionHeaders,
);
assert(evRes.status === 201, `Create event failed: ${evRes.status}`);
const slug = evRes.data.event.slug;

const icsRes = await req(`/api/events/${slug}/calendar.ics`);
assert(icsRes.status === 200 && String(icsRes.data).includes('BEGIN:VCALENDAR'), 'ICS check failed');

// Scoped staff link must be rejected from financial endpoints
const staffLink = await req(`/api/events/${slug}/staff-links`, 'POST', { label: 'Door Staff' }, sessionHeaders);
assert(staffLink.status === 200 && staffLink.data.staffToken, 'Staff link failed');
const staffForfeitBlock = await req(
  `/api/commitments/00000000-0000-0000-0000-000000000001/forfeit`,
  'POST',
  {},
  { 'x-hasp-staff-token': staffLink.data.staffToken },
);
assert(staffForfeitBlock.status === 403, `Expected 403 for staff forfeit, got ${staffForfeitBlock.status}`);
report.steps.validationAndRbac = 'PASS';

// 3. Waitlist & concurrent seat drop race condition (`P2-04`)
const alice = await req(`/api/events/${slug}/rsvp`, 'POST', { name: 'Alice', email: 'alice@example.com' });
const bob = await req(`/api/events/${slug}/rsvp`, 'POST', { name: 'Bob', email: 'bob@example.com' });
const charlie = await req(`/api/events/${slug}/rsvp`, 'POST', { name: 'Charlie', email: 'charlie@example.com' });
const diana = await req(`/api/events/${slug}/rsvp`, 'POST', { name: 'Diana', email: 'diana@example.com' });

assert(alice.data.registrationStatus === 'REGISTERED', 'Alice should be registered');
assert(bob.data.registrationStatus === 'REGISTERED', 'Bob should be registered');
assert(charlie.data.registrationStatus === 'WAITLISTED', 'Charlie should be waitlisted');
assert(diana.data.registrationStatus === 'WAITLISTED', 'Diana should be waitlisted');

await service.runSchedulerTick();
await service.runSchedulerTick();
const reminders = await pool.query(
  "SELECT DISTINCT registration_id,template,COUNT(*) AS copies FROM notifications WHERE template LIKE 'lock_reminder_%' GROUP BY registration_id,template",
);
assert(reminders.rowCount === 2 && reminders.rows.every(row => row.template === 'lock_reminder_3h' && Number(row.copies) === 1),
  'Two ticks should send one current reminder per confirmed seat');
report.steps.reminders = 'PASS';

// Concurrent drop by Alice & Bob triggers atomic FOR UPDATE SKIP LOCKED waitlist promotion
const [dropA, dropB] = await Promise.all([
  req(`/api/commitments/${alice.data.commitment.id}/drop-seat`, 'POST', {}),
  req(`/api/commitments/${bob.data.commitment.id}/drop-seat`, 'POST', {}),
]);
assert(dropA.status === 200 && dropB.status === 200, 'Concurrent drops failed');

const charlieState = await req(`/api/commitments/${charlie.data.commitment.id}`);
const dianaState = await req(`/api/commitments/${diana.data.commitment.id}`);
assert(charlieState.data.commitment.state === 'INVITED_TO_LOCK', 'Charlie must promote to INVITED_TO_LOCK');
assert(dianaState.data.commitment.state === 'INVITED_TO_LOCK', 'Diana must promote to INVITED_TO_LOCK');
report.steps.waitlistRace = 'PASS';

// 4. Personal QR check-in + single-use replay rejection + forgive override
const payC = await req(`/api/commitments/${charlie.data.commitment.id}/sandbox-pay`, 'POST', {});
assert(payC.status === 200 && payC.data.status === 'Received', 'Charlie sandbox lock failed');

const staffCheckinC = await req(
  `/api/commitments/${charlie.data.commitment.id}/checkin`,
  'POST',
  { method: 'staff_scan', personalToken: charlieState.data.personalCheckinToken },
  { 'x-hasp-staff-token': staffLink.data.staffToken },
);
assert(
  staffCheckinC.status === 200 && staffCheckinC.data.invoiceStatus === 'Cancelled',
  `Staff scan failed: ${staffCheckinC.status}`,
);

// Replay same personal QR -> strictly blocked
const replayC = await req(
  `/api/commitments/${charlie.data.commitment.id}/checkin`,
  'POST',
  { method: 'staff_scan', personalToken: charlieState.data.personalCheckinToken },
  { 'x-hasp-staff-token': staffLink.data.staffToken },
);
assert(replayC.status === 400, `Expected replay rejection, got ${replayC.status}`);

// Lock Diana then test Organiser Forgive (`DISPUTED -> RELEASING -> RELEASED`)
const payD = await req(`/api/commitments/${diana.data.commitment.id}/sandbox-pay`, 'POST', {});
assert(payD.status === 200 && payD.data.status === 'Received', 'Diana sandbox lock failed');
const forgiveD = await req(
  `/api/commitments/${diana.data.commitment.id}/forgive`,
  'POST',
  { reason: 'Verified present offline' },
  sessionHeaders,
);
assert(forgiveD.status === 200 && forgiveD.data.invoiceStatus === 'Cancelled', 'Forgive failed');
report.steps.checkinReplayAndForgive = 'PASS';

// 5. Batch Settle No-Show + Real 2-hop Organiser Payout (`P2-07`, `P2-09`)
const evBStart = Date.now();
const evB = await req(
  '/api/events',
  'POST',
  {
    demo:true, asset:'HUSD', organisationName: 'P2 E2E Org',
    title: 'Phase 2 Forfeit & Payout Event',
    startsAtIso: new Date(evBStart - 60_000).toISOString(),
    endsAtIso: new Date(evBStart + 15000).toISOString(),
    capacity: 5,
    mode: 'lock_at_rsvp',
    depositCkb: '2',
    graceMinutes: 0,
  },
  sessionHeaders,
);
assert(evB.status === 201, 'Create event B failed');
const rsvpNoShow = await req(`/api/events/${evB.data.event.slug}/rsvp`, 'POST', {
  name: 'NoShow Eve',
  email: 'eve@example.com',
});
const payE = await req(`/api/commitments/${rsvpNoShow.data.commitment.id}/sandbox-pay`, 'POST', {});
assert(payE.status === 200 && payE.data.status === 'Received', 'Eve lock failed');

const waitB = Math.max(0, evBStart + 15500 - Date.now());
if (waitB > 0) await new Promise((r) => setTimeout(r, waitB));

const batchSettle = await req(`/api/events/${evB.data.event.slug}/settle-noshows`, 'POST', {}, sessionHeaders);
assert(batchSettle.status === 200 && batchSettle.data.settledCount === 1, `Batch settle failed: ${batchSettle.status}`);

const orgId = evB.data.event.organisation_id;
const paySummary = await req(`/api/organiser/payouts?orgId=${orgId}`, 'GET', undefined, sessionHeaders);
assert(BigInt(paySummary.data.availableBalanceRaw) >= 200_000_000n, 'Available balance missing after forfeit');

const payOut = () => req('/api/organiser/payouts','POST',
  { organisationId: orgId, eventId: evB.data.event.id, sandboxPayout: true },sessionHeaders);
const attempts=await Promise.all([payOut(),payOut()]);
const settled=attempts.filter(r=>r.status===200 && r.data.status==='SETTLED');
assert(settled.length===1,'Expected exactly one confirmed payout: '+attempts.map(r=>r.status).join(','));
const payout=settled[0];
assert((await payOut()).status===400,'Already distributed funds must stay unavailable');
const ledger=await req(`/api/organiser/payouts?orgId=${orgId}`,'GET',undefined,sessionHeaders);
assert(ledger.data.availableBalanceRaw==='0'&&ledger.data.payouts.length===1,'Unexpected remaining balance or payout count');
report.steps.batchSettleAndPayout = { status: 'PASS', payoutHash: payout.data.fiberPaymentHash };

// 6. Cancel event releasing multiple active holds at once (`P2-08`)
const evC = await req(
  '/api/events',
  'POST',
  {
    demo:true, asset:'HUSD', organisationName: 'P2 E2E Org',
    title: 'Phase 2 Event Cancel Release',
    startsAtIso: new Date(Date.now() + 3 * 3600_000).toISOString(),
    endsAtIso: new Date(Date.now() + 5 * 3600_000).toISOString(),
    capacity: 5,
    mode: 'confirm_to_lock',
    depositCkb: '2',
  },
  sessionHeaders,
);
const heldIds = [];
for (let i = 0; i < 3; i++) {
  const r = await req(`/api/events/${evC.data.event.slug}/rsvp`, 'POST', {
    name: `Guest ${i}`,
    email: `guest${i}@example.com`,
  });
  const p = await req(`/api/commitments/${r.data.commitment.id}/sandbox-pay`, 'POST', {});
  assert(p.status === 200, `Lock guest ${i} failed`);
  heldIds.push(r.data.commitment.id);
}
const cancelEv = await req(`/api/events/${evC.data.event.slug}/cancel`, 'POST', { reason: 'Weather cancellation' }, sessionHeaders);
assert(cancelEv.status === 200 && cancelEv.data.releasedCount === 3, `Cancel event failed: ${cancelEv.status}`);
report.steps.eventCancelReleaseAll = { status: 'PASS', releasedCount: cancelEv.data.releasedCount };

// 7. Reconciliation + Kill Switch + Notifications + Sandbox Reset
const rec = await req('/api/admin/reconcile', 'POST', {}, sessionHeaders);
assert(rec.status === 200 && rec.data.driftCount === 0, `Expected 0 drift, got ${rec.status}`);

const ksOn = await req('/api/admin/kill-switch', 'POST', { enabled: true, reason: 'E2E drill' }, sessionHeaders);
assert(ksOn.status === 200 && ksOn.data.enabled === true, 'Kill switch enable failed');
const ksOff = await req('/api/admin/kill-switch', 'POST', { enabled: false, reason: '' }, sessionHeaders);
assert(ksOff.status === 200 && ksOff.data.enabled === false, 'Kill switch disable failed');

const outbox = await req('/api/notifications/preview');
assert(outbox.status === 200 && outbox.data.notifications.length > 0, 'Outbox notifications missing');

const reset = await req('/api/sandbox/reset', 'POST', {});
assert(reset.status === 200 && reset.data.reset === true, 'Sandbox reset failed');

report.steps.reconcileAndAdmin = 'PASS';

await mkdir(resolve(process.cwd(), 'evidence/raw'), { recursive: true });
await writeFile(resolve(process.cwd(), 'evidence/raw/e2e-phase2-'+Date.now()+'.json'), JSON.stringify(report, null, 2));
console.log('Phase 2 HUSD checks passed.');
});
