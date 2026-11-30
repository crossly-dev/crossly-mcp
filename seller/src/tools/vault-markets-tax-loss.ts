import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Vault Markets tax-loss suggestions (api routes/v1/write/vault-markets-tax-loss.ts).
 * Read only: lists the units the user holds whose mark is below their cost.
 * Nothing here sells; a sale goes through the ordinary order ticket. Not tax
 * advice, and the answer carries the disclosure to show the user.
 */
export const vaultMarketsTaxLossTools: ToolDef[] = [
  {
    name: 'get_vault_tax_loss_suggestions',
    operation: 'getVaultMarketTaxLossSuggestion',
    description: 'Tax-loss suggestions from the vault markets tax centre: the units the user holds now whose mark (from the Crossly order book) is below what they cost. Each has its lot (acquiredAt, how it came in, basisCents), the term if sold today ("short" or "long", held more than a year = long), longTermOn and daysToLongTerm for a short lot, estLossCents (mark minus cost, negative, before selling fees), markQuality ("A", "B", "C" or "none"), a blocker in plain words when it cannot be sold right now, and sellHref (the ordinary sell ticket). Totals by term, gains realised so far this year, and a disclosure. All money is in cents of US dollars. Never sells anything. Not tax advice: always pass the disclosure on to the user.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/tax/loss-suggestions', {}),
  },
  // Round 13: the tax centre per product (api services/vault-markets/tax-products.ts). Read only.
  {
    name: 'get_vault_options_tax_lots',
    operation: 'getVaultMarketTaxOption',
    description: 'The user’s fractional options tax lots for a calendar year: FIFO disposals (closed or settled) with proceeds, cost, gain and holding term, each flagged as a possible Section 1256 contract, totals with the 60/40 split, and the positions open at year end. Real fills only; practice never appears. All money is in cents of US dollars. Not tax advice: pass the note on to the user.',
    inputSchema: { type: 'object', properties: { year: { type: 'integer', minimum: 2020, maximum: 2100, description: 'Calendar year (default this year).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/tax/options', { year: (args as { year?: number }).year }),
  },
  {
    name: 'get_vault_shares_tax_lots',
    operation: 'getVaultMarketTaxShare',
    description: 'The user’s Vault Shares tax lots for a calendar year: disposals (share-book sales, exit payouts) with holding periods, proceeds, cost and gain, the open lots and the totals. The broker-dealer issues the 1099-B. All money is in cents of US dollars. Not tax advice: pass the note on to the user.',
    inputSchema: { type: 'object', properties: { year: { type: 'integer', minimum: 2020, maximum: 2100, description: 'Calendar year (default this year).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/tax/shares', { year: (args as { year?: number }).year }),
  },
  {
    name: 'get_vault_prediction_tax_results',
    operation: 'getVaultMarketTaxPrediction',
    description: 'The user’s prediction-market results for a calendar year, as the venue (Crossly or the partner exchange) reports them: each settled or voided real-money position with cost, fees, payout, refund, closing-trade gains and net. Practice never appears. All money is in cents of US dollars. Not tax advice: pass the note on to the user.',
    inputSchema: { type: 'object', properties: { year: { type: 'integer', minimum: 2020, maximum: 2100, description: 'Calendar year (default this year).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/tax/predictions', { year: (args as { year?: number }).year }),
  },
];
