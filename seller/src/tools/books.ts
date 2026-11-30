/**
 * Books & tax tools over /v1/books (docs/ANALYTICS-BOOKS.md, ANALYTICS-API §9): one P&L on the Schedule C lines,
 * the sale rows behind it, expenses, 1099-K reconciliation and the tax profile. Mileage stays in tax.ts.
 *
 * Reads: analytics:read (or tax:read); the tax profile (EIN, address): tax:read (or books:write); writes: books:write.
 */
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from './types.js';

const enc = encodeURIComponent;

const PERIODS = [
  'fy',
  'ytd',
  'q1',
  'q2',
  'q3',
  'q4',
  'm01',
  'm02',
  'm03',
  'm04',
  'm05',
  'm06',
  'm07',
  'm08',
  'm09',
  'm10',
  'm11',
  'm12',
];
const YEAR_PROP = {
  type: 'integer',
  minimum: 2020,
  maximum: 2099,
  description: 'Tax year as 4 digits (e.g. 2026). Default the current year.',
};
const PERIOD_PROP = {
  type: 'string',
  enum: PERIODS,
  description:
    'fy = the full year (default); ytd = Jan 1 to today; q1-q4 = a calendar quarter; m01-m12 = one month. Boundaries are in the tax-profile time zone.',
};
const CATEGORY_DESCRIPTION =
  'Expense category id (Schedule C line): advertising (8), fees_commissions (10), contract_labor (11), insurance (15), interest_other (16b), ' +
  'legal_professional (17), office (18), rent_storage (20b), repairs (21), supplies (22), shipping_supplies (22), ' +
  'taxes_licenses (23), travel (24a), meals (24b, 50%), utilities (25), software_subscriptions (27a), postage (27a), ' +
  'other (27a), inventory_purchases (stock bought for resale: cost of goods, line 4 on cash books, Part III line 36 ' +
  'on accrual books). Not car_truck: line 9 is computed from mileage (log_mileage).';

const EXPENSE_FIELDS = {
  date: { type: 'string', description: 'Expense date, YYYY-MM-DD.' },
  amountCents: { type: 'integer', minimum: 0, description: 'Amount in integer CENTS (1999 = $19.99).' },
  category: { type: 'string', description: CATEGORY_DESCRIPTION },
  vendor: { type: ['string', 'null'], description: 'Who was paid, up to 200 characters.' },
  description: { type: ['string', 'null'], description: 'What it was for, up to 2000 characters.' },
  receiptUrl: { type: ['string', 'null'], description: 'An http(s) link to the receipt.' },
  recurring: {
    type: ['string', 'null'],
    enum: ['monthly', 'yearly', null],
    description: 'monthly / yearly = repeats from date (expanded inside each period); null = one-off.',
  },
  recurringUntil: {
    type: ['string', 'null'],
    description: 'Last date a recurring expense repeats, YYYY-MM-DD; null = open-ended.',
  },
};

export const booksTools: ToolDef[] = [
  {
    name: 'get_books',
    operation: 'getBook',
    description:
      'The profit and loss for a year and period, on the Schedule C lines: income (L1 gross receipts before refunds, ' +
      'L2 returns and allowances = refunds, L3 net), COGS (L4, detail in Part III: beginning and ending inventory from ' +
      'snapshots, purchases, and sold units with no cost), gross profit (L5), expenses (L9 car and truck = miles x the ' +
      'IRS rate, L10 marketplace fees, postage and labels, and each expense category with a total), net profit (L31); ' +
      'KPIs with deltas vs the same period last year; a monthly table; per marketplace sales, fees, effective fee ' +
      'rate, net, margin, tax collected and whether a 1099-K is expected; estimated tax (SE tax, set-aside, quarterly ' +
      'due dates; an estimate, not advice); and sales tax collected by marketplaces. Only completed sales carry money; ' +
      'pending ones are in health. Money in integer CENTS. Use for "what did I make this year / this quarter" and tax ' +
      'prep; get_schedule_c is the same numbers as Schedule C JSON. `method` is the accounting method of the tax profile ' +
      'every number is on: cash = revenue when paid out and inventory cost when bought (COGS is one Inventory ' +
      'purchases line); accrual = revenue when sold, cost when sold, refunds on their own day. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        year: YEAR_PROP,
        period: PERIOD_PROP,
        tz: { type: 'string', description: 'IANA zone override; default the tax-profile zone.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/books', { year: args.year, period: args.period, tz: args.tz }),
  },
  {
    name: 'list_book_transactions',
    operation: 'getBookTransaction',
    description:
      'The sale rows behind any P&L line, newest first: date, platform, order id, title, status, gross, refunded, ' +
      'kept, fee and whether it is exact or estimated, shipping cost and charged, COGS, app share, tax collected, ' +
      'currency and net, in integer CENTS. Use to explain or audit a number from get_books. Paged. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        year: YEAR_PROP,
        period: PERIOD_PROP,
        platform: { type: 'string', description: 'Only this platform id.' },
        status: {
          type: 'string',
          enum: ['completed', 'cancelled', 'refunded', 'pending', 'all'],
          description:
            'completed = counted in income; cancelled = listed, no money; refunded = with a refund; pending = details not in yet (no money); all (default).',
        },
        page: { type: 'integer', minimum: 1, description: '1-indexed page. Default 1.' },
        size: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page, at most 100. Default 50.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/books/transactions', {
        year: args.year,
        period: args.period,
        platform: args.platform,
        status: args.status,
        page: args.page,
        size: args.size,
      }),
  },
  {
    name: 'list_expenses',
    operation: 'getBookExpense',
    description:
      'Logged business expenses in a year and period (recurring ones expanded into each occurrence), with category, ' +
      'Schedule C line, vendor and amount in integer CENTS. Each row carries source (manual, sourcing_log, ads, ' +
      'funding_interest, grading...), sourceRef (the charge it came from) and crossly: true for a row Crossly posted for ' +
      'its own charge (ad spend, Funding interest, grading fees), which is read-only. Paged. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        year: YEAR_PROP,
        period: PERIOD_PROP,
        category: { type: 'string', description: CATEGORY_DESCRIPTION },
        page: { type: 'integer', minimum: 1, description: '1-indexed page. Default 1.' },
        size: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page, at most 100. Default 25.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/books/expenses', {
        year: args.year,
        period: args.period,
        category: args.category,
        page: args.page,
        size: args.size,
      }),
  },
  {
    name: 'add_expense',
    operation: 'createBookExpense',
    description:
      'Log a business expense (supplies, software, storage, postage...). It lands on its Schedule C line in get_books. ' +
      'Confirm the amount and category with the user first. Crossly already records its own charges (ads, Funding ' +
      'interest, grading): the reply possibleDuplicateOf names a Crossly row this may repeat; tell the user. books:write.',
    inputSchema: {
      type: 'object',
      properties: { ...EXPENSE_FIELDS, ...IDEMPOTENCY_PROP },
      required: ['date', 'amountCents', 'category'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as { idempotencyKey?: string } & Record<string, unknown>;
      return apiPost('/v1/books/expenses', body, idempotencyKey);
    },
  },
  {
    name: 'update_expense',
    operation: 'updateBookExpense',
    description:
      'Change a logged expense. Only the fields given change. A row Crossly posted (crossly: true) is read-only (409). books:write.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The expense id (from list_expenses).' },
        ...EXPENSE_FIELDS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...patch } = args as { id: string; idempotencyKey?: string } & Record<
        string,
        unknown
      >;
      return apiPatch(`/v1/books/expenses/${enc(id)}`, patch, idempotencyKey);
    },
  },
  {
    name: 'delete_expense',
    operation: 'deleteBookExpense',
    description:
      'Delete a logged expense; it leaves the P&L and every export. Confirm first. A row Crossly posted (crossly: true) is read-only (409). books:write.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The expense id (from list_expenses).' }, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(`/v1/books/expenses/${enc(String(args.id))}`, args.idempotencyKey as string | undefined),
  },
  {
    name: 'get_1099k_reconciliation',
    operation: 'getBook1099k',
    description:
      'For a tax year, per marketplace: the gross the marketplace reported on its 1099-K (as recorded with ' +
      'record_1099k), the gross Crossly computed from your sales, the difference, transaction count, and whether a ' +
      'form is expected (federal threshold: over $20,000 AND over 200 transactions; some states are lower). A ' +
      'difference usually means refunds, cancelled orders or sales outside Crossly: explain, do not alarm. ' +
      'analytics:read.',
    inputSchema: { type: 'object', properties: { year: YEAR_PROP }, additionalProperties: false },
    handler: (args) => apiGet('/v1/books/1099k', { year: args.year }),
  },
  {
    // No `operation` until the generate lane publishes GET /v1/books/nexus in the OpenAPI operation table.
    name: 'get_sales_tax_nexus',
    description:
      'Sales-tax economic nexus for the seller\'s DIRECT channels (Crossly storefront, wholesale, POS, live, their ' +
      'own web stores; marketplaces collect their own tax and are not counted): per ship-to state, taxable sales ' +
      'and transactions over the trailing 12 months and the calendar year, the state threshold (as of 2026), ' +
      'progress (1 = reached) and status (below, approaching at 80%, over). Exempt resale-certificate sales, ' +
      'Crossly-collected sales and sales outside the US are reported separately. Money in integer CENTS. Over a ' +
      'threshold means "check whether to register there", never a tax ruling: say so. analytics:read or tax:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/books/nexus'),
  },
  {
    name: 'record_1099k',
    operation: 'updateBook1099k',
    description:
      "Record (or replace) what one marketplace reported on its 1099-K for a year. Answers the year's reconciliation (as get_1099k_reconciliation). An unknown platform id is rejected. books:write.",
    inputSchema: {
      type: 'object',
      properties: {
        year: { type: 'integer', minimum: 2020, maximum: 2099, description: 'The tax year the form covers.' },
        platform: { type: 'string', description: 'The marketplace platform id, e.g. ebay.' },
        grossReportedCents: {
          type: 'integer',
          minimum: 0,
          description: 'Gross amount on the form (box 1a) in integer CENTS.',
        },
        transactionsReported: {
          type: ['integer', 'null'],
          minimum: 0,
          description: 'Number of transactions on the form, if printed.',
        },
        notes: { type: ['string', 'null'], description: 'Free notes, up to 2000 characters.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['year', 'platform', 'grossReportedCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as { idempotencyKey?: string } & Record<string, unknown>;
      return apiPut('/v1/books/1099k', body, idempotencyKey);
    },
  },
  {
    name: 'get_tax_profile',
    operation: 'getBookTaxProfile',
    description:
      'The tax profile behind get_books: time zone for period boundaries, filing status, state, set-aside rate and ' +
      'federal / state rate assumptions (basis points), accounting method, and business name, EIN and address. ' +
      'Contains the EIN: do not repeat it unless asked. tax:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/books/tax-profile'),
  },
  {
    name: 'update_tax_profile',
    operation: 'updateBookTaxProfile',
    description: 'Update the tax profile. Fields left out are unchanged. Confirm with the user first. books:write.',
    inputSchema: {
      type: 'object',
      properties: {
        timezone: {
          type: 'string',
          description: 'IANA zone the books use for period boundaries, e.g. America/Chicago.',
        },
        filingStatus: {
          type: ['string', 'null'],
          enum: ['single', 'married_joint', 'married_separate', 'head_of_household', null],
          description: 'Federal filing status, used for the income-tax estimate; null clears it.',
        },
        state: { type: ['string', 'null'], description: '2-letter state code, e.g. CA; null clears it.' },
        setAsideRateBps: {
          type: 'integer',
          minimum: 0,
          maximum: 10000,
          description: 'Share of profit to set aside, in basis points (2500 = 25%).',
        },
        federalRateBps: {
          type: ['integer', 'null'],
          minimum: 0,
          maximum: 10000,
          description: 'Assumed federal income-tax rate in basis points; null = not estimated.',
        },
        stateRateBps: {
          type: ['integer', 'null'],
          minimum: 0,
          maximum: 10000,
          description: 'Assumed state income-tax rate in basis points; null = not estimated.',
        },
        accountingMethod: { type: 'string', enum: ['cash', 'accrual'], description: 'cash (default) or accrual.' },
        businessName: { type: ['string', 'null'], description: 'Business name for Schedule C; null clears it.' },
        ein: { type: ['string', 'null'], description: 'Employer identification number; null clears it.' },
        address: { type: ['string', 'null'], description: 'Business address, one string; null clears it.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as { idempotencyKey?: string } & Record<string, unknown>;
      return apiPut('/v1/books/tax-profile', body, idempotencyKey);
    },
  },
];
