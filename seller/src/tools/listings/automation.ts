import { apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';
import { BULK_FILTERS_PROP } from './_shared.js';

/**
 * One-click automations on a selection of listings (the listings bulk bar's Automate panel): offers to likers and
 * watchers, share now, relist, price drop, bump, share to a party, follow back, like back. Each runs as a workflow run
 * the seller sees in Automation run history.
 *
 * One tool per automation, each with its own settings. They were one tool with a `verb` switch
 * (`run_listing_automation`) until 2026-12-27, when OpenAI's review refused it: a tool may not run operations that are
 * not each a tool of their own. All of them call the same route with their verb.
 */
const PLATFORMS = {
  type: 'array',
  items: { type: 'string' },
  description: 'Only these marketplaces. Omit for every one the listing is live on.',
} as const;

const PREVIEW_FIRST =
  'ALWAYS call with `preview: true` first and tell the seller "N eligible, M skipped: why" (from `eligible`, ' +
  '`skipped`, `skippedWhy`) before running it for real. The real run returns `runs` (workflow run ids).';

type Props = Record<string, unknown>;

/** `name` is written as a `name:` literal at every call: the CLI generator finds tools by reading these files for it. */
function automationTool(def: { verb: string; name: string; description: string; settings?: Props }): ToolDef {
  const { verb, name, description, settings = {} } = def;
  return {
    name,
    description: `${description} ${PREVIEW_FIRST}`,
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 500, description: 'Listing UUIDs.' },
        ...settings,
        platforms: PLATFORMS,
        ...BULK_FILTERS_PROP,
        preview: {
          type: 'boolean',
          description: 'Only say which listings are eligible and why the others are skipped; change nothing.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, preview, listingIds, filters, ...params } = args as Record<string, unknown> & {
        idempotencyKey?: string;
        preview?: boolean;
      };
      // No settings given: leave params out so the route applies that automation's own defaults.
      const body = {
        verb,
        listingIds,
        ...(Object.keys(params).length ? { params } : {}),
        ...(filters !== undefined ? { filters } : {}),
      };
      if (preview === true) return apiPost('/v1/listings/bulk-automation/preview', body);
      return apiPost('/v1/listings/bulk-automation', body, idempotencyKey);
    },
  };
}

const DISCOUNT = {
  percent: { type: 'number', description: 'Percent off, 1-90. Give this or amountCents.' },
  amountCents: { type: 'integer', minimum: 1, description: 'Amount off in cents. Give this or percent.' },
} as const;

export const listingsAutomation: ToolDef[] = [
  automationTool({
    verb: 'offer_likers',
    name: 'send_offers_to_likers',
    description:
      'Send a private offer to everyone who liked each selected listing, and to eBay watchers. Marketplace rules are ' +
      'enforced: Poshmark and Mercari offers at least 10% off, Mercari once per 3 days, eBay watcher offers on ' +
      "fixed-price listings only, Grailed 2 offers per listing; no offer goes below the seller's offer floor or " +
      'break-even. Offers reach buyers.',
    settings: {
      ...DISCOUNT,
      base: { type: 'string', enum: ['current', 'original'], description: 'Discount from the current or the original price.' },
      shippingDiscount: { type: 'boolean', description: 'Add a shipping discount where the marketplace has one.' },
      message: { type: 'string', maxLength: 250, description: 'A note to the buyer (eBay only).' },
    },
  }),
  automationTool({
    verb: 'share',
    name: 'share_listings',
    description:
      'Share each selected listing now on the marketplaces that have sharing.',
    settings: {},
  }),
  automationTool({
    verb: 'relist',
    name: 'relist_stale_listings',
    description:
      'End and relist the marketplace copies of each selected listing that have been live at least minAgeDays, so they ' +
      'show as new.',
    settings: { minAgeDays: { type: 'integer', minimum: 0, description: 'Only copies live at least this many days.' } },
  }),
  automationTool({
    verb: 'price_drop',
    name: 'drop_listing_prices',
    description:
      'Lower the price of each selected listing by a percent or an amount, never below floorCents. Price drops change ' +
      'live prices and notify buyers on some marketplaces.',
    settings: { ...DISCOUNT, floorCents: { type: 'integer', minimum: 0, description: 'Never price below this, in cents.' } },
  }),
  automationTool({
    verb: 'bump',
    name: 'bump_listings',
    description:
      'Push each selected listing back to the top of its marketplace feed.',
    settings: {},
  }),
  automationTool({
    verb: 'share_party',
    name: 'share_listings_to_party',
    description:
      'Share each selected listing to followers and to a Posh Party.',
    settings: { partyId: { type: 'string', maxLength: 80, description: 'The party to share to. Omit for the current one.' } },
  }),
  automationTool({
    verb: 'follow_back',
    name: 'follow_back_followers',
    description:
      'Follow back the people who recently followed the seller on the marketplaces of the selected listings.',
    settings: { max: { type: 'integer', minimum: 1, maximum: 200, description: 'How many to follow back at most.' } },
  }),
  automationTool({
    verb: 'like_back',
    name: 'like_back_likers',
    description:
      'Like an item from each person who liked the selected listings.',
    settings: {
      maxPerListing: { type: 'integer', minimum: 1, maximum: 10, description: 'People to like back per listing.' },
      cooldownDays: { type: 'integer', minimum: 0, maximum: 365, description: 'Skip people liked back within this many days.' },
    },
  }),
];
