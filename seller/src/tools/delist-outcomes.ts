import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const CODES = [
  'delisted',
  'delisted_after_offer_cancel',
  'qty_decremented',
  'not_listed',
  'already_delisted',
  'disabled_by_policy',
  'failed_connection',
  'failed_unexpected',
  'pending',
];

/**
 * The delist outcomes ledger: per sale, what happened on every other marketplace the item was on. The guard against
 * double sales: find the failed ones and retry them (or tell the seller to reconnect).
 */
export const delistOutcomesTools: ToolDef[] = [
  {
    name: 'list_delist_outcomes',
    description:
      'Sales newest first (the last 60 days by default), each with what happened on every OTHER marketplace the ' +
      `item was on: \`outcomes[]\` of { platform, accountSlot, code, at, error, attempt }, code one of ${CODES.join(', ')}. ` +
      'Also `soldOn`, `qtySold`, `qtyRemaining`. `status: failed` lists only sales with a failed delist, which may ' +
      'still be buyable on that marketplace with no stock behind it: retry those with retry_delist_outcome ' +
      '(failed_connection means the seller must reconnect that marketplace first).',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['all', 'failed', 'pending', 'done'], description: 'Sale-level filter.' },
        from: { type: 'string', description: 'Only sales from this time on (ISO date or date-time).' },
        listingId: { type: 'string', description: "Only this listing's sales." },
        page: { type: 'number', description: 'Page number, from 1.' },
        limit: { type: 'number', description: 'Sales per page (1-100, default 25).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as Record<string, unknown>;
      const query: Record<string, string> = {};
      for (const k of ['status', 'from', 'listingId']) if (typeof a[k] === 'string') query[k] = a[k] as string;
      for (const k of ['page', 'limit']) if (typeof a[k] === 'number') query[k] = String(a[k]);
      return apiGet('/v1/listings/delist-outcomes', Object.keys(query).length > 0 ? query : undefined);
    },
  },
  {
    name: 'retry_delist_outcome',
    description:
      "Send one sale's failed delist on a marketplace again. Returns { code, message }: `pending` when sent, " +
      '`already_delisted` when the listing is no longer live there. This takes a live listing down: do it when the ' +
      'seller asked, or the item is sold out. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        saleId: { type: 'string', description: 'UUID of the sale (from list_delist_outcomes).' },
        platform: { type: 'string', description: 'The marketplace whose delist failed.' },
        accountSlot: { type: 'number', description: 'The account on that marketplace, when there are several.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['saleId', 'platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { saleId, platform, accountSlot, idempotencyKey } = args as {
        saleId: string;
        platform: string;
        accountSlot?: number;
        idempotencyKey?: string;
      };
      return apiPost(
        `/v1/listings/delist-outcomes/${encodeURIComponent(saleId)}/retry`,
        { platform, ...(typeof accountSlot === 'number' ? { accountSlot } : {}) },
        idempotencyKey,
      );
    },
  },
];
