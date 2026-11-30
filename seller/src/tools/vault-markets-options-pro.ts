import { apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';
import { deprecatedAliases } from '../deprecations.js';

/**
 * Fractional options, round 14 (api routes/v1/write/vault-markets-options-pro.ts):
 * multi-leg strategies as ONE order with ONE signed net price per unit (+ a
 * debit you pay, - a credit you take) that fills every leg at once or none,
 * the strategy picker's preview (payoff, max profit / loss, breakevens,
 * Greeks, margin), the combo book and strategy RFQ, analytics (vol surface
 * and smile, IV rank, OI and volume, put/call, expected move, historical
 * vol), portfolio Greeks and scenario risk, rolls, auto-close near expiry
 * and the exercise / expiry notices. Real-money strategies trade on the
 * Crossly venue; practice ones always work. Every implied vol is derived and
 * display only, never a mark.
 */
const enc = encodeURIComponent;
const LEGS = {
  type: 'array',
  minItems: 2,
  maxItems: 4,
  description: 'The legs: 2 to 4 option contracts on one underlying, each { contractId, side, ratio } (ratio 1-10, at least one leg at 1).',
  items: {
    type: 'object',
    properties: {
      contractId: { type: 'string', description: 'The option contract id (uuid), from get_vault_option_chain.' },
      side: { type: 'string', enum: ['buy', 'sell'], description: 'Buy or sell this leg.' },
      ratio: { type: 'integer', minimum: 1, maximum: 10, description: 'Contracts of this leg per unit of the strategy.' },
    },
    required: ['contractId', 'side'],
    additionalProperties: false,
  },
} as const;
const STRATEGY = {
  type: 'string',
  enum: ['vertical', 'calendar', 'diagonal', 'straddle', 'strangle', 'butterfly', 'iron_condor', 'collar', 'custom', 'roll'],
  description: 'The strategy kind (labels the order; custom for any legs).',
} as const;
const QUANTITY = { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Units of the strategy, up to three decimals.' } as const;
const NET = {
  type: 'integer',
  description: 'Signed net price per unit in cents: positive = the most you pay (a debit), negative = the least credit you take.',
} as const;
const TIF = { type: 'string', enum: ['gtc', 'gtd', 'ioc'], description: 'Good-till-cancelled (default), good-till-date (with expiresAt) or immediate-or-cancel.' } as const;
const SUB = { type: 'string', description: 'A firm sub-account id (uuid) you may trade; omit for your own account.' } as const;
const RFQ_ID = { type: 'string', description: 'The strategy quote request id (uuid).' } as const;
const COMBO_ORDER = {
  strategy: STRATEGY,
  legs: LEGS,
  quantity: QUANTITY,
  limitNetCents: NET,
  tif: TIF,
  expiresAt: { type: 'string', description: 'ISO time a GTD strategy lapses.' },
  postOnly: { type: 'boolean', description: 'Rest only: refuse if it would trade on arrival.' },
  clientOrderId: { type: 'string', description: 'Your id for the order (idempotent).' },
  subaccountId: SUB,
} as const;

export const vaultMarketsOptionsProTools: ToolDef[] = [
  {
    name: 'list_hub_vault_option_strategies',
    operation: 'listVaultMarketOptionStrategies',
    description: 'The options strategies the picker builds (vertical, calendar, diagonal, straddle, strangle, butterfly, iron condor, collar), with how many strikes and expiries each takes and what it does.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/strategies'),
  },
  {
    name: 'preview_vault_option_strategy',
    operation: 'createVaultMarketOptionStrategyPreview',
    description:
      'Preview an options strategy before placing it: by template (underlying, kind, direction, strikes, expiries) or by legs. Shows each leg at its bid / ask, the net per unit, payoff at the first expiry, max profit and max loss (null = unbounded), breakevens, net Greeks and the margin of the whole strategy next to its legs one by one. Places nothing.',
    inputSchema: {
      type: 'object',
      properties: {
        underlying: { type: 'string', description: 'Index slug, item book key or Vault Shares series id (for a template).' },
        kind: STRATEGY,
        direction: { type: 'string', enum: ['long', 'short'], description: 'long = the buying (debit) form; short = every leg reversed.' },
        type: { type: 'string', enum: ['call', 'put'], description: 'Calls or puts (verticals, calendars, diagonals, butterflies).' },
        strikes: { type: 'array', items: { type: 'integer' }, description: 'Strikes in cents, low to high.' },
        expiries: { type: 'array', items: { type: 'string' }, description: 'Expiry days YYYY-MM-DD: one, or near then far.' },
        legs: LEGS,
        quantity: QUANTITY,
        netCents: { type: 'integer', description: 'Price the strategy at this net instead of the market (cents per unit, signed).' },
        subaccountId: SUB,
      },
      required: ['kind'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/options/strategies/preview', args),
  },
  {
    name: 'place_vault_option_strategy',
    operation: 'createVaultMarketOptionCombo',
    description:
      'Place an options strategy as ONE order at ONE net price: every leg fills at once or none does (the combo book first, then the legs\' own books). Margined on the combined scenario loss of its legs. Crossly venue only.',
    inputSchema: { type: 'object', properties: COMBO_ORDER, required: ['legs', 'quantity', 'limitNetCents'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/options/combos', args),
  },
  {
    name: 'list_vault_option_strategy_orders',
    operation: 'listVaultMarketOptionCombos',
    description: 'Your options strategies: working (default), done or all, with legs, net per unit and fills.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['working', 'done', 'all'], description: 'Which strategies.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many.' },
        subaccountId: SUB,
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/options/combos', args),
  },
  {
    name: 'cancel_vault_option_strategy',
    operation: 'createVaultMarketOptionComboCancel',
    description: 'Cancel a working options strategy.',
    inputSchema: {
      type: 'object',
      properties: { comboId: { type: 'string', description: 'The strategy order id (uuid).' } },
      required: ['comboId'],
      additionalProperties: false,
    },
    handler: ({ comboId }) => apiPost(`/v1/vault-markets/options/combos/${enc(String(comboId))}/cancel`, {}),
  },
  {
    name: 'get_vault_option_combo_book',
    operation: 'getVaultMarketOptionComboBook',
    description: 'One strategy\'s combo book by its canonical key (from a preview or an order): bids and asks by net price, recent strategy trades.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'The canonical combo key.' },
        levels: { type: 'integer', minimum: 1, maximum: 50, description: 'Price levels each side.' },
      },
      required: ['key'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/options/combos/book', args),
  },
  {
    name: 'open_vault_option_strategy_rfq',
    operation: 'createVaultMarketOptionComboRfq',
    description: 'Ask makers for a firm net price on a whole options strategy (anonymous; answers firm for 60 s). Crossly venue only.',
    inputSchema: {
      type: 'object',
      properties: {
        strategy: STRATEGY,
        legs: LEGS,
        quantity: QUANTITY,
        limitNetCents: { ...NET, description: 'Your net limit (never shown to makers), signed cents per unit.' },
        ttlSec: { type: 'integer', minimum: 10, maximum: 600, description: 'How long the request stays open, seconds.' },
      },
      required: ['legs', 'quantity'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/options/combos/rfq', args),
  },
  {
    name: 'list_vault_option_strategy_rfqs',
    operation: 'listVaultMarketOptionComboRfq',
    description: 'Your strategy quote requests, newest first.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/combos/rfq'),
  },
  {
    name: 'list_vault_option_strategy_rfq_inbox',
    operation: 'listVaultMarketOptionComboRfqInbox',
    description: 'Open strategy quote requests you may answer.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/combos/rfq/inbox'),
  },
  {
    name: 'get_vault_option_strategy_rfq',
    operation: 'getVaultMarketOptionComboRfq',
    description: 'One strategy quote request with its answers.',
    inputSchema: { type: 'object', properties: { rfqId: RFQ_ID }, required: ['rfqId'], additionalProperties: false },
    handler: ({ rfqId }) => apiGet(`/v1/vault-markets/options/combos/rfq/${enc(String(rfqId))}`),
  },
  {
    name: 'respond_vault_option_strategy_rfq',
    operation: 'createVaultMarketOptionComboRfqRespond',
    description: 'Answer a strategy quote request with a firm net price per unit (canonical terms, signed cents).',
    inputSchema: {
      type: 'object',
      properties: { rfqId: RFQ_ID, priceCents: { ...NET, description: 'Your firm net per unit in cents (+ debit for the canonical buyer).' } },
      required: ['rfqId', 'priceCents'],
      additionalProperties: false,
    },
    handler: ({ rfqId, priceCents }) => apiPost(`/v1/vault-markets/options/combos/rfq/${enc(String(rfqId))}/respond`, { priceCents }),
  },
  {
    name: 'accept_vault_option_strategy_rfq',
    operation: 'createVaultMarketOptionComboRfqAccept',
    description: 'Take a live, firm answer to your strategy quote request: every leg trades at once.',
    inputSchema: {
      type: 'object',
      properties: { rfqId: RFQ_ID, responseId: { type: 'string', description: 'The answer id (uuid).' } },
      required: ['rfqId', 'responseId'],
      additionalProperties: false,
    },
    handler: ({ rfqId, responseId }) => apiPost(`/v1/vault-markets/options/combos/rfq/${enc(String(rfqId))}/accept`, { responseId }),
  },
  {
    name: 'cancel_vault_option_strategy_rfq',
    operation: 'createVaultMarketOptionComboRfqCancel',
    description: 'Cancel your open strategy quote request.',
    inputSchema: { type: 'object', properties: { rfqId: RFQ_ID }, required: ['rfqId'], additionalProperties: false },
    handler: ({ rfqId }) => apiPost(`/v1/vault-markets/options/combos/rfq/${enc(String(rfqId))}/cancel`, {}),
  },
  {
    name: 'withdraw_vault_option_strategy_rfq_response',
    operation: 'createVaultMarketOptionComboRfqResponseWithdraw',
    description: 'Withdraw your live answer to a strategy quote request.',
    inputSchema: {
      type: 'object',
      properties: { responseId: { type: 'string', description: 'Your answer id (uuid).' } },
      required: ['responseId'],
      additionalProperties: false,
    },
    handler: ({ responseId }) => apiPost(`/v1/vault-markets/options/combos/rfq/responses/${enc(String(responseId))}/withdraw`, {}),
  },
  {
    name: 'get_hub_vault_options_analytics',
    operation: 'getVaultMarketOptionAnalytic',
    description:
      'Options analytics on an underlying: vol surface and one expiry\'s smile, IV rank and percentile, open interest and volume by strike and expiry, put/call ratios, expected move to each expiry, historical vol of the underlying\'s own series. Derived, display only.',
    inputSchema: {
      type: 'object',
      properties: {
        underlying: { type: 'string', description: 'Index slug, item book key or Vault Shares series id.' },
        expiry: { type: 'string', description: 'The expiry whose smile to show (YYYY-MM-DD); default the nearest.' },
      },
      required: ['underlying'],
      additionalProperties: false,
    },
    handler: ({ underlying, expiry }) => apiGet(`/v1/vault-markets/options/analytics/${enc(String(underlying))}`, expiry ? { expiry } : undefined),
  },
  {
    name: 'get_vault_options_risk',
    operation: 'getVaultMarketOptionRisk',
    description: 'Your options portfolio: aggregate Greeks per underlying and in total, a scenario\'s P&L, a price x vol P&L grid and the beta-weighted delta against an index.',
    inputSchema: {
      type: 'object',
      properties: {
        book: { type: 'string', enum: ['live', 'practice'], description: 'Live positions (default) or the practice book.' },
        priceShift: { type: 'number', minimum: -0.5, maximum: 0.5, description: 'Underlying move as a share (0.1 = +10%).' },
        volShift: { type: 'number', minimum: -0.5, maximum: 1, description: 'Vol move as a share of each vol (0.2 = +20%).' },
        daysForward: { type: 'integer', minimum: 0, maximum: 90, description: 'Days to pass.' },
        betaIndex: { type: 'string', description: 'The index slug to beta-weight against; default the deepest.' },
        subaccountId: SUB,
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/options/risk', args),
  },
  {
    name: 'roll_vault_option_position',
    operation: 'createVaultMarketOptionRoll',
    description: 'Roll an options position to another contract as one order at one net price: the close and the open fill together or not at all.',
    inputSchema: {
      type: 'object',
      properties: {
        fromContractId: { type: 'string', description: 'The contract you hold (uuid).' },
        toContractId: { type: 'string', description: 'The contract to roll to (uuid).' },
        quantity: { type: 'number', exclusiveMinimum: 0, description: 'Contracts to roll; default the whole position.' },
        limitNetCents: { ...NET, description: 'Net per contract for the roll in CENTS: + the most you pay, - the least you take.' },
        tif: TIF,
        practice: { type: 'boolean', description: 'Roll a practice position.' },
        subaccountId: SUB,
      },
      required: ['fromContractId', 'toContractId', 'limitNetCents'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/options/roll', args),
  },
  {
    name: 'get_vault_option_auto_close',
    operation: 'getVaultMarketOptionAutoClose',
    description: 'Your options auto-close rule.',
    inputSchema: { type: 'object', properties: { subaccountId: SUB }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/options/auto-close', args),
  },
  {
    name: 'set_vault_option_auto_close',
    operation: 'updateVaultMarketOptionAutoClose',
    description: 'Set your options auto-close rule: close positions (or only in-the-money ones) a set time before expiry with a marketable limit.',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Turn the rule on or off.' },
        minutesBefore: { type: 'integer', minimum: 30, maximum: 10080, description: 'Close this many minutes before expiry.' },
        onlyItm: { type: 'boolean', description: 'Close only positions that would settle in the money.' },
        maxSlippageBps: { type: 'integer', minimum: 0, maximum: 2000, description: 'The furthest from the reference price the closing limit may be, bps.' },
        subaccountId: SUB,
      },
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/vault-markets/options/auto-close', args),
  },
  {
    name: 'list_vault_option_notices',
    operation: 'listVaultMarketOptionNotices',
    description: 'Your options notices: expiry warnings, auto-closes, exercises, assignments, expiries worthless and rolls.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/options/notices', args),
  },
  {
    name: 'place_vault_option_practice_strategy',
    operation: 'createVaultMarketOptionPracticeCombo',
    description: 'A practice options strategy (play money), filled at the practice maker\'s quotes when the net is inside the limit.',
    inputSchema: { type: 'object', properties: COMBO_ORDER, required: ['legs', 'quantity', 'limitNetCents'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/options/practice/combos', args),
  },
  {
    name: 'list_vault_option_practice_strategies',
    operation: 'listVaultMarketOptionPracticeCombos',
    description: 'Your practice options strategies.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['working', 'done', 'all'], description: 'Which strategies.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/options/practice/combos', args),
  },
];

// Renamed so no tool name here is also a @crossly/buyer-mcp tool on another endpoint; the old names stay one
// release (src/deprecations.ts).
vaultMarketsOptionsProTools.push(
  ...deprecatedAliases(vaultMarketsOptionsProTools, [
    { name: 'list_vault_option_strategies', replacedBy: 'list_hub_vault_option_strategies' },
    { name: 'get_vault_options_analytics', replacedBy: 'get_hub_vault_options_analytics' },
  ]),
);
