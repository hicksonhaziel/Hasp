import { expect, it } from 'vitest';
import { compareAttendance } from '../src/attendance.js';

const guest = { arm: 'deposit', attended: false, locked: false, missed: false, cancelled: false } as const;
it('retains abandonment and cancellation in both denominators and counts actual check-ins only', () => {
  const result = compareAttendance([
    guest, { ...guest, locked: true, cancelled: true }, { ...guest, locked: true, attended: true },
    { ...guest, arm: 'reminder_only', attended: true }, { ...guest, arm: 'reminder_only' },
  ]);
  expect(result.deposit).toMatchObject({ total: 3, showedCount: 1, lockedCount: 2, earlyCancellationCount: 1, showUpRatePct: 33 });
  expect(result.reminderOnly).toMatchObject({ total: 2, lockedCount: 0, showUpRatePct: 50 });
  expect(result.upliftPctPoints).toBe(-17);
});
it('withholds comparisons without both arms', () => {
  expect(compareAttendance([guest]).upliftPctPoints).toBeNull();
  expect(compareAttendance([]).deposit.showUpRatePct).toBeNull();
});
