import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Stores (storefronts ≠ profiles) — a seller owns 0..N Crossly Shop stores,
 * each with its own name, slug, settings, sections and listings. Backed by
 * /v1/storefronts. The person's @handle/profile is never changed here; the
 * singular get_storefront/update_storefront tools act on the DEFAULT store.
 *
 * One verb + one literal path per handler (the v1-parity scanner pairs them).
 */

const enc = encodeURIComponent;

const STORE_ID = { type: 'string', description: 'Store uuid from list_stores.' };
const STATUSES = ['draft', 'live', 'paused', 'archived'];
/** @crosslister/shared/storefront-site/brand-kit STORE_BRAND_FONTS ids (mcp does not import shared). */
const BRAND_FONTS = [
  'inter', 'dm-sans', 'manrope', 'poppins', 'montserrat', 'space-grotesk', 'syne', 'playfair', 'cormorant', 'fraunces',
  'dm-serif', 'libre-baskerville', 'bebas-neue', 'archivo-black', 'caveat', 'jetbrains-mono',
];
const SECTION_KINDS = ['hero', 'listings', 'collections', 'about', 'policies', 'social', 'announcement', 'faq', 'creations'];

export const storefrontsTools: ToolDef[] = [
  // ── Onboarding (optional) ──
  {
    name: 'get_store_onboarding',
    operation: 'getStorefrontOnboarding',
    description:
      'Crossly Shop setup state: whether the seller has a store, the generated name/slug a skip would use, each optional step ' +
      '(name, look, shipping_returns, payouts, first_listing, publish — all skippable) and whether it is done, the listing-gate ' +
      'requirements (missing: ship_from / shipping_policy / return_policy / payouts), payouts readiness and the public path once live.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/storefronts/onboarding'),
  },
  {
    name: 'skip_store_onboarding',
    operation: 'createStorefrontOnboardingSkip',
    description: 'Skip the setup wizard: ensures the default store exists with a generated name (never the profile name) the seller can rename later. Idempotent.',
    inputSchema: { type: 'object', properties: { ...IDEMPOTENCY_PROP }, additionalProperties: false },
    handler: (args) => apiPost('/v1/storefronts/onboarding/skip', undefined, (args as { idempotencyKey?: string }).idempotencyKey),
  },
  {
    name: 'suggest_store_name',
    operation: 'createStorefrontOnboardingSuggest',
    description: 'Suggest another generated store name ("<Adjective> <Noun> Shop") with a free matching slug.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/storefronts/onboarding/suggest', undefined),
  },

  // ── Stores ──
  {
    name: 'list_stores',
    operation: 'listStorefronts',
    description: "The seller's stores, default first: id, name, slug (/shop/s/:slug), status draft|live|paused|archived, isDefault, nameAuto.",
    inputSchema: {
      type: 'object',
      properties: { includeArchived: { type: 'boolean', description: 'true also returns archived stores (default false).' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/storefronts', (args as { includeArchived?: boolean }).includeArchived ? { includeArchived: 'true' } : {}),
  },
  {
    name: 'create_store',
    operation: 'createStorefront',
    description: "Create a store. The first store becomes the default. Store names are the seller's choice and never change their @handle.",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', description: 'Store name, 1-60 characters.' },
        slug: { type: 'string', description: 'Optional URL slug: 3-40 lowercase letters, numbers and hyphens. Derived from the name when omitted.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/storefronts', body, idempotencyKey);
    },
  },
  {
    name: 'check_store_slug',
    operation: 'getStorefrontSlugAvailable',
    description: 'Is a store slug free? Checks shape, reserved words, current slugs and retired ones. Returns { slug, available, reason: reserved|invalid|taken|null }.',
    inputSchema: {
      type: 'object',
      properties: { slug: { type: 'string', description: 'Candidate slug (3-40 lowercase letters, numbers, hyphens).' } },
      required: ['slug'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/storefronts/slug-available', { slug: String((args as { slug: string }).slug) }),
  },
  {
    name: 'get_store',
    operation: 'getStorefrontById',
    description: 'One store: name, slug, status, isDefault, nameAuto, onboardedAt.',
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/storefronts/${enc(String(args.id))}`),
  },
  {
    name: 'rename_store',
    operation: 'updateStorefrontById',
    description: 'Rename a store. Never changes its slug or the seller\'s @handle.',
    inputSchema: {
      type: 'object',
      properties: { id: STORE_ID, name: { type: 'string', description: 'New store name, 1-60 characters.' } },
      required: ['id', 'name'],
      additionalProperties: false,
    },
    handler: (args) => apiPatch(`/v1/storefronts/${enc(String(args.id))}`, { name: args.name }),
  },
  {
    name: 'archive_store',
    operation: 'deleteStorefront',
    description: 'Archive a store. If it was the default, the oldest remaining store becomes the default.',
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/storefronts/${enc(String(args.id))}`),
  },
  {
    name: 'change_store_slug',
    operation: 'updateStorefrontSlug',
    description: "Change a store's slug (its /shop/s/:slug URL). The old slug keeps redirecting to the store.",
    inputSchema: {
      type: 'object',
      properties: { id: STORE_ID, slug: { type: 'string', description: 'New slug: 3-40 lowercase letters, numbers and hyphens; reserved words are refused.' } },
      required: ['id', 'slug'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/storefronts/${enc(String(args.id))}/slug`, { slug: args.slug }),
  },
  {
    name: 'set_store_currency',
    operation: 'updateStorefrontCurrency',
    description:
      "Set a store's currency (ISO 4217, e.g. USD, GBP, EUR): what its inventory values, totals and analytics show in, and what a price sent without a currency is stored in. Per store.",
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        currency: { type: 'string', pattern: '^[A-Za-z]{3}$', description: 'A 3-letter ISO 4217 code, e.g. GBP.' },
      },
      required: ['id', 'currency'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/storefronts/${enc(String(args.id))}/currency`, { currency: args.currency }),
  },
  // ── Brand kit (one logo, palette, fonts and voice for every channel of the store) ──
  {
    name: 'get_store_brand_kit',
    operation: 'getStorefrontBrandKit',
    description:
      "A store's brand kit: `kit` (what was saved; null = not set) and `effective` (gaps filled from the store's theme and " +
      'Shop profile): logoUrl, markUrl, colors { primary, accent, ink, paper }, fonts { heading, body }, voice { tone, use, ' +
      'avoid, signOff }, packagingNote. Its site, profile, lookbooks, stories and Write with AI start from it.',
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/storefronts/${enc(String(args.id))}/brand-kit`),
  },
  {
    name: 'update_store_brand_kit',
    operation: 'updateStorefrontBrandKit',
    description:
      "Change a store's brand kit: any subset, null clears a field, colors/fonts/voice merge. Colours are hex (#1a2b3c); " +
      'voice.use / voice.avoid replace their lists (up to 20 phrases each).',
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        logoUrl: { type: ['string', 'null'], description: 'The full logo (http(s) link).' },
        markUrl: { type: ['string', 'null'], description: 'The square mark (http(s) link).' },
        colors: {
          type: 'object',
          properties: Object.fromEntries(['primary', 'accent', 'ink', 'paper'].map((k) => [k, { type: ['string', 'null'], description: 'Hex colour, e.g. #1a2b3c.' }])),
          additionalProperties: false,
          description: 'primary, accent, ink (text) and paper (background) as hex; merged, null clears one.',
        },
        fonts: {
          type: 'object',
          properties: {
            heading: { type: ['string', 'null'], enum: [...BRAND_FONTS, null], description: 'Font of headings; null = the theme default.' },
            body: { type: ['string', 'null'], enum: [...BRAND_FONTS, null], description: 'Font of body text; null = the theme default.' },
          },
          additionalProperties: false,
          description: 'The heading and body fonts, by font id (inter, playfair, …); merged.',
        },
        voice: {
          type: 'object',
          properties: {
            tone: {
              type: ['string', 'null'],
              enum: ['friendly', 'professional', 'playful', 'minimal', null],
              description: 'How the store sounds in drafted copy: friendly, professional, playful or minimal; null clears it.',
            },
            use: { type: 'array', items: { type: 'string' }, description: 'Words and phrases the store likes to say.' },
            avoid: { type: 'array', items: { type: 'string' }, description: 'Words the store never says.' },
            signOff: { type: ['string', 'null'], description: 'How messages to buyers end.' },
          },
          additionalProperties: false,
          description: 'The store voice Crossly drafts copy in: tone, phrases to use and avoid, sign-off; merged.',
        },
        packagingNote: { type: ['string', 'null'], description: 'The note a packing slip carries (up to 500 characters).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as { id: string; idempotencyKey?: string } & Record<string, unknown>;
      return apiPut(`/v1/storefronts/${enc(String(id))}/brand-kit`, body, idempotencyKey);
    },
  },
  {
    name: 'set_store_status',
    operation: 'updateStorefrontStatus',
    description: "Set a store's status. A live store is public only once it has at least one live listing.",
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        status: { type: 'string', enum: STATUSES, description: 'draft = not public; live = public once it has a live listing; paused = hidden by choice; archived = retired.' },
      },
      required: ['id', 'status'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/storefronts/${enc(String(args.id))}/status`, { status: args.status }),
  },
  {
    name: 'set_default_store',
    operation: 'updateStorefrontDefault',
    description: 'Make this store the default — where a Crossly publish with no storefrontId lands.',
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPut(`/v1/storefronts/${enc(String(args.id))}/default`, undefined),
  },
  {
    name: 'publish_store',
    operation: 'createStorefrontPublish',
    description:
      'Flip a store live. Fails with storefront_requirements_missing (details.missing: ship_from, shipping_policy, return_policy, payouts) ' +
      'when the store is not set up to sell yet — fix those with update_store_settings / payouts, then retry.',
    inputSchema: { type: 'object', properties: { id: STORE_ID, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/storefronts/${enc(String(args.id))}/publish`, undefined, (args as { idempotencyKey?: string }).idempotencyKey),
  },
  {
    name: 'get_store_requirements',
    operation: 'getStorefrontRequirement',
    description: 'What a store still needs before a NEW Crossly listing can publish into it: { ok, missing: (ship_from|shipping_policy|return_policy|payouts)[], fix }. Existing live listings are never affected.',
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/storefronts/${enc(String(args.id))}/requirements`),
  },

  // ── Settings ──
  {
    name: 'get_store_settings',
    operation: 'getStorefrontSetting',
    description: "A store's settings: design (banner, logo, theme, SEO, social, published), ship-from (and the address-book entry it follows), return address, return/shipping/payment policies, free-shipping threshold, pickup/courier/custom-order flags, layaway, own-price match, seller protections, arrival-photo ask, featured listings, bundle discount, custom domain.",
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/storefronts/${enc(String(args.id))}/settings`),
  },
  {
    name: 'update_store_settings',
    operation: 'updateStorefrontSetting',
    description: "Update a store's settings. Send only what changes: omitted fields are unchanged, null clears, policies replace wholesale.",
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        settings: {
          type: 'object',
          description:
            'Fields to change: bannerImageUrl, logoImageUrl, tagline, bio, theme, seoTitle, seoDescription, socialLinks, published, ' +
            'featuredListingIds, bundleDiscountBps (basis points, 0-5000), shipFromCity/State/Zip/Country, ' +
            'acceptsCustomOrders, returnName/Street1/Street2/City/State/Zip/Country, ' +
            'shipFromAddressId / returnAddressId (an address-book id: copies it in and follows its edits; null unlinks), matchOwnPrices, ' +
            'shippingPresetId / returnPresetId / paymentPresetId (the store presets, null = the seller default; see set_store_policies). ' +
            'DEPRECATED aliases, written into the store preset: offersFreeShipping, offersLocalPickup, localCourierEnabled, freeShippingThresholdCents (US CENTS), ' +
            'acceptsLayaway, sellerProtections, requestArrivalCondition, arrivalConditionWindowHours (12-168); prefer the preset fields (update_policy_preset). ' +
            'returnPolicy { returnsAccepted, returnPeriodDays 14|30|60|180, returnShippingCostPayer BUYER|SELLER, ... }, shippingPolicy ' +
            '{ handlingTimeDays, domestic { costType, carriers, services }, ... }, paymentPolicy.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'settings'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/storefronts/${enc(String(args.id))}/settings`, args.settings, (args as { idempotencyKey?: string }).idempotencyKey),
  },

  {
    name: 'get_store_policies',
    operation: 'getStorefrontPolicy',
    description:
      "A store's policies: per kind (shipping, return, payment) the preset the store picked (presetId; null = the seller's default) and what the " +
      'store resolves to (resolvedPresetId, resolvedPresetName, level store|seller_default|legacy|default, body). A listing with its own preset overrides these.',
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/storefronts/${enc(String(args.id))}/policies`),
  },
  {
    name: 'set_store_policies',
    operation: 'updateStorefrontPolicy',
    description:
      "Pick a store's shipping / return / payment presets (ids from list_policy_presets of that kind; null = the seller's default). Omitted = unchanged.",
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        shippingPresetId: { type: ['string', 'null'], description: 'A shipping preset id, or null.' },
        returnPresetId: { type: ['string', 'null'], description: 'A return preset id, or null.' },
        paymentPresetId: { type: ['string', 'null'], description: 'A payment preset id, or null.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...picks } = args as { id: string; idempotencyKey?: string } & Record<string, unknown>;
      return apiPut(`/v1/storefronts/${enc(String(id))}/policies`, picks, idempotencyKey);
    },
  },
  {
    name: 'create_store_policy_from_terms',
    operation: 'createStorefrontPolicyFromTerm',
    description:
      "Create a policy preset from a store's current terms (its resolved policy plus the old checkout settings) and assign it to the store. " +
      'Returns { preset, policies }.',
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        kind: {
          type: 'string',
          enum: ['shipping', 'return', 'payment'],
          description:
            'Which policy to create: shipping (rates, free shipping, pickup, courier, freight), return (returns, ' +
            'protections, arrival photos) or payment (how buyers pay, layaway, invoice terms).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'kind'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/storefronts/${enc(String(args.id))}/policies/from-terms`, { kind: args.kind }, (args as { idempotencyKey?: string }).idempotencyKey),
  },
  {
    name: 'use_shared_store_policies',
    operation: 'createStorefrontPolicyUseShared',
    description:
      "Make a store use the seller's shared (default) policies: a non-default store that still has its own return/shipping/payment " +
      'policy copy (get_store_settings → usesOwnPolicy, policySource) drops it and follows the defaults from then on. No change on the default store.',
    inputSchema: { type: 'object', properties: { id: STORE_ID, ...IDEMPOTENCY_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/storefronts/${enc(String(args.id))}/policies/use-shared`, undefined, (args as { idempotencyKey?: string }).idempotencyKey),
  },

  // ── Sections ──
  {
    name: 'list_store_sections',
    operation: 'listStorefrontSectionsById',
    description: "A store's sections in display order (kind, title, visible, config, listingIds for listings shelves).",
    inputSchema: { type: 'object', properties: { id: STORE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/storefronts/${enc(String(args.id))}/sections`),
  },
  {
    name: 'create_store_section',
    operation: 'createStorefrontSectionById',
    description: 'Add a section at the bottom of a store (max 30). Same kinds and config as create_storefront_section.',
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        kind: { type: 'string', enum: SECTION_KINDS, description: 'hero banner, listings shelf (default), collections tiles, about, policies, social links, announcement bar, faq, or creations.' },
        title: { type: 'string', description: '1-80 chars. Defaults per kind.' },
        listingIds: { type: 'array', items: { type: 'string' }, description: 'listings shelves only: platform_listing ids in display order (up to 200).' },
        config: { type: 'object', description: 'Settings for the kind (see create_storefront_section); omitted = the defaults for that kind.' },
        visible: { type: 'boolean', description: 'false builds it hidden from buyers (default true).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/storefronts/${enc(id)}/sections`, body, idempotencyKey);
    },
  },
  {
    name: 'reorder_store_sections',
    operation: 'updateStorefrontSectionReorderById',
    description: "Set a store's section order in one atomic call: every section id, top to bottom.",
    inputSchema: {
      type: 'object',
      properties: { id: STORE_ID, ids: { type: 'array', items: { type: 'string' }, description: 'Every section uuid of the store, in the new top-to-bottom order.' } },
      required: ['id', 'ids'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/storefronts/${enc(String(args.id))}/sections/reorder`, { ids: args.ids }),
  },
  {
    name: 'update_store_section',
    operation: 'updateStorefrontSectionBySectionId',
    description: 'Rename, show/hide, refill (listings shelves) or reconfigure one section of a store.',
    inputSchema: {
      type: 'object',
      properties: {
        id: STORE_ID,
        sectionId: { type: 'string', description: 'Section uuid from list_store_sections.' },
        title: { type: 'string', description: 'New title, 1-80 chars.' },
        listingIds: { type: 'array', items: { type: 'string' }, description: 'listings shelves only: the full ordered list of platform_listing ids (replaces the shelf).' },
        visible: { type: 'boolean', description: 'Show (true) or hide (false) the section from buyers.' },
        config: { type: 'object', description: 'Replacement settings for the section kind.' },
      },
      required: ['id', 'sectionId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, sectionId, ...body } = args as Record<string, unknown> & { id: string; sectionId: string };
      return apiPatch(`/v1/storefronts/${enc(id)}/sections/${enc(sectionId)}`, body);
    },
  },
  {
    name: 'delete_store_section',
    operation: 'deleteStorefrontSectionBySectionId',
    description: 'Remove a section from a store. Listings on a removed shelf stay live.',
    inputSchema: {
      type: 'object',
      properties: { id: STORE_ID, sectionId: { type: 'string', description: 'Section uuid from list_store_sections.' } },
      required: ['id', 'sectionId'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/storefronts/${enc(String(args.id))}/sections/${enc(String(args.sectionId))}`),
  },

  // ── Listings ──
  {
    name: 'move_listing_to_store',
    operation: 'createStorefrontListingMove',
    description: 'Move a Crossly listing into another of the seller\'s stores (not archived). Identified by its platform_listing id.',
    inputSchema: {
      type: 'object',
      properties: { id: STORE_ID, platformListingId: { type: 'string', description: 'The Crossly platform_listing uuid to move.' } },
      required: ['id', 'platformListingId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/storefronts/${enc(String(args.id))}/listings/${enc(String(args.platformListingId))}/move`, undefined),
  },

  // ── Team access ──
  {
    name: 'list_store_team_access',
    operation: 'listStorefrontTeamAccess',
    description: 'Every active per-store grant the seller has made to team members (storefrontId null = all stores).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/storefronts/team-access'),
  },
  {
    name: 'grant_store_team_access',
    operation: 'updateStorefrontTeamAccess',
    description: "Grant (or replace) a team member's access to one store, or to every store (storefrontId null), with scopes. Never grants access to the seller's personal profile.",
    inputSchema: {
      type: 'object',
      properties: {
        memberUserId: { type: 'string', description: 'User uuid of the team member.' },
        storefrontId: { type: ['string', 'null'], description: 'Store uuid, or null for every store now and in future.' },
        scopes: { type: 'array', items: { type: 'string' }, description: 'Scopes for that store, e.g. ["listings:write","storefronts:write"].' },
      },
      required: ['memberUserId', 'storefrontId'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/storefronts/team-access', args),
  },
  {
    name: 'revoke_store_team_access',
    operation: 'deleteStorefrontTeamAccess',
    description: "Revoke a team member's access to one store (or their all-stores grant).",
    inputSchema: {
      type: 'object',
      properties: {
        memberUserId: { type: 'string', description: 'User uuid of the team member.' },
        storefrontId: { type: ['string', 'null'], description: 'Store uuid, or null to revoke the all-stores grant.' },
      },
      required: ['memberUserId', 'storefrontId'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete('/v1/storefronts/team-access', undefined, undefined, args),
  },
];
