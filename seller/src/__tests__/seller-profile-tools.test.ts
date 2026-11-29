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
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PUT', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { sellerProfileTools } = await import('../tools/seller-profile.js');
const tool = (name: string) => sellerProfileTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('seller profile tools', () => {
  it('hit the documented /v1 routes', async () => {
    const document = { version: 1 };
    await tool('get_seller_profile').handler({});
    await tool('update_seller_profile').handler({ document });
    await tool('publish_seller_profile').handler({ label: 'Spring', idempotencyKey: 'k1' });
    await tool('get_profile_sources').handler({});
    await tool('query_profile_stats').handler({ keys: ['gmv', 'items_sold'], timeframe: '12mo', display: 'tier' });
    await tool('list_profile_milestones').handler({});
    await tool('create_profile_share_card').handler({
      kind: 'stat',
      ref: { key: 'gmv', timeframe: '12mo' },
      idempotencyKey: 'k2',
    });
    await tool('get_public_seller_profile').handler({ handle: '@kicksbyjo' });

    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/profile',
      'PUT /v1/profile/document',
      'POST /v1/profile/publish',
      'GET /v1/profile/sources',
      'GET /v1/profile/stats',
      'GET /v1/profile/milestones',
      'POST /v1/profile/share-cards',
      'GET /v1/sellers/kicksbyjo/profile',
    ]);
    expect(calls[1]).toMatchObject({ body: { document } });
    expect(calls[2]).toMatchObject({ body: { label: 'Spring' }, key: 'k1' });
    expect(calls[4]).toMatchObject({ query: { keys: 'gmv,items_sold', timeframe: '12mo', display: 'tier' } });
    // The idempotency key travels as the header, never inside the card body.
    expect(calls[6]).toMatchObject({ body: { kind: 'stat', ref: { key: 'gmv', timeframe: '12mo' } }, key: 'k2' });
    expect((calls[6]!.body as Record<string, unknown>).idempotencyKey).toBeUndefined();
  });

  it('celebrates a milestone through the v1 route, key in the path and the idempotency key as the header', async () => {
    await tool('celebrate_profile_milestone').handler({ key: 'items_1k', percentOff: 15, idempotencyKey: 'k3' });
    expect(calls[0]).toMatchObject({ verb: 'POST', path: '/v1/profile/milestones/items_1k/celebrate', body: { percentOff: 15 }, key: 'k3' });
    expect((calls[0]!.body as Record<string, unknown>).key).toBeUndefined();
  });

  it('publishes with an empty body when no label is given', async () => {
    await tool('publish_seller_profile').handler({});
    expect(calls[0]).toMatchObject({ verb: 'POST', path: '/v1/profile/publish', body: {} });
  });

  it('describes every argument', () => {
    const undescribed = sellerProfileTools.flatMap((t) =>
      Object.entries(t.inputSchema.properties)
        .filter(([, spec]) => !(spec as { description?: string }).description)
        .map(([prop]) => `${t.name}.${prop}`),
    );
    expect(undescribed).toEqual([]);
  });
});
