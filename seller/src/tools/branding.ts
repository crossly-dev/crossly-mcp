import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Branding: drops configured once and placed anywhere (shop, storefront, your site, live show, World, embeds, wholesale), their live
 * controls, events (settings, door check-in, attendee messages, cancel) and the brand center profile.
 * Backed by /v1/branding.
 */

const DROP_ID = { type: 'string', description: 'UUID of one of your drops (from list_branding_drops); 404 otherwise.' };
const EVENT_ID = { type: 'string', description: 'UUID of one of your events; 404 otherwise.' };
const CONFIG = {
  type: 'object',
  description:
    'The full drop config: what {kinds, listingIds (master listing ids), bundle, mysteryBox}; where {placements: shop|storefront|site|live|world|embed|wholesale, liveStreamId}; world {placeSlug (plot:<id> | showroom:<id>; omit = your shop), boothSpotIndex (a stand index from list_place_stands), purchaseFlow handoff|in_world_cbx, avatarGate, countdownObject}; ' +
    'format {kind timed|limited_stock|limited_time|first_come|raffle|auction|waitlist|preorder|dutch|waves, raffle {entryOpensAt, entryClosesAt, drawAt, winners}, dutch, waves[], units}; ' +
    'access {modes public|followers|loyalty_tier|token_holders|invite|wholesale_buyers|verified_buyers, regionsAllowed, ageGate, earlyAccess}; ' +
    'limits {perBuyer, perHousehold, perPaymentMethod, cartHoldMinutes}; pricing {priceCents, memberPriceCents}; schedule {timezone, announceAt, countdownAt, goLiveAt (required), endsAt, leftovers close|relist|waitlist_next}; ' +
    'promotion {notify, featuredRequest, adsCampaignId}; fulfilment; ' +
    'release {platforms (other marketplaces the drop also publishes to, connected and schedulable; never for raffle, auction, World or wholesale drops), crosslyLeadMinutes (Crossly gets the drop alone this long first), endRule delist|keep|reprice, repriceCents}. Rule problems come back with their path.',
};

const withKey = (args: Record<string, unknown>) => {
  const { idempotencyKey, ...rest } = args as Record<string, unknown> & { idempotencyKey?: string };
  return { idempotencyKey, rest };
};
const enc = (v: unknown) => encodeURIComponent(String(v));

export const brandingTools: ToolDef[] = [
  {
    name: 'list_branding_drops',
    operation: 'listBrandingDrops',
    description: "List the seller's drops with phase (announced, countdown, live, paused, over), placements, waves and counts (entries, holding, sold, buyers).",
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'string', enum: ['upcoming', 'live', 'past', 'drafts', 'all'], default: 'all', description: 'Which drops.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 50, description: 'Most to return.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/branding/drops', args),
  },
  {
    name: 'get_branding_drop',
    operation: 'getBrandingDrop',
    description: 'One drop with its full config, waves and counts.',
    inputSchema: { type: 'object', properties: { id: DROP_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/branding/drops/${enc(args.id)}`),
  },
  {
    name: 'list_branding_drop_buyers',
    operation: 'listBrandingDropBuyers',
    description: "A drop's buyers, oldest first: public username, units claimed, order id and when they claimed.",
    inputSchema: { type: 'object', properties: { id: DROP_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/branding/drops/${enc(args.id)}/buyers`),
  },
  {
    name: 'list_branding_drop_vault_fulfilment',
    description: "A vault-held drop's sales the Crossly vault ships (the seller never packs them), oldest first: each order, its state (vault_ships = the vault is shipping it, awaiting_payment = its ship fee is due, shipped) and the tracking.",
    inputSchema: { type: 'object', properties: { id: DROP_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/branding/drops/${enc(args.id)}/vault-fulfilment`),
  },
  {
    name: 'create_branding_drop',
    operation: 'createBrandingDrop',
    description: 'Create a drop as a draft. Returns the drop and any rule problems to fix before publishing.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 140, description: 'What buyers see.' },
        description: { type: 'string', maxLength: 5000, description: 'The drop page text buyers read, up to 5000 characters.' },
        coverImageUrl: { type: 'string', description: 'https image URL.' },
        config: CONFIG,
        ...IDEMPOTENCY_PROP,
      },
      required: ['name', 'config'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return apiPost('/v1/branding/drops', rest, idempotencyKey);
    },
  },
  {
    name: 'update_branding_drop',
    operation: 'updateBrandingDrop',
    description: 'Edit a drop that is not live yet (name, description, cover, config). A published drop refuses rule problems.',
    inputSchema: {
      type: 'object',
      properties: {
        id: DROP_ID,
        name: { type: 'string', maxLength: 140, description: 'A new name buyers see, up to 140 characters.' },
        description: { type: 'string', maxLength: 5000, description: 'New drop page text, up to 5000 characters.' },
        coverImageUrl: { type: 'string', description: 'A new https cover image URL.' },
        config: CONFIG,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      const { id, ...body } = rest;
      return apiPatch(`/v1/branding/drops/${enc(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'publish_branding_drop',
    operation: 'createBrandingDropPublish',
    description: 'Publish a drop: scheduled, or sent for review for a brand partner without self-publish. Brand partners need a verified business on Stripe (403 business_verification_required).',
    inputSchema: { type: 'object', properties: { id: DROP_ID, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return apiPost(`/v1/branding/drops/${enc(rest.id)}/publish`, {}, idempotencyKey);
    },
  },
  {
    name: 'control_branding_drop',
    operation: 'createBrandingDropControl',
    description: 'Live controls on a drop: pause, resume, extend (with endsAt), release-wave, end, draw (raffle).',
    inputSchema: {
      type: 'object',
      properties: {
        id: DROP_ID,
        control: {
          type: 'string',
          enum: ['pause', 'resume', 'extend', 'release-wave', 'end', 'draw'],
          description:
            'pause = stop sales for now; resume = reopen a paused drop; extend = move the end to endsAt; release-wave = open the next wave of units; end = close the drop now (final); draw = draw the winners of a raffle drop.',
        },
        endsAt: { type: 'string', description: 'ISO time, for extend.' },
      },
      required: ['id', 'control'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/branding/drops/${enc(args.id)}/controls/${enc(args.control)}`, args.endsAt ? { endsAt: args.endsAt } : {}),
  },
  {
    name: 'retry_branding_drop_release',
    operation: 'createBrandingDropReleaseRetry',
    description:
      "Drop everywhere: resend one marketplace's failed publishes of a released drop (one of its config.release.platforms). Only listings not already selling there are sent. " +
      'get_branding_drop shows each marketplace in releases (scheduled, publishing, published, failed, delisted). 409 before the marketplaces have had their turn or once the drop is over.',
    inputSchema: {
      type: 'object',
      properties: { id: DROP_ID, platform: { type: 'string', maxLength: 40, description: 'The marketplace id, e.g. ebay (one of the drop releasePlatforms).' }, ...IDEMPOTENCY_PROP },
      required: ['id', 'platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return apiPost(`/v1/branding/drops/${enc(rest.id)}/releases/${enc(rest.platform)}/retry`, {}, idempotencyKey);
    },
  },
  {
    name: 'get_share_image',
    description:
      'The share card (1200x630 og:image) of one of your group buys, drops, events or live shows, for posts and messages (and Instagram / TikTok): { kind, imageUrl, pageUrl, bucket, title, description }. ' +
      'The image changes only when its state bucket does (progress in tenths, tier reached, time left, sold out). Any visibility, drafts too.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['group-buys', 'drops', 'events', 'live-shows'], description: 'What the card is of: a group buy, a drop, an event or a live show.' },
        ref: { type: 'string', description: 'The group buy, drop or live show id, or the event slug.' },
      },
      required: ['kind', 'ref'],
      additionalProperties: false,
    },
    // One literal path per kind, as the v1 routes are (share-images.ts): the parity check reads each path from the text.
    handler: (args) =>
      args.kind === 'group-buys'
        ? apiGet(`/v1/share-images/group-buys/${enc(args.ref)}`)
        : args.kind === 'drops'
          ? apiGet(`/v1/share-images/drops/${enc(args.ref)}`)
          : args.kind === 'events'
            ? apiGet(`/v1/share-images/events/${enc(args.ref)}`)
            : args.kind === 'live-shows'
              ? apiGet(`/v1/share-images/live-shows/${enc(args.ref)}`)
              : Promise.reject(new Error('kind must be group-buys, drops, events or live-shows')),
  },
  {
    name: 'start_restock_run',
    operation: 'createBrandingDropRestockRun',
    description:
      'Start a restock run on one of your drops that sold out or ended: a link-only group buy on one of its restocked listings (2 or more in stock). ' +
      'Its waitlisted, raffle-losing and notify entrants are told and may join first for priorityHours; then anyone with the link. One run per drop. ' +
      'Answers the pool id, the buyer link (sharePath), goal, closesAt, priorityUntil and entrantsNotified. Nobody is charged until the run closes.',
    inputSchema: {
      type: 'object',
      properties: {
        id: DROP_ID,
        platformListingId: { type: 'string', description: 'One of the drop listings (platform listing uuid). Default: its first.' },
        tiers: {
          type: 'array',
          description: 'Price tiers by total committed units: [{ minQty (2+), priceCents (below the listing price, falling) }], 1 to 8.',
          items: { type: 'object', properties: { minQty: { type: 'integer' }, priceCents: { type: 'integer' } }, required: ['minQty', 'priceCents'] },
        },
        goalQty: { type: 'integer', description: 'Headline goal in units. Default: the top tier.' },
        minQtyToProceed: { type: 'integer', description: 'Fewer committed units than this at the deadline runs the goal-miss policy.' },
        perBuyerMax: { type: 'integer', description: 'Most units one buyer may commit.' },
        days: { type: 'integer', description: 'Days it runs (1-30, card holds cap authorize mode at about a week).' },
        paymentMode: {
          type: 'string',
          enum: ['authorize', 'pay_refund'],
          description: 'authorize = hold now, capture at close (max 6 days); pay_refund = charge now, refund the difference at close (max 30 days).',
        },
        priorityHours: { type: 'integer', description: 'Hours the entrants have it first (1-72, default 24).' },
        title: { type: 'string', description: 'The run’s title buyers see. Default: "<drop name>: restock".' },
        description: { type: 'string', description: 'The run’s description buyers see.' },
        shareCopy: { type: 'string', description: 'Share text, up to 280 characters.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'tiers'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      const { id, ...body } = rest;
      return apiPost(`/v1/branding/drops/${enc(id)}/restock-run`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_branding_drop',
    operation: 'deleteBrandingDrop',
    description: 'Delete a draft drop, or cancel a scheduled one. A live drop is ended with control_branding_drop end.',
    inputSchema: { type: 'object', properties: { id: DROP_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/branding/drops/${enc(args.id)}`),
  },
  {
    name: 'list_branding_events',
    operation: 'getBrandingEvent',
    description: "The seller's events: upcoming grouped by date (today, this_week, later), or past.",
    inputSchema: { type: 'object', properties: { scope: { type: 'string', enum: ['upcoming', 'past'], default: 'upcoming', description: 'upcoming = events not over yet, grouped today / this_week / later; past = events that have ended.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/branding/events', args),
  },
  {
    name: 'save_branding_event_settings',
    operation: 'updateBrandingEventSetting',
    description: "Save an event's full settings (where online|live|world|in_person, access, reminders, check-in, recording, linked drops) and up to 10 ticket tiers.",
    inputSchema: {
      type: 'object',
      properties: {
        id: EVENT_ID,
        config: {
          type: 'object',
          description:
            'The full event config: where {mode online|live|world|in_person, venue {line1, city, country (2-letter), …}, url, liveStreamId, world {placeSlug}}; recurrence {freq weekly|monthly, interval, until (ISO date-time), count}; access (the drop access shape); reminders {offsetsMinutes}; checkIn {enabled}; recording {url, replayListingId}; linked {dropIds, listingIds}; timezone (IANA).',
        },
        tiers: {
          type: 'array',
          items: { type: 'object' },
          maxItems: 10,
          description:
            'Up to 10 ticket tiers, each {id? (to keep an existing tier), name, priceCents (integer CENTS, 0 = free), memberPriceCents?, capacity?, earlyBird? {priceCents, until (ISO date-time)}, loyaltyPerk?, salesStart?, salesEnd? (ISO date-times)}. Omit to leave tiers as they are.',
        },
      },
      required: ['id', 'config'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/branding/events/${enc(args.id)}/settings`, { config: args.config, tiers: args.tiers }),
  },
  {
    name: 'check_in_branding_ticket',
    operation: 'createBrandingEventCheckIn',
    description: 'Check a ticket in at the door by its QR token.',
    inputSchema: { type: 'object', properties: { id: EVENT_ID, qrToken: { type: 'string', description: "The token encoded in the attendee's ticket QR code, as scanned at the door." } }, required: ['id', 'qrToken'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/branding/events/${enc(args.id)}/check-in`, { qrToken: args.qrToken }),
  },
  {
    name: 'message_branding_event_attendees',
    operation: 'createBrandingEventMessage',
    description: "Message an event's attendees (all, going, or ticketed). One message per 10 minutes.",
    inputSchema: {
      type: 'object',
      properties: {
        id: EVENT_ID,
        audience: { type: 'string', enum: ['all', 'going', 'ticketed'], default: 'all', description: 'all = everyone who RSVPd or holds a ticket; going = only those who said they are going; ticketed = only ticket holders.' },
        body: { type: 'string', maxLength: 2000, description: 'The message text, up to 2000 characters.' },
      },
      required: ['id', 'body'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/branding/events/${enc(args.id)}/messages`, { audience: args.audience, body: args.body }),
  },
  {
    name: 'cancel_branding_event',
    operation: 'createBrandingEventCancel',
    description: 'Cancel a published event with the reason attendees see.',
    inputSchema: { type: 'object', properties: { id: EVENT_ID, reason: { type: 'string', maxLength: 500, description: 'Why the event is cancelled, shown to attendees, up to 500 characters.' } }, required: ['id', 'reason'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/branding/events/${enc(args.id)}/cancel`, { reason: args.reason }),
  },
  {
    name: 'get_brand_profile',
    operation: 'getBrandingBrand',
    description: "The approved brand partner's profile: name, logo, banner, story, links, verified badge.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/branding/brand'),
  },
  {
    name: 'update_brand_profile',
    operation: 'updateBrandingBrand',
    description: 'Edit the brand profile: logoUrl, bannerUrl, story, links (label + https url, up to 12).',
    inputSchema: {
      type: 'object',
      properties: {
        logoUrl: { type: 'string', description: 'https URL of the brand logo image.' },
        bannerUrl: { type: 'string', description: 'https URL of the wide banner image on the brand page.' },
        story: { type: 'string', maxLength: 4000, description: "The brand's story shown on its page, up to 4000 characters." },
        links: { type: 'array', maxItems: 12, items: { type: 'object' }, description: 'Up to 12 links, each {label, url (https)}; replaces the current list.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPatch('/v1/branding/brand', args),
  },
  {
    name: 'list_brand_authorised_sellers',
    operation: 'listBrandingBrandSellers',
    description: 'The stores authorised to sell your brand (approved brand partners), with store name and status (active or revoked).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/branding/brand/sellers'),
  },
  {
    name: 'search_brand_seller_stores',
    operation: 'listBrandingBrandSellerSearch',
    description: 'Find a store to authorise by its store name or slug; returns sellerUserId, store name and slug.',
    inputSchema: { type: 'object', properties: { q: { type: 'string', minLength: 2, maxLength: 80, description: 'Part of the store name or slug, at least 2 characters.' } }, required: ['q'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/branding/brand/sellers/search?q=${enc(args.q)}`),
  },
  {
    name: 'set_brand_authorised_seller',
    operation: 'updateBrandingBrandSeller',
    description: 'Authorise a seller (status active) to sell your brand with the authorised badge, or revoke them (status revoked).',
    inputSchema: {
      type: 'object',
      properties: {
        sellerUserId: { type: 'string', format: 'uuid', description: 'The seller account id, from search_brand_seller_stores.' },
        status: { type: 'string', enum: ['active', 'revoked'], description: 'active authorises; revoked removes the badge.' },
        note: { type: 'string', maxLength: 500, description: 'An optional private note about this seller.' },
      },
      required: ['sellerUserId', 'status'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/branding/brand/sellers', args),
  },
  {
    name: 'get_brand_terms',
    operation: 'getBrandingBrandTerm',
    description: "Your brand partner terms (fee, drops per month, units per drop, self-publish, pre-bids, promotion tier), this month's drop usage and the terms history.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/branding/brand/terms'),
  },
  {
    name: 'get_business_verification',
    operation: 'getBrandingBusinessVerification',
    description: "Whether the seller's Stripe account is a verified business (company, EIN / tax id verified, payouts on), with the reasons and the page to fix it. Every drop publish and the brand application need it.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/branding/business-verification'),
  },
  {
    name: 'get_branding_settings',
    operation: 'getBrandingSetting',
    description: "The store's Branding defaults new drops start from: timezone, notifyFollowers, botQueue, botCaptcha, cartHoldMinutes, leftovers (close|relist|waitlist_next).",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/branding/settings'),
  },
  {
    name: 'update_branding_settings',
    operation: 'updateBrandingSetting',
    description: "Change the store's Branding defaults (any subset).",
    inputSchema: {
      type: 'object',
      properties: {
        timezone: { type: 'string', maxLength: 64, description: 'IANA time zone new drops and events are scheduled in, e.g. America/New_York.' },
        notifyFollowers: { type: 'boolean', description: 'Whether new drops notify your followers by default.' },
        botQueue: { type: 'boolean', description: 'Whether new drops put buyers through a waiting queue at go-live (bot protection).' },
        botCaptcha: { type: 'boolean', description: 'Whether new drops ask buyers for a captcha before checkout (bot protection).' },
        cartHoldMinutes: { type: 'integer', minimum: 1, maximum: 60, description: 'Minutes (1-60) a drop item stays held in the cart of a buyer before it is released.' },
        leftovers: {
          type: 'string',
          enum: ['close', 'relist', 'waitlist_next'],
          description: 'What happens to unsold units when a drop ends: close = they stay off sale; relist = back to normal listings; waitlist_next = offered to the waitlist next.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPatch('/v1/branding/settings', args),
  },
];
