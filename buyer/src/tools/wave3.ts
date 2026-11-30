import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Buyer wave 3: price guarantees and price protection, video requests, gift
 * registries and size memory. Layaways and rentals take payments, so they stay
 * in the seller MCP server with the seller-side wave 3 tools.
 *
 * Tools dispatch through functions declared above the array, so the
 * v1-parity scanner cannot cross GET / PUT actions.
 */

const enc = encodeURIComponent;
const need = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required for this action`);
  return enc(v);
};

function priceGuarantee(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; slug?: string; orderId?: string };
  switch (a.action) {
    case 'price': return apiGet(`/v1/buyer/catalog/listings/${need(a.slug, "slug")}/price`);
    case 'protection': return apiGet(`/v1/buyer/orders/${need(a.orderId, "orderId")}/price-protection`);
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

function videoRequests(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; slug?: string; note?: string };
  switch (a.action) {
    case 'request': return apiPost(`/v1/buyer/catalog/listings/${need(a.slug, "slug")}/video-requests`, { note: a.note });
    case 'for_listing': return apiGet(`/v1/buyer/catalog/listings/${need(a.slug, "slug")}/videos`);
    case 'mine': return apiGet('/v1/buyer/video-requests');
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

function registries(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; id?: string; token?: string; q?: string; platformListingId?: string; giftId?: string; desired?: number; thanked?: boolean; title?: string; kind?: string; eventDate?: string; message?: string; shipAddressId?: string };
  const fields = { ...(a.title ? { title: a.title } : {}), ...(a.kind ? { kind: a.kind } : {}), ...(a.eventDate !== undefined ? { eventDate: a.eventDate } : {}), ...(a.message !== undefined ? { message: a.message } : {}), ...(a.shipAddressId !== undefined ? { shipAddressId: a.shipAddressId } : {}) };
  switch (a.action) {
    case 'list': return apiGet('/v1/buyer/registries');
    case 'create': return apiPost('/v1/buyer/registries', fields);
    case 'search': return apiGet('/v1/buyer/registries/search', { q: a.q ?? '' });
    case 'get': return apiGet(`/v1/buyer/registries/${need(a.id, "id")}`);
    case 'update': return apiPatch(`/v1/buyer/registries/${need(a.id, "id")}`, fields);
    case 'delete': return apiDelete(`/v1/buyer/registries/${need(a.id, "id")}`);
    case 'set_desired': return apiPut(`/v1/buyer/registries/${need(a.id, "id")}/items/${need(a.platformListingId, "platformListingId")}`, { desired: a.desired ?? 1 });
    case 'gifts': return apiGet(`/v1/buyer/registries/${need(a.id, "id")}/gifts`);
    case 'mark_thanked': return apiPost(`/v1/buyer/registries/${need(a.id, "id")}/gifts/${need(a.giftId, "giftId")}/thanked`, { thanked: a.thanked !== false });
    case 'view': return apiGet(`/v1/buyer/registry/${need(a.token, "token")}`);
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

function sizeMemory(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; slug?: string; purchaseId?: string; fit?: string };
  switch (a.action) {
    case 'listing': return apiGet(`/v1/buyer/catalog/listings/${need(a.slug, "slug")}/my-size`);
    case 'prompts': return apiGet('/v1/buyer/size-memory/prompts');
    case 'answer': return apiPost(`/v1/buyer/purchases/${need(a.purchaseId, "purchaseId")}/fit`, { fit: a.fit });
    case 'sizes': return apiGet('/v1/buyer/size-memory/sizes');
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

export const wave3Tools: ToolDef[] = [
  {
    name: 'price_guarantee',
    description: "Crossly's price guarantees, buyer side. price: today's price for a listing — when the seller has the same item live on another marketplace for less, Crossly charges that (priceMatch says which marketplace), and lowestAnywhere lists the marketplaces it is guaranteed not to be cheaper on; priceCheck rates the price against real sales of the same catalog item in the same condition over 180 days (verdict great / good / fair / high, medianCents and the middle-half lowCents–highCents range, all in CENTS; null until 3+ sales from 2+ sellers). protection: an order's price protection — if the item gets cheaper before `until`, the difference goes to the buyer's Bucks automatically; creditedCents is what it has paid so far. Needs buyer:catalog:read (price) or buyer:orders:read (protection).",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['price', 'protection'], description: 'price: a listing’s guaranteed price. protection: an order’s price protection.' },
        slug: { type: 'string', description: 'price: the listing slug, as in /shop/<slug>.' },
        orderId: { type: 'string', description: 'protection: the order (purchase) id.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => priceGuarantee(args),
  },
  {
    name: 'video_requests',
    description: "Ask a seller for a video of an item, buyer side. request asks (one open request per item; an optional note says what to show); for_listing lists the clips the seller already recorded for that item, with the question each answers; mine lists the buyer's requests and their answers. Asking needs buyer:activity:write; reading buyer:catalog:read / buyer:activity:read.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['request', 'for_listing', 'mine'], description: 'request: ask for a video. for_listing: answered clips for an item. mine: my requests.' },
        slug: { type: 'string', description: 'request / for_listing: the listing slug, as in /shop/<slug>.' },
        note: { type: 'string', description: 'request: what you want to see, e.g. "the zipper working" (max 500 chars).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => videoRequests(args),
  },
  {
    name: 'gift_registries',
    description: "Gift registries (wedding, baby, birthday, housewarming, graduation, other): a wishlist with an occasion, a date, how many of each item are wanted, and a hidden ship-to address. list / get / create / update / delete manage the buyer's own (shipAddressId must be one of their saved addresses — guests never see it); set_desired sets how many of an item are wanted (1–50); gifts is the thank-you list and mark_thanked ticks one; search finds someone's registry by its name or theirs; view shows a registry as a guest sees it, from its token. Items are added like any wishlist item (the registry's wishlistId). Reading needs buyer:wishlist:read (search/view buyer:catalog:read), changes buyer:wishlist:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'search', 'get', 'update', 'delete', 'set_desired', 'gifts', 'mark_thanked', 'view'], description: 'Which registry operation to run.' },
        id: { type: 'string', description: 'The registry id (from list), for get / update / delete / set_desired / gifts / mark_thanked.' },
        token: { type: 'string', description: 'view: the token in a registry link.' },
        q: { type: 'string', description: 'search: a registry title or the registrant’s name.' },
        title: { type: 'string', description: 'create / update: the registry name.' },
        kind: { type: 'string', enum: ['wedding', 'baby', 'birthday', 'housewarming', 'graduation', 'other'], description: 'create / update: the occasion.' },
        eventDate: { type: 'string', description: 'create / update: the date, YYYY-MM-DD (empty to clear).' },
        message: { type: 'string', description: 'create / update: a note to guests.' },
        shipAddressId: { type: 'string', description: 'create / update: one of your saved address ids — where guests’ gifts ship.' },
        platformListingId: { type: 'string', description: 'set_desired: the item’s platform listing id.' },
        desired: { type: 'number', description: 'set_desired: how many you want (1–50).' },
        giftId: { type: 'string', description: 'mark_thanked: the gift id from gifts.' },
        thanked: { type: 'boolean', description: 'mark_thanked: false to untick (default true).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => registries(args),
  },
  {
    name: 'size_memory',
    description: "The buyer's size memory, learned from what they bought and kept (fit_garments is the separate inch-by-inch measurement check). listing: this item against their size (yourSize and brandSize, verdict your_size / smaller / larger, a warning when this brand and size ran small or large on them, and brandRuns — how other buyers say the brand runs); null for an unsized item. prompts: delivered sized orders waiting on how they fit. answer: say how a purchase fit (true_to_size, small, large). sizes: the learned sizes by kind of item (shoes, tops, bottoms, dresses, outerwear). Reading needs buyer:catalog:read / buyer:orders:read; answer buyer:orders:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['listing', 'prompts', 'answer', 'sizes'], description: 'Which size-memory operation to run.' },
        slug: { type: 'string', description: 'listing: the listing slug, as in /shop/<slug>.' },
        purchaseId: { type: 'string', description: 'answer: the purchase (from prompts).' },
        fit: { type: 'string', enum: ['true_to_size', 'small', 'large'], description: 'answer: how it fit.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => sizeMemory(args),
  },
];
