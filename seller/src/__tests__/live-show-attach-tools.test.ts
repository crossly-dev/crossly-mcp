/**
 * "Add to show" tools: list_upcoming_shows reads /v1/live/shows/upcoming (include=whatnot on request) and
 * attach_listings_to_show posts the body to /v1/listings/bulk-attach-show with the idempotency key split off.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, body });
    return {};
  }),
}));

const { liveShowTools } = await import('../tools/live-shows.js');
const tool = (name: string) => liveShowTools.find((t) => t.name === name)!;

describe('live show attach tools', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('lists upcoming shows, with Whatnot only when asked', async () => {
    await tool('list_upcoming_shows').handler({});
    await tool('list_upcoming_shows').handler({ includeWhatnot: true });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/live/shows/upcoming', query: {} },
      { verb: 'GET', path: '/v1/live/shows/upcoming', query: { include: 'whatnot' } },
    ]);
  });

  it('attaches with the body as given and the idempotency key split off', async () => {
    await tool('attach_listings_to_show').handler({
      listingIds: ['L1', 'L2'],
      source: 'whatnot',
      mode: 'flash_sale',
      flash: { percent: 20, perBuyerCap: 2 },
      idempotencyKey: 'k1',
    });
    expect(calls).toEqual([
      {
        verb: 'POST',
        path: '/v1/listings/bulk-attach-show',
        body: { listingIds: ['L1', 'L2'], source: 'whatnot', mode: 'flash_sale', flash: { percent: 20, perBuyerCap: 2 } },
        key: 'k1',
      },
    ]);
  });
});
