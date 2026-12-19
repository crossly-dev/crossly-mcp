import { apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';
import { BULK_FILTERS_PROP } from './_shared.js';

/**
 * One-click bulk automations on a selection (the listings bulk bar's Automate panel): send offers to likers and
 * watchers, share now, smart relist, price drop. Each runs as a workflow run the seller sees in Automation run history.
 */
const PLATFORMS = { type: 'array', items: { type: 'string' }, description: 'Only these marketplaces. Omit for every one the listing is live on.' };

export const listingsAutomation: ToolDef[] = [
  {
    name: 'run_listing_automation',
    description:
      'Run a one-click automation on a selection of listings. `verb`: offer_likers (a private offer to everyone who liked ' +
      'the listing, and to eBay watchers; params { percent (1-90) | amountCents, base?: "current" | "original", ' +
      'shippingDiscount?, message? (eBay only), platforms? }), share ({ platforms? }), relist ({ platforms?, ' +
      'minAgeDays? }: end and relist copies live at least that long) or price_drop ({ percent | amountCents, ' +
      'floorCents?, platforms? }). Marketplace rules are enforced: Poshmark and Mercari offers at least 10% off, ' +
      'Mercari once per 3 days, eBay watcher offers on fixed-price listings only, Grailed 2 offers per listing; no ' +
      "offer goes below the seller's offer floor or break-even. ALWAYS call with `preview: true` first and tell the " +
      'seller "N eligible, M skipped: why" (from `eligible`, `skipped`, `skippedWhy`) before running it for real: ' +
      'offers and price drops reach buyers and change prices. The real run returns `runs` (workflow run ids).',
    inputSchema: {
      type: 'object',
      properties: {
        verb: {
          type: 'string',
          enum: ['offer_likers', 'share', 'relist', 'price_drop', 'bump', 'share_party', 'follow_back', 'like_back'],
          description:
            'offer_likers = a private offer to everyone who liked it (and eBay watchers); share = share it; relist = end ' +
            'and relist old copies; price_drop = lower the price; bump = push to the top (params { platforms? }); share_party = ' +
            'share to followers and a Posh Party ({ partyId?, platforms? }); follow_back = follow back new followers ({ max? 1-200, ' +
            'platforms? }); like_back = like back the people who liked it ({ maxPerListing? 1-10, cooldownDays?, platforms? }).',
        },
        listingIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 500, description: 'Listing UUIDs.' },
        params: {
          type: 'object',
          description: 'The verb\'s settings (see the description). Money in cents.',
          properties: {
            percent: { type: 'number' },
            amountCents: { type: 'integer', minimum: 1 },
            base: { type: 'string', enum: ['current', 'original'] },
            shippingDiscount: { type: 'boolean' },
            message: { type: 'string', maxLength: 250 },
            floorCents: { type: 'integer', minimum: 0 },
            minAgeDays: { type: 'integer', minimum: 0 },
            partyId: { type: 'string', maxLength: 80 },
            max: { type: 'integer', minimum: 1, maximum: 200 },
            maxPerListing: { type: 'integer', minimum: 1, maximum: 10 },
            cooldownDays: { type: 'integer', minimum: 0, maximum: 365 },
            platforms: PLATFORMS,
          },
          additionalProperties: false,
        },
        ...BULK_FILTERS_PROP,
        preview: { type: 'boolean', description: 'Only say which listings are eligible and why the others are skipped; change nothing.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['verb', 'listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, preview, ...body } = args as Record<string, unknown> & { idempotencyKey?: string; preview?: boolean };
      if (preview === true) return apiPost('/v1/listings/bulk-automation/preview', body);
      return apiPost('/v1/listings/bulk-automation', body, idempotencyKey);
    },
  },
];
