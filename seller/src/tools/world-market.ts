import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The Worlds Market (plots and streets for sale or rent) and your world property: listing a plot or street,
 * withdrawing it, your plots and the showroom on each, rentals, owned streets and trespass bans. Prices are in CENTS;
 * rent is weekly. buy_world_market_item, rent_world_plot and pay_owned_world_street_upkeep SPEND MONEY (the saved
 * card off-session, or CBX): their descriptions tell the agent to confirm with the seller first, and a card that
 * needs 3-D Secure answers { requiresAction } for the seller to finish on crossly.net.
 */
const uuid = { type: 'string', format: 'uuid' } as const;
const PAY_PROPS = {
  rail: { type: 'string', enum: ['cash', 'cbx'], description: "How to pay: 'cash' = the saved card, 'cbx' = earned CBX (refused while CBX is not live). Omit for the rail the world uses for you (get_world_billing_rails)." },
  attemptId: { type: 'string', minLength: 1, maxLength: 80, description: 'A unique id you make for this attempt; resending the same one (after a timeout or 3-D Secure) never charges twice.' },
  showroomId: { ...uuid, description: 'Optional: one of your showrooms to stand on the plot as soon as it is yours.' },
} as const;

export const worldMarketTools: ToolDef[] = [
  {
    name: 'list_world_promoted_places',
    operation: 'listWorldPromoted',
    description: 'Promoted places in Crossly World: boosted showrooms and conventions (sponsored), with their walk-in slug and, for a convention, its dates.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['showroom', 'convention'], description: "Only one kind: 'showroom' (a store's boosted showroom) or 'convention' (a boosted convention). Omit for both." },
        limit: { type: 'integer', minimum: 1, maximum: 8, description: 'How many promoted places to return, 1 to 8 (default 3).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/world/promoted', args as Record<string, unknown>),
  },
  {
    name: 'search_world_market',
    operation: 'listWorldMarket',
    description: 'Search the Worlds Market: plots and streets for sale or rent, with price (CENTS), foot traffic and street theme.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['plot', 'street'], description: "Only 'plot' (building lots) or only 'street' (whole streets). Omit for both." },
        mode: { type: 'string', enum: ['sale', 'rent'], description: "Only 'sale' (to buy outright) or only 'rent' (weekly rent, plots only). Omit for both." },
        street: { type: 'string', maxLength: 40, description: 'A street slug.' },
        theme: { type: 'string', maxLength: 40, description: 'A street theme key.' },
        minPrice: { type: 'integer', minimum: 0, description: 'CENTS.' },
        maxPrice: { type: 'integer', minimum: 0, description: 'CENTS.' },
        size: { type: 'string', enum: ['small', 'medium', 'large'], description: 'Streets only.' },
        traffic: { type: 'string', enum: ['quiet', 'steady', 'busy'], description: "Foot-traffic band of recent visitors: 'quiet' (few), 'steady' (moderate) or 'busy' (many)." },
        sort: { type: 'string', enum: ['newest', 'price_asc', 'price_desc', 'traffic_desc'], description: "Order: 'newest' listed first (default), 'price_asc' cheapest first, 'price_desc' dearest first, 'traffic_desc' busiest first." },
        offset: { type: 'integer', minimum: 0, description: 'How many results to skip, for paging (default 0).' },
        limit: { type: 'integer', minimum: 1, maximum: 60, description: 'Page size, 1 to 60.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/world/market`, args as Record<string, unknown>),
  },
  {
    name: 'get_world_market_item',
    operation: 'getWorldMarket',
    description: 'One plot or street in the Worlds Market: price, neighbours, foot traffic and price history.',
    inputSchema: { type: 'object', properties: { kind: { type: 'string', enum: ['plot', 'street'], description: "Which asset: 'plot' (one building lot on a street) or 'street' (a whole street)." }, id: { ...uuid, description: 'The plot or street id (from search_world_market).' } }, required: ['kind', 'id'], additionalProperties: false },
    handler: (args) => {
      const { kind, id } = args as { kind: string; id: string };
      return apiGet(`/v1/world/market/${encodeURIComponent(kind)}/${encodeURIComponent(id)}`, {});
    },
  },
  {
    name: 'list_world_market_listing',
    operation: 'createWorldMarketListing',
    description: 'List a plot your store owns for sale or for rent (weekly), or a street you own for sale. Price in CENTS.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['plot', 'street'], description: "Which asset: 'plot' (one building lot on a street) or 'street' (a whole street)." },
        id: { ...uuid, description: 'The id of the plot or street you own (from list_my_world_plots).' },
        mode: { type: 'string', enum: ['sale', 'rent'], description: "'sale' = sell it outright; 'rent' = let a plot for weekly rent (streets can only be sold)." },
        priceCents: { type: 'integer', minimum: 100, description: 'Asking price in CENTS (integer, at least 100 = $1.00): the sale price, or the rent per WEEK for mode rent.' },
      },
      required: ['kind', 'id', 'mode', 'priceCents'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/world/market/listings`, args as Record<string, unknown>),
  },
  {
    name: 'withdraw_world_market_listing',
    operation: 'deleteWorldMarketListing',
    description: 'Take a plot or street of yours off the Worlds Market.',
    inputSchema: { type: 'object', properties: {
        kind: { type: 'string', enum: ['plot', 'street'], description: "Which asset: 'plot' (one building lot on a street) or 'street' (a whole street)." },
        id: { ...uuid, description: 'The id of your listed plot or street.' },
        mode: { type: 'string', enum: ['sale', 'rent'], description: "Which listing to withdraw: 'sale' or 'rent' (a plot can be listed both ways)." },
      },
      required: ['kind', 'id', 'mode'], additionalProperties: false },
    handler: (args) => {
      const { kind, id, mode } = args as { kind: string; id: string; mode: string };
      return apiDelete(`/v1/world/market/listings/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/${encodeURIComponent(mode)}`);
    },
  },
  {
    name: 'buy_world_market_item',
    operation: 'createWorldMarketBuy',
    description: 'Buy a plot or a street on the Worlds Market at its listed price, for the store. SPENDS MONEY: confirm the item and price (get_world_market_item) with the seller first. A card that needs 3-D Secure answers { requiresAction, paymentId, clientSecret }: send the seller to crossly.net to finish.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['plot', 'street'], description: "Which asset: 'plot' (one building lot) or 'street' (a whole street)." },
        id: { ...uuid, description: 'The plot or street id (from search_world_market).' },
        ...PAY_PROPS,
      },
      required: ['kind', 'id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { kind, id, ...body } = args as { kind: string; id: string } & Record<string, unknown>;
      return apiPost(`/v1/world/market/${encodeURIComponent(kind)}/${encodeURIComponent(id)}/buy`, body);
    },
  },
  {
    name: 'rent_world_plot',
    operation: 'createWorldMarketPlotRent',
    description: "Rent a plot offered for lease on the Worlds Market: the first week's rent is charged now, then weekly. SPENDS MONEY: confirm the plot and weekly rent with the seller first. autopay true charges each week to the saved card. A card that needs 3-D Secure answers { requiresAction }: send the seller to crossly.net to finish.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { ...uuid, description: 'The plot id (from search_world_market with mode rent).' },
        ...PAY_PROPS,
        autopay: { type: 'boolean', description: 'true = charge each later week to the saved card (card rail only); false = pay each week yourself.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as { id: string } & Record<string, unknown>;
      return apiPost(`/v1/world/market/plot/${encodeURIComponent(id)}/rent`, body);
    },
  },
  {
    name: 'pay_owned_world_street_upkeep',
    operation: 'createWorldStreetOwnedUpkeepPay',
    description: "Pay a street you own's upkeep forward, 1 to 12 weeks, by card or CBX. SPENDS MONEY: confirm the weeks and amount (get_owned_world_street) with the seller first.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { ...uuid, description: 'The street id (a street you own).' },
        weeks: { type: 'integer', minimum: 1, maximum: 12, description: 'How many weeks of upkeep to pay, 1 to 12.' },
        rail: { type: 'string', enum: ['cash', 'cbx'], description: "'cash' = the saved card, 'cbx' = earned CBX. Omit for the rail the world uses for you (get_world_billing_rails)." },
      },
      required: ['id', 'weeks'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as { id: string; weeks: number; rail?: string };
      return apiPost(`/v1/world/streets/owned/${encodeURIComponent(id)}/upkeep/pay`, body);
    },
  },
  {
    name: 'get_world_street_signs',
    operation: 'listWorldMarketStreetSigns',
    description: "A street's for-sale and for-rent boards in the Worlds Market: which of its plots (and the street itself) are on offer, at what price in CENTS.",
    inputSchema: { type: 'object', properties: { slug: { type: 'string', minLength: 3, maxLength: 40, description: 'The street slug (from search_world_market or get_world_market_item).' } }, required: ['slug'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/world/market/streets/${encodeURIComponent((args as { slug: string }).slug)}/signs`, {}),
  },
  {
    name: 'get_world_billing_rails',
    operation: 'getWorldBillingRail',
    description: 'Which rails can pay in Crossly World right now for this seller: cash (card), CBX, or both, and whether CBX is live yet.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/world/billing/rails`, {}),
  },
  {
    name: 'get_world_trespass_barriers',
    operation: 'getWorldStreetTrespassBarrier',
    description: "The plot numbers on a street that this seller is trespassed from (banned by the plot's owner), so a walk or a showroom placement can avoid them.",
    inputSchema: { type: 'object', properties: { slug: { type: 'string', minLength: 3, maxLength: 40, description: 'The street slug.' } }, required: ['slug'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/world/streets/${encodeURIComponent((args as { slug: string }).slug)}/trespass-barriers`, {}),
  },
  {
    name: 'get_my_world_plot',
    operation: 'getWorldPropertyPlot',
    description: 'One plot your store owns or rents: the showroom standing on it, its rental, value and upkeep.',
    inputSchema: { type: 'object', properties: { plotId: { ...uuid, description: 'The plot (from list_my_world_plots).' } }, required: ['plotId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/world/property/plots/${encodeURIComponent((args as { plotId: string }).plotId)}`, {}),
  },
  {
    name: 'get_world_rental',
    description: 'One plot lease with its payments: side "out" for a plot your store lets to a tenant, side "in" for a plot your store rents.',
    inputSchema: {
      type: 'object',
      properties: {
        side: { type: 'string', enum: ['out', 'in'], description: "'out' = a plot your store lets to a tenant; 'in' = a plot your store rents from someone." },
        leaseId: { ...uuid, description: 'The lease id (from list_world_rentals on the same side).' },
      },
      required: ['side', 'leaseId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { side, leaseId } = args as { side: string; leaseId: string };
      const id = encodeURIComponent(leaseId);
      return apiGet(side === 'out' ? `/v1/world/property/rentals/${id}` : `/v1/world/property/renting/${id}`, {});
    },
  },
  {
    name: 'set_world_rental_autopay',
    operation: 'updateWorldPropertyRenting',
    description: 'Turn weekly autopay on or off for a plot your store rents (card leases): on, each week\'s rent is charged to the saved card; off, the tenant pays each week themselves. Charges nothing now.',
    inputSchema: {
      type: 'object',
      properties: {
        leaseId: { ...uuid, description: 'The lease of a plot your store rents (from list_world_rentals side "in").' },
        autopay: { type: 'boolean', description: 'true = charge the rent weekly to the saved card; false = stop it.' },
      },
      required: ['leaseId', 'autopay'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { leaseId, autopay } = args as { leaseId: string; autopay: boolean };
      return apiPatch(`/v1/world/property/renting/${encodeURIComponent(leaseId)}`, { autopay });
    },
  },
  {
    name: 'get_owned_world_street',
    operation: 'getWorldStreetOwned',
    description: 'A street your store owns, in one read: its tenants, plot applications, upkeep due and paid-through date, theme and look, and the street fund.',
    inputSchema: { type: 'object', properties: { id: { ...uuid, description: 'The street id (a street you own).' } }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/world/streets/owned/${encodeURIComponent((args as { id: string }).id)}`, {}),
  },
  {
    name: 'set_owned_world_street_theme',
    operation: 'updateWorldStreetOwnedTheme',
    description: "Set the theme of a street you own (the look every plot on it shares), or null to go back to the default.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { ...uuid, description: 'The street id (a street you own).' },
        theme: { type: ['string', 'null'], maxLength: 40, description: 'A street theme key (as search_world_market filters by), or null for the default look.' },
      },
      required: ['id', 'theme'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, theme } = args as { id: string; theme: string | null };
      return apiPut(`/v1/world/streets/owned/${encodeURIComponent(id)}/theme`, { theme });
    },
  },
  {
    name: 'list_my_world_plots',
    operation: 'listWorldPropertyPlots',
    description: 'Plots your store owns or rents in Crossly World, with the showroom standing on each.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/world/property/plots`, {}),
  },
  {
    name: 'assign_world_showroom',
    operation: 'createWorldPropertyPlotShowroom',
    description: 'Stand one of your showrooms on a plot your store owns or rents.',
    inputSchema: { type: 'object', properties: { plotId: { ...uuid, description: 'The plot your store owns or rents (from list_my_world_plots).' }, showroomId: { ...uuid, description: 'The showroom to stand on it (from list_showrooms).' } }, required: ['plotId', 'showroomId'], additionalProperties: false },
    handler: (args) => {
      const { plotId, showroomId } = args as { plotId: string; showroomId: string };
      return apiPost(`/v1/world/property/plots/${encodeURIComponent(plotId)}/showroom`, { showroomId });
    },
  },
  {
    name: 'unassign_world_showroom',
    operation: 'deleteWorldPropertyPlotShowroom',
    description: 'Take the showroom off one of your plots.',
    inputSchema: { type: 'object', properties: { plotId: { ...uuid, description: 'The plot whose showroom to take off (the plot stays yours).' } }, required: ['plotId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/world/property/plots/${encodeURIComponent((args as { plotId: string }).plotId)}/showroom`),
  },
  {
    name: 'get_world_plot_photo_upload_url',
    operation: 'createWorldPropertyPlotPhotoUploadUrl',
    description: "A presigned upload for a plot's photo (WebP/PNG/JPEG, up to 4 MB): PUT the image to uploadUrl with the same Content-Type and exact Content-Length, then call set_world_plot_photo with publicUrl and buildKey.",
    inputSchema: {
      type: 'object',
      properties: {
        plotId: { ...uuid, description: 'The plot the photo is for (one your store owns or rents).' },
        contentType: { type: 'string', enum: ['image/webp', 'image/png', 'image/jpeg'], description: 'The image MIME type: WebP, PNG or JPEG. Send the same Content-Type on the PUT.' },
        contentLength: { type: 'integer', minimum: 1, maximum: 4194304, description: 'The exact image size in bytes (at most 4194304 = 4 MB). Send the same Content-Length on the PUT.' },
      },
      required: ['plotId', 'contentType', 'contentLength'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { plotId, ...body } = args as { plotId: string; contentType: string; contentLength: number };
      return apiPost(`/v1/world/property/plots/${encodeURIComponent(plotId)}/photo/upload-url`, body);
    },
  },
  {
    name: 'set_world_plot_photo',
    operation: 'updateWorldPropertyPlotPhoto',
    description: "Store a plot's photo (the picture on the Market and My plots): an image of its frontage uploaded through get_world_plot_photo_upload_url. source 'render' needs the plot's current buildKey; 'capture' is an in-world screenshot.",
    inputSchema: {
      type: 'object',
      properties: {
        plotId: { ...uuid, description: 'The plot the photo is for.' },
        url: { type: 'string', format: 'uri', maxLength: 600, description: 'The publicUrl returned by get_world_plot_photo_upload_url, after the image was PUT there.' },
        buildKey: { type: 'string', minLength: 3, maxLength: 200, description: "The buildKey returned by get_world_plot_photo_upload_url; for source render it must be the plot's current build." },
        source: { type: 'string', enum: ['render', 'capture'], description: "How the image was made: 'render' (a render of the plot's current build) or 'capture' (an in-world screenshot)." },
      },
      required: ['plotId', 'url', 'buildKey'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { plotId, ...body } = args as { plotId: string; url: string; buildKey: string; source?: string };
      return apiPut(`/v1/world/property/plots/${encodeURIComponent(plotId)}/photo`, body);
    },
  },
  {
    name: 'list_world_rentals',
    description: 'Plots your store rents out (side "out") or rents (side "in"), with rent and next payment.',
    inputSchema: { type: 'object', properties: { side: { type: 'string', enum: ['out', 'in'], description: "'out' = plots your store lets to tenants; 'in' = plots your store rents from others." } }, required: ['side'], additionalProperties: false },
    handler: (args) => apiGet((args as { side: string }).side === 'out' ? `/v1/world/property/rentals` : `/v1/world/property/renting`, {}),
  },
  {
    name: 'list_world_trespassed',
    operation: 'listWorldPropertyTrespassed',
    description: 'People your store has banned in Crossly World, owner-wide or from one showroom.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/world/property/trespassed`, {}),
  },
  {
    name: 'trespass_world_visitor',
    operation: 'createWorldPropertyTrespassed',
    description: 'Ban someone from your store in Crossly World: scope "owner" (every showroom, plot frontage and stall) or "place" (one showroom).',
    inputSchema: {
      type: 'object',
      properties: {
        userId: { ...uuid, description: 'The Crossly user id of the person to ban (from an in-world person card). Give this or handle.' },
        handle: { type: 'string', maxLength: 60, description: "The person's @handle (the leading @ is optional). Used when userId is not given." },
        scope: { type: 'string', enum: ['owner', 'place'], description: "'owner' = banned from every showroom, plot frontage and stall of your store; 'place' = from one showroom (give showroomId)." },
        showroomId: { ...uuid, description: 'The showroom to ban them from; required for scope place, ignored for owner.' },
        reason: { type: 'string', maxLength: 200, description: 'Optional private note on why, kept with the ban.' },
      },
      required: ['scope'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/world/property/trespassed`, args as Record<string, unknown>),
  },
  {
    name: 'lift_world_trespass',
    operation: 'deleteWorldPropertyTrespassed',
    description: 'Lift a Crossly World ban. `place` is the ban\'s placeSlug from list_world_trespassed.',
    inputSchema: { type: 'object', properties: {
        userId: { ...uuid, description: "The banned person's user id (from list_world_trespassed)." },
        place: { type: 'string', maxLength: 120, description: "The ban's placeSlug from list_world_trespassed: the owner-wide key or one showroom's slug." },
      },
      required: ['userId', 'place'], additionalProperties: false },
    handler: (args) => {
      const { userId, place } = args as { userId: string; place: string };
      return apiDelete(`/v1/world/property/trespassed/${encodeURIComponent(userId)}?place=${encodeURIComponent(place)}`);
    },
  },
];
