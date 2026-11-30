import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Stock counts (cycle count / stock-take): a count snapshots what the books expect in one location, one label or the
 * whole store; the seller scans what is really there in the dashboard or the seller app. These tools read counts and
 * their variance and apply one as a recount.
 */
export const stockCountsTools: ToolDef[] = [
  {
    name: 'list_stock_counts',
    description:
      'List the store\'s stock counts, newest first. Each has a `scope` (location, label or all) with its ' +
      '`scopeValue`, a `status` (open = scanning, reviewing, applied, cancelled), how many items it covers ' +
      '(`itemLines`) and how many were counted so far (`countedLines`).',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'reviewing', 'applied', 'cancelled'], description: 'Only counts in this status.' },
        limit: { type: 'number', description: 'At most this many (1-200, default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const query: Record<string, string> = {};
      if (typeof args.status === 'string') query.status = args.status;
      if (typeof args.limit === 'number') query.limit = String(args.limit);
      return apiGet('/v1/inventory/stock-counts', Object.keys(query).length > 0 ? query : undefined);
    },
  },
  {
    name: 'get_stock_count',
    description:
      'Get one stock count with its lines: one per item (`unitId` null) with `expectedQty` (what the books expected ' +
      'in the scope) and `countedQty`, and one per identified unit (`unitId` set). `countedAt` null means nobody ' +
      'counted that line yet; `unexpected` lines were scanned here but belong elsewhere and are never applied.',
    inputSchema: {
      type: 'object',
      properties: { countId: { type: 'string', description: 'UUID of the stock count, from list_stock_counts (`id`).' } },
      required: ['countId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/inventory/stock-counts/${encodeURIComponent(args.countId as string)}`),
  },
  {
    name: 'get_stock_count_variance',
    description:
      'What a stock count found against the books: item rows worst first with `variance` (counted minus expected) ' +
      'and `kind` (missing, short, over, unexpected, uncounted, match), `missingUnits` (identified units expected and ' +
      'not scanned) and `totals`. Read this before apply_stock_count and tell the seller what will change.',
    inputSchema: {
      type: 'object',
      properties: { countId: { type: 'string', description: 'UUID of the stock count.' } },
      required: ['countId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/inventory/stock-counts/${encodeURIComponent(args.countId as string)}/variance`),
  },
  {
    name: 'apply_stock_count',
    description:
      'Apply a stock count as a recount: every item whose count differs from the books moves by counted minus ' +
      'expected on its available stock, and the new quantities are pushed to every marketplace (a drop to 0 ends ' +
      'listings). This changes live stock: do it only when the seller asked, after showing them ' +
      'get_stock_count_variance. Items nobody counted count as 0 unless `onlyCounted` is true. Returns 409 ' +
      '`stock_count_closed` when the count was already applied or cancelled. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        countId: { type: 'string', description: 'UUID of the stock count.' },
        markMissingLost: {
          type: 'boolean',
          description: 'Mark identified units (serials) expected here and never scanned as lost. Default false.',
        },
        onlyCounted: {
          type: 'boolean',
          description: 'Leave items nobody scanned or typed alone (a partial count). Default false.',
        },
        syncMarketplaces: { type: 'boolean', description: 'Push the new quantities to the marketplaces. Default true.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['countId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { countId, idempotencyKey, ...body } = args as Record<string, unknown> & { countId: string; idempotencyKey?: string };
      return apiPost(`/v1/inventory/stock-counts/${encodeURIComponent(countId)}/apply`, body, idempotencyKey);
    },
  },
];
