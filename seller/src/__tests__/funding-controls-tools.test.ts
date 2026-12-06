/**
 * Funding controls / pool tools: each routes to its literal /v1/funding path (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'POST', path, body });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, body });
    return {};
  }),
  apiDelete: vi.fn(async (path: string) => {
    calls.push({ verb: 'DELETE', path });
    return {};
  }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string' } },
  storeGet: vi.fn(async () => ({})),
  storeSend: vi.fn(async (verb: string, path: string, args?: Record<string, unknown>) => {
    const { storefrontId: _s, ...body } = args ?? {};
    calls.push({ verb, path, body });
    return {};
  }),
}));

const { fundingControlsTools } = await import('../tools/funding-controls.js');
const run = (name: string, args: Record<string, unknown> = {}) => fundingControlsTools.find((t) => t.name === name)!.handler(args);
const M = '11111111-1111-4111-8111-111111111111';

beforeEach(() => {
  calls.length = 0;
});

describe('funding controls tools', () => {
  it('route to their /v1 paths', async () => {
    await run('get_funding_pool');
    await run('get_funding_controls');
    await run('update_funding_controls', { twoPersonRule: true });
    await run('set_funding_member_limit', { memberUserId: M, limitCents: 5000, period: 'month' });
    await run('remove_funding_member_limit', { memberUserId: M });
    await run('request_funding_draw', { cents: 100, use: 'ads', acceptedAprBps: 1200, idempotencyKey: 'k-12345678' });
    await run('get_funding_draw', { id: M });
    await run('list_funding_approvals');
    await run('approve_funding_draw', { id: M });
    await run('reject_funding_draw', { id: M, note: 'no' });
    await run('get_funding_pool_stake');
    await run('stake_to_funding_pool', { baseUnits: '10', acceptedDisclosure: true, idempotencyKey: 'k-12345678' });
    await run('unstake_from_funding_pool', { shares: '10', idempotencyKey: 'k-12345678' });
    await run('cancel_funding_pool_unstake', { id: M });
    await run('join_funding_pool_staking_waitlist');
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/funding/pool',
      'GET /v1/funding/controls',
      'PUT /v1/funding/controls',
      `PUT /v1/funding/members/${M}`,
      `DELETE /v1/funding/members/${M}`,
      'POST /v1/funding/draws/use',
      `GET /v1/funding/draws/${M}`,
      'GET /v1/funding/approvals',
      `POST /v1/funding/draws/${M}/approve`,
      `POST /v1/funding/draws/${M}/reject`,
      'GET /v1/funding/pool/stake',
      'POST /v1/funding/pool/stake',
      'POST /v1/funding/pool/unstake',
      'POST /v1/funding/pool/unstake/' + M + '/cancel',
      'POST /v1/funding/pool/waitlist',
    ]);
    expect(calls.find((c) => c.path === `/v1/funding/members/${M}` && c.verb === 'PUT')?.body).toEqual({ limitCents: 5000, period: 'month' });
  });
});
