/**
 * Mileage places + sourcing-trip MCP tools (mileage-presets-sourcing-link): each routed to its /v1 path, the
 * idempotency key lifted out of the body, and all of them in taxTools beside log_mileage.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, body: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PATCH', path, body, key });
    return {};
  }),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ verb: 'DELETE', path, key });
    return {};
  }),
}));

const { mileagePlaceTools } = await import('../tools/mileage-places.js');
const { taxTools } = await import('../tools/tax.js');
const tool = (name: string) => mileagePlaceTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('mileage place tools', () => {
  it('are the seven named tools, described, and part of taxTools', () => {
    expect(mileagePlaceTools.map((t) => t.name).sort()).toEqual([
      'create_mileage_place',
      'delete_mileage_place',
      'get_mileage_place',
      'get_mileage_route',
      'list_mileage_places',
      'suggest_mileage_from_sourcing',
      'update_mileage_place',
    ]);
    for (const t of mileagePlaceTools) {
      expect(t.description.length).toBeGreaterThan(60);
      expect(taxTools).toContain(t);
    }
  });

  it('route each call to its /v1 path', async () => {
    await tool('list_mileage_places').handler({});
    await tool('get_mileage_place').handler({ id: 'p 1' });
    await tool('get_mileage_route').handler({ fromPlaceId: 'a', toPlaceId: 'b' });
    await tool('create_mileage_place').handler({ name: 'Home', isHome: true, idempotencyKey: 'k1' });
    await tool('update_mileage_place').handler({ id: 'p 1', address: '1 Main St', idempotencyKey: 'k2' });
    await tool('delete_mileage_place').handler({ id: 'p1', idempotencyKey: 'k3' });
    await tool('suggest_mileage_from_sourcing').handler({});
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/mileage/places', body: undefined },
      { verb: 'GET', path: '/v1/mileage/places/p%201', body: undefined },
      { verb: 'GET', path: '/v1/mileage/places/route', body: { fromPlaceId: 'a', toPlaceId: 'b' } },
      { verb: 'POST', path: '/v1/mileage/places', body: { name: 'Home', isHome: true }, key: 'k1' },
      { verb: 'PATCH', path: '/v1/mileage/places/p%201', body: { address: '1 Main St' }, key: 'k2' },
      { verb: 'DELETE', path: '/v1/mileage/places/p1', key: 'k3' },
      { verb: 'POST', path: '/v1/mileage/from-sourcing', body: {}, key: undefined },
    ]);
  });

  it('log_mileage takes the round trip, the places, the receipt and the weekly series', () => {
    const props = taxTools.find((t) => t.name === 'log_mileage')!.inputSchema.properties;
    expect(Object.keys(props)).toEqual(
      expect.arrayContaining(['roundTrip', 'fromPlaceId', 'toPlaceId', 'sourcingLogRef', 'repeatWeeklyUntil']),
    );
  });
});
