import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Buyer Vault Shares round 14 reads (part of vaultTools): the drops calendar,
 * theme baskets, a series' price history, holder perks, auto-invest plans and
 * gifts. GET only; acting (watching a drop, subscribing, giving, auto-invest)
 * is drafted only on the user's tap in the apps, as today.
 */
const SERIES = { type: 'string', description: 'The Vault Shares series id (uuid), from list_vault_share_series or get_vault_share_drops.' } as const;
const NONE: ToolDef['inputSchema'] = { type: 'object', properties: {}, additionalProperties: false };

export const vaultSharesPlusTools: ToolDef[] = [
  {
    name: 'get_vault_share_drops',
    description: 'Upcoming and open Vault Shares drops, soonest first: phase, countdown, allocation (first come, pro-rata or a lottery with a per-person cap) and your Crossly One early-access time (it changes when you may ask, never the price). Read only. Requires buyer:catalog:read.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many drops, default 50.' } }, additionalProperties: false },
    handler: (args) => apiGet(`/v1/buyer/vault-markets/shares/drops`, { limit: (args as { limit?: number }).limit }),
  },
  {
    name: 'list_vault_share_baskets',
    description: 'Theme baskets: curated model portfolios of Vault Shares series with target weights. You would own every share directly; a basket is never a fund. Read only. Requires buyer:catalog:read.',
    inputSchema: NONE,
    handler: () => apiGet(`/v1/buyer/vault-markets/shares/baskets`),
  },
  {
    name: 'get_vault_share_basket',
    description: 'One theme basket: its series, weights and prices, and your holdings against the weights. Read only. Requires buyer:catalog:read.',
    inputSchema: { type: 'object', properties: { basket: { type: 'string', description: 'Basket id or slug.' } }, required: ['basket'], additionalProperties: false },
    handler: (args) => {
      const basket = encodeURIComponent(String((args as Record<string, unknown>).basket));
      return apiGet(`/v1/buyer/vault-markets/shares/baskets/${basket}`);
    },
  },
  {
    name: 'get_vault_share_price_history',
    description: 'A Vault Shares series’ full price history (candles), the offering price, the change since the offering and the appraisal history. Display only, never a mark. Requires buyer:catalog:read.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES, interval: { type: 'string', enum: ['1h', '1d', '1w'], description: 'Candle size, default 1d.' } }, required: ['seriesId'], additionalProperties: false },
    handler: (args) => {
      const { seriesId, interval } = args as { seriesId: string; interval?: string };
      return apiGet(`/v1/buyer/vault-markets/shares/series/${encodeURIComponent(seriesId)}/history`, { interval });
    },
  },
  {
    name: 'get_vault_share_perks',
    description: 'Your holder perks on a series: your badge, the links to visit the item in the world vault room and in AR, viewing days and your bookings. Read only. Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES }, required: ['seriesId'], additionalProperties: false },
    handler: (args) => {
      const seriesId = encodeURIComponent(String((args as Record<string, unknown>).seriesId));
      return apiGet(`/v1/buyer/vault-markets/shares/series/${seriesId}/perks`);
    },
  },
  {
    name: 'list_my_vault_share_auto_invest',
    description: 'Your recurring Vault Shares auto-invest plans: amount, cadence, targets, what rolled over and the next run. Read only. Requires buyer:orders:read.',
    inputSchema: NONE,
    handler: () => apiGet(`/v1/buyer/vault-markets/shares/auto-invest`),
  },
  {
    name: 'list_my_vault_share_gifts',
    description: 'Vault Shares gifts you sent or were offered, with where each stands. Read only. Requires buyer:orders:read.',
    inputSchema: NONE,
    handler: () => apiGet(`/v1/buyer/vault-markets/shares/gifts`),
  },
];
