import { expect, it } from 'vitest';
import { remainingScans, staffCode } from '../src/lib/door';

it('keeps unsuccessful, unacknowledged and newly queued door scans',()=>{
  const [a,b,c,d] = [{},{},{},{}];
  const remaining = remainingScans([a,b,c,d],[a,b,c],[{ok:true},{ok:false}]);
  expect(remaining).toHaveLength(3);
  expect(remaining[0]).toBe(b);
  expect(remaining[1]).toBe(c);
  expect(remaining[2]).toBe(d);
});

it('accepts a staff code or its full link and distinguishes guest tickets',()=>{
  const code='a'.repeat(40);
  expect(staffCode(' '+code+' ')).toBe(code);
  expect(staffCode('https://example.invalid/organiser/staff?token='+code)).toBe(code);
  expect(staffCode('https://example.invalid/other?token='+code)).toBe('');
  expect(staffCode('hasp1.ticket')).toBe('');
});
