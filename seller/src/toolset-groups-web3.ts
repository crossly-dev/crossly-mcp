/**
 * The `web3` toolset: the domain arrays it serves (CBX and its rewards and wallet payments, COSM, the DAO, loyalty
 * airdrops, the NFT market, and the Web3 hub, book, cross-listing, launchpad and store wallets), split out of
 * toolset-groups.ts at the 650-line cap. TOOLSET_GROUPS files it under `web3` unchanged, in the same order. A new
 * Web3 domain is imported here and listed below.
 */
import { cbxTools } from './tools/cbx.js';
import { cbxOpsTools } from './tools/cbx-ops.js';
import { cbxRewardTools } from './tools/cbx-rewards.js';
import { cbxWalletPaymentTools } from './tools/cbx-wallet-payments.js';
import { cosmTools } from './tools/cosm.js';
import { daoTools } from './tools/dao.js';
import { loyaltyAirdropTools } from './tools/loyalty-airdrops.js';
import { nftMarketTools } from './tools/nft-market.js';
import { web3Tools } from './tools/web3.js';
import { web3BookTools } from './tools/web3-book.js';
import { web3CrossListTools } from './tools/web3-crosslist.js';
import { web3HubTools } from './tools/web3-hub.js';
import { web3LaunchToolsTools } from './tools/web3-launch-tools.js';
import { web3LaunchpadTools } from './tools/web3-launchpad.js';
import { web3StoreWalletTools } from './tools/web3-store-wallets.js';
import { web3WorldLiveTools } from './tools/web3-world-live.js';
import type { ToolDef } from './tools/types.js';

export const WEB3_TOOLSET: ToolDef[][] = [
  cbxTools,
  cbxOpsTools,
  cbxRewardTools,
  cbxWalletPaymentTools,
  cosmTools,
  daoTools,
  loyaltyAirdropTools,
  nftMarketTools,
  web3Tools,
  web3BookTools,
  web3CrossListTools,
  web3HubTools,
  web3LaunchToolsTools,
  web3LaunchpadTools,
  web3StoreWalletTools,
  web3WorldLiveTools,
];
