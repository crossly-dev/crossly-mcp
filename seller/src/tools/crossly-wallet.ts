import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The Crossly wallet (a self-custody Solana wallet every account gets) and
 * the TCG card NFTs minted into it. Nothing here can sign for the wallet.
 */
export const crosslyWalletTools: ToolDef[] = [
  {
    name: 'get_crossly_wallet',
    operation: 'getWalletCrossly',
    description: 'Your Crossly wallet: status, Solana address, whether it is configured, and your TCG card NFT counts by status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/wallet/crossly', {}),
  },
  {
    name: 'provision_crossly_wallet',
    operation: 'createWalletCrossly',
    description: 'Create your Crossly wallet now (it is otherwise created for you in the background). Idempotent.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/wallet/crossly', {}),
  },
  {
    name: 'list_tcg_card_nfts',
    operation: 'listTcgNfts',
    description: 'Your Crossly TCG card NFTs for a game: each copy, its mint status, asset id, and whether it is soulbound (starter).',
    inputSchema: { type: 'object', properties: { game: { type: 'string', enum: ['grail-hunters', 'vault-heist', 'living-relics'], description: 'The game: grail-hunters, vault-heist or living-relics.' } }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(game)}/nfts`, {}); },
  },
  {
    name: 'reconcile_tcg_card_nfts',
    operation: 'createTcgNftReconcile',
    description: 'Re-read your wallets on chain so your Crossly TCG card counts follow what you hold.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/tcg/nfts/reconcile', {}),
  },
];
