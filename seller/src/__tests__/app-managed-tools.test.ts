import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; query?: unknown; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, query }); return {}; }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'POST', path, body, key }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { appManagedTools } = await import('../tools/app-managed.js');
const tool = (name: string) => appManagedTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('app-managed listing tools', () => {
  it('are described, and the write tools state the Crossly Shop-only fee', () => {
    expect(appManagedTools.map((t) => t.name)).toEqual([
      'link_listing', 'link_listings_bulk', 'get_listing_management', 'unlink_listing', 'send_listing_event',
      'send_listing_events', 'list_listing_commands', 'ack_listing_command', 'complete_listing_command', 'fail_listing_command',
    ]);
    for (const t of appManagedTools) {
      expect(t.description.length).toBeGreaterThan(60);
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
    for (const n of ['link_listing', 'link_listings_bulk', 'send_listing_event', 'unlink_listing']) {
      expect(tool(n).description).toContain('ONLY to sales made on Crossly Shop');
    }
  });

  it('routes to the v1 paths', async () => {
    await tool('link_listing').handler({ platform: 'ebay', externalId: '1', idempotencyKey: 'k' });
    await tool('link_listings_bulk').handler({ items: [{ platform: 'ebay', externalId: '1' }] });
    await tool('get_listing_management').handler({ listingId: 'l1' });
    await tool('unlink_listing').handler({ listingId: 'l1' });
    await tool('send_listing_event').handler({ listingId: 'l1', type: 'item.ended', eventId: 'e', sequence: 1 });
    await tool('send_listing_events').handler({ events: [] });
    await tool('list_listing_commands').handler({ state: 'pending' });
    await tool('ack_listing_command').handler({ commandId: 'c1' });
    await tool('complete_listing_command').handler({ commandId: 'c1', newExternalId: '2' });
    await tool('fail_listing_command').handler({ commandId: 'c1', reason: 'gone', permanent: true });

    expect(calls[0]).toMatchObject({ verb: 'POST', path: '/v1/listings/link', body: { platform: 'ebay', externalId: '1' }, key: 'k' });
    expect(calls[1]).toMatchObject({ path: '/v1/listings/link/bulk' });
    expect(calls[2]).toMatchObject({ verb: 'GET', path: '/v1/listings/l1/management' });
    expect(calls[3]).toMatchObject({ path: '/v1/listings/l1/unlink' });
    expect(calls[4]).toMatchObject({ path: '/v1/listings/l1/events', body: { type: 'item.ended', eventId: 'e', sequence: 1 } });
    expect(calls[5]).toMatchObject({ path: '/v1/listings/events', body: { events: [] } });
    expect(calls[6]).toMatchObject({ verb: 'GET', path: '/v1/listing-commands', query: { state: 'pending' } });
    expect(calls[7]).toMatchObject({ path: '/v1/listing-commands/c1/ack' });
    expect(calls[8]).toMatchObject({ path: '/v1/listing-commands/c1/complete', body: { newExternalId: '2' } });
    expect(calls[9]).toMatchObject({ path: '/v1/listing-commands/c1/fail', body: { reason: 'gone', permanent: true } });
  });
});
