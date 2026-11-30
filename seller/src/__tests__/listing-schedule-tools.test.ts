/** The scheduled queue tools map onto the /v1 schedule routes. */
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

const { listingScheduleTools } = await import('../tools/listing-schedule.js');
const tool = (name: string) => listingScheduleTools.find((t) => t.name === name)!;

const ID = '11111111-1111-4111-8111-111111111111';

describe('listing schedule tools', () => {
  it('lists the queue with only the filters given', async () => {
    calls.length = 0;
    await tool('list_scheduled').handler({});
    await tool('list_scheduled').handler({ from: '2026-12-01T00:00:00Z', verb: 'relist' });
    expect(calls[0]).toEqual({ m: 'GET', path: '/v1/listings/scheduled', arg: undefined });
    expect(calls[1]).toEqual({ m: 'GET', path: '/v1/listings/scheduled', arg: { from: '2026-12-01T00:00:00Z', verb: 'relist' } });
  });

  it('books and clears, keeping the idempotency key out of the body', async () => {
    calls.length = 0;
    await tool('schedule_listings').handler({ ids: [ID], mode: 'at', at: '2026-12-01T09:00:00Z', idempotencyKey: 'k' });
    await tool('unschedule_listing').handler({ listingId: ID, verb: 'delist' });
    expect(calls[0]).toEqual({
      m: 'POST',
      path: '/v1/listings/schedule',
      arg: { ids: [ID], mode: 'at', at: '2026-12-01T09:00:00Z' },
      key: 'k',
    });
    expect(calls[1]).toEqual({ m: 'POST', path: `/v1/listings/${ID}/unschedule`, arg: { verb: 'delist' }, key: undefined });
  });
});
