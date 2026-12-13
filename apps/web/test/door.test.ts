import { expect, it } from 'vitest';
import { remainingScans } from '../src/lib/door';

it('keeps unsuccessful, unacknowledged and newly queued door scans',()=>{
  const [a,b,c,d] = [{},{},{},{}];
  const remaining = remainingScans([a,b,c,d],[a,b,c],[{ok:true},{ok:false}]);
  expect(remaining).toHaveLength(3);
  expect(remaining[0]).toBe(b);
  expect(remaining[1]).toBe(c);
  expect(remaining[2]).toBe(d);
});
