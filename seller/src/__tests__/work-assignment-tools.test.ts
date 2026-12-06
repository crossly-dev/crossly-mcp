/**
 * Work assignment tools: each routes to the /v1 family of its record kind (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string; query?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PATCH', path, body, key });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { workAssignmentTools } = await import('../tools/work-assignment.js');
const tool = (name: string) => {
  const t = workAssignmentTools.find((x) => x.name === name);
  if (!t) throw new Error(`missing tool ${name}`);
  return t;
};

beforeEach(() => {
  calls.length = 0;
});

describe('work assignment tools', () => {
  it('lists the assignable teammates', async () => {
    await tool('list_assignees').handler({});
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/assignees' });
  });

  it('assigns one record under its family', async () => {
    await tool('assign_record').handler({ entity: 'inventory_item', id: 'i 1', assigneeMemberId: 'm1', idempotencyKey: 'k' });
    await tool('assign_record').handler({ entity: 'order', id: 'o1', assigneeMemberId: null });
    expect(calls[0]).toEqual({ verb: 'PATCH', path: '/v1/inventory/i%201/assignee', body: { assigneeMemberId: 'm1' }, key: 'k' });
    expect(calls[1]).toMatchObject({ path: '/v1/orders/o1/assignee', body: { assigneeMemberId: null } });
  });

  it('bulk assigns with the body minus entity and key', async () => {
    await tool('bulk_assign_records').handler({ entity: 'return', ids: ['r1', 'r2'], roundRobin: ['m1', 'm2'], idempotencyKey: 'k2' });
    expect(calls[0]).toEqual({ verb: 'PATCH', path: '/v1/returns/assignee', body: { ids: ['r1', 'r2'], roundRobin: ['m1', 'm2'] }, key: 'k2' });
  });

  it('refuses an unknown entity', async () => {
    await expect(tool('bulk_assign_records').handler({ entity: 'shoe', ids: ['x'] })).rejects.toThrow(/entity must be/);
    expect(calls).toEqual([]);
  });
});
