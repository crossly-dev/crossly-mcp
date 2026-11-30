import { apiDelete, apiGet, apiPut, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Wallet contexts (spec CW, api routes/v1/write/wallet-contexts.ts): your default wallet per purpose, a store
 * wallet's NFT auto-import, a launch's collection perks and Discounts › Collection holders deals.
 * Nothing here signs a transaction or moves funds.
 */
const PURPOSES = ['creator_royalties', 'collection_deploy', 'drop_receive', 'game_rewards', 'staking', 'buyer_receive'];
const id = { type: 'string', description: 'Id (uuid).' };
const storefrontId = { type: 'string', description: 'Store id; omitted = your default store.' };
const holderDeal = {
  name: { type: 'string', description: 'Name shown to you (not buyers).' },
  percentBps: { type: 'integer', minimum: 100, maximum: 5000, description: 'Percent off in basis points, 100 (1%) to 5000 (50%).' },
  holder: {
    type: 'object',
    description: 'The collection, by address: { chain, contract, collectionName? }.',
    properties: { chain: { type: 'string' }, contract: { type: 'string' }, collectionName: { type: 'string' } },
    required: ['chain', 'contract'],
  },
  limits: { type: 'object', description: '{ perBuyerUses?, totalUses?, budgetCents? }; null = unlimited.' },
  storefrontId,
};

export const walletContextTools: ToolDef[] = [
  {
    name: 'list_wallet_defaults',
    operation: 'listWalletDefaults',
    description:
      'Your default wallet per purpose (royalties, deploys, drops, game rewards, staking, buyer receipts), the per-collection and per-game overrides, and what each resolves to today.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/wallet/defaults', {}),
  },
  {
    name: 'set_wallet_default',
    operation: 'updateWalletDefault',
    description:
      'Set the default wallet for a purpose, or an override for one collection (ref {kind:"collection",chain,contract}) or game (ref {kind:"game",experienceId}). The wallet must be yours, verified and on a network the purpose accepts.',
    inputSchema: {
      type: 'object',
      properties: { purpose: { type: 'string', enum: PURPOSES, description: 'What the wallet is for: creator_royalties (where your creator royalties are paid), collection_deploy (deploys your collections), drop_receive (receives drop mints), game_rewards (receives game reward cards), staking (stakes CBX), buyer_receive (receives what you buy).' }, walletId: id, ref: { type: 'object', description: 'Optional override target.' } },
      required: ['purpose', 'walletId'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/wallet/defaults', args),
  },
  {
    name: 'clear_wallet_default',
    operation: 'deleteWalletDefault',
    description: 'Clear a purpose default, or one override (refKind + refKey).',
    inputSchema: {
      type: 'object',
      properties: { purpose: { type: 'string', enum: PURPOSES, description: 'What the wallet is for: creator_royalties (where your creator royalties are paid), collection_deploy (deploys your collections), drop_receive (receives drop mints), game_rewards (receives game reward cards), staking (stakes CBX), buyer_receive (receives what you buy).' }, refKind: { type: 'string', enum: ['collection', 'game'], description: 'Clear one override instead of the default: collection = a per-collection override, game = a per-game override (needs refKey).' }, refKey: { type: 'string', description: 'The override to clear: "<chain>:<contract>" for a collection (EVM contract lowercased), or the game experienceId for a game.' } },
      required: ['purpose'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete('/v1/wallet/defaults', undefined, args as Record<string, unknown>),
  },
  {
    name: 'set_store_wallet_auto_import',
    operation: 'updateWeb3StoreWallet',
    description: "Turn on or off whether syncing a store wallet adds new NFTs to that store's inventory.",
    inputSchema: { type: 'object', properties: { walletId: id, autoImport: { type: 'boolean', description: "true = syncing this store wallet adds its new NFTs to the store's inventory; false = sync only reads them." }, storefrontId }, required: ['walletId', 'autoImport'], additionalProperties: false },
    handler: (args) => {
      const { walletId, ...rest } = args as { walletId: string; autoImport: boolean; storefrontId?: string };
      // storeSend sends storefrontId as the X-Storefront-Id header (a query param would be ignored by the api).
      return storeSend('PATCH', `/v1/web3/store-wallets/${encodeURIComponent(walletId)}`, rest);
    },
  },
  {
    name: 'get_collection_perks',
    operation: 'listWeb3LaunchPerks',
    description: "The perks holders of a launch's collection get (percent off your shops, early drop access, a World item, a loyalty tier, live early entry, an event ticket).",
    inputSchema: { type: 'object', properties: { launchId: id }, required: ['launchId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/web3/launches/${encodeURIComponent((args as { launchId: string }).launchId)}/perks`, {}),
  },
  {
    name: 'set_collection_perks',
    operation: 'updateWeb3LaunchPerk',
    description: "Replace a launch's collection perks: perks [{ config: { type, ... }, active }], one per type; a type left out is removed.",
    inputSchema: { type: 'object', properties: { launchId: id, perks: { type: 'array', items: { type: 'object' }, description: 'The full perk list, one per type: { config: { type, ...fields }, active }; type is creator_shop_percent_off, early_access_drops, world_item, loyalty_tier, live_early_entry or event_ticket. A type left out is removed.' } }, required: ['launchId', 'perks'], additionalProperties: false },
    handler: (args) => {
      const { launchId, perks } = args as { launchId: string; perks: unknown[] };
      return apiPut(`/v1/web3/launches/${encodeURIComponent(launchId)}/perks`, { perks });
    },
  },
  {
    name: 'clear_collection_perks',
    operation: 'deleteWeb3LaunchPerk',
    description: "Remove every collection perk of a launch: its holders stop getting them (percent off, early access, World item, loyalty tier, live early entry, event ticket). Returns { ok }.",
    inputSchema: { type: 'object', properties: { launchId: id }, required: ['launchId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/web3/launches/${encodeURIComponent((args as { launchId: string }).launchId)}/perks`),
  },
  {
    name: 'list_holder_deals',
    operation: 'listDiscountHolders',
    description: "The store's Collection holders deals (Discounts): a percent off for buyers holding any token of a collection.",
    inputSchema: { type: 'object', properties: { storefrontId }, additionalProperties: false },
    handler: (args) => storeGet('/v1/discounts/holders', args as Record<string, unknown>),
  },
  {
    name: 'get_holder_deal',
    operation: 'getDiscountHolder',
    description: 'One Collection holders deal with its usage.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/discounts/holders/${encodeURIComponent((args as { id: string }).id)}`, {}),
  },
  {
    name: 'create_holder_deal',
    operation: 'createDiscountHolder',
    description: 'Create a Collection holders deal in a store.',
    inputSchema: { type: 'object', properties: holderDeal, required: ['name', 'percentBps', 'holder'], additionalProperties: true },
    handler: (args) => storeSend('POST', '/v1/discounts/holders', args as Record<string, unknown>),
  },
  {
    name: 'update_holder_deal',
    operation: 'updateDiscountHolder',
    description: 'Replace a Collection holders deal.',
    inputSchema: { type: 'object', properties: { id, ...holderDeal }, required: ['id', 'name', 'percentBps', 'holder'], additionalProperties: true },
    handler: (args) => {
      const { id: dealId, ...body } = args as { id: string } & Record<string, unknown>;
      return storeSend('PUT', `/v1/discounts/holders/${encodeURIComponent(dealId)}`, body);
    },
  },
  {
    name: 'delete_holder_deal',
    operation: 'deleteDiscountHolder',
    description: 'Delete a Collection holders deal.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/discounts/holders/${encodeURIComponent((args as { id: string }).id)}`),
  },
];
