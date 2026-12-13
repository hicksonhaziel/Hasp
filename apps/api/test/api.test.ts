import { describe, expect, it } from 'vitest';
import { SlidingWindowRateLimiter } from '../src/auth.js';
import { CommitmentService } from '../src/commitment-service.js';
import { loadConfig } from '../src/config.js';
import { generateIcsEvent } from '../src/mailer.js';
import { buildServer } from '../src/server.js';

describe('@hasp/api', () => {
  it('generates and verifies 30s rotating venue QR and personal ticket tokens', () => {
    const config = { ...loadConfig(), devRoutes: true, enableSandboxAuth: false };
    const service = new CommitmentService(
      null as never,
      null as never,
      null as never,
      config,
    );

    const t0 = 1_765_000_000_000;
    const { token } = service.generateVenueQrToken('evt-1', t0);
    expect(service.verifyVenueQrToken('evt-1', token, t0 + 10_000)).toBe(true);
    expect(service.verifyVenueQrToken('evt-1', token, t0 + 30_000)).toBe(true);
    expect(service.verifyVenueQrToken('evt-1', token, t0 + 90_000)).toBe(false);
    expect(service.verifyVenueQrToken('evt-2', token, t0)).toBe(false);

    const personal = service.generatePersonalQrToken('cmt-1', 'evt-1', 'nonce-abc');
    expect(personal.startsWith('hasp1.cmt-1.')).toBe(true);
    expect(service.verifyPersonalQrToken(personal, 'cmt-1', 'evt-1', 'nonce-abc')).toBe(true);
    expect(service.verifyPersonalQrToken(personal, 'cmt-2', 'evt-1', 'nonce-abc')).toBe(false);
    expect(service.verifyPersonalQrToken(personal, 'cmt-1', 'evt-1', 'wrong-nonce')).toBe(false);
  });

  it('enforces sliding-window rate limits accurately (`P2-17`)', () => {
    const limiter = new SlidingWindowRateLimiter();
    const t0 = 100_000;
    expect(limiter.check('rsvp:1.2.3.4', 2, 60_000, t0).allowed).toBe(true);
    expect(limiter.check('rsvp:1.2.3.4', 2, 60_000, t0 + 1000).allowed).toBe(true);
    const blocked = limiter.check('rsvp:1.2.3.4', 2, 60_000, t0 + 2000);
    expect(blocked.allowed).toBe(false);
    expect(blocked.retryAfterSeconds).toBe(58);
    expect(limiter.check('rsvp:1.2.3.4', 2, 60_000, t0 + 61_000).allowed).toBe(true);
  });

  it('generates RFC-5545 compliant ICS calendar invites (`COM-03`)', () => {
    const ics = generateIcsEvent({
      uid: 'evt-123',
      title: 'Hasp, Meetup; Demo',
      description: 'Line 1\nLine 2',
      location: 'Main Hall, Hall B',
      startsAt: new Date('2026-12-10T18:00:00.000Z'),
      endsAt: new Date('2026-12-10T20:00:00.000Z'),
      url: 'http://localhost:3000/events/demo',
    });
    expect(ics).toContain('BEGIN:VCALENDAR');
    expect(ics).toContain('SUMMARY:Hasp\\, Meetup\\; Demo');
    expect(ics).toContain('DTSTART:20261210T180000Z');
    expect(ics).toContain('END:VCALENDAR');
  });

  it('exposes Phase 2 OpenAPI routes and blocks checkin_staff tokens from financial actions', async () => {
    const config = { ...loadConfig(), devRoutes: true, enableSandboxAuth: false };
    expect(config.enableRefundFallback).toBe(false);

    const { app } = await buildServer({
      pool: null as never,
      hubNode: null as never,
      organiserNode: null as never,
      attendeeSandboxNode: null as never,
      config,
    });
    await app.ready();

    const specRes = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(specRes.statusCode).toBe(200);
    const spec = specRes.json();
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.paths['/api/auth/magic-link']).toBeDefined();
    expect(spec.paths['/api/events/{slug}/cancel']).toBeDefined();
    expect(spec.paths['/api/organiser/payouts']).toBeDefined();
    expect(spec.paths['/api/admin/reconcile']).toBeDefined();
    expect(spec.paths['/api/sandbox/reset']).toBeDefined();
    expect(spec.paths['/api/status']).toBeDefined();
    expect(spec.paths['/api/events/{slug}/policy-payout']).toBeDefined();
    expect(spec.paths['/api/events/{slug}/online-code']).toBeDefined();
    expect(spec.paths['/api/commitments/{id}/attestation']).toBeDefined();
    expect(spec.paths['/api/attendees/dashboard']).toBeDefined();
    expect(spec.paths['/api/admin/liquidity']).toBeDefined();
    expect(spec.paths['/api/admin/flags']).toBeDefined();
    expect(spec.paths['/api/telegram/webhook']).toBeDefined();

    // Staff check-in role must strictly receive 403 on forfeit / cancel / payouts / flags
    const staffForfeit = await app.inject({
      method: 'POST',
      url: '/api/commitments/00000000-0000-0000-0000-000000000001/forfeit',
      headers: { 'x-hasp-staff-token': 'staff-only-token' },
      payload: {},
    });
    expect(staffForfeit.statusCode).toBe(403);

    const staffPayout = await app.inject({
      method: 'POST',
      url: '/api/organiser/payouts',
      headers: { 'x-hasp-staff-token': 'staff-only-token' },
      payload: { sandboxPayout: true },
    });
    expect(staffPayout.statusCode).toBe(403);

    const staffPolicy = await app.inject({
      method: 'POST',
      url: '/api/events/demo/policy-payout',
      headers: { 'x-hasp-staff-token': 'staff-only-token' },
      payload: {},
    });
    expect(staffPolicy.statusCode).toBe(403);

    for (const url of ['/api/events/demo/attendees','/api/events/demo/analytics','/api/events/demo/venue-qr',
      '/api/organisations','/api/attendees/dashboard','/api/organiser/payouts','/api/commitments/test']) {
      expect((await app.inject({ url })).statusCode, url).toBe(401);
    }
    for (const url of ['/api/events/demo/checkin-batch','/api/events/demo/cancel','/api/commitments/test/checkin']) {
      expect((await app.inject({ method: 'POST', url, payload: {} })).statusCode, url).toBe(401);
    }
    expect((await app.inject({ url: '/api/admin/overview' })).statusCode).toBe(403);
    expect((await app.inject({ method: 'POST', url: '/api/auth/magic-link', payload: {} })).statusCode).toBe(404);
    await app.close();
  });
});
