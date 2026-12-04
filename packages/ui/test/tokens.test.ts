import { describe, expect, it } from 'vitest';
import { getStatusMeta, getThemeStyleVars, tokens } from '../src/index.js';

describe('@hasp/ui tokens and status helpers', () => {
  it('defines distinct light and dark semantic colors for lock, release, and forfeit', () => {
    expect(tokens.color.light.locked).not.toBe(tokens.color.light.released);
    expect(tokens.color.dark.locked).not.toBe(tokens.color.dark.released);
    expect(tokens.color.light.forfeited).toBeTruthy();
  });

  it('maps commitment states to plain-language labels and light/dark CSS vars', () => {
    expect(getStatusMeta('LOCKED').label).toBe('Locked');
    expect(getStatusMeta('RELEASED').headline).toBe('Deposit returned');
    expect(getThemeStyleVars('dark')['--hasp-bg']).toBe('#09090B');
    expect(getThemeStyleVars('light')['--hasp-bg']).toBe('#FAFAF9');
  });
});
