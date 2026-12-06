import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Creator Studio (scope creator:read): your shop's creations, their review
 * decisions, and ONE earnings ledger across every rail — the 70% cash share,
 * COSM royalties, CBX production royalties and creator codes — read from a
 * view that stores nothing, with a reconciliation against each source ledger.
 * Read only: no tool here authors, prices, publishes or moves money.
 */
const RAIL = { type: 'string', enum: ['cash', 'cosm', 'cbx'], description: 'cash (USD cents), cosm (COSM base units, six decimals, never cashed out) or cbx (CBX base units).' } as const;
const SOURCE = {
  type: 'string',
  enum: ['item_sale', 'classic_store', 'vault_creator_code', 'item_royalty', 'card_sale', 'resale_royalty', 'production_royalty', 'world_pass', 'world_product', 'world_subscription', 'world_private_server', 'world_paid_access', 'world_commerce_affiliate', 'toolbox_asset', 'creator_rewards', 'world_ads'],
  description: 'Which ledger: item_sale / classic_store (70% cash share), vault_creator_code, item_royalty / card_sale / resale_royalty (COSM), production_royalty (CBX), world_* (Crossly Carnival cash: passes, products, subscriptions, private servers, paid access, commerce affiliate).',
} as const;
const GROUP = { type: 'string', enum: ['creator', 'carnival', 'toolbox', 'rewards', 'physical', 'items', 'cards', 'collections', 'royalties'], description: 'A source group (several sources at once): creator (everything Creator Studio sells), carnival (Crossly Carnival games), toolbox (Toolbox asset sales), rewards (Creator Rewards), physical (physical run royalties), items, cards, collections (NFT royalties), royalties.' } as const;
const GAME = { type: 'string', format: 'uuid', description: 'One Carnival game (experience id): only the rows earned in it.' } as const;
const FROM = { type: 'string', format: 'date-time', description: 'Earliest occurred-at, inclusive (ISO 8601).' } as const;
const TO = { type: 'string', format: 'date-time', description: 'Latest occurred-at, exclusive (ISO 8601).' } as const;

export const creatorStudioTools: ToolDef[] = [
  {
    name: 'creator_overview',
    operation: 'getCreatorOverview',
    description: 'Your Creator Studio overview: earnings this month and last month by rail, live creations by kind, submissions in review, any publish lock from policy strikes, and the next-steps checklist.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/overview', {}),
  },
  {
    name: 'creator_list_items',
    operation: 'listCreatorItems',
    description: 'Every creation of your shop — wearables, decor, uploaded 3D models, interactive objects, Classic games, card games and physical runs — with status (draft, in_review, changes_requested, live, rejected, retired), price and what each earned.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['wearable', 'decor', 'model', 'interactive', 'classic_game', 'card_game', 'physical_run'], description: 'Only this kind.' },
        status: { type: 'string', enum: ['draft', 'in_review', 'changes_requested', 'live', 'rejected', 'retired'], description: 'Only this status.' },
        rail: { type: 'string', enum: ['cash', 'cosm'], description: 'Only items priced in cash or in COSM.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { kind, status, rail } = args as { kind?: string; status?: string; rail?: string };
      return apiGet('/v1/creator/items', { kind, status, rail });
    },
  },
  {
    name: 'creator_earnings',
    operation: 'listCreatorEarnings',
    description: 'One page of your creator earnings ledger, newest first. Each row is one source-ledger row (table + id), amount as a whole-unit string in its unit, state available | paid | reversed. meta.totals has per-rail and per-source totals for the whole filter; pass meta.nextCursor as cursor for the next page.',
    inputSchema: {
      type: 'object',
      properties: {
        rail: RAIL,
        source: SOURCE,
        group: GROUP,
        gameId: GAME,
        state: { type: 'string', enum: ['available', 'paid', 'reversed'], description: 'Only this state.' },
        from: FROM,
        to: TO,
        cursor: { type: 'string', description: 'meta.nextCursor from the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Rows per page (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { rail, source, group, gameId, state, from, to, cursor, limit } = args as Record<string, string | number | undefined>;
      return apiGet('/v1/creator/earnings', { rail, source, group, gameId, state, from, to, cursor, limit });
    },
  },
  {
    name: 'creator_earnings_trend',
    operation: 'listCreatorEarningTrend',
    description: "Your creator earnings over time: net (available + paid) per day, week or month (UTC) and rail, for the same filter as creator_earnings. meta.totals holds that filter's per-rail and per-source totals.",
    inputSchema: {
      type: 'object',
      properties: {
        bucket: { type: 'string', enum: ['day', 'week', 'month'], description: 'Bucket size (default day).' },
        rail: RAIL,
        source: SOURCE,
        group: GROUP,
        gameId: GAME,
        from: FROM,
        to: TO,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { bucket, rail, source, group, gameId, from, to } = args as Record<string, string | undefined>;
      return apiGet('/v1/creator/earnings/trend', { bucket, rail, source, group, gameId, from, to });
    },
  },
  {
    name: 'creator_reconcile_earnings',
    operation: 'getCreatorEarningReconcile',
    description: 'Reconcile your creator earnings: every source recomputed directly from its own ledger (cosm_creator_earnings, cosm_ledger, cbx_ledger, vm_fee_shares) next to what the earnings view reports. ok is true when every source matches; a false line names the ledger that disagrees.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/earnings/reconcile', {}),
  },
  {
    name: 'creator_export_earnings',
    operation: 'getCreatorEarningExport',
    description: 'Your creator earnings ledger for a filter as CSV text (every row, newest first). The PDF statement is a download from the Hub.',
    inputSchema: { type: 'object', properties: { rail: RAIL, group: GROUP, gameId: GAME, from: FROM, to: TO }, additionalProperties: false },
    handler: (args) => {
      const { rail, group, gameId, from, to } = args as { rail?: string; group?: string; gameId?: string; from?: string; to?: string };
      return apiGet('/v1/creator/earnings/export', { format: 'csv', rail, group, gameId, from, to });
    },
  },
  {
    name: 'creator_list_reviews',
    operation: 'listCreatorReviews',
    description: 'Every creator submission — items, interactive objects, Classic games, card game versions — with its review state and the reviewer note.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['item', 'interactive', 'classic_game', 'card_game', 'model', 'toolbox', 'notification', 'game_media'], description: 'Only this kind (game_media = a game gallery screenshot or video).' },
        state: { type: 'string', enum: ['in_review', 'approved', 'rejected', 'withdrawn', 'superseded'], description: 'Only this state.' },
        limit: { type: 'integer', minimum: 1, maximum: 300, description: 'At most this many (default 100).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { kind, state, limit } = args as { kind?: string; state?: string; limit?: number };
      return apiGet('/v1/creator/reviews', { kind, state, limit });
    },
  },
];
