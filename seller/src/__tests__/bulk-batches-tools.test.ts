/**
 * Bulk list batch tools: each routes to /v1/bulk-batches/* (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(
  () => [] as Array<{ verb: string; path: string; body?: unknown; key?: string; query?: unknown }>,
);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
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
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ verb: 'DELETE', path, key });
    return {};
  }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { bulkBatchTools } = await import('../tools/bulk-batches.js');
const tool = (name: string) => {
  const t = bulkBatchTools.find((x) => x.name === name);
  if (!t) throw new Error(`missing tool ${name}`);
  return t;
};

beforeEach(() => {
  calls.length = 0;
});

describe('bulk batch tools', () => {
  it('create opens a batch with the body minus the idempotency key', async () => {
    await tool('create_bulk_batch').handler({ preset: 'pokemon', identifyRoute: 'auto', idempotencyKey: 'k' });
    expect(calls[0]).toEqual({
      verb: 'POST',
      path: '/v1/bulk-batches',
      body: { preset: 'pokemon', identifyRoute: 'auto' },
      key: 'k',
    });
  });

  it('add item / identify / publish target the batch', async () => {
    await tool('add_bulk_item').handler({ batchId: 'b1', imageUrls: ['https://cdn.test/a.jpg'] });
    await tool('identify_bulk_batch').handler({ batchId: 'b1', route: 'magic', itemIds: ['i1'] });
    await tool('publish_bulk_batch').handler({
      batchId: 'b1',
      destinations: ['crossly'],
      live: true,
      idempotencyKey: 'p',
    });
    expect(calls[0]).toMatchObject({
      verb: 'POST',
      path: '/v1/bulk-batches/b1/items',
      body: { imageUrls: ['https://cdn.test/a.jpg'] },
    });
    expect(calls[1]).toMatchObject({
      verb: 'POST',
      path: '/v1/bulk-batches/b1/identify',
      body: { route: 'magic', itemIds: ['i1'] },
    });
    expect(calls[2]).toMatchObject({
      verb: 'POST',
      path: '/v1/bulk-batches/b1/publish',
      body: { destinations: ['crossly'], live: true },
      key: 'p',
    });
  });

  it('item edits go to the item paths', async () => {
    await tool('update_bulk_item').handler({ id: 'i1', priceCents: 500 });
    await tool('bulk_edit_bulk_items').handler({ batchId: 'b1', itemIds: ['i1'], patch: { quantity: 2 } });
    await tool('delete_bulk_item').handler({ id: 'i1' });
    expect(calls[0]).toMatchObject({ verb: 'PATCH', path: '/v1/bulk-batches/items/i1', body: { priceCents: 500 } });
    expect(calls[1]).toMatchObject({
      verb: 'POST',
      path: '/v1/bulk-batches/b1/items/bulk',
      body: { itemIds: ['i1'], patch: { quantity: 2 } },
    });
    expect(calls[2]).toMatchObject({ verb: 'DELETE', path: '/v1/bulk-batches/items/i1' });
  });

  it('reads list and get', async () => {
    await tool('list_bulk_batches').handler({ limit: 5 });
    await tool('get_bulk_batch').handler({ id: 'b1' });
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/bulk-batches', query: { limit: 5 } });
    expect(calls[1]).toMatchObject({ verb: 'GET', path: '/v1/bulk-batches/b1' });
  });
});
