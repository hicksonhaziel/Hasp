import { randomUUID } from 'node:crypto';
import { strict as assert } from 'node:assert';
import { writeFile } from 'node:fs/promises';

const api = process.env.API_BASE ?? 'http://127.0.0.1:4000';
const headers = {};
async function request(path, body, access = headers) {
  const response = await fetch(api + '/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { ...access, 'content-type': 'application/json' } : access,
    body: body ? JSON.stringify(body) : undefined,
  });
  const result = await response.json();
  assert(response.ok, path + ' failed: ' + response.status + ' ' + String(result.error));
  return result;
}

const login = await request('auth/sandbox-login', {});
headers['x-hasp-session'] = login.sessionToken;
const { event } = await request('events', {
  demo: true, title: 'Fiber workshop · Last seat', organisationName: 'Hasp testnet rehearsal',
  startsAtIso: new Date(Date.now() + 4 * 3600000).toISOString(),
  endsAtIso: new Date(Date.now() + 5 * 3600000).toISOString(),
  capacity: 1, mode: 'lock_at_rsvp', asset: 'HUSD', depositCkb: '2',
});
const base = 'events/' + event.slug;
const rsvp = async name => (await request(base + '/rsvp', { name, email: name + '@example.com' })).commitment;
const reservation = { name: 'Amara', email: 'amara@example.com', requestId: randomUUID() };
const [reservationA, reservationB] = await Promise.all([
  request(base + '/rsvp', reservation), request(base + '/rsvp', reservation),
]);
const first = reservationA.commitment;
assert.equal(first.id, reservationB.commitment.id);
const second = await rsvp('David');
assert.equal(second.state, 'WAITLISTED');
const firstPath = 'commitments/' + first.id;
const secondPath = 'commitments/' + second.id;
assert.equal((await request(firstPath + '/sandbox-pay', {})).status, 'Received');
assert.equal((await request(firstPath + '/cancel-early', {})).invoiceStatus, 'Cancelled');
assert.equal((await request(secondPath)).commitment.state, 'INVITED_TO_LOCK');
const before = (await request(base + '/analytics')).analytics;
assert.equal(before.checkedInReleasedCount, 0);
assert.equal(before.promoted, 1);
assert.equal(before.confirmedReplacements, 0);
assert.equal((await request(firstPath + '/cancel-early', {})).invoiceStatus, 'Cancelled');
assert.equal(before.earlyCancellations, 1);
assert.equal((await request(secondPath + '/sandbox-pay', {})).status, 'Received');
const confirmed = (await request(base + '/analytics')).analytics;
assert.equal(confirmed.confirmedReplacements, 1);
assert.equal(confirmed.recoveredAttendees, 0);
if (process.env.HASP_CHECKIN === 'staff') {
  const { staffToken } = await request(base + '/staff-links', { label: 'Workshop door' });
  const staff = { 'x-hasp-staff-token': staffToken };
  const door = await request('staff/resolve', undefined, staff);
  assert.equal(door.eventSlug, event.slug);
  const { personalCheckinToken } = await request(secondPath);
  const batch = await request(base + '/checkin-batch', {
    items: [{ personalToken: personalCheckinToken }],
  }, staff);
  assert.equal(batch.results.length, 1);
  assert.equal(batch.results[0].ok, true);
  assert.equal(batch.results[0].invoiceStatus, 'Cancelled');
} else {
  const venue = await request(base + '/venue-qr');
  const checkin = await request(secondPath + '/checkin', { method: 'venue_qr', venueToken: venue.token });
  assert.equal(checkin.invoiceStatus, 'Cancelled');
}
const after = (await request(base + '/analytics')).analytics;
assert.equal(after.confirmedReplacements, 1);
assert.equal(after.recoveredAttendees, 1);
assert.equal(after.checkedInReleasedCount, 1);
assert.equal(after.currentlyLocked, 0);
assert.equal(after.promoted, 1);
assert.equal(after.waitlisted, 0);
assert.equal(after.releasedShannons, '400000000');
const result = { ranAt: new Date().toISOString(), asset: 'HUSD', mode: 'testnet rehearsal', before, confirmed, after };
await writeFile('evidence/raw/seat-recovery-'+Date.now()+'.json', JSON.stringify(result, null, 2) + '\n');
console.log('Seat recovery passed', event.slug, second.id);
