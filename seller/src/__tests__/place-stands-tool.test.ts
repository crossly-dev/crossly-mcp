/**
 * list_place_stands (p0-35): the stands a drop's world.boothSpotIndex picks from, per place. The store goes as
 * X-Storefront-Id (storeGet), never in the path.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; query: unknown; store: unknown }>);

vi.mock('../api.js', () => ({
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'store' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...query } = args ?? {};
    calls.push({ path, query, store: storefrontId });
    return {};
  }),
  storeSend: vi.fn(async () => ({})),
}));

const { showroomsTools } = await import('../tools/showrooms.js');
const tool = showroomsTools.find((t) => t.name === 'list_place_stands')!;

const STORE = '6f1d2c4e-8a0b-4c6d-9e2f-1a3b5c7d9e0f';
const PLOT = '11111111-2222-4333-8444-555555555555';

describe('list_place_stands', () => {
  beforeEach(() => {
    calls.length = 0;
  });

  it('defaults to your shop', async () => {
    await tool.handler({ storefrontId: STORE });
    expect(calls).toEqual([{ path: '/v1/world/stands/shop', query: {}, store: STORE }]);
  });

  it('reads a plot or a showroom by its id', async () => {
    await tool.handler({ kind: 'plot', id: PLOT });
    await tool.handler({ kind: 'showroom', id: PLOT });
    expect(calls.map((c) => c.path)).toEqual([`/v1/world/stands/plot/${PLOT}`, `/v1/world/stands/showroom/${PLOT}`]);
  });

  it('a plot without its id is refused before any call', async () => {
    await expect(tool.handler({ kind: 'plot' })).rejects.toThrow(/needs its id/);
    expect(calls).toEqual([]);
  });
});
