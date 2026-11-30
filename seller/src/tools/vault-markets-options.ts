import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';
import { deprecatedAliases } from '../deprecations.js';

/**
 * Fractional options on Crossly prices (api routes/v1/write/
 * vault-markets-options.ts). Cash-settled European calls and puts with a 1x
 * multiplier: one contract is one unit of the underlying (an item at its
 * mark, or one index point = $1). Underlyings are Crossly indexes and tier A
 * item keys with 90 days of reliable marks. Quantities come back as integer
 * milli-contracts (125 = 0.125); you send `quantity` in contracts with up to
 * three decimals. Prices are integer cents per contract; an order needs at
 * least $1 of premium. A ticket can be quoted in implied volatility; the book
 * trades on price. The live venue is self (Crossly is the venue and clearing
 * house) or partner (routed to the index DCM); practice is always on. Implied
 * vols are display only, never a mark.
 */
const q = (args: Record<string, unknown>) => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null));
const enc = encodeURIComponent;

const UNDERLYING = { type: 'string', description: 'An index slug (e.g. pokemon-tcg) or an item book key variantId:condition:gradeKey (grade "-" when ungraded).' } as const;
const CONTRACT_ID = { type: 'string', description: 'The option contract id (uuid), from get_vault_option_chain.' } as const;
const SUBACCOUNT = { type: 'string', description: 'Act for a firm sub-account you may trade (uuid); omit for your own account.' } as const;

const TICKET = {
  contractId: CONTRACT_ID,
  side: { type: 'string', enum: ['buy', 'sell'], description: 'buy (go long / buy back) or sell (write / sell out).' },
  quantity: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Contracts, up to three decimals (0.125 = one eighth of a contract).' },
  quoteMode: { type: 'string', enum: ['price', 'iv'], description: 'price: you give priceCents; iv: you give an implied vol and it is priced by Black-Scholes (default price).' },
  priceCents: { type: 'integer', minimum: 1, description: 'Price per contract in cents (quoteMode price).' },
  iv: { type: 'number', exclusiveMinimum: 0, maximum: 20, description: 'Annualised implied volatility as a decimal, 0.62 = 62% (quoteMode iv).' },
  subaccountId: SUBACCOUNT,
} as const;

const ORDER = {
  ...TICKET,
  tif: { type: 'string', enum: ['gtc', 'gtd', 'ioc'], description: 'gtc (default), gtd (until expiresAt) or ioc (fill now or cancel).' },
  postOnly: { type: 'boolean', description: 'Refuse the order if it would trade on arrival (only rest on the book).' },
  expiresAt: { type: 'string', description: 'ISO time a gtd order lapses.' },
  clientOrderId: { type: 'string', description: 'Your own id (up to 64 characters): the same id never places twice.' },
  termsVersion: { type: 'string', description: 'Partner venue: the routing terms version you accept (from get_vault_options_overview venue.termsVersion).' },
} as const;

const ORDER_ID: ToolDef['inputSchema'] = { type: 'object', properties: { orderId: { type: 'string', description: 'The options order id (uuid).' } }, required: ['orderId'], additionalProperties: false };

export const vaultMarketsOptionsTools: ToolDef[] = [
  {
    name: 'get_vault_options_overview',
    operation: 'getVaultMarketOption',
    description: 'Fractional options: the venue mode (self = Crossly is the venue and clearing house, partner = routed to the index DCM, paper = practice only) with the env each mode still needs, the active series and the rule book in force.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options'),
  },
  {
    name: 'list_hub_vault_option_series',
    operation: 'listVaultMarketOptionSeries',
    description: 'Every options series: its underlying (an index, or a tier A item key with 90 days of reliable marks), status and eligibility snapshot.',
    inputSchema: { type: 'object', properties: { status: { type: 'string', enum: ['active', 'all'], description: 'active (default) or all.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/options/series', q(args)),
  },
  {
    name: 'get_hub_vault_option_chain',
    operation: 'getVaultMarketOptionChain',
    description: 'The option chain for an underlying: expiries, and for one expiry each strike call and put with bid / ask, last, open interest, theoretical price, implied vol (display only) and Greeks. Prices are cents per contract.',
    inputSchema: { type: 'object', properties: { underlying: UNDERLYING, expiry: { type: 'string', description: 'Expiry day YYYY-MM-DD; default the nearest.' } }, required: ['underlying'], additionalProperties: false },
    handler: (args) => { const { underlying, ...rest } = args as { underlying: string }; return apiGet(`/v1/vault-markets/options/chain/${enc(underlying)}`, q(rest)); },
  },
  {
    name: 'get_hub_vault_option_implied_vol',
    operation: 'getVaultMarketOptionIv',
    description: 'The at-the-money implied vol of the nearest expiry on an underlying, for display: derived from the options book, quality C, never a mark.',
    inputSchema: { type: 'object', properties: { underlying: UNDERLYING }, required: ['underlying'], additionalProperties: false },
    handler: (args) => { const { underlying } = args as { underlying: string }; return apiGet(`/v1/vault-markets/options/iv/${enc(underlying)}`); },
  },
  {
    name: 'get_vault_option_contract',
    operation: 'getVaultMarketOptionContract',
    description: 'One option contract: its terms, the Crossly-venue book and tape, published daily settlement prices, and its settlement once settled.',
    inputSchema: { type: 'object', properties: { contractId: CONTRACT_ID }, required: ['contractId'], additionalProperties: false },
    handler: (args) => { const { contractId } = args as { contractId: string }; return apiGet(`/v1/vault-markets/options/contracts/${enc(contractId)}`); },
  },
  {
    name: 'get_vault_option_book',
    operation: 'getVaultMarketOptionContractBook',
    description: 'A contract order book on the Crossly venue (bids and asks by price, milli-contract sizes) and its last 50 prints.',
    inputSchema: { type: 'object', properties: { contractId: CONTRACT_ID, levels: { type: 'integer', minimum: 1, maximum: 50, description: 'Price levels each side, 1-50; default 20.' } }, required: ['contractId'], additionalProperties: false },
    handler: (args) => { const { contractId, ...rest } = args as { contractId: string }; return apiGet(`/v1/vault-markets/options/contracts/${enc(contractId)}/book`, q(rest)); },
  },
  {
    name: 'list_vault_option_daily_prices',
    operation: 'listVaultMarketOptionContractDaily',
    description: 'A contract published daily settlement prices, newest first, with how each was set, its implied vol, open interest, volume and chain hash.',
    inputSchema: { type: 'object', properties: { contractId: CONTRACT_ID, days: { type: 'integer', minimum: 1, maximum: 365, description: 'How many days back, 1-365; default 30.' } }, required: ['contractId'], additionalProperties: false },
    handler: (args) => { const { contractId, ...rest } = args as { contractId: string }; return apiGet(`/v1/vault-markets/options/contracts/${enc(contractId)}/daily`, q(rest)); },
  },
  {
    name: 'get_vault_option_settlement',
    operation: 'getVaultMarketOptionContractSettlement',
    description: 'A contract settlement: the value (cents per unit of the underlying), its source (index 7-day TWAP, item expiry-day A/B mark, or last reliable value, flagged) and its chained hash. Null until it settles.',
    inputSchema: { type: 'object', properties: { contractId: CONTRACT_ID }, required: ['contractId'], additionalProperties: false },
    handler: (args) => { const { contractId } = args as { contractId: string }; return apiGet(`/v1/vault-markets/options/contracts/${enc(contractId)}/settlement`); },
  },
  {
    name: 'quote_vault_option',
    operation: 'createVaultMarketOptionQuote',
    description: 'Price an options ticket without placing it: give a price or an implied vol and get the other back, the premium and fee, the Greeks for the size, the payoff at expiry and the margin it would need on your account. A bad entry is reported, not refused.',
    inputSchema: { type: 'object', properties: { ...TICKET }, required: ['contractId', 'side', 'quantity'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/options/quote', args),
  },
  {
    name: 'place_vault_option_order',
    operation: 'createVaultMarketOptionOrder',
    description: 'Place an options order (price or implied vol, gtc / gtd / ioc, post-only). On the Crossly venue it matches price-time with self-trade prevention after a scenario-margin check; on the partner venue it routes to the partner. Idempotent on clientOrderId.',
    inputSchema: { type: 'object', properties: { ...ORDER }, required: ['contractId', 'side', 'quantity'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/options/orders', args),
  },
  {
    name: 'list_vault_option_orders',
    operation: 'listVaultMarketOptionOrders',
    description: 'Your options orders, newest first.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['working', 'done', 'all'], description: 'working (default), done or all.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many, 1-200; default 50.' },
        subaccountId: SUBACCOUNT,
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/options/orders', q(args)),
  },
  {
    name: 'cancel_vault_option_order',
    operation: 'createVaultMarketOptionOrderCancel',
    description: 'Cancel a working options order (a partner order is cancelled at the partner first). Liquidation orders cannot be cancelled.',
    inputSchema: ORDER_ID,
    handler: (args) => { const { orderId } = args as { orderId: string }; return apiPost(`/v1/vault-markets/options/orders/${enc(orderId)}/cancel`, {}); },
  },
  {
    name: 'list_vault_option_positions',
    operation: 'getVaultMarketOptionPosition',
    description: 'Your options positions: signed milli-contracts, average price, mark, unrealised and realised P&L in cents, Greeks for your size, protective-put flag and auto-deleveraging queue lights.',
    inputSchema: { type: 'object', properties: { status: { type: 'string', enum: ['open', 'all'], description: 'open (default) or all.' }, subaccountId: SUBACCOUNT }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/options/positions', q(args)),
  },
  {
    name: 'get_vault_option_payoff',
    operation: 'getVaultMarketOptionPayoff',
    description: 'Your whole options position on one underlying at expiry: the P&L curve, breakevens and the maximum gain and loss (null when unbounded).',
    inputSchema: { type: 'object', properties: { underlying: UNDERLYING, subaccountId: SUBACCOUNT }, required: ['underlying'], additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/options/payoff', q(args)),
  },
  {
    name: 'get_vault_option_margin',
    operation: 'getVaultMarketOptionMargin',
    description: 'Your options margin: the scenario requirement (worst loss over a +/-40% price x +/-50% vol grid, with offsets from vault units and positions you hold), initial margin, equity and state per underlying. Authoritative on the Crossly venue; an estimate on the partner venue.',
    inputSchema: { type: 'object', properties: { subaccountId: SUBACCOUNT }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/options/margin', q(args)),
  },
  {
    name: 'get_vault_option_hedges',
    operation: 'getVaultMarketOptionHedge',
    description: 'Your hedges: long puts protecting vault units you hold, and vault units locked as collateral for calls you wrote.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/hedges'),
  },
  {
    name: 'write_vault_covered_call',
    operation: 'createVaultMarketOptionCoveredCall',
    description: 'Write a covered call: lock one of your stored vault units as collateral and sell up to one call on its own item. The unit cannot be sold, moved, lent or withdrawn until the call is bought back or expires; if assigned you pay cash, or the unit sells at the vault auction to cover.',
    inputSchema: {
      type: 'object',
      properties: {
        vaultItemId: { type: 'string', description: 'The stored vault unit to lock (uuid).' },
        contractId: { type: 'string', description: 'A call on the unit own item (uuid).' },
        quantity: { type: 'number', exclusiveMinimum: 0, maximum: 1, description: 'Contracts, at most 1 per unit; default 1.' },
        quoteMode: TICKET.quoteMode,
        priceCents: TICKET.priceCents,
        iv: TICKET.iv,
        tif: ORDER.tif,
        expiresAt: ORDER.expiresAt,
        termsVersion: ORDER.termsVersion,
      },
      required: ['vaultItemId', 'contractId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/options/covered-calls', args),
  },
  {
    name: 'release_vault_covered_unit',
    operation: 'createVaultMarketOptionCoveredCallRelease',
    description: 'Free a covered call vault unit once the call it covers is closed (or covered by other units).',
    inputSchema: { type: 'object', properties: { collateralId: { type: 'string', description: 'The covered-call collateral id (uuid), from get_vault_option_hedges.' } }, required: ['collateralId'], additionalProperties: false },
    handler: (args) => { const { collateralId } = args as { collateralId: string }; return apiPost(`/v1/vault-markets/options/covered-calls/${enc(collateralId)}/release`, {}); },
  },
  {
    name: 'get_vault_options_practice',
    operation: 'getVaultMarketOptionPractice',
    description: 'Your options practice account (play money only, $10,000 to start): cash, positions at the practice maker price, equity and P&L.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/practice'),
  },
  {
    name: 'place_vault_options_practice_order',
    operation: 'createVaultMarketOptionPracticeOrder',
    description: 'Place a practice options order: the same ticket as a real one, filled against the practice maker at the reference vol. Play money only.',
    inputSchema: { type: 'object', properties: { ...ORDER }, required: ['contractId', 'side', 'quantity'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/options/practice/orders', args),
  },
  {
    name: 'list_vault_options_practice_orders',
    operation: 'listVaultMarketOptionPracticeOrders',
    description: 'Your practice options orders.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['working', 'done', 'all'], description: 'working (default), done or all.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many, 1-200; default 50.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/options/practice/orders', q(args)),
  },
  {
    name: 'cancel_vault_options_practice_order',
    operation: 'createVaultMarketOptionPracticeOrderCancel',
    description: 'Cancel a working practice options order.',
    inputSchema: ORDER_ID,
    handler: (args) => { const { orderId } = args as { orderId: string }; return apiPost(`/v1/vault-markets/options/practice/orders/${enc(orderId)}/cancel`, {}); },
  },
  {
    name: 'list_vault_options_practice_fills',
    operation: 'listVaultMarketOptionPracticeFills',
    description: 'Your practice options fills, newest first.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many, 1-200; default 50.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/options/practice/fills', q(args)),
  },
  {
    name: 'reset_vault_options_practice',
    operation: 'createVaultMarketOptionPracticeReset',
    description: 'Start the options practice account again with $10,000: positions and working orders are cleared.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/vault-markets/options/practice/reset', {}),
  },
];

// Renamed so no tool name here is also a @crossly/buyer-mcp tool on another endpoint; the old names stay one
// release (src/deprecations.ts).
vaultMarketsOptionsTools.push(
  ...deprecatedAliases(vaultMarketsOptionsTools, [
    { name: 'list_vault_option_series', replacedBy: 'list_hub_vault_option_series' },
    { name: 'get_vault_option_chain', replacedBy: 'get_hub_vault_option_chain' },
    { name: 'get_vault_option_implied_vol', replacedBy: 'get_hub_vault_option_implied_vol' },
  ]),
);
