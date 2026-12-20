/** run_offer_rules_now maps onto POST /v1/offer-rules/run-now, keeping the idempotency key out of the body. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; body: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { offerRulesTools } = await import('../tools/offer-rules.js');

describe('run_offer_rules_now', () => {
  it('previews by default and passes confirm and the ids through', async () => {
    calls.length = 0;
    const tool = offerRulesTools.find((t) => t.name === 'run_offer_rules_now')!;
    await tool.handler({});
    await tool.handler({ confirm: true, conversationIds: ['c1'], idempotencyKey: 'k1' });
    expect(calls[0]).toEqual({ path: '/v1/offer-rules/run-now', body: {}, key: undefined });
    expect(calls[1]).toEqual({ path: '/v1/offer-rules/run-now', body: { confirm: true, conversationIds: ['c1'] }, key: 'k1' });
  });
});
