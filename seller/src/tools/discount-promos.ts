/**
 * Discounts › Sales (timed markdowns) and Offers (send offers to interested buyers) over /v1 (feature
 * discounts-sales-and-offers-pages; the SDK's `discountPromos`).
 *
 *   discount_sales_list           GET  /v1/discounts/sales                   listings:read
 *   discount_sales_create         POST /v1/discounts/sales                   listings:write
 *   discount_sales_end            POST /v1/discounts/sales/{id}/end          listings:write
 *   offer_rules_get               GET  /v1/discounts/offer-rules             listings:read
 *   offer_rules_save              PUT  /v1/discounts/offer-rules             listings:write
 *   discount_offer_rules_activity          GET  /v1/discounts/offer-rules/activity    listings:read
 *   offer_rules_send_crossly_now  POST /v1/discounts/offer-rules/send-now    listings:write
 */
import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from './types.js';

const enc = encodeURIComponent;
const STRINGS = { type: 'array', items: { type: 'string' } };

export const discountPromoTools: ToolDef[] = [
  {
    name: 'discount_sales_list',
    description: 'Your timed sales, newest first, each with its percent (or sale price), window, marketplaces, listing count and workflow. Filter with status live | scheduled | ended. listings:read.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['live', 'scheduled', 'ended'],
          description: 'Only sales running now (live), waiting for their start (scheduled) or over (ended).',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/discounts/sales', args.status ? { status: String(args.status) } : undefined),
  },
  {
    name: 'discount_sales_create',
    description:
      'Start a timed sale: percentOff (1-75) or one fixedPriceCents, from startsAt (omit = now) to endsAt, on platforms (omit = every ' +
      'marketplace whose price can be put back), for the listings filter names (tagsAny, labelsAny, category, minAgeDays, maxAgeDays), ' +
      'leaving out any listing whose sale price would be under floorCents. Prices go back by themselves when it ends. Confirm the ' +
      'percent, window and marketplaces with the seller first: it changes live prices. Returns the runId; the sale is listed a moment later. listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 120, description: 'The sale’s name, shown to the seller (not to buyers).' },
        discountType: {
          type: 'string',
          enum: ['percent', 'fixed_price'],
          description: 'percent = percentOff off every listing; fixed_price = every listing sells at fixedPriceCents.',
        },
        percentOff: { type: 'integer', minimum: 1, maximum: 75, description: 'With percent: the percent off each price (1-75).' },
        fixedPriceCents: { type: 'integer', minimum: 100, description: 'With fixed_price: the one sale price in CENTS (at least 100 = $1.00).' },
        startsAt: { type: 'string', description: 'ISO date-time; omit to start now.' },
        endsAt: { type: 'string', description: 'ISO date-time.' },
        platforms: { ...STRINGS, description: 'Marketplace ids; omit for every marketplace whose price can be put back.' },
        filter: {
          type: 'object',
          properties: { tagsAny: STRINGS, labelsAny: STRINGS, category: { type: 'string' }, minAgeDays: { type: 'integer', minimum: 0 }, maxAgeDays: { type: 'integer', minimum: 0 } },
          additionalProperties: false,
          description: 'Which listings: any of these tags or labels, a category, and how long listed (days). Omit for every listing.',
        },
        floorCents: { type: 'integer', minimum: 0, description: 'Leave out any listing whose sale price would be under this, in CENTS.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['name', 'discountType', 'endsAt'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/discounts/sales', body, idempotencyKey);
    },
  },
  {
    name: 'discount_sales_end',
    description: 'End a sale now: a scheduled sale is cancelled, a live one has every discounted price put back on the spot. listings:write.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The sale id.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/discounts/sales/${enc(String(args.id))}/end`, {}),
  },
  {
    name: 'offer_rules_get',
    description: 'The "send offers to interested buyers" rules: price bands (price range → percent off), exclusions, per-marketplace on/off and minimums, follow-ups, and each marketplace\'s workflow. listings:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/discounts/offer-rules'),
  },
  {
    name: 'offer_rules_save',
    description:
      'Save the offer rules: bands [{ minCents, maxCents (null = no top), percentOff }], exclusions { nwt, categories, listedUnderHours, labels, skus }, ' +
      'platforms [{ platform: poshmark|mercari|ebay|depop|grailed|vestiaire|crossly, enabled, minPercent? }], followUps (up to 2 { afterDays, extraPercent }, within 7 days), ' +
      'minInterested. Marketplace minimums always apply (Poshmark and Mercari 10%, eBay 5-50%, Crossly 1-50%) and no offer goes under the seller\'s offer floor. ' +
      'Read offer_rules_get first and send the whole set back with your change; confirm with the seller: enabled marketplaces start sending offers. listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        bands: {
          type: 'array',
          minItems: 1,
          items: { type: 'object', additionalProperties: true },
          description: 'Price bands [{ minCents, maxCents (null = no top), percentOff }]: prices in CENTS, the offer as a percent.',
        },
        exclusions: { type: 'object', additionalProperties: true, description: 'Listings that never get an offer: { nwt, categories, listedUnderHours, labels, skus }.' },
        platforms: {
          type: 'array',
          items: { type: 'object', additionalProperties: true },
          description: 'Per marketplace [{ platform, enabled, minPercent? }]: on or off, and an optional higher minimum percent.',
        },
        followUps: {
          type: 'array',
          maxItems: 2,
          items: { type: 'object', additionalProperties: true },
          description: 'Up to 2 later offers [{ afterDays, extraPercent }], within 7 days of the first.',
        },
        minInterested: { type: 'integer', minimum: 1, maximum: 100, description: 'Send only once a listing has at least this many likes or watchers.' },
      },
      required: ['bands', 'platforms'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/discounts/offer-rules', args),
  },
  {
    name: 'discount_offer_rules_activity',
    description: 'Run history of the offer-rule workflows (each run is one listing that got, or was held back from, an offer). listings:read.',
    inputSchema: {
      type: 'object',
      properties: {
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Runs per page, 1-100.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/discounts/offer-rules/activity', args),
  },
  {
    name: 'offer_rules_send_crossly_now',
    description:
      'Crossly shop: send a percentOff (1-50) offer to the watchers of every watched live Crossly listing, or only listingIds, lasting expiresInHours (default 48). ' +
      'A listing whose offer would be under the seller\'s floor is skipped. Confirm with the seller first: it notifies buyers. listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        percentOff: { type: 'integer', minimum: 1, maximum: 50, description: 'The offer, percent off the price (1-50).' },
        expiresInHours: { type: 'integer', minimum: 1, maximum: 168, description: 'Hours the offer lasts, 1-168 (default 48).' },
        message: { type: 'string', maxLength: 500, description: 'A note the watchers see with the offer.' },
        listingIds: { type: 'array', items: { type: 'string' }, maxItems: 200, description: 'Only these listings (UUIDs); omit for every watched live Crossly listing.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['percentOff'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/discounts/offer-rules/send-now', body, idempotencyKey);
    },
  },
];
