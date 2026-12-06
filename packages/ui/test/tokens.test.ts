import { describe, expect, it } from 'vitest';
import { getStatusMeta, getThemeStyleVars, tokens } from '../src/index.js';

describe('@hasp/ui tokens and status helpers', () => {
  it('defines brand palette, non-generic typography, and semantic colors', () => {
    expect(tokens.brand.stripes).toEqual(['#D4EAFF', '#C5E4FF', '#C9D5FF', '#D7B2FF', '#C997FA']);
    expect(tokens.color.light.locked).not.toBe(tokens.color.light.released);
    expect(tokens.color.dark.locked).not.toBe(tokens.color.dark.released);
    expect(tokens.typography.fontSans).toContain('Instrument Sans');
    expect(tokens.typography.fontDisplay).toContain('Alata');
    expect(tokens.typography.fontMono).toContain('Red Hat Mono');
    expect(tokens.typography.fontSans).not.toContain('Inter');
  });

  it('maps commitment states to plain-language labels and light/dark CSS vars', () => {
    expect(getStatusMeta('LOCKED').label).toBe('Locked');
    expect(getStatusMeta('RELEASED').headline).toBe('Deposit returned');
    expect(getThemeStyleVars('dark')['--hasp-bg']).toBe('#11131A');
    expect(getThemeStyleVars('light')['--hasp-bg']).toBe('#F6F9FF');
  });
});
