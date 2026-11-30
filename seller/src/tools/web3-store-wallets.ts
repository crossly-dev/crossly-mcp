import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * A store's SELLING wallets (api routes/v1/write/web3-store-wallets.ts): the
 * verified wallets one storefront lists NFTs from and is paid into. Each
 * store has its own; the same wallet may sell for several stores. The
 * person's own wallets (Crossly wallet, NFT market) are separate tools.
 */
const WALLET = { type: 'string', description: 'A verified linked wallet id (uuid), from list_wallets.' } as const;

export const web3StoreWalletTools: ToolDef[] = [
  {
    name: 'list_store_wallets',
    operation: 'listWeb3StoreWallets',
    description:
      "The store's selling wallets: the verified wallets its NFT listings (Crossly book, OpenSea, Tensor, Magic Eden, Rarible) are made from and its sale proceeds land in. Listing from any other wallet is refused (wallet_not_linked_to_store).",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/web3/store-wallets', args),
  },
  {
    name: 'store_wallet_balances',
    operation: 'listWeb3StoreWalletBalances',
    description:
      "The native-coin balance (SOL, ETH, POL, …) of each of the store's selling wallets, read on chain: amounts in base units with their decimals; null = that chain could not be read just now.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/web3/store-wallets/balances', args),
  },
  {
    name: 'store_crossly_nfts',
    operation: 'getWeb3StoreWalletNft',
    description:
      "The store's Crossly NFTs: its plots (deeds and leases), the streets its owner founded, and vault receipt tokens held by one of its wallets (or ready to export to it), plus which store wallet a plot purchase (property) and a receipt export (receiptsTo) use. null = none set: buying a plot is refused with wallet_required until the store links a Solana wallet.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/web3/store-wallets/nfts', args),
  },
  {
    name: 'link_store_wallet',
    operation: 'createWeb3StoreWallet',
    description:
      'Let the store sell from one of your verified wallets (link and verify it first with the wallet tools). Idempotent. Proceeds of its NFT sales go to that wallet, so confirm the wallet with the seller before linking.',
    inputSchema: {
      type: 'object',
      properties: { walletId: WALLET, ...STOREFRONT_ID_PROP },
      required: ['walletId'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/web3/store-wallets', args),
  },
  {
    name: 'start_store_wallet',
    operation: 'createWeb3StoreWalletChallenge',
    description:
      'Start adding a NEW selling wallet to the store: returns walletId and the message the SELLER must sign in their own wallet app (never sign it yourself). An empty message means the address is already verified: call verify_store_wallet without a signature.',
    inputSchema: {
      type: 'object',
      properties: {
        family: {
          type: 'string',
          enum: ['evm', 'solana'],
          description: 'evm: an Ethereum-compatible wallet (0x address). solana: a Solana wallet (base58 address).',
        },
        address: { type: 'string', description: 'The wallet address (EVM 0x..., or Solana base58).' },
        chainId: { type: 'integer', minimum: 1, description: 'EVM chain id for the sign-in message (default 1).' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['family', 'address'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/web3/store-wallets/challenge', args),
  },
  {
    name: 'verify_store_wallet',
    operation: 'createWeb3StoreWalletVerify',
    description:
      "Finish adding a selling wallet: the seller's signature over the start_store_wallet message. Verifies the wallet and links it to the store; proceeds of its NFT sales go to it.",
    inputSchema: {
      type: 'object',
      properties: {
        walletId: WALLET,
        signature: { type: 'string', description: 'The signature the seller produced.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['walletId'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/web3/store-wallets/verify', args),
  },
  {
    name: 'set_default_store_wallet',
    operation: 'updateWeb3StoreWalletDefault',
    description:
      "Make a linked wallet the store's DEFAULT selling wallet on its network (EVM or Solana): new NFT listings and on-chain proceeds use it first. Each wallet in list_store_wallets carries isDefault. Confirm with the seller first: it changes where proceeds land by default.",
    inputSchema: {
      type: 'object',
      properties: { walletId: WALLET, ...STOREFRONT_ID_PROP },
      required: ['walletId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { walletId, ...rest } = args;
      return storeSend('PUT', `/v1/web3/store-wallets/${encodeURIComponent(String(walletId))}/default`, rest);
    },
  },
  // Spec CN3: an NFT marketplace is Live for a store only with a store wallet switched on for it.
  {
    name: 'store_nft_marketplaces',
    operation: 'listWeb3StoreWalletMarketplaces',
    description:
      "Each NFT marketplace's status for the store (OpenSea, Rarible, Magic Eden, Tensor): live only with a usable API key AND a verified store wallet of its network switched on for it. reason: live | needs_key (the seller must connect their own key) | no_store_wallet | wallet_not_enabled. keyMode crossly = Crossly's key, nothing to set up.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/web3/store-wallets/marketplaces', args),
  },
  {
    name: 'set_store_wallet_marketplace',
    operation: 'updateWeb3StoreWalletMarketplace',
    description:
      'Switch one NFT marketplace on or off for a store wallet ("use this wallet on OpenSea"). opensea and rarible take an EVM wallet; magic_eden and tensor a Solana one. Off: the store stops listing from that wallet there. Confirm with the seller first.',
    inputSchema: {
      type: 'object',
      properties: {
        walletId: WALLET,
        marketplace: {
          type: 'string',
          enum: ['opensea', 'rarible', 'magic_eden', 'tensor'],
          description: 'The NFT marketplace: opensea or rarible (EVM wallet), magic_eden or tensor (Solana wallet).',
        },
        enabled: { type: 'boolean', description: 'true = list from this wallet on that marketplace; false = stop.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['walletId', 'marketplace', 'enabled'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { walletId, marketplace, ...rest } = args;
      return storeSend(
        'PUT',
        `/v1/web3/store-wallets/${encodeURIComponent(String(walletId))}/marketplaces/${encodeURIComponent(String(marketplace))}`,
        rest,
      );
    },
  },
  {
    name: 'unlink_store_wallet',
    operation: 'deleteWeb3StoreWallet',
    description:
      'Stop the store selling from a wallet. The wallet stays linked to your account and to any other store.',
    inputSchema: {
      type: 'object',
      properties: { walletId: WALLET, ...STOREFRONT_ID_PROP },
      required: ['walletId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { walletId, ...rest } = args;
      return storeSend('DELETE', `/v1/web3/store-wallets/${encodeURIComponent(String(walletId))}`, rest);
    },
  },
  // NFT import from a store wallet (spec CW): only through a wallet linked to the store.
  {
    name: 'sync_store_wallet',
    operation: 'createWeb3StoreWalletSync',
    description:
      "Sync a store wallet: refresh its NFTs in the store's inventory; new NFTs are added only when the store's link auto-imports (set_store_wallet_auto_import).",
    inputSchema: { type: 'object', properties: { walletId: WALLET, ...STOREFRONT_ID_PROP }, required: ['walletId'], additionalProperties: false },
    handler: (args) => {
      const { walletId, ...rest } = args as { walletId: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/web3/store-wallets/${encodeURIComponent(walletId)}/sync`, rest);
    },
  },
  {
    name: 'store_wallet_holdings',
    operation: 'getWeb3StoreWalletHolding',
    description: 'What a store wallet holds (chain + contract + token id), each marked in-inventory or not: the preview before import_store_wallet_nfts.',
    inputSchema: { type: 'object', properties: { walletId: WALLET, ...STOREFRONT_ID_PROP }, required: ['walletId'], additionalProperties: false },
    handler: (args) => {
      const { walletId, ...rest } = args as { walletId: string } & Record<string, unknown>;
      return storeGet(`/v1/web3/store-wallets/${encodeURIComponent(walletId)}/holdings`, rest);
    },
  },
  {
    name: 'import_store_wallet_nfts',
    operation: 'createWeb3StoreWalletImport',
    description: 'Add picked NFTs from a store wallet to inventory, by identifier: tokens [{ chain, contract, tokenId }]. Nothing is listed.',
    inputSchema: {
      type: 'object',
      properties: {
        walletId: WALLET,
        tokens: {
          type: 'array',
          description: 'The NFTs to add, each by chain (e.g. ethereum, base, solana), contract address (the mint on Solana) and tokenId, as store_wallet_holdings lists them.',
          items: {
            type: 'object',
            properties: { chain: { type: 'string' }, contract: { type: 'string' }, tokenId: { type: 'string' } },
            required: ['chain', 'contract', 'tokenId'],
          },
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['walletId', 'tokens'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { walletId, ...rest } = args as { walletId: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/web3/store-wallets/${encodeURIComponent(walletId)}/import`, rest);
    },
  },
];
