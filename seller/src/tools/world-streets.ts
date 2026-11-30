import { apiGet, apiPost, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly World streets, street and stall decor, leases, neighbourhoods, room
 * attention, the room catalogue, and "I would buy this". Listing on the decor
 * market charges a COSM fee and stays on crossly.net.
 *
 * A street is a STORE's: the street tools take the optional `storefrontId`
 * (sent as X-Storefront-Id; omitted, the default store, or for a tool naming
 * one street the store that street belongs to).
 */
export const worldStreetTools: ToolDef[] = [
  {
    name: 'withdraw_world_street_request',
    operation: 'deleteSpatialStreetRequest',
    description: "Withdraw a Crossly World street request a store made that has not been founded yet.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, id: { type: 'string', format: 'uuid', description: 'The street request.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('DELETE', `/v1/spatial/streets/requests/${encodeURIComponent(id)}`, rest);
    },
  },
  {
    name: 'set_world_street_admission',
    operation: 'updateSpatialStreetOwned',
    description: "Who may open a shop on a Crossly World street the store owns: open, apply or invite.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, id: { type: 'string', format: 'uuid', description: 'Your street.' }, admission: { type: 'string', maxLength: 20, description: 'open, apply or invite.' } }, required: ['id', 'admission'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('PATCH', `/v1/spatial/streets/owned/${encodeURIComponent(id)}`, rest);
    },
  },
  {
    name: 'list_world_street_admissions',
    operation: 'getSpatialStreetAdmission',
    description: "Crossly World street applications and invitations of one store: its shop's, and those waiting on streets it owns.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet(`/v1/spatial/streets/admissions`, args as Record<string, unknown>),
  },
  {
    name: 'apply_to_world_street',
    operation: 'createSpatialStreetApply',
    description: "Ask to open the store's shop on a Crossly World street whose owner reviews applications.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, slug: { type: 'string', minLength: 3, maxLength: 40, description: 'The street slug.' } }, required: ['slug'], additionalProperties: false },
    handler: (args) => {
      const { slug, ...rest } = args as { slug: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/spatial/streets/${encodeURIComponent(slug)}/apply`, rest);
    },
  },
  {
    name: 'invite_to_world_street',
    operation: 'createSpatialStreetInvite',
    description: "Invite a shop (by its slug) to open on a Crossly World street the store owns.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, slug: { type: 'string', minLength: 3, maxLength: 40, description: 'The street slug.' }, shopSlug: { type: 'string', minLength: 1, maxLength: 64, description: 'The shop to invite.' } }, required: ['slug', 'shopSlug'], additionalProperties: false },
    handler: (args) => {
      const { slug, ...rest } = args as { slug: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/spatial/streets/${encodeURIComponent(slug)}/invite`, rest);
    },
  },
  {
    name: 'accept_world_street_admission',
    description: "Accept a Crossly World street admission (an id from list_world_street_admissions `toDecide`). Who may decide: an APPLICATION is the store holding the street's; an INVITATION is the store holding the invited shop's. Accepting seats the shop on the street; moves no money.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, id: { type: 'string', format: 'uuid', description: 'The admission.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/spatial/streets/admissions/${encodeURIComponent(id)}/accept`, rest);
    },
  },
  {
    name: 'decline_world_street_admission',
    description: "Decline a Crossly World street admission (an id from list_world_street_admissions `toDecide`). Who may decide: an APPLICATION is the store holding the street's; an INVITATION is the store holding the invited shop's.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, id: { type: 'string', format: 'uuid', description: 'The admission.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/spatial/streets/admissions/${encodeURIComponent(id)}/decline`, rest);
    },
  },
  {
    name: 'withdraw_world_street_admission',
    description: "Take back a Crossly World street admission the store sent (an id from list_world_street_admissions `sent`): its shop's application, or an invitation from a street it holds.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, id: { type: 'string', format: 'uuid', description: 'The admission.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/spatial/streets/admissions/${encodeURIComponent(id)}/withdraw`, rest);
    },
  },
  {
    name: 'list_world_street_leases',
    operation: 'listSpatialStreetLeases',
    description: "Plots on a Crossly World street offered for lease, with weekly rent in CENTS.",
    inputSchema: { type: 'object', properties: { slug: { type: 'string', minLength: 3, maxLength: 40, description: 'The street slug.' } }, required: ['slug'], additionalProperties: false },
    handler: (args) => {
      const { slug } = args as { slug: string } & Record<string, unknown>;
      return apiGet(`/v1/spatial/streets/${encodeURIComponent(slug)}/leases`, {});
    },
  },
  {
    name: 'get_world_street_decor',
    operation: 'getSpatialStreetDecor',
    description: "The decor on a Crossly World street, whether the store may dress it, and what it can place.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, slug: { type: 'string', minLength: 3, maxLength: 40, description: 'The street slug.' } }, required: ['slug'], additionalProperties: false },
    handler: (args) => {
      const { slug, ...rest } = args as { slug: string } & Record<string, unknown>;
      return storeGet(`/v1/spatial/streets/${encodeURIComponent(slug)}/decor`, rest);
    },
  },
  {
    name: 'set_world_street_decor',
    operation: 'updateSpatialStreetDecor',
    description: "Dress a Crossly World street the store owns with decor the business holds.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP, slug: { type: 'string', minLength: 3, maxLength: 40, description: 'The street slug.' }, decor: { type: 'object', additionalProperties: true, description: 'The street decor to set (keys to values you hold).' } }, required: ['slug', 'decor'], additionalProperties: false },
    handler: (args) => {
      const { slug, decor, storefrontId } = args as { slug: string; decor?: Record<string, unknown> } & Record<string, unknown>;
      // The body IS the decor bag; the store travels as the header (storeSend splits it off).
      return storeSend('PUT', `/v1/spatial/streets/${encodeURIComponent(slug)}/decor`, { ...(decor ?? {}), storefrontId });
    },
  },
  {
    name: 'withdraw_world_lease_offer',
    operation: 'createSpatialPropertyLeaseWithdraw',
    description: "Withdraw a Crossly World plot lease offer nobody has accepted yet.",
    inputSchema: { type: 'object', properties: { id: { type: 'string', format: 'uuid', description: 'The lease offer.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id } = args as { id: string } & Record<string, unknown>;
      return apiPost(`/v1/spatial/property/leases/${encodeURIComponent(id)}/withdraw`, {});
    },
  },
  {
    name: 'list_world_decoratable_streets',
    operation: 'listWorldDecorStreets',
    description: "Crossly World streets the store may dress.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet(`/v1/world/decor/streets`, args as Record<string, unknown>),
  },
  {
    name: 'list_world_stalls_to_dress',
    operation: 'listWorldDecorStalls',
    description: "Your Crossly World stall bookings, to dress their booths.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/world/decor/stalls`, {}),
  },
  {
    name: 'dress_world_stall_booth',
    operation: 'updateWorldStallBookingBooth',
    description: "Dress the booth of a Crossly World stall you booked, with decor you hold.",
    inputSchema: { type: 'object', properties: { id: { type: 'string', format: 'uuid', description: 'Your stall booking.' }, booth: { type: 'object', additionalProperties: true, description: 'The booth dressing (decor you hold).' } }, required: ['id', 'booth'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return apiPut(`/v1/world/stalls/bookings/${encodeURIComponent(id)}/booth`, rest.booth);
    },
  },
  {
    name: 'retract_world_decor',
    operation: 'createWorldDecorRetract',
    description: "Take a placed Crossly World decor piece back into your inventory.",
    inputSchema: { type: 'object', properties: { space: { type: 'object', additionalProperties: true, description: 'Where it stands: { kind, id }.' }, key: { type: 'string', maxLength: 64, description: 'The decor key.' }, value: { type: 'string', maxLength: 128, description: 'The decor value.' } }, required: ['space', 'key', 'value'], additionalProperties: false },
    handler: (args) => {
      const { ...rest } = args as Record<string, unknown>;
      return apiPost(`/v1/world/decor/retract`, rest);
    },
  },
  {
    name: 'list_world_decor_market',
    operation: 'listWorldDecorMarket',
    description: "Crossly World decor copies other people are reselling, asks in COSM. Read only.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/world/decor/market`, {}),
  },
  {
    name: 'get_world_shop_neighbourhood',
    operation: 'getSpatialShopNeighbourhood',
    description: "Where your Crossly World shop stands, and the district theme your stock fits.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/spatial/shop/neighbourhood`, {}),
  },
  {
    name: 'get_world_room_attention',
    operation: 'getSpatialSceneAttention',
    description: "What visitors looked at in one of your Crossly World rooms: viewers, looks, inspects and dwell per item.",
    inputSchema: { type: 'object', properties: { sceneId: { type: 'string', format: 'uuid', description: 'Your room.' } }, required: ['sceneId'], additionalProperties: false },
    handler: (args) => {
      const { sceneId } = args as { sceneId: string } & Record<string, unknown>;
      return apiGet(`/v1/spatial/scenes/${encodeURIComponent(sceneId)}/attention`, {});
    },
  },
  {
    name: 'list_world_spaces',
    operation: 'getSpatialSpace',
    description: "The Crossly World room catalogue: every space profile and the warehouse units.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet(`/v1/spatial/spaces`, {}),
  },
  {
    name: 'want_world_item',
    operation: 'createWorldPlaceItemWant',
    description: "Tell a Crossly World room owner you would buy one of their items. Moves no money.",
    inputSchema: { type: 'object', properties: { slug: { type: 'string', minLength: 8, maxLength: 64, description: 'The room public slug.' }, itemId: { type: 'string', format: 'uuid', description: 'The item.' } }, required: ['slug', 'itemId'], additionalProperties: false },
    handler: (args) => {
      const { slug, itemId } = args as { slug: string; itemId: string } & Record<string, unknown>;
      return apiPost(`/v1/world/places/${encodeURIComponent(slug)}/items/${encodeURIComponent(itemId)}/want`, {});
    },
  },
];
