/**
 * The Crossly World management tools read /v1/world/manage/* and the lease
 * board, are registered, pass the window through, and none of them moves
 * money: buying, letting and paying stay on the property and staff tools.
 */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; query?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, query }); return {}; }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldManageTools } = await import('../tools/world-manage.js');

const run = (name: string, args: Record<string, unknown> = {}) => worldManageTools.find((t) => t.name === name)!.handler(args);

describe('world manage tools', () => {

  it('only read', () => {
    for (const t of worldManageTools) expect(t.name).toMatch(/^(get|list)_/);
  });

  it('hit the v1 routes, with the window', async () => {
    await run('get_world_manage_overview');
    await run('get_world_shop_visitors', { days: 7 });
    await run('get_world_money_ledger', { days: 90 });
    await run('list_world_lease_offers');
    expect(calls.map((c) => c.path)).toEqual(['/v1/world/manage/overview', '/v1/world/manage/visitors', '/v1/world/manage/ledger', '/v1/spatial/leases']);
    expect(calls[1]!.query).toEqual({ days: 7 });
    expect(calls[2]!.query).toEqual({ days: 90 });
  });
});
