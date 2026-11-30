import { apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Cross-marketplace buyer features — gift finder, per-listing insights (fit,
 * resale value, impact, bought-together, reviews, quick questions, card
 * break, group buy), returns, buybacks, shop-together rooms, the cart
 * optimizer, instant offers and collection sets.
 *
 * Needs a BUYER token (an Atlas access token, scoped `buyer:*`). The tools that can
 * spend money (`subscriptions`, `split_purchase`, `hunts`, `group_buy`) stay in
 * the seller MCP server.
 *
 * Tools whose actions use DIFFERENT HTTP methods dispatch through functions
 * declared above the array, so the v1-parity scanner cannot cross them.
 */

const enc = encodeURIComponent;

function instantOffers(args: Record<string, unknown>): Promise<unknown> {
  const { action, portfolioId, offerId } = args as { action: 'quote' | 'list' | 'accept'; portfolioId?: string; offerId?: string };
  if (action === 'list') return apiGet('/v1/buyer/instant-offers');
  if (action === 'accept') {
    const id = enc(String(offerId ?? ''));
    return apiPost(`/v1/buyer/instant-offers/${id}/accept`, {});
  }
  const pid = enc(String(portfolioId ?? ''));
  return apiGet(`/v1/buyer/collection/${pid}/offer`);
}

function collectionSets(args: Record<string, unknown>): Promise<unknown> {
  const { action, category, brandSlug, modelSlug, optIn } = args as { action: 'list' | 'detail' | 'leaderboard'; category?: string; brandSlug?: string; modelSlug?: string; optIn?: boolean };
  if (action === 'leaderboard') return apiPut('/v1/buyer/collection/sets/leaderboard', { optIn: !!optIn });
  if (action === 'detail') {
    const c = enc(String(category ?? ''));
    const b = enc(String(brandSlug ?? ''));
    const m = enc(String(modelSlug ?? ''));
    return apiGet(`/v1/buyer/collection/sets/${c}/${b}/${m}`);
  }
  return apiGet('/v1/buyer/collection/sets');
}

function giftFinder(args: Record<string, unknown>): Promise<unknown> {
  const { action, for: who, interest, budget, page } = args as { action: 'options' | 'search'; for?: string; interest?: string; budget?: string; page?: number };
  if (action === 'options') return apiGet('/v1/buyer/gift-finder/options');
  return apiGet('/v1/buyer/gift-finder', { for: who, interest, budget, page });
}

function listingInsight(args: Record<string, unknown>): Promise<unknown> {
  const { what, slug, withMedia } = args as { what: string; slug: string; withMedia?: boolean };
  const s = enc(slug);
  if (what === 'fit') return apiGet(`/v1/buyer/listings/${s}/fit`);
  if (what === 'resale_value') return apiGet(`/v1/buyer/listings/${s}/resale-value`);
  if (what === 'impact') return apiGet(`/v1/buyer/listings/${s}/impact`);
  if (what === 'bought_together') return apiGet(`/v1/buyer/listings/${s}/bought-together`);
  if (what === 'seller_reviews') return apiGet(`/v1/buyer/listings/${s}/seller-reviews`, withMedia ? { withMedia: '1' } : undefined);
  if (what === 'quick_questions') return apiGet(`/v1/buyer/listings/${s}/quick-questions`);
  if (what === 'card_break') return apiGet(`/v1/buyer/listings/${s}/break`);
  if (what === 'cert') return apiGet(`/v1/buyer/listings/${s}/cert`);
  return apiGet(`/v1/buyer/listings/${s}/group-buy`);
}

function together(args: Record<string, unknown>): Promise<unknown> {
  const { action, code, name, slug } = args as { action: 'list' | 'create' | 'add_item'; code?: string; name?: string; slug?: string };
  if (action === 'list') return apiGet('/v1/buyer/together');
  if (action === 'create') return apiPost('/v1/buyer/together', { name: name ?? '' });
  if (!code || !slug) return Promise.reject(new Error('code and slug are required to add an item'));
  return apiPost(`/v1/buyer/together/${enc(code)}/items`, { slug });
}

export const xmarketTools: ToolDef[] = [
  {
    name: 'gift_finder',
    description: 'Find gifts: options = the recipients, their interests and budget bands; search = live listings for one. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['options', 'search'], description: 'options = the recipient, interest and budget keys to choose from; search = live listings matching for / interest / budget.' },
        for: { type: 'string', description: 'Recipient key from options (her, him, kids, …).' },
        interest: { type: 'string', description: 'Interest key for that recipient; omit for all of them.' },
        budget: { type: 'string', description: 'Budget band key (u25, u50, u100, u250, any).' },
        page: { type: 'number', description: 'search: results page, starting at 1; the response says hasMore.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => giftFinder(args),
  },
  {
    name: 'listing_insight',
    description:
      'Facts about one listing: fit (its measurements vs the buyer\'s saved garments), resale_value (sold comps for the brand + category, '
      + 'and the buyback offer when on), impact (sourced footprint of making a new one), bought_together, seller_reviews, quick_questions, '
      + 'card_break, group_buy, cert (a graded listing checked with the grader: verified / mismatch / not_found / unchecked, population, pop higher). '
      + 'Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        what: { type: 'string', enum: ['fit', 'resale_value', 'impact', 'bought_together', 'seller_reviews', 'quick_questions', 'card_break', 'group_buy', 'cert'], description: "Which fact: fit = vs your saved garments; resale_value = sold comps + buyback offer; impact = footprint of a new one; bought_together = items bought with it; seller_reviews = the seller's reviews; quick_questions = preset questions to ask; card_break = its break board; group_buy = its open group buy; cert = grader cert check." },
        slug: { type: 'string', description: 'The listing slug.' },
        withMedia: { type: 'boolean', description: 'seller_reviews only: reviews with photos.' },
      },
      required: ['what', 'slug'],
      additionalProperties: false,
    },
    handler: (args) => listingInsight(args),
  },
  {
    name: 'return_purchase',
    description: 'Start a return under the seller\'s policy (changed_mind, doesnt_fit, other) or send back a try-at-home item (try_at_home). Requires buyer:orders:write.',
    inputSchema: {
      type: 'object',
      properties: {
        purchaseId: { type: 'string', description: 'The purchase to return.' },
        reason: { type: 'string', enum: ['changed_mind', 'doesnt_fit', 'try_at_home', 'other'], description: "changed_mind / doesnt_fit / other = a return under the seller's policy (refund may differ by reason); try_at_home = send back a try-at-home item you are not keeping." },
        note: { type: 'string', description: 'Optional note to the seller, up to 500 characters.' },
        fit: { type: 'string', enum: ['small', 'large'], description: 'doesnt_fit only: which way it didn\'t fit (teaches the buyer\'s size memory).' },
      },
      required: ['purchaseId', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { purchaseId, reason, note, fit } = args as { purchaseId: string; reason: string; note?: string; fit?: string };
      return apiPost(`/v1/buyer/purchases/${enc(purchaseId)}/return`, { reason, ...(note ? { note } : {}), ...(fit ? { fit } : {}) });
    },
  },
  {
    name: 'request_buyback',
    description: 'Ask Crossly to buy an item back under its buyback guarantee (store credit). Requires buyer:orders:write.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The buyback guarantee id.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const id = enc(String(args.id ?? ''));
      return apiPost(`/v1/buyer/buybacks/${id}/request`, {});
    },
  },
  {
    name: 'shop_together',
    description: 'Shop-together rooms: list; create a room (returns its code); add_item puts a listing on a room\'s board. Requires buyer:activity:read / buyer:activity:write.',
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'add_item'], description: "list = rooms you are in; create = open a new room (name) and get its code; add_item = put a listing (slug) on a room's board (code)." },
        code: { type: 'string', description: 'add_item: the room code.' },
        name: { type: 'string', description: 'create: the room name.' },
        slug: { type: 'string', description: 'add_item: the listing slug to add.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => together(args),
  },
  {
    name: 'cart_optimizer',
    description: "Price a shopping list: one item per line (\"2 Charizard Base Set\"). Returns the cheapest delivered basket across sellers, one pick per line, items + each seller's shipping with free-shipping thresholds applied. fewestPackages prefers fewer sellers. Adds nothing to the cart. Requires buyer:cart:read.",
    inputSchema: {
      type: 'object',
      properties: {
        text: { type: 'string', description: 'The shopping list, one item per line with an optional leading quantity ("2 Charizard Base Set"); up to 10,000 characters.' },
        fewestPackages: { type: 'boolean', description: 'Prefer fewer sellers (fewer packages) over the absolute lowest total.' },
      },
      required: ['text'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/cart-optimizer', args),
  },
  {
    name: 'instant_offers',
    description: "Sell from your collection: quote shows the top open market bid and Crossly's instant store-credit offer for one collection item (portfolioId); list shows your offers; accept locks an offer (offerId) — ops then send a prepaid label and pay the credit once it checks out. Requires buyer:offers:read / buyer:offers:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['quote', 'list', 'accept'], description: "quote = top market bid + Crossly's instant offer for one collection item (portfolioId); list = your instant offers; accept = lock one offer (offerId)." },
        portfolioId: { type: 'string', description: 'quote: the collection item id.' },
        offerId: { type: 'string', description: 'accept: the instant offer id (from quote or list).' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => instantOffers(args),
  },
  {
    name: 'collection_sets',
    description: "Set completion from your collection: list the sets you are collecting (owned / total, percent); detail one set (category + brandSlug + modelSlug from list) for every piece, its lowest market ask, the cost to complete, and the opt-in leaderboard with your rank; leaderboard turns showing yourself on boards on or off (optIn). Requires buyer:orders:read; leaderboard needs buyer:activity:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'detail', 'leaderboard'], description: 'list = sets you are collecting; detail = one set (category + brandSlug + modelSlug) piece by piece; leaderboard = show or hide yourself on set leaderboards (optIn).' },
        category: { type: 'string', description: 'detail: the set category, as returned by list.' },
        brandSlug: { type: 'string', description: 'detail: the set brand slug, as returned by list.' },
        modelSlug: { type: 'string', description: 'detail: the set model slug, as returned by list.' },
        optIn: { type: 'boolean', description: 'leaderboard: true = show you (by public handle) on boards; false or omitted = hide you.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => collectionSets(args),
  },
];
