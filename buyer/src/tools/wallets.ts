import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Wallet tools, buyer side (spec CW5): the perks the NFTs in the person's linked wallets and Crossly wallet unlock.
 * Read only; checkout applies the best perk by itself and nothing here spends. Also the person's store credit per store.
 */
export const walletTools: ToolDef[] = [
  {
    name: 'list_my_wallet_perks',
    description:
      'The discounts the NFTs in the person\'s linked wallets and Crossly wallet unlock at Crossly shops, best first: ' +
      'kind (deal = a shop\'s Collection holders deal, collection_perk = a creator shop perk set at mint), sellerUserId, ' +
      'storefrontId (null for a creator perk: all their shops), chain, contract, collectionName and percentOffBps ' +
      '(1000 = 10%). Checkout applies the best one; perks never stack with each other. Requires buyer:wallet:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/wallet/perks'),
  },
  {
    name: 'list_my_store_credit',
    description:
      'The person’s store credit at every Crossly store where they hold some: storeName, storeSlug, balanceCents (in ' +
      'CENTS), currency and nextExpiryAt (when the soonest part lapses, or null). Store credit is the store’s own money ' +
      '(from a return, a loyalty reward or goodwill) and comes off that store’s items at checkout by itself. Requires ' +
      'buyer:wallet:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/store-credit'),
  },
];
