import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Sponsored Listings (pay per click on Crossly, paid from ad funds: the ad balance and/or CBX) and Boost (pay
 * on sale). Backed by /v1/sponsored-ads (PAT scopes ads:read / ads:write).
 * Distinct from the *_offsite_ads_* tools, which are CBX-merchant offsite ads.
 */
const RANGE = {
  from: { type: 'string', description: 'First day, YYYY-MM-DD (UTC). Default: 30 days before `to`.' },
  to: { type: 'string', description: 'Last day, YYYY-MM-DD (UTC), inclusive. Default: today.' },
};
const CAMPAIGN_ID = { type: 'string', description: 'Campaign id (uuid) from list_ad_campaigns.' };
const BID = { type: 'integer', minimum: 5, maximum: 10000 };

const CAMPAIGN_PROPS = {
  name: { type: 'string', description: 'Campaign name, 1-100 characters.' },
  dailyBudgetCents: { type: 'integer', minimum: 100, description: 'Most the campaign may spend per UTC day, in cents (100 = $1). Never overshot: a click that would cross it is free and the campaign stops serving for the day.' },
  totalBudgetCents: { type: ['integer', 'null'], minimum: 100, description: 'Optional lifetime cap in cents; the campaign stops (out_of_budget) when it is spent.' },
  defaultBidCents: { ...BID, description: 'Bid per click in cents (5-10000). Under bidStrategy "auto" this is the MAX bid. A click costs the price needed to beat the next ad + 1¢, never more than the bid.' },
  bidStrategy: { type: 'string', enum: ['manual', 'auto'], description: 'manual = your bids; auto = the suggested bid per listing (by price), capped at defaultBidCents. Default: the account default (get_ads_settings).' },
  goal: { type: 'string', enum: ['sales', 'visits'], description: 'sales = optimise toward purchases (default); visits = toward listing views.' },
  targetCategories: { type: 'array', items: { type: 'string' }, description: 'Only show while shoppers browse these categories (empty = all).' },
  targetRegions: { type: 'array', items: { type: 'string' }, description: 'ISO country codes (empty = everywhere).' },
  targetDevices: { type: 'array', items: { type: 'string', enum: ['mobile', 'desktop', 'app'] }, description: 'Empty = every device.' },
  startsAt: { type: ['string', 'null'], description: 'ISO date-time to start serving (optional).' },
  endsAt: { type: ['string', 'null'], description: 'ISO date-time to stop serving (optional).' },
  placements: { type: 'array', items: { type: 'string', enum: ['search', 'browse', 'product_page', 'home_rail', 'storefront', 'worlds_surface'] }, description: 'Where the ads may appear (default: the four shop surfaces). storefront = a Sponsored row on the seller own storefront. worlds_surface = in-game ad surfaces in Crossly Carnival games, opt-in.' },
  listings: {
    type: 'array',
    description: 'The seller\'s own Crossly listings to advertise: [{platformListingId, bidCents?, boostBps?}] (bidCents overrides the default bid; boostBps 100-2000 also Boosts the listing, pay on sale; null clears it). Replaces the set on update.',
    items: { type: 'object', properties: { platformListingId: { type: 'string' }, bidCents: { ...BID }, status: { type: 'string', enum: ['active', 'paused'] }, boostBps: { type: ['integer', 'null'], minimum: 100, maximum: 2000 } }, required: ['platformListingId'] },
  },
  worldTargets: {
    type: 'array',
    description: "Optional Crossly World places to promote in the World directory: [{kind showroom|convention, id, bidCents?, status?}] — the seller's own showroom (its id) or a convention they host. A campaign needs at least one listing or one world target. Replaces the set on update.",
    items: { type: 'object', properties: { kind: { type: 'string', enum: ['showroom', 'convention'] }, id: { type: 'string' }, bidCents: { ...BID }, status: { type: 'string', enum: ['active', 'paused'] } }, required: ['kind', 'id'] },
  },
  keywords: {
    type: 'array',
    description: 'Optional search keywords: [{keyword, matchType broad|phrase|exact, negative?, bidCents?}]. A matching positive keyword makes a search eligible and can carry its own bid; a matching NEGATIVE keyword keeps the campaign off that search. Replaces the set on update.',
    items: { type: 'object', properties: { keyword: { type: 'string' }, matchType: { type: 'string', enum: ['broad', 'phrase', 'exact'] }, negative: { type: 'boolean' }, bidCents: { ...BID } }, required: ['keyword'] },
  },
};

export const sponsoredAdsTools: ToolDef[] = [
  {
    name: 'list_ad_campaigns',
    operation: 'listSponsoredAdCampaigns',
    description: "List the seller's Sponsored Listings campaigns: status (draft, active, paused, ended, out_of_budget with a reason — insufficient_funds means their ad funds cannot pay for clicks), today's pacing, budgets, bids, placements and stats for the range (spend, impressions, clicks, attributed orders and revenue).",
    inputSchema: { type: 'object', properties: { ...RANGE }, additionalProperties: false },
    handler: (args) => apiGet('/v1/sponsored-ads/campaigns', args),
  },
  {
    name: 'get_ad_campaign',
    operation: 'getSponsoredAdCampaign',
    description: 'One Sponsored Listings campaign: settings, each listing (bid, suggested bid, live or not, its stats) and keywords.',
    inputSchema: { type: 'object', properties: { id: CAMPAIGN_ID, ...RANGE }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...range } = args as { id: string; from?: string; to?: string };
      return apiGet(`/v1/sponsored-ads/campaigns/${encodeURIComponent(id)}`, range);
    },
  },
  {
    name: 'create_ad_campaign',
    operation: 'createSponsoredAdCampaign',
    description: 'Create a pay-per-click campaign: Sponsored Listings over the seller\'s own Crossly listings, or (targetType "wholesale_catalog" + targetCatalogId) a boost of one of their wholesale catalogs, ranked Sponsored in the wholesale directory. Clicks are charged from the seller\'s CBX balance (ad credit first, then earned CBX); with none it is created but waits as out_of_budget. Confirm budget and bid with the seller before creating.',
    inputSchema: {
      type: 'object',
      properties: {
        ...CAMPAIGN_PROPS,
        targetType: { type: 'string', enum: ['listings', 'wholesale_catalog'], description: 'What the campaign promotes: listings (default; needs `listings`) or one wholesale catalog (needs targetCatalogId; no listings or keywords). Set on create only.' },
        targetCatalogId: { type: 'string', description: 'The seller\'s wholesale catalog id (uuid) to boost, when targetType is wholesale_catalog.' },
        status: { type: 'string', enum: ['active', 'draft'], description: 'active launches now (default); draft saves without serving.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['name', 'dailyBudgetCents', 'defaultBidCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/sponsored-ads/campaigns', body, idempotencyKey);
    },
  },
  {
    name: 'update_ad_campaign',
    operation: 'updateSponsoredAdCampaign',
    description: 'Edit a Sponsored Listings campaign: any field; listings/keywords replace the current set. To pause, resume or end it use set_ad_campaign_status.',
    inputSchema: {
      type: 'object',
      properties: { id: CAMPAIGN_ID, ...CAMPAIGN_PROPS },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...patch } = args as Record<string, unknown> & { id: string };
      return apiPatch(`/v1/sponsored-ads/campaigns/${encodeURIComponent(id)}`, patch);
    },
  },
  {
    name: 'set_ad_campaign_status',
    operation: 'createSponsoredAdCampaignStatus',
    description: 'Pause ("paused"), resume ("active") or end ("ended", for good) a Sponsored Listings campaign. Raising the total budget with update_ad_campaign also resumes a campaign the budget stopped.',
    inputSchema: {
      type: 'object',
      properties: { id: CAMPAIGN_ID, status: { type: 'string', enum: ['active', 'paused', 'ended'], description: 'active = resume serving; paused = stop serving until resumed; ended = stop for good (cannot be resumed).' } },
      required: ['id', 'status'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/sponsored-ads/campaigns/${encodeURIComponent(String(args.id))}/status`, { status: args.status }),
  },
  {
    name: 'duplicate_ad_campaign',
    operation: 'createSponsoredAdCampaignDuplicate',
    description: 'Copy a Sponsored Listings campaign (settings, listings, keywords) as a new draft.',
    inputSchema: { type: 'object', properties: { id: CAMPAIGN_ID, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/sponsored-ads/campaigns/${encodeURIComponent(String(args.id))}/duplicate`, {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'get_ads_report',
    description: 'Sponsored Listings performance for a range: totals (spend, impressions, clicks, CTR, average CPC, attributed orders, revenue, ROAS), a daily series, per-campaign rows (listing and catalog-boost campaigns) and per boosted catalog rows; plus, with include="listings", per-listing performance and suggestions (live listings with views but few sales that are not sponsored yet). An attributed order is a Crossly purchase of the advertised listing within 7 days of a click by the same buyer. When summarising, give spend alongside the results.',
    inputSchema: { type: 'object', properties: { ...RANGE, include: { type: 'string', enum: ['totals', 'listings'], description: 'listings adds the per-listing view and suggestions.' } }, additionalProperties: false },
    handler: async (args) => {
      const { include, ...range } = args as { include?: string; from?: string; to?: string };
      const report = await apiGet('/v1/sponsored-ads/report', range);
      if (include !== 'listings') return report;
      return { report, listings: await apiGet('/v1/sponsored-ads/listings', range) };
    },
  },
  {
    name: 'get_catalog_boost_report',
    operation: 'getSponsoredAdReport',
    description: 'Wholesale catalog boosts (campaigns with targetType wholesale_catalog) for a range: one row per boosted catalog with impressions (once per viewer per day), clicks, spend, attributed trade orders and revenue, CTR and ROAS, plus the totals of the catalog campaigns. An attributed trade order is an order with that seller within 7 days of a catalog click by the same buyer. Give spend alongside the results when summarising.',
    inputSchema: { type: 'object', properties: { ...RANGE }, additionalProperties: false },
    handler: async (args) => {
      const res = (await apiGet('/v1/sponsored-ads/report', args as { from?: string; to?: string })) as { data?: { range?: unknown; campaigns?: Array<{ targetType?: string }>; catalogs?: unknown[] } };
      const d = res.data ?? {};
      return { range: d.range ?? null, campaigns: (d.campaigns ?? []).filter((c) => c.targetType === 'wholesale_catalog'), catalogs: d.catalogs ?? [] };
    },
  },
  {
    name: 'get_ads_billing',
    operation: 'getSponsoredAdBilling',
    description: 'What pays for the seller ads: headroom across the billing rails (ad balance and/or CBX), unbilled click spend, settlement charges (paid / partial / written off), daily spend, Boost fees and CBX ad-credit grants, with funds = the full funds summary. To add funds use create_ads_topup_link.',
    inputSchema: { type: 'object', properties: { refresh: { type: 'boolean', description: 'Re-read the CBX balance now.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/sponsored-ads/billing', args.refresh ? { refresh: 'true' } : {}),
  },
  {
    name: 'list_boosted_listings',
    operation: 'listSponsoredAdBoosts',
    description: 'Boosted (pay-on-sale) listings: the rate, sales and Boost fees taken so far. A Boost costs its rate only when the listing sells on Crossly and lifts organic ranking by at most 10%.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/sponsored-ads/boosts'),
  },
  {
    name: 'set_listing_boost',
    operation: 'updateSponsoredAdBoost',
    description: 'Boost listings (pay on sale) at a rate, or change their rate. upliftBps 100-2000 (= 1-20% extra fee, charged only on a Crossly sale). To stop boosting use remove_listing_boost.',
    inputSchema: {
      type: 'object',
      properties: {
        platformListingIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200, description: 'Your own Crossly listing ids (platform listing uuids).' },
        upliftBps: { type: 'integer', minimum: 100, maximum: 2000, description: 'The extra fee in basis points (500 = 5%).' },
      },
      required: ['platformListingIds', 'upliftBps'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/sponsored-ads/boosts', { platformListingIds: args.platformListingIds, upliftBps: args.upliftBps }),
  },
  {
    name: 'remove_listing_boost',
    operation: 'createSponsoredAdBoostRemove',
    description: 'Stop boosting listings (pay on sale). Sales already made keep the fee they were charged.',
    inputSchema: {
      type: 'object',
      properties: {
        platformListingIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200, description: 'Your own Crossly listing ids (platform listing uuids).' },
      },
      required: ['platformListingIds'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/sponsored-ads/boosts/remove', { platformListingIds: args.platformListingIds }),
  },
];
