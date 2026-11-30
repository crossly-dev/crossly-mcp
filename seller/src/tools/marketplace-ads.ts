import { apiGet, apiPost, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Marketplace ads across every marketplace (Hub → Ads → Marketplaces): one list of the seller's campaigns on eBay,
 * Depop, Poshmark …, a reviewed bulk enrol with a margin guard, and auto-enrol rules. Backed by
 * /v1/marketplace-ads/* (PAT scopes ads:read / ads:write). Promoting costs the seller money on the marketplace: run
 * marketplace_ads_enrol with dryRun first and confirm the plan with them.
 */
const enc = (v: unknown) => encodeURIComponent(String(v));
const PLATFORM = { type: 'string', description: 'The marketplace id (ebay, depop, poshmark …) as marketplace_ads_list names it.' };
const CAMPAIGN = { type: 'string', description: "The marketplace's own campaign id (a campaign row's `id` in marketplace_ads_list)." };
const PL_IDS = {
  type: 'array',
  items: { type: 'string' },
  maxItems: 500,
  description: "Crossly platform-listing ids (the listing's row on that marketplace), not master listing ids.",
};
const FILTERS = {
  type: 'object',
  description: 'Which live listings the rule matches; every key optional, none = all of them.',
  properties: {
    minDaysListed: { type: 'integer', minimum: 0, description: 'Listed on the marketplace at least this many days.' },
    category: { type: 'string', description: "Text the listing's category contains (case-insensitive)." },
    priceMinCents: { type: 'integer', minimum: 0, description: 'Lowest price, in cents.' },
    priceMaxCents: { type: 'integer', minimum: 0, description: 'Highest price, in cents.' },
    labels: { type: 'array', items: { type: 'string' }, maxItems: 20, description: 'The listing has at least one of these labels (tags).' },
  },
  additionalProperties: false,
};
const RULE_ID = { type: 'string', description: 'The rule id (from list_marketplace_ad_rules).' };

export const marketplaceAdsTools: ToolDef[] = [
  {
    name: 'marketplace_ads_list',
    description:
      "Every marketplace ad campaign in one list: platform, name, program (eBay General = % of the sale, Priority = per click, Depop Boost …), status, ad rate or daily budget, listings enrolled, sales while promoted and estimated ad fees over `days` (default 30). A marketplace Crossly cannot manage yet is one row with kind 'platform' and its state (not_connected, needs_capture, not_supported, error).",
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Campaign name contains.' },
        platform: PLATFORM,
        status: { type: 'string', enum: ['running', 'paused', 'ended', 'other'], description: 'Only campaigns in this state.' },
        sort: { type: 'string', enum: ['platform', 'name', 'sales', 'listings'], description: 'Order (default platform).' },
        days: { type: 'integer', minimum: 1, maximum: 365, description: 'Window for sales while promoted, in days.' },
        refresh: { type: 'boolean', description: 'Ask each marketplace now instead of the 15-minute cache.' },
        page: { type: 'integer', minimum: 1, description: '1-based page.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page (default 25).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { refresh, ...rest } = args as Record<string, unknown>;
      return apiGet('/v1/marketplace-ads', { ...rest, ...(refresh ? { refresh: 'true' } : {}) });
    },
  },
  {
    name: 'marketplace_ads_campaign',
    description: "One marketplace campaign with its numbers, and (listings=true) its enrolled listings: price, ad status, rate, and whether a rule enrolled it.",
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM,
        campaignId: CAMPAIGN,
        listings: { type: 'boolean', description: 'Return the enrolled listings (paged) instead of the campaign.' },
        page: { type: 'integer', minimum: 1, description: '1-based page of listings.' },
      },
      required: ['platform', 'campaignId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const base = `/v1/marketplace-ads/${enc(args.platform)}/campaigns/${enc(args.campaignId)}`;
      return args.listings ? apiGet(`${base}/listings`, args.page ? { page: args.page } : {}) : apiGet(base);
    },
  },
  {
    name: 'marketplace_ads_candidates',
    description:
      "The seller's live listings on that marketplace that are NOT in this campaign, to pick from for " +
      'marketplace_ads_enrol (otherCampaignId names the campaign a listing already sits in). `q` searches the title.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM,
        campaignId: CAMPAIGN,
        q: { type: 'string', maxLength: 200, description: 'Text in the listing title.' },
        page: { type: 'integer', minimum: 1, description: '1-based page.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Listings per page.' },
      },
      required: ['platform', 'campaignId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platform, campaignId, ...query } = args as Record<string, unknown>;
      return apiGet(`/v1/marketplace-ads/${enc(platform)}/campaigns/${enc(campaignId)}/candidates`, query);
    },
  },
  {
    name: 'marketplace_ads_enrol',
    description:
      "Add and remove listings in a marketplace campaign as one change. Returns the plan: create (joins), edit (already in, rate changes), remove, unchanged, or skip (below_floor = the ad fee would take it under its break-even floor, with maxRatePct; other_campaign; not_supported). Call with dryRun=true first and confirm with the seller, then again with dryRun=false; failed outcomes can be retried with the same ids.",
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM,
        campaignId: CAMPAIGN,
        add: PL_IDS,
        remove: PL_IDS,
        ratePct: { type: 'number', minimum: 0.1, maximum: 100, description: "Ad rate for the added listings, percent of the sale; omit for the campaign's default." },
        marginGuard: { type: 'boolean', description: 'Skip listings the ad fee would take below break-even (default true).' },
        lowerRateToMargin: { type: 'boolean', description: 'With the guard: enrol at the highest rate the margin allows instead of skipping.' },
        dryRun: { type: 'boolean', description: 'Return the plan and change nothing.' },
      },
      required: ['platform', 'campaignId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platform, campaignId, ...body } = args as Record<string, unknown>;
      return apiPost(`/v1/marketplace-ads/${enc(platform)}/campaigns/${enc(campaignId)}/enrol`, { add: [], remove: [], ...body });
    },
  },
  {
    name: 'list_marketplace_ad_rules',
    description: "The store's auto-enrol rules: platform, campaign, filters, rate, margin setting, enabled, and the last run's counts.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/marketplace-ads/rules', args),
  },
  {
    name: 'get_marketplace_ad_rule',
    description: 'One auto-enrol rule: its marketplace, campaign, filters, rate, whether it is on, and its last run.',
    inputSchema: { type: 'object', properties: { id: RULE_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as Record<string, unknown>;
      return storeGet(`/v1/marketplace-ads/rules/${enc(id)}`, rest);
    },
  },
  {
    name: 'save_marketplace_ad_rule',
    description:
      'Create an auto-enrol rule (no id) or change one (id). It runs daily: matching live listings join the campaign behind the margin guard; listings it enrolled that stop matching leave. A listing promoted by hand is never removed by a rule.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The rule to change; omit to create one.' },
        name: { type: 'string', maxLength: 80, description: 'What the seller calls the rule.' },
        platform: { ...PLATFORM, description: 'The marketplace (create only).' },
        campaignId: CAMPAIGN,
        filters: FILTERS,
        ratePct: { type: ['number', 'null'], minimum: 0.1, maximum: 100, description: "Ad rate for enrolled listings; null = the campaign's default." },
        maxRateByMargin: { type: 'boolean', description: 'Lower the rate per listing to what its margin allows instead of skipping it.' },
        enabled: { type: 'boolean', description: 'false pauses the rule.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as Record<string, unknown> & { idempotencyKey?: string };
      if (id) {
        const { platform: _platform, ...patch } = rest;
        return storeSend('PATCH', `/v1/marketplace-ads/rules/${enc(id)}`, patch);
      }
      return storeSend('POST', '/v1/marketplace-ads/rules', rest, idempotencyKey);
    },
  },
  {
    name: 'delete_marketplace_ad_rule',
    description: 'Delete an auto-enrol rule. Listings it enrolled stay in the campaign.',
    inputSchema: { type: 'object', properties: { id: RULE_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as Record<string, unknown>;
      return storeSend('DELETE', `/v1/marketplace-ads/rules/${enc(id)}`, rest);
    },
  },
  {
    name: 'run_marketplace_ad_rule',
    description: 'Run an auto-enrol rule now. dryRun=true returns what it would enrol, remove and skip, and changes nothing.',
    inputSchema: {
      type: 'object',
      properties: { id: RULE_ID, dryRun: { type: 'boolean', description: 'Preview only.' }, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as Record<string, unknown>;
      return storeSend('POST', `/v1/marketplace-ads/rules/${enc(id)}/run`, { dryRun: false, ...rest });
    },
  },
];
