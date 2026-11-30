/**
 * Books expense intake tools (docs/ANALYTICS-BOOKS.md §2): the CSV import and the receipt inbox, routed to
 * /v1/books/*, with idempotency keys sent as the key and never in the body.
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
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { booksIntakeTools } = await import('../tools/books-intake.js');
const tool = (name: string) => {
  const t = booksIntakeTools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};

beforeEach(() => {
  calls.length = 0;
});

describe('books intake tools', () => {
  it('are the five named tools', () => {
    expect(booksIntakeTools.map((t) => t.name).sort()).toEqual([
      'accept_receipt',
      'dismiss_receipt',
      'expenses_import',
      'get_receipt_inbox',
      'list_inbox_receipts',
    ]);
  });

  it('route to /v1/books/*', async () => {
    await tool('expenses_import').handler({ csv: 'date,amount\n2026-01-01,1.00', commit: true, idempotencyKey: 'i1' });
    await tool('get_receipt_inbox').handler({});
    await tool('list_inbox_receipts').handler({ status: 'accepted', page: 2 });
    await tool('accept_receipt').handler({ id: 'r 1', amountCents: 1200, idempotencyKey: 'a1' });
    await tool('dismiss_receipt').handler({ id: 'r2', idempotencyKey: 'd1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'POST /v1/books/expenses/import',
      'GET /v1/books/receipt-inbox',
      'GET /v1/books/receipt-inbox/receipts',
      'POST /v1/books/receipt-inbox/receipts/r%201/accept',
      'POST /v1/books/receipt-inbox/receipts/r2/dismiss',
    ]);
    expect(calls[0]).toMatchObject({ body: { csv: 'date,amount\n2026-01-01,1.00', commit: true }, key: 'i1' });
    expect(calls[0]!.body).not.toHaveProperty('idempotencyKey');
    expect(calls[2]!.query).toEqual({ status: 'accepted', page: 2, size: undefined });
    expect(calls[3]).toMatchObject({ body: { amountCents: 1200 }, key: 'a1' });
    expect(calls[3]!.body).not.toHaveProperty('id');
    expect(calls[4]).toMatchObject({ body: {}, key: 'd1' });
  });
});
