/**
 * order_void_label: routed to POST /v1/orders/:id/label/void (registration:
 * registry.test.ts), and its description names the stable error codes and tracking outcomes the
 * agent has to act on.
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
const tool = orderFulfillment.find((t) => t.name === 'order_void_label')!;

beforeEach(() => { calls.length = 0; });

describe('order_void_label', () => {
  it('is exported by its module', () => {
    expect(tool).toBeDefined();
  });

  it('posts to the v1 void route with the idempotency key', async () => {
    await tool.handler({ id: 'ord 1', idempotencyKey: 'k1' });
    expect(calls).toEqual([{ verb: 'POST', path: '/v1/orders/ord%201/label/void', body: {}, key: 'k1' }]);
  });

  it('tells the agent every error code and tracking outcome, without naming a shipping vendor', () => {
    for (const word of ['label_already_scanned', 'void_window_passed', 'no_label', 'update_manually', 'replace_on_next_label', 'removal_queued']) {
      expect(tool.description).toContain(word);
    }
    expect(tool.description).not.toMatch(/shippo|easypost/i);
  });
});
