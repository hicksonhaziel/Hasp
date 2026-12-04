import { describe, expect, it } from 'vitest';
import { formatShannonsAsCkb } from '../src/lib/api.js';

describe('@hasp/web formatting helpers', () => {
  it('formats Shannons into clean CKB amounts', () => {
    expect(formatShannonsAsCkb('200000000')).toBe('2 CKB');
    expect(formatShannonsAsCkb('250000000')).toBe('2.5 CKB');
  });
});
