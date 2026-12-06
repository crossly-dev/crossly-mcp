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

const { orderRelayTools } = await import('../tools/order-relay.js');
const tool = (name: string) => orderRelayTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('order relay tools', () => {
  it('are described and name orders:manage', () => {
    expect(orderRelayTools.map((t) => t.name)).toEqual(['list_order_commands', 'complete_order_command', 'send_order_events']);
    for (const t of orderRelayTools) {
      expect(t.description).toContain('orders:manage');
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
    }
  });

  it('routes to the v1 paths', async () => {
    await tool('list_order_commands').handler({});
    await tool('complete_order_command').handler({ commandId: 'c 1', platformRefundId: 'r1', amount: 5, idempotencyKey: 'k' });
    await tool('send_order_events').handler({ events: [{ type: 'order.delivered', eventId: 'e', platform: 'ebay', platformOrderId: 'o' }] });
    expect(calls[0]).toMatchObject({ verb: 'GET', path: '/v1/listing-commands' });
    expect((calls[0]!.query as { type: string }).type).toBe('submit_tracking,remove_tracking,cancel_order,refund_order,message_buyer');
    expect(calls[1]).toMatchObject({ verb: 'POST', path: '/v1/listing-commands/c%201/complete', body: { platformRefundId: 'r1', amount: 5 }, key: 'k' });
    expect(calls[2]).toMatchObject({ verb: 'POST', path: '/v1/orders/events' });
  });
});
