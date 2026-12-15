import {it,expect} from 'vitest';
import {deliveryAllowed} from '../src/mailer.js';

it('keeps all test-sender notifications inside the configured inbox',()=>{
  const from='Hasp <onboarding@resend.dev>';
  expect(deliveryAllowed(from,'guest@example.org','')).toBe(false);
  expect(deliveryAllowed(from,'guest@example.org','owner@example.org')).toBe(false);
  expect(deliveryAllowed(from,'Owner@example.org','owner@example.org')).toBe(true);
  expect(deliveryAllowed('Hasp <hello@example.org>','guest@example.org','')).toBe(true);
  expect(deliveryAllowed('Hasp <hello@example.org>','user@wallet.invalid')).toBe(false);
});
