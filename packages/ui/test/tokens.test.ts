import { describe, expect, it } from 'vitest';
import { tokens } from '../src/index.js';

describe('@hasp/ui tokens', () => {
  it('defines distinct light and dark semantic colors for lock, release, and forfeit', () => {
    expect(tokens.color.light.locked).not.toBe(tokens.color.light.released);
    expect(tokens.color.dark.locked).not.toBe(tokens.color.dark.released);
    expect(tokens.color.light.forfeited).toBeTruthy();
  });
});
