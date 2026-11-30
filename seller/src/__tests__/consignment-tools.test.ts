/** The consignment tools map onto /v1/storefront/consignment…, store-scoped, with the path id taken out of the body. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  storeGet: vi.fn(async (path: string, args?: unknown) => { calls.push({ m: 'GET', path, arg: args }); return {}; }),
  storeSend: vi.fn(async (m: string, path: string, args?: unknown) => { calls.push({ m, path, arg: args }); return {}; }),
}));

const { consignmentTools } = await import('../tools/consignment.js');
const tool = (name: string) => consignmentTools.find((t) => t.name === name)!;

describe('consignment tools', () => {
  it('are uniquely named and every argument is described', () => {
    const names = consignmentTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names.every((n) => n.startsWith('consignment_'))).toBe(true);
    for (const t of consignmentTools) {
      const props = (t.inputSchema as { properties: Record<string, { description?: string }> }).properties;
      for (const [k, v] of Object.entries(props)) expect(v.description, `${t.name}.${k}`).toBeTruthy();
    }
  });

  it('call the v1 routes with the id in the path and the rest as the query or body', async () => {
    calls.length = 0;
    await tool('consignment_list_consignors').handler({ owed: 'owed', storefrontId: 's1' });
    await tool('consignment_get_consignor').handler({ id: 'c 1' });
    await tool('consignment_record_payout').handler({ id: 'c1', amountCents: 500 });
    await tool('consignment_statement').handler({ id: 'c1', month: '2026-11' });
    await tool('consignment_resolve_item').handler({ inventoryItemId: 'i1', resolution: 'returned' });
    await tool('consignment_accept_intake').handler({ id: 'k1', magicDraft: false });
    await tool('consignment_update_settings').handler({ accepting: true });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/storefront/consignment/consignors', arg: { owed: 'owed', storefrontId: 's1' } },
      { m: 'GET', path: '/v1/storefront/consignment/consignors/c%201', arg: {} },
      { m: 'POST', path: '/v1/storefront/consignment/consignors/c1/payouts', arg: { amountCents: 500 } },
      { m: 'GET', path: '/v1/storefront/consignment/consignors/c1/statement', arg: { month: '2026-11' } },
      { m: 'POST', path: '/v1/storefront/consignment/items/i1/resolve', arg: { resolution: 'returned' } },
      { m: 'POST', path: '/v1/storefront/consignment/intakes/k1/accept', arg: { magicDraft: false } },
      { m: 'PATCH', path: '/v1/storefront/consignment/settings', arg: { accepting: true } },
    ]);
  });
});
