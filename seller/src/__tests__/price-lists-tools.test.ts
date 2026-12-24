/** Price list tools: the v1 calls they make and the unique names. */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);
const rec = (verb: string) =>
  vi.fn(async (path: string, arg?: unknown) => {
    calls.push({ verb, path, arg });
    return {};
  });

vi.mock('../api.js', () => ({
  apiGet: rec('GET'),
  apiPost: rec('POST'),
  apiPatch: rec('PATCH'),
  apiPut: rec('PUT'),
  apiDelete: rec('DELETE'),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { priceListsTools } = await import('../tools/price-lists.js');
const tool = (name: string) => priceListsTools.find((t) => t.name === name)!;
const ID = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  calls.length = 0;
});

describe('price list tools', () => {
  it('has unique names and closes every schema to unknown arguments', () => {
    const names = priceListsTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).toHaveLength(8);
    for (const t of priceListsTools) expect(t.inputSchema.additionalProperties).toBe(false);
  });

  it('calls the v1 list routes', async () => {
    await tool('price_lists_list').handler({});
    await tool('price_list_create').handler({ name: 'Gifts', idempotencyKey: 'k' });
    await tool('price_list_rename').handler({ listId: ID, name: 'B' });
    await tool('price_list_delete').handler({ listId: ID });
    await tool('price_list_watches_add').handler({ listId: ID, watchIds: ['w'] });
    await tool('price_list_watch_remove').handler({ listId: ID, watchId: 'w' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/price-lists',
      'POST /v1/price-lists',
      `PATCH /v1/price-lists/${ID}`,
      `DELETE /v1/price-lists/${ID}`,
      `POST /v1/price-lists/${ID}/watches`,
      `DELETE /v1/price-lists/${ID}/watches/w`,
    ]);
  });

  it('exports and imports with only the supplied arguments, cents untouched', async () => {
    await tool('price_watches_export').handler({});
    await tool('price_watches_export').handler({ listId: ID });
    await tool('price_watches_import').handler({ text: '012345678905', targetPriceCents: 1999 });
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/price-lists/export', arg: {} });
    expect(calls[1]?.arg).toEqual({ listId: ID });
    expect(calls[2]).toMatchObject({
      verb: 'POST',
      path: '/v1/price-lists/import',
      arg: { text: '012345678905', targetPriceCents: 1999 },
    });
  });
});
