import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Wallet tools, buyer side (spec CW5): the perks the NFTs in the person's linked wallets and Crossly wallet unlock.
 * Read only; checkout applies the best perk by itself and nothing here spends.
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
];
