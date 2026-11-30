import { apiDelete, apiGet, apiPatch, apiPost, apiPut, STOREFRONT_ID_PROP, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The seller's wholesale store over /v1/wholesale (Hub → Wholesale): trade
 * profile, catalogs and their items with trade terms, quantity breaks, buyer
 * access requests, trade buyers, customer groups, net terms, wholesale orders
 * and on-account invoices. Money is integer CENTS. Reads need the
 * wholesale:read scope, everything else wholesale:write.
 */
const enc = encodeURIComponent;
type Args = Record<string, unknown> & { idempotencyKey?: string };
const split = (args: unknown) => {
  const { idempotencyKey, ...body } = (args ?? {}) as Args;
  return { idempotencyKey, body };
};
const id = (description: string) => ({ type: 'string', description });
const none = { type: 'object', properties: {}, additionalProperties: false } as const;

/** One level of the trade-terms cascade (item → catalog → profile). null = inherit from the level below. */
export const CASCADE_TERMS = {
  leadTimeDays: { type: ['integer', 'null'], minimum: 0, maximum: 365, description: 'Days from order to dispatch; null = inherit.' },
  verifiedOnly: { type: ['boolean', 'null'], description: 'Only Crossly-verified business accounts may order; null = inherit.' },
  priceVisibility: { type: ['string', 'null'], enum: ['everyone', 'approved', null], description: 'Who sees trade prices: everyone who can open the catalog, or approved buyers only; null = the visibility mode\'s default.' },
  returnPresetId: { type: ['string', 'null'], description: 'Your return policy preset for trade orders; null = inherit.' },
  paymentPresetId: { type: ['string', 'null'], description: 'Your payment policy preset for trade orders; null = inherit.' },
  shippingPresetId: { type: ['string', 'null'], description: 'Your shipping policy preset for trade orders; null = inherit.' },
  maxPerOrder: { type: ['integer', 'null'], minimum: 1, description: 'Most units per order; null = no limit / inherit.' },
  backorder: { type: ['string', 'null'], enum: ['no', 'allow', 'preorder', null], description: 'Take orders beyond stock: no, allow (backorder) or preorder; null = inherit.' },
};

const ITEM_TERMS = {
  wholesalePriceCents: { type: ['integer', 'null'], minimum: 0, description: "This catalog's trade price for the item in CENTS; null = the listing's own price. Applies to buyers who can open the catalog, from minOrderQuantity units." },
  minOrderQuantity: { type: ['integer', 'null'], minimum: 1, description: 'Units a buyer must order to get the trade price (MOQ); null = 1.' },
  casePack: { type: ['integer', 'null'], minimum: 1, description: 'Units per case; the buyer page steps quantities by it. null = sold singly.' },
  restockEta: { type: ['string', 'null'], description: 'Back-in-stock date YYYY-MM-DD; null clears.' },
  ...CASCADE_TERMS,
};

const CATALOG_FIELDS = {
  name: { type: 'string', description: 'Catalog name buyers see, up to 120 characters.' },
  slug: { type: 'string', description: 'URL slug (unique per seller); defaults from the name. The share link is /shop/catalogs/<your username>/<slug>.' },
  description: { type: 'string', description: 'Greeting shown to buyers who can open it, up to 2000 characters.' },
  visibility: { type: 'string', enum: ['public', 'public_prices_private', 'private_discoverable', 'link', 'invite'], description: 'public = everyone, prices too · public_prices_private = everyone sees items, approved buyers see prices · private_discoverable = listed in the directory, opened on approval · link = anyone with the URL · invite = named buyers only ("private" is accepted as invite).' },
  autoApprove: { type: 'string', enum: ['never', 'verified', 'all'], description: 'Approve access requests automatically: never, for verified businesses, or for everyone.' },
  minOrderQuantity: { type: ['integer', 'null'], minimum: 1, description: 'Catalog-wide MOQ its items inherit; null = 1.' },
  casePack: { type: ['integer', 'null'], minimum: 1, description: 'Catalog-wide case pack its items inherit.' },
  restockEta: { type: ['string', 'null'], description: 'Back-in-stock date YYYY-MM-DD for the catalog.' },
  ...CASCADE_TERMS,
  minOrderCents: { type: ['integer', 'null'], minimum: 0, description: 'Opening-order minimum in CENTS; null = none.' },
  requiresBusinessVerification: { type: 'boolean', description: 'Trade-only: buyers also need a Crossly-verified business account.' },
  coverImageUrl: { type: ['string', 'null'], description: 'Cover image URL (https); null removes it.' },
  listed: { type: 'boolean', description: 'Advertise it in the public wholesale directory (shows name, categories, region, minimum and item COUNT — never prices or items).' },
  directoryCategories: { type: 'array', items: { type: 'string' }, description: 'Category ids from list_wholesale_categories, or "other:<words>" (≤ 12).' },
  shipsFromRegion: { type: 'string', description: 'Where orders ship from, e.g. "Los Angeles, CA".' },
  directoryBlurb: { type: 'string', description: 'One-paragraph pitch for the directory, up to 400 characters.' },
};

export const wholesaleStoreTools: ToolDef[] = [
  {
    name: 'get_wholesale_overview',
    operation: 'getWholesaleOverview',
    description: 'Your wholesale store at a glance: the setup checklist (what is done / left), 30-day wholesale revenue in cents, open wholesale orders, outstanding invoices and amount, active trade buyers, buyers on terms and pending access requests. Scope wholesale:read.',
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/overview`),
  },
  {
    name: 'get_wholesale_profile',
    operation: 'getWholesaleProfile',
    description: "Your store's trade profile: company, tagline, logo/banner, contact, ships-from origin, lead time, order minimums (opening, first order, reorder, in cents), default MOQ / case pack / max per order / backorder / price visibility, return / payment / shipping preset ids, invoicing and its settings, buyer requirements and the directory defaults. Scope wholesale:read.",
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/profile`),
  },
  {
    name: 'update_wholesale_profile',
    operation: 'updateWholesaleProfile',
    description: 'Save your trade profile. Send only what changes; null clears. The profile is the bottom of the trade-terms cascade: catalogs and items that leave a term empty inherit it (saving never rewrites catalogs). shipsFrom is checked by the shipping validator. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        companyName: { type: ['string', 'null'], description: 'Trading name on invoices and the line sheet.' },
        contactEmail: { type: ['string', 'null'], description: 'Wholesale contact email; invoices reply to it.' },
        tagline: { type: ['string', 'null'], description: 'One line under your name, up to 80 characters.' },
        logoUrl: { type: ['string', 'null'], description: 'Logo image URL.' },
        bannerUrl: { type: ['string', 'null'], description: 'Banner image URL.' },
        yearFounded: { type: ['integer', 'null'], description: 'Year the business was founded.' },
        brandsCarried: { type: 'array', items: { type: 'string' }, description: 'Brands you carry (≤ 50).' },
        shipsFrom: {
          type: ['object', 'null'],
          properties: {
            postalCode: { type: 'string' },
            country: { type: 'string', description: 'ISO alpha-2.' },
            city: { type: ['string', 'null'] },
            region: { type: ['string', 'null'] },
          },
          required: ['postalCode', 'country'],
          description: 'Where orders ship from (postal code + country), validated; null clears.',
        },
        shipsFromRegion: { type: ['string', 'null'], description: 'Deprecated free-text region (derived from shipsFrom).' },
        minOrderCents: { type: ['integer', 'null'], minimum: 0, description: 'Order minimum in CENTS.' },
        minFirstOrderCents: { type: ['integer', 'null'], minimum: 0, description: "Minimum for a buyer's first order, CENTS." },
        minReorderCents: { type: ['integer', 'null'], minimum: 0, description: 'Minimum for every later order, CENTS.' },
        tradeRewardsBps: { type: ['integer', 'null'], minimum: 0, maximum: 2000, description: 'CBX rewards buyers earn on wholesale orders, basis points of the total (100 = 1%); null turns them off.' },
        minOrderQuantity: { type: ['integer', 'null'], minimum: 1, description: 'Default MOQ.' },
        casePack: { type: ['integer', 'null'], minimum: 1, description: 'Default case pack.' },
        invoicingEnabled: { type: 'boolean', description: 'Offer invoices / pay on account.' },
        invoiceSettings: { type: 'object', description: 'Invoice prefix, next number, auto-send, reminder days, late fee bps, statement day, default net days, cc emails.' },
        buyerRequirements: { type: ['object', 'null'], description: 'What an applying buyer must provide: requireResaleCert, certStates, requireTaxId, questions.' },
        ...CASCADE_TERMS,
        paymentTermsOffered: { type: 'array', items: { type: 'string', enum: ['card', 'net_terms'] }, description: 'How trade buyers may pay: card, and/or net_terms (pay on account, granted per buyer).' },
        returnPolicy: { type: ['string', 'null'], description: 'Deprecated: saved into your "Wholesale returns" return preset.' },
        directoryListed: { type: 'boolean', description: 'List your public catalogs in the wholesale directory.' },
        directoryCategories: { type: 'array', items: { type: 'string' }, description: 'Category ids from list_wholesale_categories, or "other:<words>" (≤ 12).' },
        directoryBlurb: { type: ['string', 'null'], description: 'Directory pitch, up to 400 characters.' },
        requiresBusinessVerification: { type: 'boolean', description: 'Default every catalog to trade-only (verified business accounts); a catalog can override.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => { const { body, idempotencyKey } = split(args); return apiPut(`/v1/wholesale/profile`, body, idempotencyKey); },
  },
  {
    name: 'list_wholesale_catalogs',
    operation: 'listWholesaleCatalogs',
    description: 'Your wholesale catalogs with visibility, minimum, directory listing, and counts of items, buyers with access and pending access requests. Scope wholesale:read.',
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/catalogs`),
  },
  {
    name: 'create_wholesale_catalog',
    operation: 'createWholesaleCatalog',
    description: 'Create a wholesale catalog (empty — add items with add_wholesale_catalog_items). Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { ...CATALOG_FIELDS, ...IDEMPOTENCY_PROP }, required: ['name'], additionalProperties: false },
    handler: (args) => { const { body, idempotencyKey } = split(args); return apiPost(`/v1/wholesale/catalogs`, body, idempotencyKey); },
  },
  {
    name: 'update_wholesale_catalog',
    operation: 'updateWholesaleCatalog',
    description: 'Edit a catalog: any of its fields, or active=false to switch it off without deleting it. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: { catalogId: id('Catalog id from list_wholesale_catalogs.'), ...CATALOG_FIELDS, active: { type: 'boolean', description: 'false hides it from every buyer; you still see it.' } },
      required: ['catalogId'],
      additionalProperties: false,
    },
    handler: (args) => { const { catalogId, ...body } = args as Args & { catalogId: string }; return apiPatch(`/v1/wholesale/catalogs/${enc(catalogId)}`, body); },
  },
  {
    name: 'delete_wholesale_catalog',
    operation: 'deleteWholesaleCatalog',
    description: 'Delete a catalog with its items, buyer grants and access requests. Orders and invoices are untouched. Irreversible. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { catalogId: id('Catalog id.') }, required: ['catalogId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/wholesale/catalogs/${enc(String(args.catalogId))}`),
  },
  {
    name: 'list_wholesale_catalog_items',
    operation: 'listWholesaleCatalogItems',
    description: "A catalog's items in merchandising order: title, SKU, retail price and trade price (cents), MOQ, case pack, quantity available and quantity breaks. Scope wholesale:read.",
    inputSchema: { type: 'object', properties: { catalogId: id('Catalog id.') }, required: ['catalogId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/catalogs/${enc(String(args.catalogId))}/items`),
  },
  {
    name: 'add_wholesale_catalog_items',
    operation: 'createWholesaleCatalogItem',
    description: 'Add your own Crossly listings to a catalog (up to 500), each optionally with its trade price, MOQ and case pack. Items already in it get their terms updated. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        catalogId: id('Catalog id.'),
        items: {
          type: 'array',
          maxItems: 500,
          description: "Listings to add: each { platformListingId, source?, wholesalePriceCents?, minOrderQuantity?, casePack? }. source 'vault' sells it from its units in the Crossly vault (wholesale orders ship from the vault).",
          items: { type: 'object', properties: { platformListingId: id('Your Crossly platform listing id.'), source: { type: 'string', enum: ['listing', 'vault'], description: "Where the catalog sells it from: 'listing' (default, your own stock) or 'vault' (needs a unit in the vault)." }, ...ITEM_TERMS }, required: ['platformListingId'], additionalProperties: false },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['catalogId', 'items'],
      additionalProperties: false,
    },
    handler: (args) => { const { idempotencyKey, body } = split(args); const { catalogId, ...rest } = body as { catalogId: string }; return apiPost(`/v1/wholesale/catalogs/${enc(catalogId)}/items`, rest, idempotencyKey); },
  },
  {
    name: 'update_wholesale_catalog_item',
    operation: 'updateWholesaleCatalogItemByPlatformListingId',
    description: "Change one item's trade price (cents), MOQ or case pack in a catalog; null clears. Scope wholesale:write.",
    inputSchema: { type: 'object', properties: { catalogId: id('Catalog id.'), platformListingId: id('The item (platform listing id).'), ...ITEM_TERMS }, required: ['catalogId', 'platformListingId'], additionalProperties: false },
    handler: (args) => { const { catalogId, platformListingId, ...body } = args as Args & { catalogId: string; platformListingId: string }; return apiPatch(`/v1/wholesale/catalogs/${enc(catalogId)}/items/${enc(platformListingId)}`, body); },
  },
  {
    name: 'remove_wholesale_catalog_item',
    operation: 'deleteWholesaleCatalogItem',
    description: 'Take an item out of a catalog. The listing itself is untouched. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { catalogId: id('Catalog id.'), platformListingId: id('The item (platform listing id).') }, required: ['catalogId', 'platformListingId'], additionalProperties: false },
    handler: (args) => { const a = args as { catalogId: string; platformListingId: string }; return apiDelete(`/v1/wholesale/catalogs/${enc(a.catalogId)}/items/${enc(a.platformListingId)}`); },
  },
  {
    name: 'reorder_wholesale_catalog_items',
    operation: 'updateWholesaleCatalogItemOrder',
    description: 'Set the merchandising order of a catalog: platform listing ids first to last; items left out keep their order after these. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { catalogId: id('Catalog id.'), platformListingIds: { type: 'array', items: { type: 'string' }, description: 'Item ids in the new order.' } }, required: ['catalogId', 'platformListingIds'], additionalProperties: false },
    handler: (args) => { const a = args as { catalogId: string; platformListingIds: string[] }; return apiPut(`/v1/wholesale/catalogs/${enc(a.catalogId)}/items/order`, { platformListingIds: a.platformListingIds }); },
  },
  {
    name: 'get_wholesale_line_sheet',
    operation: 'getWholesaleCatalogLineSheet',
    description: "A catalog's line sheet: your company details and terms, then every item with retail and trade price (cents), minimum, case pack and quantity breaks — what you would send a buyer. Scope wholesale:read.",
    inputSchema: { type: 'object', properties: { catalogId: id('Catalog id.') }, required: ['catalogId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/catalogs/${enc(String(args.catalogId))}/line-sheet`),
  },
  {
    name: 'get_wholesale_catalog_share_link',
    operation: 'getWholesaleCatalogShare',
    description: "A catalog's buyer link to share (null until you have a shop username). Scope wholesale:read.",
    inputSchema: { type: 'object', properties: { catalogId: id('Catalog id.') }, required: ['catalogId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/catalogs/${enc(String(args.catalogId))}/share`),
  },
  {
    name: 'set_listing_volume_tiers',
    operation: 'updateWholesaleListingTier',
    description: "Replace one listing's quantity breaks (they apply to every buyer at checkout). Each break must be cheaper than the one before and than the list price; an empty list removes them. Scope wholesale:write.",
    inputSchema: {
      type: 'object',
      properties: {
        platformListingId: id('The listing (platform listing id).'),
        tiers: { type: 'array', maxItems: 10, description: 'Breaks: [{ minQuantity (≥ 2), unitPriceCents (unit price in CENTS at that quantity) }].', items: { type: 'object', properties: { minQuantity: { type: 'integer', minimum: 2, description: 'Units from which this price applies.' }, unitPriceCents: { type: 'integer', minimum: 1, description: 'Unit price in CENTS at this quantity.' } }, required: ['minQuantity', 'unitPriceCents'], additionalProperties: false } },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platformListingId', 'tiers'],
      additionalProperties: false,
    },
    handler: (args) => { const { idempotencyKey, body } = split(args); const { platformListingId, tiers } = body as { platformListingId: string; tiers: unknown }; return apiPut(`/v1/wholesale/listings/${enc(platformListingId)}/tiers`, { tiers }, idempotencyKey); },
  },
  {
    name: 'set_bulk_volume_tiers',
    operation: 'createWholesaleTierBulk',
    description: 'Apply one percent-off ladder to many listings at once, each priced from its own list price. Returns how many were updated and which were skipped and why. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        platformListingIds: { type: 'array', items: { type: 'string' }, maxItems: 500, description: 'Listings to set.' },
        breaks: { type: 'array', maxItems: 10, description: 'Breaks: [{ minQuantity (≥ 2), discountBps (basis points off list, 1000 = 10 percent) }].', items: { type: 'object', properties: { minQuantity: { type: 'integer', minimum: 2, description: 'Units from which this discount applies.' }, discountBps: { type: 'integer', minimum: 1, maximum: 9000, description: 'Discount in basis points (percent × 100).' } }, required: ['minQuantity', 'discountBps'], additionalProperties: false } },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platformListingIds', 'breaks'],
      additionalProperties: false,
    },
    handler: (args) => { const { idempotencyKey, body } = split(args); return apiPost(`/v1/wholesale/tiers/bulk`, body, idempotencyKey); },
  },
  {
    name: 'list_wholesale_access_requests',
    operation: 'listWholesaleRequests',
    description: "Buyers asking to open your private or trade-only catalogs, with each buyer's message and business-verification / tax-exempt status. Scope wholesale:read.",
    inputSchema: { type: 'object', properties: { status: { type: 'string', enum: ['pending', 'all'], description: 'pending (default) or all, including decided ones.' } }, additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/requests`, args as Record<string, unknown>),
  },
  {
    name: 'decide_wholesale_access_request',
    operation: 'createWholesaleRequestDecide',
    description: 'Approve (grants access to that catalog; optional groupId also puts the buyer in a customer group so its discount applies) or decline (optional reason) an access request. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        requestId: id('Request id from list_wholesale_access_requests.'),
        decision: { type: 'string', enum: ['approve', 'decline'], description: 'approve or decline.' },
        declineReason: { type: 'string', description: 'Optional, when declining.' },
        groupId: { type: 'string', description: 'Optional customer group to add the approved buyer to.' },
        catalogIds: { type: 'array', items: { type: 'string' }, description: 'Optional: approve into more of your catalogs than the one requested (catalog ids).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['requestId', 'decision'],
      additionalProperties: false,
    },
    handler: (args) => { const { idempotencyKey, body } = split(args); const { requestId, ...rest } = body as { requestId: string }; return apiPost(`/v1/wholesale/requests/${enc(requestId)}/decide`, rest, idempotencyKey); },
  },
  {
    name: 'list_wholesale_buyers',
    operation: 'listWholesaleBuyers',
    description: 'Your trade buyers: catalogs they can open, customer groups, net terms, outstanding balance and wholesale spend (cents), and business verification / resale-certificate status (read-only — Crossly reviews those). Invited emails without an account show as pending. Scope wholesale:read.',
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/buyers`),
  },
  {
    name: 'invite_wholesale_buyer',
    operation: 'createWholesaleBuyerInvite',
    description: 'Invite a buyer by email to one or more of your catalogs. Binds to their account now if they have one, or when they sign up. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { email: { type: 'string', description: "The buyer's email." }, catalogIds: { type: 'array', items: { type: 'string' }, description: 'Catalog ids to grant.' }, ...IDEMPOTENCY_PROP }, required: ['email', 'catalogIds'], additionalProperties: false },
    handler: (args) => { const { idempotencyKey, body } = split(args); return apiPost(`/v1/wholesale/buyers/invite`, body, idempotencyKey); },
  },
  {
    name: 'remove_wholesale_buyer',
    operation: 'createWholesaleBuyerRemove',
    description: 'Revoke every catalog grant a buyer (by account id) or an invited email has with you. Their terms and invoices are kept. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { buyerUserId: { type: 'string', description: 'Buyer account id (or give email).' }, email: { type: 'string', description: 'Invited email (or give buyerUserId).' } }, additionalProperties: false },
    handler: (args) => apiPost(`/v1/wholesale/buyers/remove`, args),
  },
  {
    name: 'resend_wholesale_catalog_invite',
    description: 'Email a pending catalog invite again (an invited address with no Crossly account yet). grantId is a catalogs[].grantId from list_wholesale_buyers. One send per invite every 15 minutes; inside that window it answers 429 with when to retry. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: { catalogId: id('Catalog id.'), grantId: id('The invite (catalogs[].grantId from list_wholesale_buyers).'), ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['catalogId', 'grantId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { catalogId, grantId, idempotencyKey, storefrontId } = args as Args & { catalogId: string; grantId: string; storefrontId?: string };
      return storeSend('POST', `/v1/wholesale/catalogs/${enc(catalogId)}/access/${enc(grantId)}/resend`, { storefrontId }, idempotencyKey);
    },
  },
  {
    name: 'revoke_wholesale_catalog_access',
    description: "Take one buyer's (or invited address's) access to ONE catalog away; their other catalogs, terms, groups and invoices are kept (remove_wholesale_buyer revokes every catalog). grantId is a catalogs[].grantId from list_wholesale_buyers. Scope wholesale:write.",
    inputSchema: {
      type: 'object',
      properties: { catalogId: id('Catalog id.'), grantId: id('The grant (catalogs[].grantId from list_wholesale_buyers).'), ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['catalogId', 'grantId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { catalogId, grantId, idempotencyKey, storefrontId } = args as Args & { catalogId: string; grantId: string; storefrontId?: string };
      return storeSend('DELETE', `/v1/wholesale/catalogs/${enc(catalogId)}/access/${enc(grantId)}`, { storefrontId }, idempotencyKey);
    },
  },
  {
    name: 'set_wholesale_buyer_terms',
    operation: 'updateWholesaleBuyerTerm',
    description: "Set a buyer's account terms: netDays to pay on-account invoices, creditLimitCents (the most they may owe you at once, CENTS; null = no limit) and discountPercentBps (their negotiated rate). The buyer can then choose Pay on account at checkout. Scope wholesale:write.",
    inputSchema: {
      type: 'object',
      properties: {
        buyerUserId: id('Buyer account id from list_wholesale_buyers.'),
        netDays: { type: 'integer', minimum: 0, maximum: 120, description: 'Days to pay, e.g. 30 for Net 30.' },
        creditLimitCents: { type: ['integer', 'null'], minimum: 0, description: 'Credit limit in CENTS; null = no limit.' },
        discountPercentBps: { type: 'integer', minimum: 0, maximum: 5000, description: 'Negotiated discount in basis points (percent × 100).' },
        active: { type: 'boolean', description: 'false switches the terms off.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['buyerUserId', 'netDays'],
      additionalProperties: false,
    },
    handler: (args) => { const { idempotencyKey, body } = split(args); const { buyerUserId, ...rest } = body as { buyerUserId: string }; return apiPut(`/v1/wholesale/buyers/${enc(buyerUserId)}/terms`, rest, idempotencyKey); },
  },
  {
    name: 'remove_wholesale_buyer_terms',
    operation: 'deleteWholesaleBuyerTerm',
    description: "Switch a buyer's account terms off. Invoices already issued are unaffected. Scope wholesale:write.",
    inputSchema: { type: 'object', properties: { buyerUserId: id('Buyer account id.') }, required: ['buyerUserId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/wholesale/buyers/${enc(String(args.buyerUserId))}/terms`),
  },
  {
    name: 'list_wholesale_customer_groups',
    operation: 'listWholesaleGroups',
    description: 'Your customer groups with their discount (basis points) and members. A buyer in several groups (or with terms or a loyalty tier) gets the best rate, never a stacked one. Scope wholesale:read.',
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/groups`),
  },
  {
    name: 'create_wholesale_customer_group',
    operation: 'createWholesaleGroup',
    description: 'Create a customer group with a standing discount. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { name: { type: 'string', description: 'Group name, e.g. "Stockists".' }, discountPercentBps: { type: 'integer', minimum: 0, maximum: 9000, description: 'Discount in basis points (percent × 100), up to 9000.' }, ...IDEMPOTENCY_PROP }, required: ['name', 'discountPercentBps'], additionalProperties: false },
    handler: (args) => { const { idempotencyKey, body } = split(args); return apiPost(`/v1/wholesale/groups`, body, idempotencyKey); },
  },
  {
    name: 'update_wholesale_customer_group',
    operation: 'updateWholesaleGroup',
    description: 'Rename a customer group, change its discount, or pause it. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { groupId: id('Group id.'), name: { type: 'string', description: 'New name.' }, discountPercentBps: { type: 'integer', minimum: 0, maximum: 9000, description: 'Discount in basis points (percent × 100).' }, active: { type: 'boolean', description: 'false pauses the discount.' } }, required: ['groupId'], additionalProperties: false },
    handler: (args) => { const { groupId, ...body } = args as Args & { groupId: string }; return apiPatch(`/v1/wholesale/groups/${enc(groupId)}`, body); },
  },
  {
    name: 'delete_wholesale_customer_group',
    operation: 'deleteWholesaleGroup',
    description: 'Delete a customer group. Its members keep any other rate they have. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { groupId: id('Group id.') }, required: ['groupId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/wholesale/groups/${enc(String(args.groupId))}`),
  },
  {
    name: 'add_wholesale_group_member',
    operation: 'createWholesaleGroupMember',
    description: 'Add a buyer to a customer group by account id, or by the email of an existing Crossly account. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { groupId: id('Group id.'), buyerUserId: { type: 'string', description: 'Buyer account id (or give email).' }, email: { type: 'string', description: 'Email of an existing account (or give buyerUserId).' }, ...IDEMPOTENCY_PROP }, required: ['groupId'], additionalProperties: false },
    handler: (args) => { const { idempotencyKey, body } = split(args); const { groupId, ...rest } = body as { groupId: string }; return apiPost(`/v1/wholesale/groups/${enc(groupId)}/members`, rest, idempotencyKey); },
  },
  {
    name: 'remove_wholesale_group_member',
    operation: 'deleteWholesaleGroupMember',
    description: 'Take a buyer out of a customer group. Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { groupId: id('Group id.'), buyerUserId: id('Buyer account id.') }, required: ['groupId', 'buyerUserId'], additionalProperties: false },
    handler: (args) => { const a = args as { groupId: string; buyerUserId: string }; return apiDelete(`/v1/wholesale/groups/${enc(a.groupId)}/members/${enc(a.buyerUserId)}`); },
  },
  {
    name: 'list_wholesale_orders',
    operation: 'listWholesaleOrders',
    description: 'Wholesale orders: Crossly orders priced through your trade terms (catalog price, quantity break or account rate) or placed on account, with buyer, total (cents), payment method and shipped state. Fulfil them like any order. Scope wholesale:read.',
    inputSchema: none,
    handler: () => apiGet(`/v1/wholesale/orders`),
  },
  {
    name: 'list_wholesale_invoices',
    operation: 'listWholesaleInvoices',
    description: 'On-account invoices, newest first, with total and balance due (cents), due date, PO reference and status. Scope wholesale:read.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'partial', 'overdue', 'paid', 'void', 'unpaid'], description: 'Filter; unpaid = open + partial + overdue.' },
        buyerUserId: { type: 'string', description: "Only this buyer's invoices." },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Max rows (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/wholesale/invoices`, args as Record<string, unknown>),
  },
  {
    name: 'get_wholesale_invoice',
    operation: 'getWholesaleInvoice',
    description: 'One invoice with its lines, totals and payments (cents), PO reference, due date and whether Crossly dues on it are collected. Scope wholesale:read.',
    inputSchema: { type: 'object', properties: { invoiceId: id('Invoice id.') }, required: ['invoiceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/invoices/${enc(String(args.invoiceId))}`),
  },
  {
    name: 'mark_wholesale_invoice_paid',
    operation: 'createWholesaleInvoiceMarkPaid',
    description: "Record a payment the buyer made to you directly (check, ACH, wire...). Omit amountCents for the whole balance. When the invoice is settled, Crossly's fee and the sales tax it remits are charged to your billing card. Scope wholesale:write.",
    inputSchema: {
      type: 'object',
      properties: {
        invoiceId: id('Invoice id.'),
        method: { type: 'string', enum: ['ach', 'check', 'wire', 'card', 'other'], description: 'How you were paid.' },
        reference: { type: 'string', description: 'Check number, transfer id, etc.' },
        amountCents: { type: 'integer', minimum: 1, description: 'Amount received in CENTS; omit for the whole remaining balance.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['invoiceId', 'method'],
      additionalProperties: false,
    },
    handler: (args) => { const { idempotencyKey, body } = split(args); const { invoiceId, ...rest } = body as { invoiceId: string }; return apiPost(`/v1/wholesale/invoices/${enc(invoiceId)}/mark-paid`, rest, idempotencyKey); },
  },
  {
    name: 'send_wholesale_invoice',
    operation: 'createWholesaleInvoiceSend',
    description: 'Email the invoice to the buyer again with the link to pay it (an overdue one goes as an overdue notice). Scope wholesale:write.',
    inputSchema: { type: 'object', properties: { invoiceId: id('Invoice id.') }, required: ['invoiceId'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/wholesale/invoices/${enc(String(args.invoiceId))}/send`, {}),
  },
  {
    name: 'void_wholesale_invoice',
    operation: 'createWholesaleInvoiceVoid',
    description: "Void an invoice nobody has paid anything on (e.g. the order was cancelled). It stops counting against the buyer's credit limit. Scope wholesale:write.",
    inputSchema: { type: 'object', properties: { invoiceId: id('Invoice id.') }, required: ['invoiceId'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/wholesale/invoices/${enc(String(args.invoiceId))}/void`, {}),
  },
  {
    name: 'get_wholesale_reserve',
    operation: 'getWholesaleReserve',
    description: 'How many units of an inventory item are held back for wholesale, and how many retail channels advertise. Scope wholesale:read.',
    inputSchema: { type: 'object', properties: { inventoryItemId: id('Inventory item id.') }, required: ['inventoryItemId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/wholesale/reserve/${enc(String(args.inventoryItemId))}`),
  },
  {
    name: 'set_wholesale_reserve',
    operation: 'updateWholesaleReserve',
    description: 'Reserve N units of an inventory item for wholesale: retail marketplaces advertise the rest and are delisted when only the reserve is left; your wholesale catalogs keep the full count. 0 clears it. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: id('Inventory item id.'),
        units: { type: 'integer', minimum: 0, maximum: 100000, description: 'Units to hold back for wholesale.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['inventoryItemId', 'units'],
      additionalProperties: false,
    },
    handler: (args) => { const { idempotencyKey, body } = split(args); const { inventoryItemId, units } = body as { inventoryItemId: string; units: number }; return apiPut(`/v1/wholesale/reserve/${enc(inventoryItemId)}`, { units }, idempotencyKey); },
  },
];
