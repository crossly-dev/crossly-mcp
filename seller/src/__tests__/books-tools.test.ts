/**
 * Books & tax tools (docs/ANALYTICS-BOOKS.md §5): routed to /v1/books/*, idempotency keys travel as the key and
 * never in the body (registration: registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; query?: unknown; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PATCH', path, body, key });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PUT', path, body, key });
    return {};
  }),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ verb: 'DELETE', path, key });
    return {};
  }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { booksTools } = await import('../tools/books.js');
const tool = (name: string) => {
  const t = booksTools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};

beforeEach(() => {
  calls.length = 0;
});

describe('books tools', () => {
  it('are the eleven named tools', () => {
    expect(booksTools.map((t) => t.name).sort()).toEqual([
      'add_expense',
      'delete_expense',
      'get_1099k_reconciliation',
      'get_books',
      'get_sales_tax_nexus',
      'get_tax_profile',
      'list_book_transactions',
      'list_expenses',
      'record_1099k',
      'update_expense',
      'update_tax_profile',
    ]);
  });

  it('route to /v1/books/*', async () => {
    await tool('get_books').handler({ year: 2026, period: 'q3' });
    await tool('list_book_transactions').handler({ status: 'refunded' });
    await tool('list_expenses').handler({ category: 'postage' });
    await tool('add_expense').handler({ date: '2026-03-04', amountCents: 1999, category: 'supplies', idempotencyKey: 'e1' });
    await tool('update_expense').handler({ id: 'x 1', amountCents: 2500, idempotencyKey: 'e2' });
    await tool('delete_expense').handler({ id: 'x1', idempotencyKey: 'e3' });
    await tool('get_1099k_reconciliation').handler({ year: 2025 });
    await tool('record_1099k').handler({ year: 2025, platform: 'ebay', grossReportedCents: 2_100_000, idempotencyKey: 'k1' });
    await tool('get_sales_tax_nexus').handler({});
    await tool('get_tax_profile').handler({});
    await tool('update_tax_profile').handler({ timezone: 'America/Chicago', idempotencyKey: 't1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/books',
      'GET /v1/books/transactions',
      'GET /v1/books/expenses',
      'POST /v1/books/expenses',
      'PATCH /v1/books/expenses/x%201',
      'DELETE /v1/books/expenses/x1',
      'GET /v1/books/1099k',
      'PUT /v1/books/1099k',
      'GET /v1/books/nexus',
      'GET /v1/books/tax-profile',
      'PUT /v1/books/tax-profile',
    ]);
    expect(calls[0]!.query).toMatchObject({ year: 2026, period: 'q3' });
    expect(calls[3]!.body).toEqual({ date: '2026-03-04', amountCents: 1999, category: 'supplies' });
    expect(calls[4]!.body).toEqual({ amountCents: 2500 });
    expect(calls.filter((c) => c.verb !== 'GET').map((c) => c.key)).toEqual(['e1', 'e2', 'e3', 'k1', 't1']);
  });

  it('money arguments say they are cents', () => {
    const add = tool('add_expense').inputSchema as { properties: Record<string, { description?: string }> };
    expect(add.properties.amountCents?.description).toMatch(/cent/i);
    const k = tool('record_1099k').inputSchema as { properties: Record<string, { description?: string }> };
    expect(k.properties.grossReportedCents?.description).toMatch(/cent/i);
  });
});
