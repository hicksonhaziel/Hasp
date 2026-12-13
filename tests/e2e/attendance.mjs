import { strict as assert } from 'node:assert';
import { randomUUID } from 'node:crypto';
import { assignExperimentArm } from '../../packages/engine/dist/index.js';

const api = process.env.API_BASE ?? 'http://127.0.0.1:4000';
const headers = {};
async function call(path, body) {
  const response = await fetch(api + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { ...headers, 'content-type': 'application/json' } : headers,
    body: body && JSON.stringify(body),
  });
  const data = await response.json();
  assert(response.ok, path + ' failed with ' + response.status);
  return data;
}
headers['x-hasp-session'] = (await call('auth/sandbox-login', {})).sessionToken;
const workshop = async experimentEnabled => (await call('events', {
  demo: true, title: 'Attendance rehearsal', organisationName: 'Local rehearsal',
  startsAtIso: new Date(Date.now() + 4 * 3600000).toISOString(),
  endsAtIso: new Date(Date.now() + 5 * 3600000).toISOString(),
  capacity: 4, mode: 'lock_at_rsvp', asset: 'HUSD', depositCkb: '2',
  experimentEnabled, waiverMinShows: 1,
})).event;
const event = await workshop(true);
const base = 'events/' + event.slug;
const guest = async arm => {
  let email;
  do { email = randomUUID() + '@example.invalid'; }
  while (assignExperimentArm({seedKey: event.id + ':' + email}) !== arm);
  const { commitment } = await call(base + '/rsvp', { name: 'Rehearsal guest', email });
  const path = 'commitments/' + commitment.id;
  assert.equal((await call(path)).commitment.experiment_arm, arm);
  return { email, path };
};
const cancelled = await guest('deposit');
await guest('deposit');
const attendee = await guest('reminder_only');
await guest('reminder_only');
assert.equal((await call(cancelled.path + '/sandbox-pay', {})).status,'Received');
assert.equal((await call(cancelled.path + '/cancel-early', {})).invoiceStatus,'Cancelled');
const checkIn = async (host, path) => {
  const { token } = await call('events/' + host.slug + '/venue-qr');
  return call(path + '/checkin', { method: 'venue_qr', venueToken: token });
};
assert.equal((await checkIn(event, attendee.path)).invoiceStatus, 'NoDeposit');
const { deposit, reminderOnly } = (await call(base + '/analytics')).experimentComparison;
assert.equal(deposit.total, 2);
assert.equal(deposit.earlyCancellationCount, 1);
assert.equal(deposit.showedCount, 0);
assert.equal(reminderOnly.total, 2);
assert.equal(reminderOnly.showedCount, 1);
assert.equal(reminderOnly.lockedCount, 0);
console.log('Assigned-group totals, cancellation, abandonment and reminder-only check-in passed.');
const other = await workshop(false);
const returning = { name: 'Returning guest', email: attendee.email };
const otherTicket = await call('events/' + other.slug + '/rsvp', returning);
assert.equal((await call('commitments/' + otherTicket.commitment.id)).commitment.deposit_waived, false);
const repeat = await call(base + '/clone', { shiftDays: 1 });
const { commitment } = await call('events/' + repeat.slug + '/rsvp', returning);
const path = 'commitments/' + commitment.id;
assert.equal((await call(path)).commitment.deposit_waived, true);
assert.equal((await checkIn(repeat, path)).invoiceStatus, 'NoDeposit');
console.log('Same-organisation waiver and separation from another organiser passed.');
