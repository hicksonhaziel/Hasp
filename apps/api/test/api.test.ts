import { describe, expect, it } from 'vitest';
import { CommitmentService } from '../src/commitment-service.js';
import { loadConfig } from '../src/config.js';
import { buildServer } from '../src/server.js';

describe('@hasp/api', () => {
  it('generates and verifies 30s rotating venue QR tokens and rejects expired or forged tokens', () => {
    const config = loadConfig();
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
  });

  it('exposes OpenAPI 3.0.3 schema at GET /openapi.json and keeps ENG-07 disabled by default', async () => {
    const config = loadConfig();
    expect(config.enableRefundFallback).toBe(false);

    const { app } = await buildServer({
      pool: null as never,
      hubNode: null as never,
      organiserNode: null as never,
      attendeeSandboxNode: null as never,
      config,
    });
    await app.ready();
    const res = await app.inject({ method: 'GET', url: '/openapi.json' });
    expect(res.statusCode).toBe(200);
    const spec = res.json();
    expect(spec.openapi).toBe('3.0.3');
    expect(spec.paths['/api/events']).toBeDefined();
    expect(spec.paths['/api/commitments/{id}/checkin']).toBeDefined();
    await app.close();
  });
});
