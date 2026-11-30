import { apiGet, apiPatch, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The Hub's Web3 area (api routes/v1/write/web3-hub.ts): every CBX you have
 * with the three balances kept apart, staking (a lock on earned CBX for a fee
 * discount and earn boost, never a yield), the per-wallet NFT auto-import
 * toggle and import picker, and launch stats / draft edits.
 */
const WALLET = { type: 'string', description: 'Linked wallet id (uuid), from list_wallets.' } as const;
const LAUNCH = { type: 'string', description: 'Launch id (uuid), from list_web3_launches.' } as const;

export const web3HubTools: ToolDef[] = [
  {
    name: 'get_cbx_hub_balances',
    operation: 'getWeb3Balance',
    description:
      'Every CBX you have in one read. credit.earned (cashback, withdrawable once matured; withdrawable = earned minus staked) and credit.granted (ad credit/promos, in-platform spend only) are platform-held; connected.headroom is the allowance left on your connected-wallet delegation (a ceiling, NOT a balance); wallets[] is each linked wallet with its own on-chain CBX. Amounts are base-unit strings; divide by 10^decimals.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/web3/balances', {}),
  },
  {
    name: 'get_cbx_staking',
    operation: 'getWeb3Staking',
    description: 'Your CBX stake: amount locked, tier, fee discount and earn boost (basis points), unlock time while cooling, the tier ladder with cooldown days, and past positions. Staking pays no yield.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/web3/staking', {}),
  },
  {
    name: 'stake_my_cbx',
    operation: 'createWeb3StakingStake',
    description: 'Lock earned CBX into the best staking tier the amount reaches (lower withdrawal fee, higher earn rate on future purchases). Nothing moves; the lock holds until you unstake and the cooldown ends. Refused if a stake already exists.',
    inputSchema: {
      type: 'object',
      properties: { baseUnits: { type: 'string', description: 'Amount of CBX to lock, in BASE UNITS as a digit string (1 CBX = 10^decimals base units; see get_cbx_staking.decimals).' } },
      required: ['baseUnits'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/web3/staking/stake', args),
  },
  {
    name: 'unstake_my_cbx',
    operation: 'createWeb3StakingUnstake',
    description: 'Start unstaking your CBX: the earn boost stops at once, the fee discount holds through the cooldown, and the tokens unlock at the returned unlocksAt.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/web3/staking/unstake', {}),
  },
  {
    name: 'update_web3_wallet',
    operation: 'updateWeb3Wallet',
    description: 'Change a linked wallet: autoImport on means a sync adds every new NFT to inventory; off means a sync only refreshes NFTs already in inventory and you add others with import_web3_wallet_nfts.',
    inputSchema: {
      type: 'object',
      properties: {
        id: WALLET,
        autoImport: { type: 'boolean', description: 'true: syncs add new NFTs to inventory; false: they do not.' },
        label: { type: 'string', description: 'A name for the wallet (up to 60 characters); an empty string clears it.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...body }) => apiPatch(`/v1/web3/wallets/${encodeURIComponent(String(id))}`, body),
  },
  {
    name: 'list_web3_wallet_holdings',
    operation: 'getWeb3WalletHolding',
    description: 'What a linked wallet holds on chain right now, each NFT with inInventory true/false. Read-only; use it to pick NFTs for import_web3_wallet_nfts.',
    inputSchema: { type: 'object', properties: { id: WALLET }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiGet(`/v1/web3/wallets/${encodeURIComponent(String(id))}/holdings`, {}),
  },
  {
    name: 'import_web3_wallet_nfts',
    operation: 'createWeb3WalletImport',
    description: 'Add picked NFTs from a linked wallet to inventory (up to 200). The wallet is re-read; a token it does not hold is counted in notInWallet and never added. Listing them is a separate step through the listing form.',
    inputSchema: {
      type: 'object',
      properties: {
        id: WALLET,
        tokens: {
          type: 'array',
          description: 'The NFTs to add, as returned by list_web3_wallet_holdings: objects with chain (ethereum, base, polygon, arbitrum, optimism or solana), contract (EVM contract or Solana collection/mint) and tokenId.',
          items: { type: 'object', required: ['chain', 'contract', 'tokenId'] },
        },
      },
      required: ['id', 'tokens'],
      additionalProperties: false,
    },
    handler: ({ id, tokens }) => apiPost(`/v1/web3/wallets/${encodeURIComponent(String(id))}/import`, { tokens }),
  },
  {
    name: 'get_web3_launch_stats',
    operation: 'getWeb3LaunchStat',
    description: "A launch's phase timeline (drafted, deployed, holder/allowlist mint, public mint, closed), minted vs supply, proceeds in wei of the chain's native currency (gross, Crossly's 5% cut, yours; airdrops excluded), allowlist and art counts, and recent mints.",
    inputSchema: { type: 'object', properties: { id: LAUNCH }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiGet(`/v1/web3/launches/${encodeURIComponent(String(id))}/stats`, {}),
  },
  {
    name: 'update_web3_launch_draft',
    operation: 'updateWeb3Launch',
    description: 'Edit a launch draft (or a failed deploy) before it deploys; refused once live. Any creation field except chain and owner. Times are ISO-8601; the schedule is re-checked.',
    inputSchema: {
      type: 'object',
      properties: {
        id: LAUNCH,
        name: { type: 'string', description: 'Collection name (up to 80 characters).' },
        symbol: { type: 'string', description: '1-10 letters or digits.' },
        description: { type: 'string', description: 'What the collection is (up to 2000 characters).' },
        imageUrl: { type: 'string', description: 'Artwork URL.' },
        maxSupply: { type: 'integer', minimum: 1, maximum: 100000, description: 'How many tokens can ever be minted.' },
        priceWei: { type: 'string', description: "Mint price per token in wei (lamports on Solana) of the chain's native currency, as a digit string." },
        holderStart: { type: 'string', description: 'ISO-8601 start of the early (holder / allowlist) phase.' },
        publicStart: { type: 'string', description: 'ISO-8601 time anyone can mint.' },
        endTime: { type: 'string', description: 'ISO-8601 time minting ends.' },
        holderGate: { type: 'string', description: 'Collection whose holders may mint in the early phase.' },
        maxPerWallet: { type: 'integer', minimum: 0, description: 'Most tokens one wallet may mint; 0 = no limit.' },
        royaltyBps: { type: 'integer', minimum: 0, maximum: 1000, description: 'Creator royalty on resales in basis points (500 = 5%).' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, ...body }) => apiPatch(`/v1/web3/launches/${encodeURIComponent(String(id))}`, body),
  },
];
