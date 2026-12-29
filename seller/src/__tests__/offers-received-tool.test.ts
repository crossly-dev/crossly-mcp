/** list_received_offers maps onto GET /v1/offers/received and is not part of the hosted default toolset. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; query: unknown }>);

// Only apiGet is replaced: the toolset selection below loads every tool module, and they read other exports of api.js.
vi.mock('../api.js', async (importOriginal) => ({
  ...(await importOriginal<object>()),
  apiGet: vi.fn(async (path: string, query: unknown) => {
    calls.push({ path, query });
    return { data: [] };
  }),
}));

const { offersReceivedTools } = await import('../tools/offers-received.js');
const { selectTools } = await import('../toolsets.js');

describe('list_received_offers', () => {
  it('reads the log with the paging and the two filters', async () => {
    calls.length = 0;
    const tool = offersReceivedTools.find((t) => t.name === 'list_received_offers')!;
    await tool.handler({ page: 2, limit: 10, platform: 'ebay', createdSince: '2026-12-28T12:00:00.000Z' });
    expect(calls).toEqual([
      {
        path: '/v1/offers/received',
        query: { page: 2, limit: 10, platform: 'ebay', createdSince: '2026-12-28T12:00:00.000Z' },
      },
    ]);
  });

  it('is served by the orders toolset and by all, never by the hosted default', () => {
    const names = (spec: string | null, fallback: 'all' | 'directory') =>
      selectTools(spec, fallback).tools.map((t) => t.name);
    expect(names('orders', 'directory')).toContain('list_received_offers');
    expect(names(null, 'all')).toContain('list_received_offers');
    expect(names(null, 'directory')).not.toContain('list_received_offers');
  });

  it('says nothing about how a marketplace is reached', () => {
    for (const tool of offersReceivedTools) {
      expect(tool.description).not.toMatch(/cookie|extension|session|browser|scrap|log ?in|partner|official/i);
    }
  });
});
