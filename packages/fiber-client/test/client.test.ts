import { describe, expect, it } from 'vitest';
import {
  FiberClient,
  FiberRpcError,
  MemoryEvidenceSink,
  ckbToShannons,
  fromHex,
  sanitizeForEvidence,
  shannonsToCkb,
  toHex,
} from '../src/index.js';

describe('hex and CKB unit helpers', () => {
  it('converts numbers and bigints to 0x hex quantities', () => {
    expect(toHex(0)).toBe('0x0');
    expect(toHex(100_000_000n)).toBe('0x5f5e100');
    expect(fromHex('0x5f5e100')).toBe(100_000_000n);
  });

  it('converts between CKB and Shannons without floating point drift', () => {
    expect(ckbToShannons(10)).toBe(1_000_000_000n);
    expect(ckbToShannons('1.25')).toBe(125_000_000n);
    expect(shannonsToCkb(125_000_000n)).toBe('1.25');
    expect(shannonsToCkb(1_000_000_000n)).toBe('10');
  });
});

describe('sanitizeForEvidence', () => {
  it('redacts preimages, secrets, tokens, and private keys recursively', () => {
    const input = {
      payment_hash: '0xabc',
      payment_preimage: '0xdeadbeef',
      nested: [{ secret_key: '0x1234', authToken: 'xyz', ok: true }],
    };

    const sanitized = sanitizeForEvidence(input) as Record<string, unknown>;
    expect(sanitized.payment_hash).toBe('0xabc');
    expect(sanitized.payment_preimage).toBe('[REDACTED]');
    expect(JSON.stringify(sanitized)).not.toContain('0xdeadbeef');
    expect(JSON.stringify(sanitized)).not.toContain('0x1234');
    expect(JSON.stringify(sanitized)).not.toContain('xyz');
  });
});

describe('FiberClient', () => {
  it('caches nodeVersion, logs timed evidence, and never leaks preimages', async () => {
    const sink = new MemoryEvidenceSink();
    const fakeFetch: typeof fetch = async (_url, init) => {
      const body = JSON.parse(String(init?.body)) as { id: number; method: string };
      if (body.method === 'node_info') {
        return new Response(
          JSON.stringify({
            jsonrpc: '2.0',
            id: body.id,
            result: { version: 'v0.11.0-rc2', pubkey: '02abcd' },
          }),
          { status: 200 },
        );
      }
      if (body.method === 'settle_invoice') {
        return new Response(JSON.stringify({ jsonrpc: '2.0', id: body.id, result: null }), {
          status: 200,
        });
      }
      return new Response(
        JSON.stringify({
          jsonrpc: '2.0',
          id: body.id,
          error: { code: -32601, message: 'Method not found' },
        }),
        { status: 200 },
      );
    };

    const client = new FiberClient({
      rpcUrl: 'http://127.0.0.1:8227',
      nodeLabel: 'hub',
      evidenceSink: sink,
      fetchImpl: fakeFetch,
    });

    const info = await client.nodeInfo();
    expect(info.version).toBe('v0.11.0-rc2');

    await client.settleInvoice({
      payment_hash: '0x1111',
      payment_preimage: '0xsupersecretpreimage',
    });

    await expect(client.call('unknown_method')).rejects.toThrow(FiberRpcError);

    expect(sink.entries).toHaveLength(3);
    expect(sink.entries[1]?.nodeVersion).toBe('v0.11.0-rc2');
    expect(sink.entries[1]?.durationMs).toBeGreaterThanOrEqual(0);
    expect(JSON.stringify(sink.entries[1])).not.toContain('0xsupersecretpreimage');
    expect(sink.entries[2]?.ok).toBe(false);
    expect(JSON.stringify(sink.entries[2])).not.toContain('Method not found');
    expect(sink.entries[2]?.error?.code).toBe(-32601);
  });
});

it('redacts common key spellings inside nested RPC results while preserving public evidence', () => {
  const fields = ['privateKey','private-key','paymentPreImage','pre_image','apiKey','passphrase','seed','mnemonic','cookie'];
  const input = {payment_hash:'public', nested:[Object.fromEntries(fields.map(key=>[key,'sensitive']))]};
  const result = JSON.stringify(sanitizeForEvidence(input));
  expect(result).not.toContain('sensitive');
  expect(result).toContain('public');
  expect(input.nested[0]?.privateKey).toBe('sensitive');
});
