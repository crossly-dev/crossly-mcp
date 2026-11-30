import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { mileagePlaceTools } from './mileage-places.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/** Round trip, saved places and the sourcing receipt: on log_mileage and update_mileage alike. */
const TRIP_DEPTH_PROPS = {
  roundTrip: {
    type: 'boolean',
    description:
      'There and back. When true, `miles` is ONE WAY and the stored (deducted) total is twice it. On update, ' +
      'toggling it without `miles` keeps the one-way leg and recomputes the total.',
  },
  fromPlaceId: {
    type: 'string',
    description: 'Optional saved-place UUID (list_mileage_places) the trip starts at; fills startLocation when that is omitted.',
  },
  toPlaceId: {
    type: 'string',
    description: 'Optional saved-place UUID (list_mileage_places) the trip goes to; fills endLocation when that is omitted.',
  },
  sourcingLogRef: {
    type: 'string',
    description:
      'Optional sourcing-receipt ref (`sourcingLogRef` from suggest_mileage_from_sourcing) this trip was driven for. ' +
      'One trip per receipt: a second is a 409.',
  },
} as const;

export const taxTools: ToolDef[] = [
  ...mileagePlaceTools,
  {
    name: 'list_mileage',
    operation: 'listMileage',
    description:
      "List the seller's mileage entries (sourcing trips, store runs, etc.). Use this for tax-prep " +
      'questions or to audit a year of driving.',
    inputSchema: {
      type: 'object',
      properties: {
        year: {
          type: 'integer',
          description:
            'Calendar tax year to scope to, as a 4-digit integer (e.g. 2025) — NOT a date string. Only ' +
            'trips dated Jan 1 - Dec 31 of that year come back; omit for every year. get_mileage_summary ' +
            'has the per-year total and deduction.',
        },
        from: {
          type: 'string',
          description:
            'YYYY-MM-DD, inclusive: only trips on or after this date (e.g. a quarter or the period of a Books ' +
            'car-and-truck amount). Combines with year and to; from must be on or before to.',
        },
        to: { type: 'string', description: 'YYYY-MM-DD, inclusive: only trips on or before this date.' },
        page: {
          type: 'integer',
          minimum: 1,
          default: 1,
          description:
            '1-indexed page number (offset = (page-1)*limit). Increment to walk older entries; ' +
            'rows are ordered by trip date, newest first. Default 1.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 500,
          default: 100,
          description:
            'Mileage entries per page. Default 100; the server caps it at 500 (a larger value is ' +
            'clamped, not rejected). pagination.total in the response is the full count.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/mileage', { year: args.year, from: args.from, to: args.to, page: args.page, limit: args.limit }),
  },
  {
    name: 'get_mileage_summary',
    operation: 'getMileageSummary',
    description:
      'Annual mileage summary: total miles + the IRS standard-mileage deduction in USD. Use for "how much ' +
      'can I deduct for driving this year?" Returns `{ year, ratePerMile, rates, totalMiles, deduction, ' +
      'deductionCents, entryCount }`. Each trip is priced at the IRS rate on its own date, so a year with a ' +
      'mid-year rate change (2026 has two rates, both listed in `rates`) is exact.',
    inputSchema: {
      type: 'object',
      properties: {
        year: {
          type: 'integer',
          description:
            'US calendar tax year as a 4-digit integer (e.g. 2025) — NOT a date string. Selects the ' +
            'Jan 1 - Dec 31 window the trips are summed over AND the IRS standard business-mileage ' +
            'rates applied (the January rate is `ratePerMile`; every rate in force that year is in `rates`, ' +
            'USD per mile; quote those rather than remembered ones). Defaults to the current calendar year. ' +
            '`deduction` is USD dollars; `deductionCents` is the same amount in cents.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/mileage/summary', { year: args.year }),
  },
  {
    name: 'get_schedule_c',
    operation: 'getTaxScheduleC',
    description:
      "Schedule C summary for the seller's reselling business for a tax year, from the same P&L as get_books: " +
      'line 1 gross receipts (completed sales, before refunds), line 2 returns and allowances (refunds, counted ' +
      'once), line 3 net, COGS in Part III (lines 4-5, not an expense), car and truck (line 9, mileage x the IRS ' +
      'rate), marketplace fees, postage, your logged expenses on their lines, and net profit (line 31). Use when ' +
      'the user asks "how much did I net in 2024" or for end-of-year prep; get_books gives the same numbers by ' +
      'quarter or month with the monthly and per-marketplace tables. PDF / CSV downloads are only on the web app ' +
      '(Analytics, Books, Exports), not the API surface — flag that to the user if asked.',
    inputSchema: {
      type: 'object',
      properties: {
        year: {
          type: 'integer',
          description:
            'US calendar tax year as a 4-digit integer (e.g. 2024) — NOT a date string. Selects the ' +
            'Jan 1 - Dec 31 window every Schedule C line is computed over (IRS Form 1040 Schedule C, ' +
            'US sole-proprietor scheme). Defaults to the CURRENT calendar year (as get_books ' +
            'does); pass last year explicitly when preparing the return being filed. All money in the ' +
            'response is USD dollars, not cents.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/tax/schedule-c', { year: args.year }),
  },
  {
    name: 'log_mileage',
    operation: 'createMileage',
    description:
      'Log a business mileage trip — a sourcing run, a post-office drop, a thrift haul. The deduction is ' +
      "computed from the year's IRS rate at read time, so do NOT pass a dollar amount; miles and a purpose " +
      'are what matter. Ask the user for the purpose in their own words: it is what substantiates the ' +
      'deduction if they are ever asked to.',
    inputSchema: {
      type: 'object',
      properties: {
        date: {
          type: 'string',
          description:
            'Trip date as an ISO calendar date, exactly YYYY-MM-DD (e.g. "2025-03-14"). A timestamp ' +
            'or any other format is rejected by the server regex. This date alone decides which tax ' +
            'year the trip lands in for get_mileage_summary / get_schedule_c.',
        },
        miles: {
          type: 'number',
          description:
            'Distance driven, in MILES (not kilometres, and never a dollar figure — the deduction is ' +
            "derived from the year's IRS rate at read time). Must be > 0 and <= 10000; decimals are " +
            'fine (e.g. 12.4).',
        },
        purpose: {
          type: 'string',
          description:
            "Why the trip was made, in the seller's own words, e.g. 'sourcing at Goodwill' — this is " +
            'the substantiation if the deduction is ever questioned. Required, 1-200 characters.',
        },
        startLocation: {
          type: 'string',
          description:
            'Optional free-text origin of the trip (e.g. "Home" or "123 Main St, Austin TX"). Max 200 ' +
            'characters. Not geocoded and not used to compute miles — purely a record for the audit trail.',
        },
        endLocation: {
          type: 'string',
          description:
            'Optional free-text destination of the trip (e.g. "Goodwill on Burnet"). Max 200 characters. ' +
            'Not geocoded and not used to compute miles.',
        },
        notes: {
          type: 'string',
          description:
            'Optional free-text memo kept with the entry (context, receipts, who was along). Max 2000 ' +
            'characters. Does not affect the deduction.',
        },
        ...TRIP_DEPTH_PROPS,
        repeatWeeklyUntil: {
          type: 'string',
          description:
            'Optional YYYY-MM-DD: also log the same trip every 7 days after `date` up to and including this date ' +
            '(at most 53 trips, never past today). Confirm the count with the user first.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['date', 'miles', 'purpose'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/mileage', args),
  },
  {
    name: 'update_mileage',
    operation: 'updateMileage',
    description:
      'Amend a logged trip. Only the fields you pass change. Use list_mileage first to get the id — and ' +
      'show the user the current values before editing a tax record.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Mileage entry UUID from list_mileage.' },
        date: {
          type: 'string',
          description:
            'New trip date, exactly YYYY-MM-DD (e.g. "2025-03-14"). Omit to leave unchanged. Changing ' +
            "it can move the trip into a different tax year, which restates that year's deduction.",
        },
        miles: {
          type: 'number',
          description:
            'New distance in MILES (not kilometres, never dollars); > 0 and <= 10000, decimals allowed. ' +
            'Omit to leave unchanged. Replaces the old value — it is not added to it.',
        },
        purpose: {
          type: 'string',
          description:
            'New business purpose, 1-200 characters. Omit to leave unchanged. This is the text that ' +
            "substantiates the deduction, so prefer the seller's own wording.",
        },
        startLocation: {
          type: 'string',
          description: 'New free-text trip origin, max 200 characters. Omit to leave unchanged.',
        },
        endLocation: {
          type: 'string',
          description: 'New free-text trip destination, max 200 characters. Omit to leave unchanged.',
        },
        notes: {
          type: 'string',
          description: 'New free-text memo, max 2000 characters. Omit to leave unchanged.',
        },
        ...TRIP_DEPTH_PROPS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as Record<string, unknown>;
      return apiPatch(`/v1/mileage/${encodeURIComponent(id as string)}`, body);
    },
  },
  {
    name: 'delete_mileage',
    operation: 'deleteMileage',
    description:
      'Delete a logged trip. IRREVERSIBLE, and it is a tax record rather than a draft — confirm with the ' +
      'user, quoting the date/miles/purpose, before calling this.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            'UUID of the mileage entry to delete, from list_mileage. Must belong to the calling ' +
            "seller — another user's id 404s. Deleting removes the trip from every later " +
            'get_mileage_summary and get_schedule_c for that tax year.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/mileage/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'get_crossly_tax_collection',
    operation: 'listTaxCrosslyCollects',
    description:
      'Where Crossly itself collects and remits sales tax as the marketplace facilitator TODAY, from its active ' +
      'Stripe Tax registrations (US states by code, other countries by ISO code). Anywhere not listed, Crossly ' +
      'collects nothing on a Crossly marketplace sale, and a seller with their own obligation there may owe it. ' +
      'The list changes when Crossly registers somewhere; never assume it.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/tax/crossly-collects'),
  },
  {
    name: 'get_sales_tax_summary',
    operation: 'getTaxSalesTax',
    description:
      "The seller's Crossly marketplace sales where Crossly did NOT collect sales tax, grouped by jurisdiction " +
      '(count, gross excl. tax, first/last sale), each with a reason and `mayOwe` (true = the seller may owe it if ' +
      'they are required to collect there), plus what Crossly did collect and where it collects today. ' +
      'Disclosure only: never tell the seller an amount owed or that they owe it — say "may owe; check your ' +
      'state\'s rules". Only Crossly marketplace sales, not eBay/Poshmark/etc.',
    inputSchema: {
      type: 'object',
      properties: {
        from: {
          type: 'string',
          description: 'Window start, YYYY-MM-DD (inclusive). Default: 1 January this year (UTC).',
        },
        to: { type: 'string', description: 'Window end, YYYY-MM-DD (inclusive). Default: now.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/tax/sales-tax', { from: args.from, to: args.to }),
  },
  {
    name: 'list_sales_tax_not_collected',
    operation: 'listTaxSalesTaxNotCollected',
    description:
      'The individual Crossly marketplace sales Crossly did not collect sales tax on, newest first: sold at, ' +
      'order, jurisdiction, sourced at (buyer ship-to, or the seller location for a pickup), reason, mayOwe, ' +
      'gross excl. tax and shipping. Use get_sales_tax_summary for the per-jurisdiction totals.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'Window start, YYYY-MM-DD (inclusive). Default: 1 January this year.' },
        to: { type: 'string', description: 'Window end, YYYY-MM-DD (inclusive). Default: now.' },
        page: { type: 'integer', minimum: 1, description: '1-based page. Default 1.' },
        limit: { type: 'integer', minimum: 1, maximum: 500, description: 'Page size, max 500. Default 100.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/tax/sales-tax/not-collected', { from: args.from, to: args.to, page: args.page, limit: args.limit }),
  },
  {
    name: 'get_order_sales_tax',
    operation: 'getOrderSalesTax',
    description:
      'One Crossly marketplace order: who collected its sales tax (crossly | not_collected), why not, the ' +
      'jurisdiction, the amount Crossly collected, and the exact seller-facing notice. 404 for an order that is ' +
      "not one of the seller's Crossly sales (other marketplaces collect their own tax).",
    inputSchema: {
      type: 'object',
      properties: { orderId: { type: 'string', description: 'UUID of the order, from list_orders.' } },
      required: ['orderId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { orderId } = args as { orderId: string };
      return apiGet(`/v1/orders/${encodeURIComponent(orderId)}/sales-tax`);
    },
  },
];
