/**
 * The Vault Markets fee / RFQ / midpoint / market-maker tools call their v1 operation through the generated
 * operation table (tools/operation.ts viaOperation → api.ts callOperation → buildOperationRequest), so the
 * path and the query-versus-body split are the SDK's, not a second copy in the tool file.
 */
import { beforeEach, describe, expect, it } from 'vitest';

import { callOperation, configureClient } from '../api.js';
import { vaultMarketsMmTools } from '../tools/vault-markets-mm.js';
import { viaOperation } from '../tools/operation.js';

interface Sent {
  method: string;
  path: string;
  query?: Record<string, unknown>;
  body?: unknown;
  idempotencyKey?: string;
  storefrontId?: string;
}
const sent: Sent[] = [];

configureClient({
  raw: {
    request: async (r: Sent) => {
      sent.push(r);
      return { ok: true };
    },
  },
} as unknown as Parameters<typeof configureClient>[0]);

const tool = (name: string) => {
  const t = vaultMarketsMmTools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};
const strip = (r: Sent) =>
  Object.fromEntries(Object.entries(r).filter(([, v]) => v !== undefined)) as Partial<Sent>;

beforeEach(() => {
  sent.length = 0;
});

describe('vault markets mm tools', () => {
  it('declare an operation on every tool and route through it', () => {
    for (const t of vaultMarketsMmTools) expect(t.operation, t.name).toBeTruthy();
  });

  it('quote_vault_markets_fee: GET with every argument in the query string', async () => {
    await tool('quote_vault_markets_fee').handler({ bookKey: 'v:new:-', side: 'buy', priceCents: 12500, quantity: 2 });
    expect(sent.map(strip)).toEqual([
      {
        method: 'GET',
        path: '/v1/vault-markets/fees/quote',
        query: { bookKey: 'v:new:-', side: 'buy', priceCents: 12500, quantity: 2 },
      },
    ]);
  });

  it('get_vault_markets_fee_schedule: GET with no query', async () => {
    await tool('get_vault_markets_fee_schedule').handler({});
    expect(sent.map(strip)).toEqual([{ method: 'GET', path: '/v1/vault-markets/fees/schedule' }]);
  });

  it('respond_vault_markets_rfq: the id goes into the path, the price into the body', async () => {
    await tool('respond_vault_markets_rfq').handler({ id: 'a b', priceCents: 500 });
    expect(sent.map(strip)).toEqual([
      { method: 'POST', path: '/v1/vault-markets/rfq/a%20b/respond', body: { priceCents: 500 } },
    ]);
  });

  it('cancel_vault_markets_rfq: an empty JSON body, as before', async () => {
    await tool('cancel_vault_markets_rfq').handler({ id: 'r1' });
    expect(sent.map(strip)).toEqual([{ method: 'POST', path: '/v1/vault-markets/rfq/r1/cancel', body: {} }]);
  });

  it('set_vault_markets_mmp: PUT with the settings as the body', async () => {
    await tool('set_vault_markets_mmp').handler({ enabled: true, maxUnits: 5 });
    expect(sent.map(strip)).toEqual([
      { method: 'PUT', path: '/v1/vault-markets/mm/mmp', body: { enabled: true, maxUnits: 5 } },
    ]);
  });

  it('a missing path parameter throws before anything is sent', async () => {
    await expect(tool('get_vault_markets_rfq').handler({})).rejects.toThrow(/missing path parameter "id"/);
    expect(sent).toEqual([]);
  });
});

describe('viaOperation', () => {
  it('sends idempotencyKey as the header, never in the body', async () => {
    await viaOperation('createVaultMarketRfq')({ bookKey: 'k', side: 'sell', quantity: 1, idempotencyKey: 'idem-1' });
    expect(sent.map(strip)).toEqual([
      {
        method: 'POST',
        path: '/v1/vault-markets/rfq',
        body: { bookKey: 'k', side: 'sell', quantity: 1 },
        idempotencyKey: 'idem-1',
      },
    ]);
  });

  it('store tools send storefrontId as the header; other tools keep it as an argument', async () => {
    await viaOperation('getVaultMarketMm', { store: true })({ storefrontId: 'st_1' });
    await viaOperation('getVaultMarketMm')({ storefrontId: 'st_1' });
    expect(sent.map(strip)).toEqual([
      { method: 'GET', path: '/v1/vault-markets/mm', storefrontId: 'st_1' },
      { method: 'GET', path: '/v1/vault-markets/mm', query: { storefrontId: 'st_1' } },
    ]);
  });
});

describe('callOperation', () => {
  it('sends a body-less DELETE without a body', async () => {
    await callOperation('deleteAccount', { id: 'acc_1' });
    expect(sent.map(strip)).toEqual([{ method: 'DELETE', path: '/v1/accounts/acc_1' }]);
  });
});
