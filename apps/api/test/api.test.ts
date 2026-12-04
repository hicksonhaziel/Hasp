import { describe, expect, it } from 'vitest';
import { CommitmentService } from '../src/commitment-service.js';
import { loadConfig } from '../src/config.js';

describe('@hasp/api rotating venue QR HMAC', () => {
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
    // Previous bucket grace (within 1 window) still allowed
    expect(service.verifyVenueQrToken('evt-1', token, t0 + 30_000)).toBe(true);
    // 2 windows later -> rejected
    expect(service.verifyVenueQrToken('evt-1', token, t0 + 90_000)).toBe(false);
    // Wrong event -> rejected
    expect(service.verifyVenueQrToken('evt-2', token, t0)).toBe(false);
  });
});
