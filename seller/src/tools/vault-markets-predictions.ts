import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';
import { deprecatedAliases } from '../deprecations.js';

/**
 * Vault Markets prediction markets, "Will it hit?" (api
 * routes/v1/write/vault-markets-predictions.ts). Yes/no contracts on Crossly
 * prices that pay $1 if true and $0 if not, bought at 1 to 99 cents, fully
 * paid at entry. Every order names a venue: "paper" (practice, play money
 * only) or "live" (REAL MONEY at the registered venue; 503 until one is).
 * A probability is the market's own price, never a Crossly valuation.
 * Never place a live order without the user's explicit go-ahead.
 *
 * The SSE stream (GET /v1/vault-markets/predictions/markets/:id/stream) has
 * no tool: a tool returns once. get_vault_prediction_market is its first event.
 */
const PM = 'Prediction markets ("Will it hit?"): contracts pay $1 if true, $0 if not. ';
const VENUE = { type: 'string', enum: ['paper', 'live'], description: 'Which book: "paper" (default; practice, play money only, never real) or "live" (REAL MONEY at the registered venue; ask the user first).' };
const ACTION = { type: 'string', enum: ['buy_yes', 'sell_yes', 'buy_no', 'sell_no'], description: 'buy_yes, sell_yes (only Yes contracts held), buy_no or sell_no (only No contracts held).' };
const MARKET_ID = { type: 'string', description: 'The prediction market id (from list_vault_prediction_markets).' };

export const vaultMarketsPredictionsTools: ToolDef[] = [
  {
    name: 'get_vault_predictions_home',
    operation: 'getVaultMarketPrediction',
    description: `${PM}The markets home: busiest and soonest-expiring markets with their probability, the underlyings that have markets, which venue is live, and how many positions the user holds.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions', {}),
  },
  {
    name: 'list_hub_vault_prediction_markets',
    operation: 'listVaultMarketPredictionMarkets',
    description: `${PM}List markets, each with strike, expiry, best Yes bid and ask (cents), last price, volume, open interest and probability (basis points, display only).`,
    inputSchema: {
      type: 'object',
      properties: {
        bookKey: { type: 'string', description: 'Only markets on this vault key (variantId:condition:gradeKey).' },
        index: { type: 'string', description: 'Only markets on this index (its slug).' },
        kind: { type: 'string', enum: ['index', 'book_key', 'category_pair'], description: 'Only one kind of underlying.' },
        status: { type: 'string', enum: ['open', 'closed', 'settled', 'all'], description: 'Market status (default open).' },
        expiry: { type: 'string', description: 'Only one expiry day, YYYY-MM-DD.' },
        q: { type: 'string', description: 'Text in the market title.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many, 1 to 200 (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/markets', args),
  },
  {
    name: 'get_hub_vault_prediction_market',
    operation: 'getVaultMarketPredictionMarket',
    description: `${PM}One market: terms, the Yes ladder of the live venue and of the practice book (cents), recent trades, settlement history (outcome, value, hash), the series rules text and hash, and the user's positions in it.`,
    inputSchema: { type: 'object', properties: { marketId: MARKET_ID }, required: ['marketId'], additionalProperties: false },
    handler: (args) => {
      const { marketId } = args as { marketId: string };
      return apiGet(`/v1/vault-markets/predictions/markets/${encodeURIComponent(marketId)}`, {});
    },
  },
  {
    name: 'get_vault_will_it_hit',
    operation: 'getVaultMarketPredictionWillItHit',
    description: `${PM}The "Will it hit?" panel for one vault key or one index: its open markets grouped by expiry with their probability.`,
    inputSchema: {
      type: 'object',
      properties: {
        bookKey: { type: 'string', description: 'A vault key (variantId:condition:gradeKey). Give this or index.' },
        index: { type: 'string', description: 'An index slug. Give this or bookKey.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/will-it-hit', args),
  },
  {
    name: 'get_hub_vault_predictions_board',
    operation: 'getVaultMarketPredictionBoard',
    description: `${PM}The busiest open markets and their odds (the Trading Floor board). Anonymous.`,
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many rows, 1 to 50 (default 12).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/predictions/board', args),
  },
  {
    name: 'quote_vault_prediction_order',
    operation: 'getVaultMarketPredictionQuote',
    description: `${PM}What an order would do now without placing it: contracts fillable, average price, estimated fee and the money it would lock (all cents).`,
    inputSchema: {
      type: 'object',
      properties: {
        marketId: MARKET_ID, action: ACTION,
        quantity: { type: 'integer', minimum: 1, maximum: 100000, description: 'Contracts.' },
        priceCents: { type: 'integer', minimum: 1, maximum: 99, description: 'Limit in cents (1 to 99) in the action\'s own terms. Omit for a market order (10 cents through the best price).' },
        venue: VENUE,
      },
      required: ['marketId', 'action', 'quantity'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/quote', args),
  },
  {
    name: 'get_vault_predictions_venue',
    operation: 'getVaultMarketPredictionVenue',
    description: `${PM}Which venue is live: self (Crossly as the registered exchange), partner (a partner exchange) or paper (practice only), who runs the book, where money sits, and the env each real mode still needs.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/venue', {}),
  },
  {
    name: 'get_vault_predictions_rulebook',
    operation: 'getVaultMarketPredictionRulebook',
    description: `${PM}The venue rule book now and every version, each hashed and chained to the last.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/rulebook', {}),
  },
  {
    name: 'get_vault_predictions_daily_prices',
    operation: 'getVaultMarketPredictionDailyPrice',
    description: `${PM}The published daily settlement price (Yes, cents) of every listed market for one day, with volume and open interest.`,
    inputSchema: { type: 'object', properties: { day: { type: 'string', description: 'YYYY-MM-DD (default yesterday).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/vault-markets/predictions/daily-prices', args),
  },
  {
    name: 'get_vault_predictions_account',
    operation: 'getVaultMarketPredictionAccount',
    description: `${PM}The user's prediction account: the live venue, their account there and terms accepted, whether they may trade real money (region, age, self-exclusion) and why not, their self-set limits.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/account', {}),
  },
  {
    name: 'open_vault_predictions_account',
    operation: 'createVaultMarketPredictionAccount',
    description: `${PM}Open the user's account at the live venue (real money). Ask the user before calling.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/vault-markets/predictions/account', {}),
  },
  {
    name: 'accept_vault_predictions_terms',
    operation: 'createVaultMarketPredictionTerm',
    description: `${PM}Accept the current contract terms (needed for real money). Only when the user has read them and says yes.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/vault-markets/predictions/terms', {}),
  },
  {
    name: 'get_vault_predictions_limits',
    operation: 'getVaultMarketPredictionLimit',
    description: `${PM}The user's self-set limits: daily loss limit (cents), self-exclusion, a raise waiting its 24 hours, any venue hold.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/limits', {}),
  },
  {
    name: 'set_vault_predictions_limits',
    operation: 'updateVaultMarketPredictionLimit',
    description: `${PM}Set a daily loss limit or exclude the user from prediction markets. Tighter takes effect at once, looser after 24 hours.`,
    inputSchema: {
      type: 'object',
      properties: {
        dailyLossLimitCents: { type: ['integer', 'null'], minimum: 0, description: 'Most the user may lose in a day, in cents of US dollars; null removes the limit (after 24 hours).' },
        excludeDays: { type: 'integer', minimum: 1, maximum: 3650, description: 'Exclude the user for this many days, starting now.' },
        excludedUntil: { type: ['string', 'null'], description: 'Exclude until an ISO time, or "forever"; null ends an exclusion (after 24 hours).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/vault-markets/predictions/limits', args),
  },
  {
    name: 'list_vault_prediction_positions',
    operation: 'listVaultMarketPredictionPositions',
    description: `${PM}The user's positions: side, contracts, cost and value (cents), fees, payout or refund once settled.`,
    inputSchema: {
      type: 'object',
      properties: {
        venue: { type: 'string', enum: ['paper', 'live', 'all'], description: 'Practice, live or all (default).' },
        status: { type: 'string', enum: ['open', 'settled', 'all'], description: 'Open, settled or all (default).' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many, 1 to 200 (default 100).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/positions', args),
  },
  {
    name: 'list_vault_prediction_orders',
    operation: 'listVaultMarketPredictionOrders',
    description: `${PM}The user's orders, newest first.`,
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['open', 'done', 'all'], description: 'Working, done or all (default).' },
        venue: { type: 'string', enum: ['paper', 'live', 'all'], description: 'Practice, live or all (default).' },
        marketId: { type: 'string', description: 'Only one market.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many, 1 to 200 (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/orders', args),
  },
  {
    name: 'place_vault_prediction_order',
    operation: 'createVaultMarketPredictionOrder',
    description: `${PM}Place an order. venue "paper" is practice with play money; venue "live" spends REAL MONEY and the user can lose the whole amount: confirm the market, side, price and size with the user first. Sells only contracts held.`,
    inputSchema: {
      type: 'object',
      properties: {
        marketId: MARKET_ID, action: ACTION,
        type: { type: 'string', enum: ['limit', 'market'], description: 'limit (default) or market (immediate, 10 cents through the best price, rest cancelled).' },
        priceCents: { type: 'integer', minimum: 1, maximum: 99, description: 'Limit in cents (1 to 99) in the action\'s own terms; required for a limit.' },
        quantity: { type: 'integer', minimum: 1, maximum: 100000, description: 'Contracts.' },
        tif: { type: 'string', enum: ['gtc', 'gtd', 'ioc'], description: 'Good till cancelled (default), good till date (needs expiresAt) or immediate or cancel.' },
        expiresAt: { type: 'string', description: 'ISO time a GTD order expires.' },
        postOnly: { type: 'boolean', description: 'Refuse the order if it would trade at once.' },
        clientOrderId: { type: 'string', description: 'Your id for the order (a repeat returns the same order).' },
        venue: VENUE,
      },
      required: ['marketId', 'action', 'quantity'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/orders', args),
  },
  {
    name: 'cancel_vault_prediction_order',
    operation: 'createVaultMarketPredictionOrderCancel',
    description: `${PM}Cancel a working order; the money it locked comes back.`,
    inputSchema: { type: 'object', properties: { orderId: { type: 'string', description: 'The order id (from list_vault_prediction_orders).' } }, required: ['orderId'], additionalProperties: false },
    handler: (args) => {
      const { orderId } = args as { orderId: string };
      return apiPost(`/v1/vault-markets/predictions/orders/${encodeURIComponent(orderId)}/cancel`, {});
    },
  },
  {
    name: 'cancel_all_vault_prediction_orders',
    operation: 'createVaultMarketPredictionOrderCancelAll',
    description: `${PM}Cancel every working order, or only those on one market.`,
    inputSchema: { type: 'object', properties: { marketId: { type: 'string', description: 'Only this market. Omit for all.' } }, additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/orders/cancel-all', args),
  },
  {
    name: 'dispute_vault_prediction_settlement',
    operation: 'createVaultMarketPredictionSettlementDispute',
    description: `${PM}Dispute a settlement inside its 24-hour review window (the user must hold a position). Payout waits for the venue's decision.`,
    inputSchema: {
      type: 'object',
      properties: {
        settlementId: { type: 'string', description: 'The settlement id (from get_vault_prediction_market).' },
        reason: { type: 'string', description: 'Why the settlement is wrong, in the user\'s words.' },
      },
      required: ['settlementId', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { settlementId, reason } = args as { settlementId: string; reason: string };
      return apiPost(`/v1/vault-markets/predictions/settlements/${encodeURIComponent(settlementId)}/dispute`, { reason });
    },
  },
  {
    name: 'list_vault_prediction_alerts',
    operation: 'listVaultMarketPredictionAlerts',
    description: `${PM}The user's probability alerts (each fires once).`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/alerts', {}),
  },
  {
    name: 'set_vault_prediction_alert',
    operation: 'createVaultMarketPredictionAlert',
    description: `${PM}Tell the user when a market's probability crosses a level.`,
    inputSchema: {
      type: 'object',
      properties: {
        marketId: MARKET_ID,
        levelPercent: { type: 'integer', minimum: 1, maximum: 99, description: 'The level, in percent.' },
        direction: { type: 'string', enum: ['above', 'below'], description: 'Fire when it goes above or below the level.' },
      },
      required: ['marketId', 'levelPercent', 'direction'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/alerts', args),
  },
  {
    name: 'delete_vault_prediction_alert',
    operation: 'deleteVaultMarketPredictionAlert',
    description: `${PM}Remove a probability alert.`,
    inputSchema: { type: 'object', properties: { alertId: { type: 'string', description: 'The alert id (from list_vault_prediction_alerts).' } }, required: ['alertId'], additionalProperties: false },
    handler: (args) => {
      const { alertId } = args as { alertId: string };
      return apiDelete(`/v1/vault-markets/predictions/alerts/${encodeURIComponent(alertId)}`);
    },
  },
  {
    name: 'get_vault_predictions_paper',
    operation: 'getVaultMarketPredictionPaper',
    description: `${PM}The user's practice account (play money only, never real or convertible): cash, money locked, positions and working orders (cents).`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/paper', {}),
  },
  {
    name: 'reset_vault_predictions_paper',
    operation: 'createVaultMarketPredictionPaperReset',
    description: `${PM}Reset the practice account to $1,000 of play money (once a day). Ask the user before calling.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/vault-markets/predictions/paper/reset', {}),
  },
  {
    name: 'get_vault_predictions_missions',
    operation: 'getVaultMarketPredictionMission',
    description: `${PM}The two practice missions (first call; see one settle), whether each is done, and the pin they lead to. Pins only, never money.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/missions', {}),
  },
  {
    name: 'create_vault_prediction_card',
    operation: 'createVaultMarketPredictionCard',
    description: `${PM}Make an "I called it" share card for a position that settled in the user's favour. It gets a public link; ask the user first.`,
    inputSchema: {
      type: 'object',
      properties: {
        positionId: { type: 'string', description: 'The settled position id (from list_vault_prediction_positions).' },
        showAmounts: { type: 'boolean', description: 'Show on the card what was paid and won, in DOLLARS (default false: amounts hidden).' },
      },
      required: ['positionId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/cards', args),
  },
  {
    name: 'revoke_vault_prediction_card',
    operation: 'deleteVaultMarketPredictionCard',
    description: `${PM}Take an "I called it" card down; its link stops working.`,
    inputSchema: { type: 'object', properties: { cardId: { type: 'string', description: 'The card id.' } }, required: ['cardId'], additionalProperties: false },
    handler: (args) => {
      const { cardId } = args as { cardId: string };
      return apiDelete(`/v1/vault-markets/predictions/cards/${encodeURIComponent(cardId)}`);
    },
  },
  {
    name: 'list_vault_prediction_maker_programmes',
    operation: 'listVaultMarketPredictionMakers',
    description: `${PM}The user's maker programme applications and their status.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/makers', {}),
  },
  {
    name: 'apply_vault_prediction_maker',
    operation: 'createVaultMarketPredictionMaker',
    description: `${PM}Apply to make markets in prediction ladders (one series or all). Needs the ID check; ops approve.`,
    inputSchema: {
      type: 'object',
      properties: {
        seriesId: { type: ['string', 'null'], description: 'One series id, or null for every series.' },
        note: { type: 'string', description: 'A note for the reviewers.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/makers', args),
  },
  {
    name: 'mass_quote_vault_predictions',
    operation: 'createVaultMarketPredictionMakerQuote',
    description: `${PM}Replace the user's resting maker quotes on up to 50 markets with one Yes bid and one Yes ask each (post-only). venue "live" is real money and needs an active maker programme.`,
    inputSchema: {
      type: 'object',
      properties: {
        quotes: {
          type: 'array', maxItems: 50, description: 'One entry per market: { marketId, yesBidCents (1-98 cents or null), yesAskCents (2-99 cents or null), size (contracts) }.',
          items: {
            type: 'object',
            properties: {
              marketId: { type: 'string' }, yesBidCents: { type: ['integer', 'null'] }, yesAskCents: { type: ['integer', 'null'] }, size: { type: 'integer' },
            },
            required: ['marketId', 'yesBidCents', 'yesAskCents', 'size'],
          },
        },
        venue: VENUE,
      },
      required: ['quotes'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/makers/quotes', args),
  },
];

// Renamed so no tool name here is also a @crossly/buyer-mcp tool on another endpoint; the old names stay one
// release (src/deprecations.ts).
vaultMarketsPredictionsTools.push(
  ...deprecatedAliases(vaultMarketsPredictionsTools, [
    { name: 'list_vault_prediction_markets', replacedBy: 'list_hub_vault_prediction_markets' },
    { name: 'get_vault_prediction_market', replacedBy: 'get_hub_vault_prediction_market' },
    { name: 'get_vault_predictions_board', replacedBy: 'get_hub_vault_predictions_board' },
  ]),
);
