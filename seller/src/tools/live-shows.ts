import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Live shows (W8a): the buyer side (lineup, "sold here" replay moment, one
 * box per show, gifts sent) and the seller side (set a lineup, ship a show box
 * with one label). Dispatches through functions declared above the array, so
 * the v1-parity scanner cannot cross GET / PUT / POST actions.
 */

const enc = encodeURIComponent;
const need = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required for this action`);
  return enc(v);
};

function buyerLive(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; streamId?: string; purchaseId?: string };
  switch (a.action) {
    case 'lineup': return apiGet(`/v1/buyer/live-streams/${need(a.streamId, "streamId")}/lineup`);
    case 'moment': return apiGet(`/v1/buyer/purchases/${need(a.purchaseId, "purchaseId")}/live-moment`);
    case 'shipments': return apiGet('/v1/buyer/live-shipments');
    case 'gifts_sent': return apiGet('/v1/buyer/gifts/sent');
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

function sellerLive(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; streamId?: string; shipmentId?: string; platformListingIds?: string[]; fromVault?: Array<{ platformListingId: string; vaultItemId?: string }>; vaultItemId?: string; status?: string; trackingNumber?: string; carrier?: string };
  switch (a.action) {
    case 'set_lineup': return apiPut(`/v1/live-streams/${need(a.streamId, "streamId")}/lineup`, { platformListingIds: a.platformListingIds ?? [], ...(a.fromVault ? { fromVault: a.fromVault } : {}) });
    case 'add_to_next_show': need(a.vaultItemId, 'vaultItemId'); return apiPost('/v1/live-streams/next/lineup', { vaultItemId: a.vaultItemId });
    case 'vault_fulfilment': return apiGet(`/v1/live-streams/${need(a.streamId, 'streamId')}/vault-fulfilment`);
    case 'shipments': return apiGet('/v1/live-shipments', { ...(a.streamId ? { streamId: a.streamId } : {}), ...(a.status ? { status: a.status } : {}) });
    case 'buy_label': return apiPost(`/v1/live-shipments/${need(a.shipmentId, "shipmentId")}/label`, {});
    case 'ship': return apiPost(`/v1/live-shipments/${need(a.shipmentId, "shipmentId")}/ship`, { trackingNumber: a.trackingNumber, ...(a.carrier ? { carrier: a.carrier } : {}) });
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

function attachToShow(args: Record<string, unknown>): Promise<unknown> {
  const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
  return apiPost('/v1/listings/bulk-attach-show', body, idempotencyKey);
}

function upcomingShows(args: Record<string, unknown>): Promise<unknown> {
  return apiGet('/v1/live/shows/upcoming', args.includeWhatnot === true ? { include: 'whatnot' } : {});
}

export const liveShowTools: ToolDef[] = [
  {
    name: 'list_upcoming_shows',
    description: "Your live shows that can still take listings (scheduled or live), soonest first, with how many items each lineup holds. includeWhatnot also reports whether Whatnot shows can be listed (they cannot yet: Whatnot's show list has no wire). Use an id from here with attach_listings_to_show. Needs listings:read.",
    inputSchema: {
      type: 'object',
      properties: {
        includeWhatnot: { type: 'boolean', description: 'Also report whether Whatnot shows can be listed.' },
      },
      additionalProperties: false,
    },
    handler: (args) => upcomingShows(args),
  },
  {
    name: 'attach_listings_to_show',
    description: "Add listings to a live show. source crossly (default): each listing's Crossly copy is appended to the show's lineup (mode lineup only); a listing with no Crossly copy comes back not_on_crossly, one past the 200-item cap lineup_full. source whatnot: the show is recorded on each listing's Whatnot tab with mode lineup, reserved_for_live or flash_sale (flash.percent required, flash.perBuyerCap optional); showId is then the Whatnot show's id or link and optional. One Activity entry per listing. Needs listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        listingIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 200, description: 'Listing UUIDs to add.' },
        source: { type: 'string', enum: ['crossly', 'whatnot'], description: 'Which kind of show. Default crossly.' },
        showId: { type: 'string', description: 'crossly: the show id (from list_upcoming_shows), required. whatnot: the Whatnot show id or link, optional.' },
        mode: { type: 'string', enum: ['lineup', 'reserved_for_live', 'flash_sale'], description: 'Default lineup. Crossly shows take lineup only.' },
        flash: {
          type: 'object',
          properties: {
            percent: { type: 'integer', minimum: 1, maximum: 90, description: 'Percent off in the flash sale.' },
            perBuyerCap: { type: 'integer', minimum: 1, maximum: 100, description: 'Most units one buyer can take.' },
          },
          required: ['percent'],
          additionalProperties: false,
          description: 'Required with mode flash_sale, refused otherwise.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingIds'],
      additionalProperties: false,
    },
    handler: (args) => attachToShow(args),
  },
  {
    name: 'live_show_buyer',
    description: "Buyer side of live shows: lineup lists what a show will sell, in order, with prices and availability; moment says which show a purchase was bought in and the offset in seconds into its replay where it sold (null if not bought live); shipments lists the buyer's one-box-per-show shipments (postage charged once, the rest refunded when it ships); gifts_sent lists items sent as gifts with teaser/opened/thank-you status. Needs buyer:catalog:read (lineup) or buyer:orders:read.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['lineup', 'moment', 'shipments', 'gifts_sent'], description: 'lineup: a show’s items in order. moment: where a purchase sold in a replay. shipments: your show boxes. gifts_sent: gifts you sent.' },
        streamId: { type: 'string', description: 'lineup: the live show id.' },
        purchaseId: { type: 'string', description: 'moment: the purchase id (from your orders).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => buyerLive(args),
  },
  {
    name: 'live_show_seller',
    description: "Seller side of live shows: set_lineup orders your Crossly listings into a show's lineup (buyers see it before joining; a lineup item sold during the show is recorded at its replay moment; fromVault marks items that ship from your Crossly vault, see list_vault_sell_sources); add_to_next_show puts a vaulted unit you sent in at the end of your next scheduled show, shipping from the vault; vault_fulfilment lists a show's sales the vault ships and where each stands; shipments lists each buyer's box of orders from one show; buy_label buys ONE label rated for the whole box; ship marks the box shipped with your own tracking. Shipping a box refunds the buyer's postage on every order but the most expensive one. Needs listings:write (lineup) or orders:read / orders:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set_lineup', 'add_to_next_show', 'vault_fulfilment', 'shipments', 'buy_label', 'ship'], description: 'set_lineup: replace a show’s lineup. add_to_next_show: a vault unit onto your next show. vault_fulfilment: a show’s vault-shipped sales. shipments: list show boxes. buy_label: one label for a box. ship: ship a box with your own tracking.' },
        streamId: { type: 'string', description: 'set_lineup / vault_fulfilment (required) / shipments (optional filter): the live show id.' },
        platformListingIds: { type: 'array', items: { type: 'string' }, description: 'set_lineup: your Crossly platform listing ids, in selling order (max 200).' },
        fromVault: { type: 'array', items: { type: 'object', properties: { platformListingId: { type: 'string' }, vaultItemId: { type: 'string' } }, required: ['platformListingId'], additionalProperties: false }, description: 'set_lineup: the lineup items that ship from your vault (each listing’s item needs a unit you sent in). Omit to keep each item’s source.' },
        vaultItemId: { type: 'string', description: 'add_to_next_show: the vault unit id (from list_vault_sell_sources).' },
        status: { type: 'string', enum: ['open', 'shipped'], description: 'shipments: open = still to ship, shipped = done.' },
        shipmentId: { type: 'string', description: 'buy_label / ship: the show box id (from shipments).' },
        trackingNumber: { type: 'string', description: 'ship: the tracking number of the label you used.' },
        carrier: { type: 'string', description: 'ship: the carrier (e.g. USPS, UPS).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => sellerLive(args),
  },
];
