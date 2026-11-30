/** search_units reads GET /v1/inventory/units with only the filters given, in the store named. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; arg?: unknown; store?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ path, arg: rest, store: storefrontId as string | undefined });
    return {};
  }),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'store' } },
  IDEMPOTENCY_PROP: {},
}));

const { unitsTools } = await import('../tools/units.js');
const tool = (name: string) => unitsTools.find((t) => t.name === name)!;

describe('search_units', () => {
  it('declares its operation and is read-only', () => {
    expect(tool('search_units').operation).toBe('searchInventoryUnits');
    expect(tool('search_units').inputSchema.required).toBeUndefined();
  });

  it('passes the filters and the store through', async () => {
    calls.length = 0;
    await tool('search_units').handler({});
    await tool('search_units').handler({ q: 'SN-12', status: 'returned', limit: 20, storefrontId: 's1' });
    expect(calls).toEqual([
      { path: '/v1/inventory/units', arg: {}, store: undefined },
      { path: '/v1/inventory/units', arg: { q: 'SN-12', status: 'returned', limit: 20 }, store: 's1' },
    ]);
  });

  it('offers exactly the unit statuses the route accepts', () => {
    const status = tool('search_units').inputSchema.properties!.status as { enum: string[] };
    expect(status.enum).toEqual(['available', 'reserved', 'sold', 'returned', 'written_off']);
  });
});
