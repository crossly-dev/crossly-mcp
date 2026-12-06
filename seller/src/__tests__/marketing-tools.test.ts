/** The marketing tools map onto /v1/marketing/subscribers… and /v1/marketing/segments…, store-scoped. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  storeGet: vi.fn(async (path: string, args?: unknown) => { calls.push({ m: 'GET', path, arg: args }); return {}; }),
  storeSend: vi.fn(async (m: string, path: string, args?: unknown) => { calls.push({ m, path, arg: args }); return {}; }),
}));

const { marketingTools } = await import('../tools/marketing.js');
const tool = (name: string) => marketingTools.find((t) => t.name === name)!;

describe('marketing tools', () => {
  it('every tool has a unique name and names its v1 operation', () => {
    const names = marketingTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(marketingTools.every((t) => typeof t.operation === 'string')).toBe(true);
  });

  it('subscribers: list, add, import, tag, unsubscribe', async () => {
    calls.length = 0;
    await tool('list_subscribers').handler({ status: 'all', storefrontId: 's1' });
    await tool('add_subscriber').handler({ email: 'a@x.co', attested: true });
    await tool('import_subscribers').handler({ rows: [{ email: 'b@x.co' }], attested: true });
    await tool('tag_subscriber').handler({ id: 'i 1', tags: ['vip'] });
    await tool('unsubscribe_subscriber').handler({ id: 'i1' });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/marketing/subscribers', arg: { status: 'all', storefrontId: 's1' } },
      { m: 'POST', path: '/v1/marketing/subscribers', arg: { email: 'a@x.co', attested: true } },
      { m: 'POST', path: '/v1/marketing/subscribers/import', arg: { rows: [{ email: 'b@x.co' }], attested: true } },
      { m: 'PUT', path: '/v1/marketing/subscribers/i%201/tags', arg: { tags: ['vip'] } },
      { m: 'POST', path: '/v1/marketing/subscribers/i1/unsubscribe', arg: {} },
    ]);
  });

  it('segments: preview, create, get, update, members, delete', async () => {
    calls.length = 0;
    await tool('preview_segment').handler({ match: 'all', conditions: [] });
    await tool('create_segment').handler({ name: 'VIP', rules: { conditions: [] } });
    await tool('get_segment').handler({ id: 'g1' });
    await tool('update_segment').handler({ id: 'g1', name: 'VIPs' });
    await tool('add_segment_members').handler({ id: 'g1', handles: ['ada'] });
    await tool('delete_segment').handler({ id: 'g1' });
    expect(calls).toEqual([
      { m: 'POST', path: '/v1/marketing/segments/preview', arg: { match: 'all', conditions: [] } },
      { m: 'POST', path: '/v1/marketing/segments', arg: { name: 'VIP', rules: { conditions: [] } } },
      { m: 'GET', path: '/v1/marketing/segments/g1', arg: {} },
      { m: 'PUT', path: '/v1/marketing/segments/g1', arg: { name: 'VIPs' } },
      { m: 'POST', path: '/v1/marketing/segments/g1/members', arg: { handles: ['ada'] } },
      { m: 'DELETE', path: '/v1/marketing/segments/g1', arg: {} },
    ]);
  });
});
