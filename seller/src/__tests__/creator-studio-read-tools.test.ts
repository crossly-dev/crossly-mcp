/**
 * The Creator Studio tools read /v1/creator/*, are registered, and none of
 * them writes: Creator Studio earnings are a read-only view.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; query?: Record<string, unknown> }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: Record<string, unknown>) => { calls.push({ verb: 'GET', path, query }); return {}; }),
  apiPost: vi.fn(async (path: string) => { calls.push({ verb: 'POST', path }); return {}; }),
  apiPatch: vi.fn(async (path: string) => { calls.push({ verb: 'PATCH', path }); return {}; }),
  apiPut: vi.fn(async (path: string) => { calls.push({ verb: 'PUT', path }); return {}; }),
  apiDelete: vi.fn(async (path: string) => { calls.push({ verb: 'DELETE', path }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { creatorStudioTools } = await import('../tools/creator-studio.js');
const tool = (name: string) => creatorStudioTools.find((t) => t.name === name)!;

describe('creator studio tools', () => {

  it('map to the v1 reads', async () => {
    calls.length = 0;
    await tool('creator_overview').handler({});
    await tool('creator_list_items').handler({ kind: 'decor' });
    await tool('creator_earnings').handler({ rail: 'cbx', limit: 10 });
    await tool('creator_reconcile_earnings').handler({});
    await tool('creator_export_earnings').handler({ rail: 'cash' });
    await tool('creator_list_reviews').handler({ state: 'in_review' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/creator/overview',
      'GET /v1/creator/items',
      'GET /v1/creator/earnings',
      'GET /v1/creator/earnings/reconcile',
      'GET /v1/creator/earnings/export',
      'GET /v1/creator/reviews',
    ]);
    expect(calls[2]!.query).toMatchObject({ rail: 'cbx', limit: 10 });
    // The uploads library is gone (R-studio-10): no tool lists every upload.
    expect(creatorStudioTools.some((t) => t.name === 'creator_list_assets')).toBe(false);
    expect(calls[4]!.query).toMatchObject({ format: 'csv', rail: 'cash' });
  });

  it('reads the earnings trend and passes the game filter', async () => {
    calls.length = 0;
    await tool('creator_earnings_trend').handler({ bucket: 'week', group: 'carnival', gameId: '00000000-0000-4000-8000-000000000001' });
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/creator/earnings/trend', query: { bucket: 'week', group: 'carnival', gameId: '00000000-0000-4000-8000-000000000001' } });
  });

  it('never write', () => {
    for (const t of creatorStudioTools) expect(t.name).not.toMatch(/create|submit|price|pay|publish|delete|appeal/);
  });
});
