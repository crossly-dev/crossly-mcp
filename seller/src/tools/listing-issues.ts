import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const TYPES = [
  'sold_but_live',
  'partially_delisted',
  'qty_mismatch',
  'price_drift',
  'missing_sku',
  'publish_failed',
  'stale_sync',
  'unlinked_live',
  'platform_hidden',
  'ebay_multi_variation',
];

/**
 * The listing issues queue (feature listing-issues-center): what needs attention across the seller's inventory, each
 * issue with one fix. Read it, then fix (or dismiss) the issues one by one.
 */
export const listingIssuesTools: ToolDef[] = [
  {
    name: 'get_listing_issues',
    description:
      "What needs attention across the seller's listings, most severe first. Each issue: `key`, `type` (one of " +
      `${TYPES.join(', ')}), \`severity\`, \`listingId\`, \`listingTitle\`, \`platform\`, \`reason\` and \`fix\` ` +
      '({ verb, label }: delist, push_quantity, apply_price, add_sku, retry_publish, check_status, link_inventory, resolve_variations). ' +
      'qty_mismatch carries listedQuantity / expectedQuantity; price_drift listedPrice / suggestedPrice / currency. ' +
      '`meta.counts` = open issues per type. Fix one with fix_listing_issue, set one aside with dismiss_listing_issue.',
    inputSchema: {
      type: 'object',
      properties: {
        type: { type: 'string', enum: ['all', ...TYPES], description: 'One issue type, or all (default).' },
        listingId: { type: 'string', description: "Only this listing's issues." },
        page: { type: 'number', description: 'Page number, from 1.' },
        limit: { type: 'number', description: 'Issues per page (1-100, default 25).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as Record<string, unknown>;
      const query: Record<string, string> = {};
      for (const k of ['type', 'listingId']) if (typeof a[k] === 'string') query[k] = a[k] as string;
      for (const k of ['page', 'limit']) if (typeof a[k] === 'number') query[k] = String(a[k]);
      return apiGet('/v1/listings/issues', Object.keys(query).length > 0 ? query : undefined);
    },
  },
  {
    name: 'fix_listing_issue',
    description:
      "Run one issue's fix (its `fix.verb`). delist takes a live listing down and apply_price changes a marketplace " +
      'price: do those when the seller asked, or the item is sold out. Returns { status, message }: `queued` (sent to ' +
      'the marketplace), `done`, or `cleared` (nothing left to fix). add_sku cannot be run here (400 manual_fix): ' +
      'tell the seller to add a SKU; resolve_variations neither: use get_ebay_variations / resolve_ebay_variations. ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'The issue key (from get_listing_issues).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['key'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { key, idempotencyKey } = args as { key: string; idempotencyKey?: string };
      return apiPost(`/v1/listings/issues/${encodeURIComponent(key)}/fix`, {}, idempotencyKey);
    },
  },
  {
    name: 'dismiss_listing_issue',
    description:
      'Set one issue aside for 7 or 30 days, or for good ("forever"): it leaves the queue while that lasts. Only ' +
      'when the seller says the issue is expected.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'The issue key (from get_listing_issues).' },
        days: {
          description: '7, 30 or "forever".',
          oneOf: [
            { type: 'number', enum: [7, 30] },
            { type: 'string', enum: ['forever'] },
          ],
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['key', 'days'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { key, days, idempotencyKey } = args as { key: string; days: 7 | 30 | 'forever'; idempotencyKey?: string };
      return apiPost(`/v1/listings/issues/${encodeURIComponent(key)}/dismiss`, { days }, idempotencyKey);
    },
  },
  {
    name: 'get_ebay_variations',
    description:
      'For an ebay_multi_variation issue (an eBay listing with sizes/colours that Crossly holds as one listing, so ' +
      "eBay refuses its price and stock updates): the eBay listing's variations, read live — each with `sku`, " +
      '`specifics` ({ Size: "M" }), `label`, `price`, `currency`, `available` and `pictureUrl` — plus ' +
      '`splitBlockedReason` (why a split cannot run, or null). Show them to the seller before resolve_ebay_variations.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'The ebay_multi_variation issue key (from get_listing_issues).' },
      },
      required: ['key'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { key } = args as { key: string };
      return apiGet(`/v1/listings/issues/${encodeURIComponent(key)}/ebay-variations`);
    },
  },
  {
    name: 'resolve_ebay_variations',
    description:
      'Resolve an ebay_multi_variation issue, only as the seller chose: action `split` makes the listing a ' +
      'variation group with one option per eBay variation (prices and stock from eBay; the listing itself becomes the ' +
      'first option); action `pick` with `sku` says the listing is that one variation (its SKU is sent with every ' +
      'update). Returns { message, groupListingId? , sku? }. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'The ebay_multi_variation issue key (from get_listing_issues).' },
        action: { type: 'string', enum: ['split', 'pick'], description: 'split into variations, or pick one.' },
        sku: { type: 'string', description: 'pick: the variation SKU (from get_ebay_variations).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['key', 'action'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { key, action, sku, idempotencyKey } = args as {
        key: string;
        action: 'split' | 'pick';
        sku?: string;
        idempotencyKey?: string;
      };
      const body = action === 'pick' ? { action, sku } : { action };
      return apiPost(`/v1/listings/issues/${encodeURIComponent(key)}/ebay-variations`, body, idempotencyKey);
    },
  },
];
