/**
 * Books expense intake tools over /v1/books (docs/ANALYTICS-BOOKS.md §2): the CSV import and the receipt inbox.
 * Reads: analytics:read (or tax:read, books:write); writes: books:write.
 *
 * No `operation` yet: these routes reach the generated operation table on the next OpenAPI regen (the `generate`
 * lane), and api v1-parity.test.ts already proves each handler's path is a real route.
 */
import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from './types.js';

const enc = encodeURIComponent;

export const booksIntakeTools: ToolDef[] = [
  {
    name: 'expenses_import',
    description:
      'Import business expenses from CSV text. Header row: date, amount, category, vendor, note (amount in dollars like ' +
      '12.50; date YYYY-MM-DD or M/D/YYYY; category an expense category id or label such as supplies or "Shipping ' +
      'supplies"; car_truck is never importable, it is mileage). ALWAYS call with commit false first (the default): it ' +
      'answers every row with its errors and whether it duplicates an expense already in the books (same date, amount ' +
      'and vendor) or an earlier row. Show the user the summary, then call again with commit true to import the valid ' +
      'new rows (source csv). books:write.',
    inputSchema: {
      type: 'object',
      properties: {
        csv: { type: 'string', description: 'The CSV text, header row first. At most 1 MB and 2,000 rows.' },
        commit: { type: 'boolean', description: 'false (default) = preview only; true = import.' },
        defaultCategory: { type: 'string', description: 'Category id for rows whose category cell is empty.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['csv'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as { idempotencyKey?: string } & Record<string, unknown>;
      return apiPost('/v1/books/expenses/import', body, idempotencyKey);
    },
  },
  {
    name: 'get_receipt_inbox',
    description:
      'The seller\'s receipt inbox: the receipts+<token>@email.crossly.net address they email or forward receipts to, ' +
      'whether it is on, how many receipts wait for review, and when the last arrived. analytics:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/books/receipt-inbox'),
  },
  {
    name: 'list_inbox_receipts',
    description:
      'Receipts emailed to the receipt inbox, newest first: sender, subject, the pre-filled vendor, amount in integer ' +
      'CENTS, date and suggested Schedule C category, and the attachment link. Nothing is in the books until accepted ' +
      '(accept_receipt). Paged. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['pending', 'accepted', 'dismissed'],
          description: 'pending (default) = waiting for review.',
        },
        page: { type: 'integer', minimum: 1, description: '1-indexed page. Default 1.' },
        size: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page, at most 100. Default 25.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/books/receipt-inbox/receipts', { status: args.status, page: args.page, size: args.size }),
  },
  {
    name: 'accept_receipt',
    description:
      'Book a pending receipt as one expense (source email, the attachment kept as its receipt). Fields given replace ' +
      'the pre-fill; confirm amount and category with the user first. Accepting twice answers the same expense. ' +
      'books:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The receipt id (from list_inbox_receipts).' },
        date: { type: 'string', description: 'Expense date, YYYY-MM-DD.' },
        amountCents: { type: 'integer', minimum: 0, description: 'Amount in integer CENTS (1999 = $19.99).' },
        category: { type: 'string', description: 'Expense category id (see add_expense). Default the suggested one.' },
        vendor: { type: ['string', 'null'], description: 'Who was paid.' },
        description: { type: ['string', 'null'], description: 'What it was for.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as { id: string; idempotencyKey?: string } & Record<string, unknown>;
      return apiPost(`/v1/books/receipt-inbox/receipts/${enc(String(id))}/accept`, body, idempotencyKey);
    },
  },
  {
    name: 'dismiss_receipt',
    description: 'Dismiss a pending receipt so it never reaches the books (not an expense, spam, personal). books:write.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The receipt id (from list_inbox_receipts).' }, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/books/receipt-inbox/receipts/${enc(String(args.id))}/dismiss`, {}, args.idempotencyKey as string | undefined),
  },
];
