import { expect, it } from 'vitest';
import { permits } from '../src/organisation-access.js';

it.each([
  ['owner', true, true, true],
  ['admin', true, true, false],
  ['checkin_staff', true, false, false],
  [undefined, false, false, false],
  ['unknown', false, false, false],
])('uses the organisation membership for %s', (role, door, manage, assignRoles) => {
  expect(permits(role, 'door')).toBe(door);
  expect(permits(role, 'manage')).toBe(manage);
  expect(permits(role, 'assignRoles')).toBe(assignRoles);
});
