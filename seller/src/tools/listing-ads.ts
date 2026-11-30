import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Marketplace ads: promote listings ON eBay (Promoted Listings), Depop (Boost), Poshmark (Recurring Boost) and every
 * marketplace the ads registry wires. Backed by /v1/listing-ads/* (PAT scopes ads:read / ads:write). A verb Crossly
 * has not captured yet for a marketplace answers recipe_pending_capture (501); one it does not offer, not_supported.
 * Promotion on eBay and Poshmark costs the seller money on the marketplace: confirm rates and budgets first.
 */
const enc = (v: unknown) => encodeURIComponent(String(v));
const PLATFORM = { type: 'string', description: 'The marketplace id (ebay, depop, poshmark …) as list_platform_ad_programs names it.' };
const CAMPAIGN = { type: 'string', description: "The marketplace's own campaign id (from list_platform_ad_campaigns)." };
const PL_IDS = {
  type: 'array',
  items: { type: 'string' },
  minItems: 1,
  maxItems: 500,
  description: "Crossly platform-listing ids (the listing's row on that marketplace), not master listing ids.",
};

export const listingAdsTools: ToolDef[] = [
  {
    name: 'list_platform_ad_programs',
    operation: 'listListingAdPlatforms',
    description:
      'The ads registry: per marketplace, whether it sells promotion, its programs (promoted_listing_rate = a % of the sale, cpc_campaign = cost per click with a budget, bump, boost) with their campaign and listing fields, which verbs are wired / need a capture / are unsupported, and whether the seller is connected.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/listing-ads/platforms'),
  },
  {
    name: 'list_platform_ad_campaigns',
    operation: 'listListingAdCampaigns',
    description: "The seller's ad campaigns on one marketplace (id, name, program, status, rate or budget, listing count).",
    inputSchema: {
      type: 'object',
      properties: { platform: PLATFORM, refresh: { type: 'boolean', description: 'Ask the marketplace now instead of the 15-minute cache.' } },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/listing-ads/${enc(args.platform)}/campaigns`, args.refresh ? { refresh: 'true' } : {}),
  },
  {
    name: 'create_platform_ad_campaign',
    operation: 'createListingAdCampaign',
    description:
      'Create an ad campaign on a marketplace. eBay: program promoted_listing_rate with ratePct (2–100, the % of the sale charged when an ad-attributed sale happens) or cpc_campaign with dailyBudgetCents. Confirm the rate or budget with the seller first.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM,
        program: {
          type: 'string',
          enum: ['promoted_listing_rate', 'cpc_campaign', 'bump', 'boost'],
          description:
            'The promotion program: promoted_listing_rate = a percent of the sale charged on an ad-attributed sale (needs ratePct); cpc_campaign = cost per click against a daily budget (needs dailyBudgetCents); bump = a one-off push to the top of the feed; boost = a paid visibility boost (Depop Boost, Poshmark Recurring Boost). Only the programs list_platform_ad_programs lists for the marketplace are accepted.',
        },
        name: { type: 'string', maxLength: 80, description: 'The campaign name the seller sees on the marketplace, up to 80 characters.' },
        ratePct: { type: 'number', minimum: 0.1, maximum: 100, description: 'Default ad rate, percent of the sale.' },
        dailyBudgetCents: { type: 'integer', minimum: 100, description: 'Daily budget in cents (cpc_campaign).' },
        startsAt: { type: 'string', description: 'ISO date; default now.' },
        endsAt: { type: 'string', description: 'ISO date; default open-ended.' },
        fields: { type: 'object', description: "The program's other fields by key, as list_platform_ad_programs describes them." },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform', 'program', 'name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platform, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`/v1/listing-ads/${enc(platform)}/campaigns`, { fields: {}, ...body }, idempotencyKey);
    },
  },
  {
    name: 'update_platform_ad_campaign',
    operation: 'updateListingAdCampaign',
    description: 'Change a marketplace campaign: name, dailyBudgetCents, endsAt (null clears), status paused | running | ended. Ending is final on eBay.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM,
        campaignId: CAMPAIGN,
        name: { type: 'string', maxLength: 80, description: 'A new campaign name, up to 80 characters.' },
        dailyBudgetCents: { type: 'integer', minimum: 100, description: 'A new daily budget in CENTS (integer, at least 100 = $1.00); cpc_campaign only.' },
        endsAt: { type: ['string', 'null'], description: 'A new end date (ISO 8601 date or date-time); null clears it so the campaign runs open-ended.' },
        status: {
          type: 'string',
          enum: ['paused', 'running', 'ended'],
          description: 'paused = stop serving ads but keep the campaign; running = serve again; ended = close it for good (final on eBay).',
        },
      },
      required: ['platform', 'campaignId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platform, campaignId, ...patch } = args as Record<string, unknown>;
      return apiPatch(`/v1/listing-ads/${enc(platform)}/campaigns/${enc(campaignId)}`, patch);
    },
  },
  {
    name: 'add_listings_to_platform_campaign',
    description:
      "Promote listings in a marketplace campaign. Pass platformListingIds (the listing's row on that marketplace) and optionally ratePct; or pass listingIds (master listing ids) to use each listing's live row there. One result per listing.",
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM,
        campaignId: CAMPAIGN,
        platformListingIds: PL_IDS,
        listingIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 500, description: 'Master listing ids instead of platformListingIds.' },
        ratePct: { type: 'number', minimum: 0.1, maximum: 100, description: "Ad rate for these listings, percent of the sale (0.1-100); omit to use the campaign's default rate." },
      },
      required: ['platform', 'campaignId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platform, campaignId, platformListingIds, listingIds, ratePct } = args as Record<string, unknown>;
      if (Array.isArray(listingIds) && listingIds.length > 0) {
        return apiPost('/v1/listing-ads/bulk-add', { platform, campaignId, listingIds, ...(ratePct !== undefined ? { ratePct } : {}) });
      }
      return apiPost(`/v1/listing-ads/${enc(platform)}/campaigns/${enc(campaignId)}/listings`, {
        platformListingIds,
        ...(ratePct !== undefined ? { ratePct } : {}),
      });
    },
  },
  {
    name: 'remove_listings_from_platform_campaign',
    operation: 'createListingAdCampaignListingRemove',
    description: 'Stop promoting listings in a marketplace campaign. One result per listing.',
    inputSchema: {
      type: 'object',
      properties: { platform: PLATFORM, campaignId: CAMPAIGN, platformListingIds: PL_IDS },
      required: ['platform', 'campaignId', 'platformListingIds'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/listing-ads/${enc(args.platform)}/campaigns/${enc(args.campaignId)}/listings/remove`, {
        platformListingIds: args.platformListingIds,
      }),
  },
  {
    name: 'set_platform_ad_rate',
    operation: 'updateListingAdListingRate',
    description: "Change one promoted listing's ad rate (percent of the sale) in the campaign it is in.",
    inputSchema: {
      type: 'object',
      properties: {
        platform: PLATFORM,
        platformListingId: { type: 'string', description: "The listing's Crossly row on that marketplace." },
        ratePct: { type: 'number', minimum: 0.1, maximum: 100, description: 'The new ad rate, percent of the sale (0.1-100), charged when an ad-attributed sale happens.' },
      },
      required: ['platform', 'platformListingId', 'ratePct'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/listing-ads/${enc(args.platform)}/listings/${enc(args.platformListingId)}/rate`, { ratePct: args.ratePct }),
  },
  {
    name: 'get_listing_ad_status',
    operation: 'getListingAdListing',
    description:
      'Every promotion of one listing: its Crossly Sponsored Listings campaigns and Boost, and each marketplace ad (platform, program, status live | pending | paused | ended | failed, campaign, rate, last synced).',
    inputSchema: {
      type: 'object',
      properties: { listingId: { type: 'string', description: 'The master listing id.' } },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/listing-ads/listings/${enc(args.listingId)}`),
  },
];
