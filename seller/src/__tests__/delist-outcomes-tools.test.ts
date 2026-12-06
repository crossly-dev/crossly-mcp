/** The delist outcome tools map onto the /v1 delist outcomes routes. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { delistOutcomesTools } = await import('../tools/delist-outcomes.js');
const tool = (name: string) => delistOutcomesTools.find((t) => t.name === name)!;

describe('delist outcome tools', () => {
  it('lists with only the filters given', async () => {
    calls.length = 0;
    await tool('list_delist_outcomes').handler({});
    await tool('list_delist_outcomes').handler({ status: 'failed', limit: 5, page: 2 });
    expect(calls[0]).toEqual({ m: 'GET', path: '/v1/listings/delist-outcomes', arg: undefined });
    expect(calls[1]).toEqual({
      m: 'GET',
      path: '/v1/listings/delist-outcomes',
      arg: { status: 'failed', limit: '5', page: '2' },
    });
  });

  it('retries one sale on one marketplace with the idempotency key', async () => {
    calls.length = 0;
    await tool('retry_delist_outcome').handler({ saleId: 's 1', platform: 'depop', idempotencyKey: 'k' });
    await tool('retry_delist_outcome').handler({ saleId: 's1', platform: 'ebay', accountSlot: 2 });
    expect(calls[0]).toEqual({ m: 'POST', path: '/v1/listings/delist-outcomes/s%201/retry', arg: { platform: 'depop' }, key: 'k' });
    expect(calls[1]).toMatchObject({ arg: { platform: 'ebay', accountSlot: 2 } });
  });
});
