/**
 * Funding pay + loyalty airdrop tools: each routes to its literal /v1 path (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'POST', path, body });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { fundingPayTools } = await import('../tools/funding-pay.js');
const { loyaltyAirdropTools } = await import('../tools/loyalty-airdrops.js');
const all = [...fundingPayTools, ...loyaltyAirdropTools];
const run = (name: string, args: Record<string, unknown> = {}) => all.find((t) => t.name === name)!.handler(args);
const ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  calls.length = 0;
});

describe('funding pay tools', () => {
  it('route to their /v1 paths', async () => {
    await run('get_funding_spendable');
    await run('list_funding_receipts', { limit: 5 });
    await run('pay_shipping_labels_with_funding', { amountCents: 2_500, idempotencyKey: 'k-12345678' });
    await run('pay_crossly_invoice_with_funding', { invoiceId: 'in_1' });
    await run('pay_vault_fees_with_funding', { vaultItemId: ID, speed: 'standard' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/funding/spendable',
      'GET /v1/funding/receipts',
      'POST /v1/funding/pay/shipping-labels',
      'POST /v1/funding/pay/crossly-fees',
      'POST /v1/funding/pay/vault-fees',
    ]);
  });
});

describe('loyalty airdrop tools', () => {
  it('route to their /v1 paths', async () => {
    await run('list_loyalty_airdrops', { status: 'queued' });
    await run('prepare_loyalty_airdrop', { id: ID });
    await run('submit_loyalty_airdrop', { id: ID, txHash: '0xabc' });
    await run('check_loyalty_airdrop', { id: ID });
    await run('cancel_loyalty_airdrop', { id: ID });
    await run('submit_loyalty_airdrop', { id: ID, signatures: ['sig1'] });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/loyalty/airdrops',
      `POST /v1/loyalty/airdrops/${ID}/prepare`,
      `POST /v1/loyalty/airdrops/${ID}/submit`,
      `POST /v1/loyalty/airdrops/${ID}/check`,
      `POST /v1/loyalty/airdrops/${ID}/cancel`,
      `POST /v1/loyalty/airdrops/${ID}/submit`,
    ]);
    expect(calls[2].body).toEqual({ txHash: '0xabc' });
    expect(calls[5].body).toEqual({ signatures: ['sig1'] });
  });
});
