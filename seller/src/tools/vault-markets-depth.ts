import { apiDelete, apiGet, apiPatch, apiPost, apiPut, storeArgs, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The vault inside the seller's business (api routes/v1/write/vault-markets-depth.ts; docs/TRADE-PLATFORM.md §V):
 * vault defaults, one inventory item's location split and "Sell from first", send eligibility, the Send-in send
 * (prepaid label or partner drop-off, with declared values), shipments, the drop-off partner finder and Auto-buy
 * with payouts. Money is integer cents of US dollars; shares are basis points (bps, 100 = 1%).
 */
const SELL_FROM = {
  type: ['string', 'null'],
  enum: ['vault_first', 'warehouse_first', 'cheapest', null],
  description:
    'Which unit a sale ships first when the item has stock in your own place AND the vault: vault_first, warehouse_first, or cheapest (to ship). null = your default.',
} as const;
const SERVICE = {
  type: 'string',
  enum: ['walk_in', 'photography', 'grading_prep', 'authentication', 'consignment'],
  description:
    'A drop-off partner service: walk_in (takes walk-in send-ins for the vault), photography (photographs items), grading_prep (preps cards for grading), authentication (authenticates items), consignment (sells items on consignment).',
} as const;
const item: ToolDef['inputSchema'] = {
  type: 'object',
  properties: { inventoryItemId: { type: 'string', description: 'Inventory item id (uuid).' } },
  required: ['inventoryItemId'],
  additionalProperties: false,
};
const none: ToolDef['inputSchema'] = { type: 'object', properties: {}, additionalProperties: false };
const ids = (v: unknown) => (Array.isArray(v) ? v.map(String).join(',') : undefined);

export const vaultMarketsDepthTools: ToolDef[] = [
  {
    name: 'get_vault_settings',
    operation: 'getVaultMarketSetting',
    description:
      'Your vault defaults: sellFromDefault (vault_first | warehouse_first | cheapest), suggestNewInventory, insuranceRule (market | cost | price: what a send-in declares each unit at) and defaultGradingTier.',
    inputSchema: none,
    handler: () => apiGet('/v1/vault-markets/settings'),
  },
  {
    name: 'update_vault_settings',
    operation: 'updateVaultMarketSetting',
    description: 'Change your vault defaults; send only the fields you change.',
    inputSchema: {
      type: 'object',
      properties: {
        sellFromDefault: {
          type: 'string',
          enum: ['vault_first', 'warehouse_first', 'cheapest'],
          description:
            'Which unit a sale ships first when an item has stock in your own place AND the vault: vault_first (the vault ships while it holds a unit), warehouse_first (you ship; the vault covers only what your stock cannot), cheapest (whichever costs you less to ship). One item can override it with set_inventory_sell_from.',
        },
        suggestNewInventory: { type: 'boolean', description: 'true = suggest "Send to vault" on a new inventory item that has a liquid vault market.' },
        insuranceRule: {
          type: 'string',
          enum: ['market', 'cost', 'price'],
          description: 'The declared value a send-in starts each unit at: market (the vault mark), cost (the item cost you paid), price (its asking price).',
        },
        defaultGradingTier: { type: ['string', 'null'], description: 'The grading service tier slug a new grading submission starts on; null clears it.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/vault-markets/settings', args),
  },
  {
    name: 'get_inventory_vault_location',
    operation: 'getVaultMarketItemLocation',
    description:
      "Where one inventory item's units are: warehouseUnits (your own stock), vaultUnits and each vault location with its units' statuses (in_transit, received, authenticated, graded, listed, shipping_out), the item's Sell from first choice, and whether it can be sent to the vault now (eligibility.reason when not).",
    inputSchema: item,
    handler: (args) =>
      apiGet(`/v1/vault-markets/items/${encodeURIComponent(String((args as { inventoryItemId: string }).inventoryItemId))}/location`),
  },
  {
    name: 'set_inventory_sell_from',
    operation: 'updateVaultMarketItemSellFrom',
    description:
      "Set which unit a sale of this inventory item ships first. Quantities stay the same on every marketplace; only who ships changes: a vault unit ships from the vault, an own-stock unit on your normal label.",
    inputSchema: {
      type: 'object',
      properties: { inventoryItemId: { type: 'string', description: 'Inventory item id (uuid) whose units this applies to.' }, sellFrom: SELL_FROM },
      required: ['inventoryItemId', 'sellFrom'],
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as { inventoryItemId: string; sellFrom: string | null };
      return apiPut(`/v1/vault-markets/items/${encodeURIComponent(a.inventoryItemId)}/sell-from`, { sellFrom: a.sellFrom });
    },
  },
  {
    name: 'check_vault_send_eligibility',
    operation: 'listVaultMarketSupplyEligibility',
    description:
      'Can these inventory items (or every item linked to a listing) be sent to the vault now? Each says why not (no catalogue match, all units already in the vault, archived, no stock).',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemIds: { type: 'array', items: { type: 'string' }, maxItems: 200, description: 'Inventory item ids (uuids) to check; or send listingId instead.' },
        listingId: { type: 'string', description: 'A listing id (uuid): checks every inventory item linked to it.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as { inventoryItemIds?: string[]; listingId?: string };
      return apiGet('/v1/vault-markets/supply/eligibility', { inventoryItemIds: ids(a.inventoryItemIds), listingId: a.listingId });
    },
  },
  {
    name: 'send_in_to_vault',
    operation: 'createVaultMarketSupplySendIn',
    description:
      'Send inventory items to the vault, the Send-in stepper in one call: method "label" (one box on a prepaid label) or "dropoff" at a partner (partnerId from find_vault_dropoff_partners; returns the counter code). Each item may carry declaredValueCents (get_vault_declared_values suggests them); insured insures the box for them.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          description:
            'The inventory items to send, each { inventoryItemId, declaredValueCents? }: declaredValueCents is the declared value in CENTS (US dollars x 100); omit or null to use your insurance rule.',
          items: {
            type: 'object',
            properties: { inventoryItemId: { type: 'string' }, declaredValueCents: { type: ['integer', 'null'], minimum: 0 } },
            required: ['inventoryItemId'],
            additionalProperties: false,
          },
        },
        method: {
          type: 'string',
          enum: ['label', 'dropoff'],
          description: 'How the items reach the vault: label (one box on a prepaid shipping label) or dropoff (handed in at a drop-off partner; needs partnerId).',
        },
        partnerId: { type: ['string', 'null'], description: 'The drop-off partner id (from find_vault_dropoff_partners); required for method dropoff, null for label.' },
        insured: { type: 'boolean', description: 'true = insure the box for the items’ declared values.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['items', 'method'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/vault-markets/supply/send-in', args),
  },
  {
    name: 'get_vault_declared_values',
    operation: 'listVaultMarketSupplyDeclaredValues',
    description: "What each inventory item's declared value starts at, by your insurance rule (market, cost or price).",
    inputSchema: {
      type: 'object',
      properties: { inventoryItemIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 100, description: 'Inventory item ids (uuids) to value.' } },
      required: ['inventoryItemIds'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/vault-markets/supply/declared-values', { inventoryItemIds: ids((args as { inventoryItemIds: string[] }).inventoryItemIds) }),
  },
  {
    name: 'list_vault_shipments',
    operation: 'listVaultMarketSupplyShipments',
    description: 'Your shipments into the vault, newest first: method, label or drop-off code, tracking, declared value and how many units were received.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/vault-markets/supply/shipments', args as Record<string, unknown>),
  },
  {
    name: 'get_vault_shipment',
    operation: 'getVaultMarketSupplyShipment',
    description: 'One shipment into the vault, with each unit, its status and whether it was received.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Shipment id (from list_vault_shipments).' }, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const {
        rest: { id },
        storefrontId,
      } = storeArgs(args as Record<string, unknown>);
      return storeGet(`/v1/vault-markets/supply/shipments/${encodeURIComponent(String(id))}`, { storefrontId });
    },
  },
  {
    name: 'find_vault_dropoff_partners',
    operation: 'listVaultMarketPartnerFinder',
    description: 'Vault drop-off partners (card shops that take walk-ins for the vault) near a postal code: address, hours and services.',
    inputSchema: {
      type: 'object',
      properties: { postalCode: { type: 'string', description: 'The postal (ZIP) code to search near.' }, service: { ...SERVICE, description: `Only partners offering this service. ${SERVICE.description}` } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/partners/finder', args as Record<string, unknown>),
  },
  {
    name: 'update_vault_partner_profile',
    operation: 'updateVaultMarketPartnerMe',
    description: "Your drop-off partnership's finder profile (approved partners): postalCode, hours (day → hours text), services and listed.",
    inputSchema: {
      type: 'object',
      properties: {
        postalCode: { type: ['string', 'null'], description: 'Your shop’s postal (ZIP) code, where the finder places you; null clears it.' },
        hours: {
          type: ['object', 'null'],
          additionalProperties: { type: 'string' },
          description: 'Opening hours: an object of day → hours text, e.g. { "mon": "10:00-18:00" }; null clears them.',
        },
        services: { type: 'array', items: SERVICE, description: 'Every service your shop offers (the whole list).' },
        listed: { type: 'boolean', description: 'true = your shop shows in find_vault_dropoff_partners; false hides it.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPatch('/v1/vault-markets/partners/me', args),
  },
  {
    name: 'get_vault_auto_buy',
    operation: 'getVaultMarketAutoBuy',
    description:
      'Auto-buy with payouts: the share of each Crossly payout set aside as a vault buying budget, the budget so far, your want list with max prices and best asks, the purchase history, and whether it is paused. autoBuy is null when it is not set up.',
    inputSchema: none,
    handler: () => apiGet('/v1/vault-markets/auto-buy'),
  },
  {
    name: 'set_vault_auto_buy',
    operation: 'updateVaultMarketAutoBuy',
    description:
      'Set up or change Auto-buy with payouts: shareBps (100-5000) and the whole want list in order, each { bookKey, maxPriceCents? } (fee included). When the budget covers a want at or below its max price, Crossly buys it into your vault with your saved card. Nothing is taken out of a payout.',
    inputSchema: {
      type: 'object',
      properties: {
        shareBps: { type: 'integer', minimum: 100, maximum: 5000, description: 'The share of each released payout that adds to the Auto-buy budget, in basis points (100 = 1%, 5000 = 50%).' },
        wants: {
          type: 'array',
          minItems: 1,
          maxItems: 20,
          description:
            'The whole want list in buying order, each { bookKey, maxPriceCents? }: bookKey is the vault market book key; maxPriceCents the most to pay in CENTS, fee included (omit or null = any price).',
          items: {
            type: 'object',
            properties: { bookKey: { type: 'string' }, maxPriceCents: { type: ['integer', 'null'], minimum: 1 } },
            required: ['bookKey'],
            additionalProperties: false,
          },
        },
      },
      required: ['shareBps', 'wants'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/vault-markets/auto-buy', args),
  },
  {
    name: 'pause_vault_auto_buy',
    operation: 'createVaultMarketAutoBuyPause',
    description: 'Pause Auto-buy with payouts (the budget and want list stay; no payouts count and nothing is bought).',
    inputSchema: none,
    handler: () => apiPost('/v1/vault-markets/auto-buy/pause', {}),
  },
  {
    name: 'resume_vault_auto_buy',
    operation: 'createVaultMarketAutoBuyResume',
    description: 'Resume Auto-buy with payouts: payouts released from now on count.',
    inputSchema: none,
    handler: () => apiPost('/v1/vault-markets/auto-buy/resume', {}),
  },
  {
    name: 'stop_vault_auto_buy',
    operation: 'deleteVaultMarketAutoBuy',
    description: 'Stop Auto-buy with payouts. The history stays.',
    inputSchema: none,
    handler: () => apiDelete('/v1/vault-markets/auto-buy'),
  },
];
