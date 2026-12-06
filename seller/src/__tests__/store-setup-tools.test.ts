/**
 * Store readiness checklist tools: the documented /v1 routes, the store as X-Storefront-Id (storeGet / storeSend),
 * never a body or query field.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; args?: unknown; store?: unknown }>);

vi.mock('../api.js', () => ({
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ verb: 'GET', path, args: rest, store: storefrontId });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ verb, path, args: rest, store: storefrontId });
    return {};
  }),
}));

const { storeSetupTools } = await import('../tools/store-setup.js');
const tool = (name: string) => storeSetupTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('store setup tools', () => {
  it('hit the documented /v1 routes with the store as a header', async () => {
    await tool('get_store_setup_status').handler({ storefrontId: 'sf-1' });
    await tool('dismiss_store_setup_step').handler({ stepId: 'plan', storefrontId: 'sf-2' });
    expect(calls).toEqual([
      { verb: 'GET', path: '/v1/setup/store', args: {}, store: 'sf-1' },
      { verb: 'POST', path: '/v1/setup/store/plan/dismiss', args: {}, store: 'sf-2' },
    ]);
  });

  it('offers every step id', () => {
    const props = tool('dismiss_store_setup_step').inputSchema.properties as Record<string, { enum?: string[] }>;
    expect(props.stepId!.enum).toContain('detected-events');
    expect(props.stepId!.enum).toHaveLength(9);
  });
});
