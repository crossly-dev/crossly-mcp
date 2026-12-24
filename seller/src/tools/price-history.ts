import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { priceDealsTools } from './price-deals.js';
import { priceDepthTools } from './price-depth.js';
import { priceFactsLookupTools } from './price-facts-lookup.js';
import { priceListsTools } from './price-lists.js';
import { priceListingsTools } from './price-listings.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Price history (docs/PRICE-HISTORY.md "Public API"): the price of an item over time, the seller's price watchlist, its
 * alert rules and the "same item?" matches. PRIVACY: everything here is the signed-in seller's OWN account (their
 * watchlist, rules and matches; `ownSold` is their own browser's sold-listing read). It never reads another seller's
 * data. MONEY is integer CENTS in every argument and every result, never dollars.
 */

const ID = (what: string) => ({ type: 'string', format: 'uuid', description: what });
const CENTS = (what: string) => ({
  type: ['integer', 'null'],
  minimum: 1,
  maximum: 100000000,
  description: `${what} In integer cents (1999 = $19.99); null clears it.`,
});

const RULE_FIELDS = {
  kind: {
    type: 'string',
    enum: ['price_at_or_below', 'price_at_or_above', 'drop_pct', 'back_in_stock', 'out_of_stock', 'profit_at_or_above'],
    description: 'When to alert.',
  },
  series: {
    type: 'string',
    enum: ['retail', 'resale_active', 'resale_sold'],
    description: 'Which price to watch. Default retail.',
  },
  thresholdCents: {
    type: ['integer', 'null'],
    description: 'Price or profit threshold in integer cents (price_* and profit_at_or_above kinds).',
  },
  thresholdPct: { type: ['number', 'null'], description: 'A fraction from 0.02 to 0.9 (drop_pct): 0.1 = 10% under.' },
  platform: { type: ['string', 'null'], description: 'Limit the rule to one store or marketplace id.' },
  rearmMinutes: { type: 'integer', description: 'Minutes before the rule can fire again (60 to 43200); 0 fires once.' },
} as const;

const priceWatchTools: ToolDef[] = [
  {
    name: 'price_history_get',
    description:
      'The price history of one item: daily retail, resale-asking and resale-sold series (min/max/last) with stats ' +
      '(current, lowest, highest, average, drop vs the 30-day average). Name it by `key` (e.g. gtin:00012345678905) ' +
      'or `productId`; 404 when Crossly has never seen it. All prices are integer cents. `include` adds sources, ' +
      "insights, reseller (resale economics), signals (ratings and offer counts) and ownSold (the seller's OWN " +
      'sold-listing rows, private to them). Read-only, own account.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Crossly product key, e.g. gtin:00012345678905. Pass key or productId.' },
        productId: ID('Crossly price product id. Pass key or productId.'),
        days: {
          type: 'integer',
          enum: [7, 30, 90, 180, 365, 730, 1095],
          description: 'Window in days (1095 = all history). Default 90.',
        },
        variant: { type: 'string', description: 'Narrow to one variant, e.g. size:10|color:black.' },
        condition: {
          type: 'string',
          enum: ['new', 'open_box', 'refurb', 'used', 'graded', 'unknown'],
          description: 'Narrow to one condition class.',
        },
        include: { type: 'string', description: 'Comma list of: sources, insights, reseller, signals, ownSold.' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/price-history', {
        ...(args.key ? { key: args.key } : {}),
        ...(args.productId ? { productId: args.productId } : {}),
        ...(args.days ? { days: args.days } : {}),
        ...(args.variant ? { variant: args.variant } : {}),
        ...(args.condition ? { condition: args.condition } : {}),
        ...(args.include ? { include: args.include } : {}),
      }),
  },
  {
    name: 'price_watches_list',
    description:
      "List the seller's own price watchlist (up to 200): each item's current retail and resale price, 30-day average, " +
      '90-day and all-time low, drop % and rule count. All money is integer cents. sort=drop puts the biggest drop first.',
    inputSchema: {
      type: 'object',
      properties: { sort: { type: 'string', enum: ['recent', 'drop'], description: 'recent (default) or drop.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/price-watches', { ...(args.sort ? { sort: args.sort } : {}) }),
  },
  {
    name: 'price_watch_add',
    description:
      "Add an item to the seller's own price watchlist, with an optional target price (integer cents) and note. Name the " +
      'item by key or productId; Crossly must have seen it (404 otherwise). Watching an item already watched updates ' +
      'its target and note. At most 200 watches per account.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'Crossly product key. Pass key or productId.' },
        productId: ID('Crossly price product id. Pass key or productId.'),
        targetPriceCents: CENTS('Alert target price.'),
        note: { type: ['string', 'null'], maxLength: 500, description: 'A private note (max 500 characters).' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        '/v1/price-watches',
        {
          ...(args.key ? { key: args.key } : {}),
          ...(args.productId ? { productId: args.productId } : {}),
          ...(args.targetPriceCents !== undefined ? { targetPriceCents: args.targetPriceCents } : {}),
          ...(args.note !== undefined ? { note: args.note } : {}),
        },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'price_watch_update',
    description:
      "Change one of the seller's price watches: its target price (integer cents) and/or note. null clears either. Pass " +
      'at least one of targetPriceCents and note.',
    inputSchema: {
      type: 'object',
      properties: {
        watchId: ID('Watch id (from price_watches_list).'),
        targetPriceCents: CENTS('New target price.'),
        note: { type: ['string', 'null'], maxLength: 500, description: 'New private note.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['watchId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { watchId } = args as { watchId: string };
      return apiPatch(
        `/v1/price-watches/${encodeURIComponent(watchId)}`,
        {
          ...(args.targetPriceCents !== undefined ? { targetPriceCents: args.targetPriceCents } : {}),
          ...(args.note !== undefined ? { note: args.note } : {}),
        },
        args.idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'price_watch_remove',
    description:
      "Stop watching an item: removes the seller's price watch and its alert rules. The price history itself stays.",
    inputSchema: {
      type: 'object',
      properties: { watchId: ID('Watch id (from price_watches_list).'), ...IDEMPOTENCY_PROP },
      required: ['watchId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { watchId } = args as { watchId: string };
      return apiDelete(`/v1/price-watches/${encodeURIComponent(watchId)}`, args.idempotencyKey as string | undefined);
    },
  },
  {
    name: 'price_rules_list',
    description:
      "List the alert rules on one of the seller's price watches (up to 5). Thresholds are integer cents or a fraction.",
    inputSchema: {
      type: 'object',
      properties: { watchId: ID('Watch id (from price_watches_list).') },
      required: ['watchId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { watchId } = args as { watchId: string };
      return apiGet(`/v1/price-watches/${encodeURIComponent(watchId)}/rules`);
    },
  },
  {
    name: 'price_rule_save',
    description:
      "Create or change a price alert rule on the seller's own watch. Pass watchId + kind (and its threshold) to " +
      'create (409 over 5 rules per watch or 500 per account); pass ruleId + the fields to change (or active:false to ' +
      'switch it off) to update; the whole rule is re-validated. thresholdCents is integer cents; thresholdPct is a fraction.',
    inputSchema: {
      type: 'object',
      properties: {
        watchId: ID('Create: the watch to add the rule to.'),
        ruleId: ID('Update: the rule to change (from price_rules_list).'),
        ...RULE_FIELDS,
        active: { type: 'boolean', description: 'Update only: false switches the rule off.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const { watchId, ruleId, idempotencyKey, ...fields } = args as Record<string, string | undefined> &
        Record<string, unknown>;
      if (ruleId) return apiPatch(`/v1/price-alert-rules/${encodeURIComponent(ruleId)}`, fields, idempotencyKey);
      if (!watchId) throw new Error('Pass watchId to create a rule or ruleId to change one.');
      const { active: _active, ...create } = fields;
      return apiPost(`/v1/price-watches/${encodeURIComponent(watchId)}/rules`, create, idempotencyKey);
    },
  },
  {
    name: 'price_rule_delete',
    description: "Delete one of the seller's price alert rules.",
    inputSchema: {
      type: 'object',
      properties: { ruleId: ID('Rule id (from price_rules_list).'), ...IDEMPOTENCY_PROP },
      required: ['ruleId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { ruleId } = args as { ruleId: string };
      return apiDelete(
        `/v1/price-alert-rules/${encodeURIComponent(ruleId)}`,
        args.idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'price_matches_list',
    description:
      'List the open "is this the same item?" suggestions for products on the seller\'s own watchlist. Show them to the ' +
      'seller; price_match_decide answers one.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Max suggestions (1-100). Default 50.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/price-matches', { ...(args.limit ? { limit: args.limit } : {}) }),
  },
  {
    name: 'price_match_decide',
    description:
      'Answer a "same item?" suggestion: confirm merges the two products\' price histories, reject drops the suggestion. ' +
      'Only decide after the seller has said which; a confirmed merge is hard to undo.',
    inputSchema: {
      type: 'object',
      properties: {
        matchId: ID('Suggestion id (from price_matches_list).'),
        decision: {
          type: 'string',
          enum: ['confirm', 'reject'],
          description:
            'confirm = these two listings are the same item: the two price histories merge into one (cannot be undone). reject = they are NOT the same item: the pair is never suggested again.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['matchId', 'decision'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { matchId } = args as { matchId: string };
      return apiPost(
        `/v1/price-matches/${encodeURIComponent(matchId)}`,
        { decision: args.decision },
        args.idempotencyKey as string | undefined,
      );
    },
  },
];

/** The price watchlist tools plus the lists / export / import tools (price-lists.ts), one analytics toolset entry. */
export const priceHistoryTools: ToolDef[] = [
  ...priceWatchTools,
  ...priceListsTools,
  ...priceDealsTools,
  ...priceDepthTools,
  ...priceListingsTools,
  ...priceFactsLookupTools,
];
