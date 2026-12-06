/**
 * order_correct_tracking: routed to POST /v1/orders/:id/correct-tracking, and its description tells the agent
 * what to use instead when the correction is refused.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => { calls.push({ verb: 'POST', path, body, key }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { orderFulfillment } = await import('../tools/orders/fulfillment.js');
const tool = orderFulfillment.find((t) => t.name === 'order_correct_tracking')!;

beforeEach(() => { calls.length = 0; });

describe('order_correct_tracking', () => {
  it('posts the new number to the v1 route with the idempotency key', async () => {
    await tool.handler({ id: 'ord 1', trackingNumber: '1Z999', carrier: 'UPS', idempotencyKey: 'k1' });
    expect(calls).toEqual([
      { verb: 'POST', path: '/v1/orders/ord%201/correct-tracking', body: { trackingNumber: '1Z999', carrier: 'UPS' }, key: 'k1' },
    ]);
  });

  it('requires the number and names the fallbacks', () => {
    expect(tool.inputSchema.required).toEqual(['id', 'trackingNumber']);
    for (const word of ['replace', 'remove_then_submit', 'order_void_label', 'order_update', 'conflict']) {
      expect(tool.description).toContain(word);
    }
  });
});
