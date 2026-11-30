import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The rest of the cross-marketplace buyer surface — saved fit garments,
 * card-break spots, a shop-together room, parties / price guide / creators,
 * and pickup points.
 *
 * Needs a BUYER token (an Atlas access token, scoped `buyer:*`). The tools that can
 * spend money (`purchase_extras`, `market_orders`, `vault`) stay in the seller
 * MCP server.
 *
 * Tools whose actions use DIFFERENT HTTP methods dispatch through functions
 * declared above the array, so the v1-parity scanner cannot cross them.
 */

const enc = encodeURIComponent;
const need = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required for this action`);
  return enc(v);
};

function fit(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: 'vocabulary' | 'list' | 'add' | 'remove'; id?: string; label?: string; measurements?: Record<string, unknown> };
  if (a.action === 'vocabulary') return apiGet('/v1/buyer/fit/vocabulary');
  if (a.action === 'list') return apiGet('/v1/buyer/fit/refs');
  if (a.action === 'add') return apiPost('/v1/buyer/fit/refs', { label: a.label, measurements: a.measurements ?? {} });
  return apiDelete(`/v1/buyer/fit/refs/${need(a.id, "id")}`);
}

function breaks(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: 'mine' | 'get' | 'hold' | 'release'; id?: string; spotId?: string };
  if (a.action === 'mine') return apiGet('/v1/buyer/breaks');
  if (a.action === 'get') return apiGet(`/v1/buyer/breaks/${need(a.id, "id")}`);
  const id = need(a.id, "id");
  const spot = need(a.spotId, "spotId");
  if (a.action === 'hold') return apiPost(`/v1/buyer/breaks/${id}/spots/${spot}/hold`, {});
  return apiDelete(`/v1/buyer/breaks/${id}/spots/${spot}/hold`);
}

function room(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: 'get' | 'join' | 'leave' | 'remove_item' | 'vote' | 'say'; code: string; itemId?: string; vote?: number; body?: string };
  const c = need(a.code, "code");
  if (a.action === 'get') return apiGet(`/v1/buyer/together/${c}`);
  if (a.action === 'join') return apiPost(`/v1/buyer/together/${c}/join`, {});
  if (a.action === 'leave') return apiPost(`/v1/buyer/together/${c}/leave`, {});
  if (a.action === 'remove_item') return apiDelete(`/v1/buyer/together/${c}/items/${need(a.itemId, "itemId")}`);
  if (a.action === 'vote') return apiPost(`/v1/buyer/together/${c}/items/${need(a.itemId, "itemId")}/vote`, { vote: a.vote ?? 0 });
  return apiPost(`/v1/buyer/together/${c}/messages`, { body: a.body ?? '' });
}

function discoverMore(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { what: 'parties' | 'party' | 'party_listings' | 'price_guide' | 'creator' | 'stream_auction'; slug?: string; handle?: string; streamId?: string; filters?: Record<string, string>; limit?: number };
  if (a.what === 'parties') return apiGet('/v1/buyer/parties');
  if (a.what === 'party') return apiGet(`/v1/buyer/parties/${need(a.slug, "slug")}`);
  if (a.what === 'party_listings') return apiGet(`/v1/buyer/parties/${need(a.slug, "slug")}/listings`, { limit: a.limit });
  if (a.what === 'price_guide') return apiGet('/v1/buyer/price-guide', a.filters ?? {});
  if (a.what === 'stream_auction') return apiGet(`/v1/buyer/live-streams/${need(a.streamId, "streamId")}/auction`);
  return apiGet(`/v1/buyer/creators/${need(a.handle, "handle")}`);
}

function delivery(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { what: 'pickup_points' | 'purchase' | 'consolidations'; zip?: string; line1?: string; city?: string; state?: string; country?: string; purchaseId?: string };
  if (a.what === 'pickup_points') return apiGet('/v1/buyer/pickup-points', { zip: a.zip, line1: a.line1, city: a.city, state: a.state, country: a.country });
  if (a.what === 'purchase') return apiGet(`/v1/buyer/purchases/${need(a.purchaseId, "purchaseId")}/delivery`);
  return apiGet('/v1/buyer/consolidations');
}

export const xmarketExtraTools: ToolDef[] = [
  {
    name: 'fit_garments',
    description: 'Reference garments for fit: vocabulary (garment kinds + measurements), list, add (label + flat measurements in inches), remove (id). buyer:activity:*.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['vocabulary', 'list', 'add', 'remove'], description: 'vocabulary = garment kinds and their measurement keys; list = your saved garments; add = save one (label, measurements); remove = delete one (id).' },
        id: { type: 'string', description: 'remove: the saved garment id (from list).' },
        label: { type: 'string', description: 'add: a name for the garment ("my favourite jeans"), 1-80 characters.' },
        measurements: { type: 'object', description: 'kind plus measurement keys from vocabulary, in inches.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => fit(args),
  },
  {
    name: 'card_breaks',
    description: 'Card breaks: mine (spots you hold or bought), get (a break\'s board), hold / release a pick-your-spot spot (then buy it through checkout before the hold lapses). buyer:orders:read / buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['mine', 'get', 'hold', 'release'], description: "mine = spots you hold or bought; get = one break's board (id); hold = reserve a pick-your-spot spot (id, spotId); release = let a held spot go (id, spotId)." },
        id: { type: 'string', description: 'get / hold / release: the break id.' },
        spotId: { type: 'string', description: 'hold / release: the spot id from the break board.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => breaks(args),
  },
  {
    name: 'together_room',
    description: 'One shop-together room by code: get (board, votes, chat), join, leave, remove_item, vote (-1 / 0 / 1 on an item), say (chat). buyer:activity:*.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'join', 'leave', 'remove_item', 'vote', 'say'], description: 'get = board, votes and chat; join / leave the room; remove_item = take an item you added off the board (itemId); vote = vote on an item (itemId, vote); say = post to the chat (body).' },
        code: { type: 'string', description: 'The room code.' },
        itemId: { type: 'string', description: 'remove_item / vote: the board item id (from get).' },
        vote: { type: 'number', enum: [-1, 0, 1], description: 'vote: 1 = up, -1 = down, 0 = clear your vote.' },
        body: { type: 'string', description: 'say: the chat message text.' },
      },
      required: ['action', 'code'],
      additionalProperties: false,
    },
    handler: (args) => room(args),
  },
  {
    name: 'discover_more',
    description: 'parties, party (slug), party_listings (slug), price_guide (filters: q, brand, category, condition, size … — what matching items SOLD for), creator (handle), stream_auction (streamId: the auction live now — bid on its slug with the auction bid tool). buyer:catalog:read; stream_auction buyer:auctions:read.',
    inputSchema: {
      type: 'object',
      properties: {
        what: { type: 'string', enum: ['parties', 'party', 'party_listings', 'price_guide', 'creator', 'stream_auction'], description: 'parties = shopping parties; party = one party (slug); party_listings = listings shared to it, featured first (slug); price_guide = what matching items sold for (filters); creator = a creator storefront (handle); stream_auction = the auction live on a stream now (streamId).' },
        streamId: { type: 'string', description: 'stream_auction: the live stream id.' },
        slug: { type: 'string', description: 'party / party_listings: the party slug.' },
        handle: { type: 'string', description: "creator: the creator's handle." },
        filters: { type: 'object', description: 'price_guide: browse filters (q, brand, category, condition, size …); needs at least q, brand or category.' },
        limit: { type: 'number', description: 'party_listings: most listings to return.' },
      },
      required: ['what'],
      additionalProperties: false,
    },
    handler: (args) => discoverMore(args),
  },
  {
    name: 'delivery_info',
    description:
      'Where parcels go besides the door. pickup_points (zip, line1, city, state, country): UPS Access Points / FedEx Hold at Location '
      + 'near an address — pass one as pickupPoint at checkout on Crossly. purchase (purchaseId): the point a purchase is held at, with its '
      + 'release code, or its ship-together consolidation. consolidations: the buyer\'s ship-together orders. buyer:catalog:read / buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: {
        what: { type: 'string', enum: ['pickup_points', 'purchase', 'consolidations'], description: 'pickup_points = carrier pickup points near an address; purchase = where one purchase is held or consolidated (purchaseId); consolidations = your ship-together orders.' },
        zip: { type: 'string', description: 'pickup_points: postal code of the address to search near.' },
        line1: { type: 'string', description: 'pickup_points: street line of the address.' },
        city: { type: 'string', description: 'pickup_points: city of the address.' },
        state: { type: 'string', description: 'pickup_points: state / region code (e.g. CA).' },
        country: { type: 'string', description: 'pickup_points: ISO country code (e.g. US).' },
        purchaseId: { type: 'string', description: 'purchase: the purchase id.' },
      },
      required: ['what'],
      additionalProperties: false,
    },
    handler: (args) => delivery(args),
  },
];
