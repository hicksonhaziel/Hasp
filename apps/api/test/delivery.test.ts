import {it,expect} from 'vitest';
import {codeEmail,deliveryAllowed} from '../src/mailer.js';

it('keeps all test-sender notifications inside the configured inbox',()=>{
  const from='Hasp <onboarding@resend.dev>';
  expect(deliveryAllowed(from,'guest@example.org','')).toBe(false);
  expect(deliveryAllowed(from,'guest@example.org','owner@example.org')).toBe(false);
  expect(deliveryAllowed(from,'Owner@example.org','owner@example.org')).toBe(true);
  expect(deliveryAllowed('Hasp <hello@example.org>','guest@example.org','')).toBe(true);
  expect(deliveryAllowed('Hasp <hello@example.org>','user@wallet.invalid')).toBe(false);
});

it('renders only a six-digit code in branded email',()=>{
  expect(codeEmail('012345')).toContain('012345');
  expect(codeEmail('012345')).toContain('10 minutes');
  expect(()=>codeEmail('<img>')).toThrow();
});
