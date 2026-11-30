import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';
import { deprecatedAliases } from '../deprecations.js';

/**
 * Vault Markets prediction markets, round 14 (api
 * routes/v1/write/vault-markets-predictions-q1.ts): bucket-set netting
 * (split / merge / convert), combos by request for quote, market proposals,
 * discussion, forecasters and leaderboards, history and the trade tape, order
 * amendments, closing positions and batches.
 *
 * Every money tool names a venue: "paper" (practice, play money only) or
 * "live" (REAL MONEY at the registered venue; 503 until one is). Never place,
 * amend, close, convert or accept anything live without the user's explicit
 * go-ahead. A probability is the market's own price, never a Crossly valuation.
 *
 * The two SSE streams (GET /v1/vault-markets/predictions/stream and
 * /me/stream) have no tool: a tool returns once. get_vault_prediction_history
 * and list_vault_prediction_orders are their snapshots.
 */
const PM = 'Prediction markets ("Will it hit?"): contracts pay $1 if true, $0 if not. ';
const LIVE = ' On "live" this is REAL MONEY: never do it without the user\'s explicit go-ahead.';
const VENUE = { type: 'string', enum: ['paper', 'live'], description: 'Which book: "paper" (default; practice, play money only, never real) or "live" (REAL MONEY at the registered venue; ask the user first).' };
const MARKET_ID = { type: 'string', description: 'The prediction market id (from list_vault_prediction_markets).' };
const EVENT_ID = { type: 'string', description: 'The event id (one expiry of a series: the eventId on a market).' };
const RFQ_ID = { type: 'string', description: 'The combo request id.' };
const COMMENT_ID = { type: 'string', description: 'The comment id.' };
const FORECASTER_ID = { type: 'string', description: 'The forecaster id (from the leaderboard or a comment author).' };
const enc = encodeURIComponent;

const ORDER = {
  type: 'object',
  description: 'One order, as place_vault_prediction_order takes it.',
  properties: {
    marketId: MARKET_ID,
    action: { type: 'string', enum: ['buy_yes', 'sell_yes', 'buy_no', 'sell_no'], description: 'buy_yes, sell_yes, buy_no or sell_no.' },
    type: { type: 'string', enum: ['limit', 'market'], description: 'limit (default) or market.' },
    priceCents: { type: 'integer', minimum: 1, maximum: 99, description: 'Limit price in the action\'s own terms, cents.' },
    quantity: { type: 'integer', minimum: 1, description: 'Contracts.' },
    tif: { type: 'string', enum: ['gtc', 'gtd', 'ioc'], description: 'Time in force (default gtc).' },
    expiresAt: { type: 'string', description: 'GTD: when it expires (ISO time).' },
    postOnly: { type: 'boolean', description: 'Refuse it if it would take.' },
    clientOrderId: { type: 'string', description: 'Your own id for it (idempotent).' },
    venue: VENUE,
  },
  required: ['marketId', 'action', 'quantity'],
};

const PROPOSAL_PROPS = {
  underlyingKind: { type: 'string', enum: ['index', 'book_key'], description: 'index (a built-in index) or book_key (a vault key).' },
  underlyingRef: { type: 'string', description: 'The index slug, or the book key (variantId:condition:gradeKey).' },
  shape: { type: 'string', enum: ['close_above', 'close_below', 'range', 'touch'], description: 'close at or above, close at or below, between (range), or touch (indexes only).' },
  strike: { type: 'number', description: 'The strike (points for an index, whole cents for a key). Not for a range.' },
  strikeLow: { type: 'number', description: 'Range: the low end.' },
  strikeHigh: { type: 'number', description: 'Range: the high end.' },
  expiryDay: { type: 'string', description: 'The expiry day, YYYY-MM-DD (3 days to a year out).' },
  note: { type: 'string', description: 'Why it should be listed (optional).' },
};

export const vaultMarketsPredictionsQ1Tools: ToolDef[] = [
  /* ── Netting ── */
  {
    name: 'get_hub_vault_prediction_event',
    operation: 'getVaultMarketPredictionEvent',
    description: `${PM}One expiry of a series: its markets, what the user holds in each, the real worst and best case of those holdings together (what the position limit counts), and for a full bucket set how many sets could be merged.`,
    inputSchema: { type: 'object', properties: { eventId: EVENT_ID, venue: VENUE }, required: ['eventId'], additionalProperties: false },
    handler: (args) => {
      const { eventId, venue } = args as { eventId: string; venue?: string };
      return apiGet(`/v1/vault-markets/predictions/events/${enc(eventId)}`, venue ? { venue } : {});
    },
  },
  {
    name: 'list_vault_prediction_conversions',
    operation: 'listVaultMarketPredictionConversions',
    description: `${PM}The user's bucket-set conversions (split, merge, convert), newest first.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/conversions', {}),
  },
  {
    name: 'convert_vault_prediction_set',
    operation: 'createVaultMarketPredictionConversion',
    description: `${PM}On a full bucket set: split ($1 a set buys one Yes in every bucket), merge (one Yes in every bucket gives back $1 a set before settlement) or convert (No in one bucket becomes Yes in every other bucket).${LIVE}`,
    inputSchema: {
      type: 'object',
      properties: {
        eventId: EVENT_ID,
        kind: { type: 'string', enum: ['split', 'merge', 'convert'], description: 'split, merge or convert.' },
        sets: { type: 'integer', minimum: 1, description: 'How many sets (or, for convert, how many No contracts).' },
        fromMarketId: { type: 'string', description: 'Convert only: the bucket market whose No contracts to convert.' },
        venue: VENUE,
        clientId: { type: 'string', description: 'Your own id for it (idempotent).' },
      },
      required: ['eventId', 'kind', 'sets'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/conversions', args),
  },

  /* ── Combos ── */
  {
    name: 'list_vault_prediction_combo_rfqs',
    operation: 'listVaultMarketPredictionComboRfqs',
    description: `${PM}Open combo requests makers can answer: legs, size and the legs' own combined price. Never who asked.`,
    inputSchema: {
      type: 'object',
      properties: { venue: { type: 'string', enum: ['paper', 'live', 'all'], description: 'Which book (default all).' }, limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many (default 50).' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/combos/rfqs', args),
  },
  {
    name: 'get_vault_prediction_combo_rfq',
    operation: 'getVaultMarketPredictionComboRfq',
    description: `${PM}One combo request with the answers the user may see (all if they asked, theirs if they quoted).`,
    inputSchema: { type: 'object', properties: { rfqId: RFQ_ID }, required: ['rfqId'], additionalProperties: false },
    handler: (args) => {
      const { rfqId } = args as { rfqId: string };
      return apiGet(`/v1/vault-markets/predictions/combos/rfqs/${enc(rfqId)}`, {});
    },
  },
  {
    name: 'request_vault_prediction_combo',
    operation: 'createVaultMarketPredictionComboRfq',
    description: `${PM}Ask makers for a price on a combo (parlay): 2 to 6 legs, each a market and a side, on different underlyings. Pays $1 a contract only if every leg comes true. An optional limit is never shown to makers.`,
    inputSchema: {
      type: 'object',
      properties: {
        legs: { type: 'array', minItems: 2, maxItems: 6, description: 'The legs.', items: { type: 'object', properties: { marketId: MARKET_ID, side: { type: 'string', enum: ['yes', 'no'], description: 'The side that must come true.' } }, required: ['marketId', 'side'] } },
        contracts: { type: 'integer', minimum: 1, maximum: 10000, description: 'How many $1 contracts.' },
        limitCents: { type: 'integer', minimum: 1, maximum: 99, description: 'The most to pay a contract, cents (hidden from makers).' },
        venue: VENUE,
      },
      required: ['legs', 'contracts'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/combos/rfqs', args),
  },
  {
    name: 'quote_vault_prediction_combo',
    operation: 'createVaultMarketPredictionComboRfqQuote',
    description: `${PM}Answer a combo request with a firm price a contract for the full size (good 30 seconds). Live answers need an active prediction maker programme.${LIVE}`,
    inputSchema: { type: 'object', properties: { rfqId: RFQ_ID, priceCents: { type: 'integer', minimum: 1, maximum: 99, description: 'The buyer\'s price a contract, cents.' } }, required: ['rfqId', 'priceCents'], additionalProperties: false },
    handler: (args) => {
      const { rfqId, priceCents } = args as { rfqId: string; priceCents: number };
      return apiPost(`/v1/vault-markets/predictions/combos/rfqs/${enc(rfqId)}/quotes`, { priceCents });
    },
  },
  {
    name: 'accept_vault_prediction_combo',
    operation: 'createVaultMarketPredictionComboRfqAccept',
    description: `${PM}Take one live, firm answer to the user's combo request: both stakes are locked and the combo opens. Never accept a live combo without the user's explicit go-ahead.${LIVE}`,
    inputSchema: { type: 'object', properties: { rfqId: RFQ_ID, quoteId: { type: 'string', description: 'The answer to take.' } }, required: ['rfqId', 'quoteId'], additionalProperties: false },
    handler: (args) => {
      const { rfqId, quoteId } = args as { rfqId: string; quoteId: string };
      return apiPost(`/v1/vault-markets/predictions/combos/rfqs/${enc(rfqId)}/accept`, { quoteId });
    },
  },
  {
    name: 'cancel_vault_prediction_combo_rfq',
    operation: 'createVaultMarketPredictionComboRfqCancel',
    description: `${PM}Withdraw the user's combo request.`,
    inputSchema: { type: 'object', properties: { rfqId: RFQ_ID }, required: ['rfqId'], additionalProperties: false },
    handler: (args) => {
      const { rfqId } = args as { rfqId: string };
      return apiPost(`/v1/vault-markets/predictions/combos/rfqs/${enc(rfqId)}/cancel`, {});
    },
  },
  {
    name: 'list_vault_prediction_combos',
    operation: 'listVaultMarketPredictionCombos',
    description: `${PM}The user's combos as buyer or maker: legs and outcomes, stakes, pot, any reprice after a voided leg, and results.`,
    inputSchema: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['open', 'settled', 'all'], description: 'Which (default all).' }, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many (default 50).' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/combos', args),
  },
  {
    name: 'list_my_vault_prediction_combo_rfqs',
    operation: 'listVaultMarketPredictionComboMyRfqs',
    description: `${PM}The user's own combo requests with every answer they got.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/combos/my-rfqs', {}),
  },
  {
    name: 'get_vault_prediction_combo',
    operation: 'getVaultMarketPredictionCombo',
    description: `${PM}One of the user's combos.`,
    inputSchema: { type: 'object', properties: { comboId: { type: 'string', description: 'The combo id.' } }, required: ['comboId'], additionalProperties: false },
    handler: (args) => {
      const { comboId } = args as { comboId: string };
      return apiGet(`/v1/vault-markets/predictions/combos/${enc(comboId)}`, {});
    },
  },

  /* ── Proposals ── */
  {
    name: 'check_vault_prediction_proposal',
    operation: 'createVaultMarketPredictionProposalCheck',
    description: `${PM}Check a market proposal without sending it: may the underlying carry markets, and what is wrong with the strike or expiry.`,
    inputSchema: { type: 'object', properties: PROPOSAL_PROPS, required: ['underlyingKind', 'underlyingRef', 'shape', 'expiryDay'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/proposals/check', args),
  },
  {
    name: 'list_vault_prediction_proposals',
    operation: 'listVaultMarketPredictionProposals',
    description: `${PM}The user's market proposals and where each stands.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/proposals', {}),
  },
  {
    name: 'propose_vault_prediction_market',
    operation: 'createVaultMarketPredictionProposal',
    description: `${PM}Propose a market for ops to list (prices only: a built-in index or a tier A key). Once listed, the user earns the creator share of Crossly's take on its fees.`,
    inputSchema: { type: 'object', properties: PROPOSAL_PROPS, required: ['underlyingKind', 'underlyingRef', 'shape', 'expiryDay'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/proposals', args),
  },
  {
    name: 'withdraw_vault_prediction_proposal',
    operation: 'createVaultMarketPredictionProposalWithdraw',
    description: `${PM}Withdraw a proposal still waiting for review.`,
    inputSchema: { type: 'object', properties: { proposalId: { type: 'string', description: 'The proposal id.' } }, required: ['proposalId'], additionalProperties: false },
    handler: (args) => {
      const { proposalId } = args as { proposalId: string };
      return apiPost(`/v1/vault-markets/predictions/proposals/${enc(proposalId)}/withdraw`, {});
    },
  },
  {
    name: 'list_vault_prediction_listed_proposals',
    operation: 'listVaultMarketPredictionProposalListed',
    description: `${PM}The markets the user proposed that are listed: volume and what the creator share has earned (cents).`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/proposals/listed', {}),
  },

  /* ── Discussion ── */
  {
    name: 'list_hub_vault_prediction_comments',
    operation: 'listVaultMarketPredictionComments',
    description: `${PM}A discussion thread on a market or a series, newest first with replies.`,
    inputSchema: {
      type: 'object',
      properties: { marketId: { type: 'string', description: 'The market (give this or seriesId).' }, seriesId: { type: 'string', description: 'The series (give this or marketId).' }, limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many threads (default 100).' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/comments', args),
  },
  {
    name: 'post_vault_prediction_comment',
    operation: 'createVaultMarketPredictionComment',
    description: `${PM}Post a comment on a market or series, or a reply (parentId). Moderated. Only post what the user wrote or approved.`,
    inputSchema: {
      type: 'object',
      properties: {
        marketId: { type: 'string', description: 'The market (or seriesId).' }, seriesId: { type: 'string', description: 'The series (or marketId).' },
        parentId: { type: 'string', description: 'Reply to this comment.' }, body: { type: 'string', description: 'The text, up to 2,000 characters.' },
      },
      required: ['body'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/predictions/comments', args),
  },
  {
    name: 'edit_vault_prediction_comment',
    operation: 'updateVaultMarketPredictionComment',
    description: `${PM}Edit the user's comment.`,
    inputSchema: { type: 'object', properties: { commentId: COMMENT_ID, body: { type: 'string', description: 'The new text.' } }, required: ['commentId', 'body'], additionalProperties: false },
    handler: (args) => {
      const { commentId, body } = args as { commentId: string; body: string };
      return apiPatch(`/v1/vault-markets/predictions/comments/${enc(commentId)}`, { body });
    },
  },
  {
    name: 'delete_vault_prediction_comment',
    operation: 'deleteVaultMarketPredictionComment',
    description: `${PM}Delete the user's comment.`,
    inputSchema: { type: 'object', properties: { commentId: COMMENT_ID }, required: ['commentId'], additionalProperties: false },
    handler: (args) => {
      const { commentId } = args as { commentId: string };
      return apiDelete(`/v1/vault-markets/predictions/comments/${enc(commentId)}`);
    },
  },
  {
    name: 'report_vault_prediction_comment',
    operation: 'createVaultMarketPredictionCommentReport',
    description: `${PM}Report a comment with a reason.`,
    inputSchema: { type: 'object', properties: { commentId: COMMENT_ID, reason: { type: 'string', description: 'Why, up to 500 characters.' } }, required: ['commentId', 'reason'], additionalProperties: false },
    handler: (args) => {
      const { commentId, reason } = args as { commentId: string; reason: string };
      return apiPost(`/v1/vault-markets/predictions/comments/${enc(commentId)}/report`, { reason });
    },
  },

  /* ── Forecasters ── */
  {
    name: 'get_my_vault_prediction_forecaster',
    operation: 'getVaultMarketPredictionForecaster',
    description: `${PM}The user's forecaster profile: display name, public or not (opt-in), followers.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/forecaster', {}),
  },
  {
    name: 'set_my_vault_prediction_forecaster',
    operation: 'updateVaultMarketPredictionForecaster',
    description: `${PM}Make the user's forecaster profile public under a display name, rename it, or make it private. Only on the user's say-so.`,
    inputSchema: { type: 'object', properties: { displayName: { type: 'string', description: '3 to 32 characters.' }, public: { type: 'boolean', description: 'true to be on leaderboards, false to hide everything.' } }, required: ['public'], additionalProperties: false },
    handler: (args) => apiPut('/v1/vault-markets/predictions/forecaster', args),
  },
  {
    name: 'list_vault_prediction_forecasts',
    operation: 'listVaultMarketPredictionForecasts',
    description: `${PM}The user's forecasts (probabilities attached to markets) and how the markets came out.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/forecasts', {}),
  },
  {
    name: 'set_vault_prediction_forecast',
    operation: 'createVaultMarketPredictionForecast',
    description: `${PM}Record the user's forecast on a market (0 to 100 percent; no money). The one standing when trading closes is scored.`,
    inputSchema: { type: 'object', properties: { marketId: MARKET_ID, probabilityPercent: { type: 'number', minimum: 0, maximum: 100, description: 'Chance it comes true, percent.' }, note: { type: 'string', description: 'Why (optional).' } }, required: ['marketId', 'probabilityPercent'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/forecasts', args),
  },
  {
    name: 'get_vault_prediction_market_forecasts',
    operation: 'getVaultMarketPredictionMarketForecast',
    description: `${PM}How many people forecast a market and their median probability.`,
    inputSchema: { type: 'object', properties: { marketId: MARKET_ID }, required: ['marketId'], additionalProperties: false },
    handler: (args) => {
      const { marketId } = args as { marketId: string };
      return apiGet(`/v1/vault-markets/predictions/markets/${enc(marketId)}/forecasts`, {});
    },
  },
  {
    name: 'get_hub_vault_prediction_leaderboard',
    operation: 'getVaultMarketPredictionLeaderboard',
    description: `${PM}Opt-in forecaster leaderboards by P&L, accuracy or Brier score (0 best), for a week, a month or all time.`,
    inputSchema: {
      type: 'object',
      properties: {
        period: { type: 'string', enum: ['week', 'month', 'all'], description: 'Default month.' },
        metric: { type: 'string', enum: ['pnl', 'accuracy', 'brier'], description: 'Default pnl.' },
        venue: { type: 'string', enum: ['live', 'paper'], description: 'live (default) or paper (practice board).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many rows (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/predictions/leaderboard', args),
  },
  {
    name: 'get_vault_prediction_forecaster',
    operation: 'getVaultMarketPredictionForecasterById',
    description: `${PM}A public forecaster's page: scores, open sides (never sizes), recent settled calls.`,
    inputSchema: { type: 'object', properties: { forecasterId: FORECASTER_ID }, required: ['forecasterId'], additionalProperties: false },
    handler: (args) => {
      const { forecasterId } = args as { forecasterId: string };
      return apiGet(`/v1/vault-markets/predictions/forecasters/${enc(forecasterId)}`, {});
    },
  },
  {
    name: 'follow_vault_prediction_forecaster',
    operation: 'createVaultMarketPredictionForecasterFollow',
    description: `${PM}Follow a public forecaster: alerts when they open a position or forecast. Copy-watch only; never trades.`,
    inputSchema: { type: 'object', properties: { forecasterId: FORECASTER_ID }, required: ['forecasterId'], additionalProperties: false },
    handler: (args) => {
      const { forecasterId } = args as { forecasterId: string };
      return apiPost(`/v1/vault-markets/predictions/forecasters/${enc(forecasterId)}/follow`, {});
    },
  },
  {
    name: 'unfollow_vault_prediction_forecaster',
    operation: 'deleteVaultMarketPredictionForecasterFollow',
    description: `${PM}Stop following a forecaster.`,
    inputSchema: { type: 'object', properties: { forecasterId: FORECASTER_ID }, required: ['forecasterId'], additionalProperties: false },
    handler: (args) => {
      const { forecasterId } = args as { forecasterId: string };
      return apiDelete(`/v1/vault-markets/predictions/forecasters/${enc(forecasterId)}/follow`);
    },
  },
  {
    name: 'list_vault_prediction_following',
    operation: 'listVaultMarketPredictionFollowing',
    description: `${PM}The forecasters the user follows.`,
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/predictions/following', {}),
  },

  /* ── History ── */
  {
    name: 'get_hub_vault_prediction_history',
    operation: 'getVaultMarketPredictionMarketHistory',
    description: `${PM}A market's probability over time (display only), candles on the Yes price, volume and open interest.`,
    inputSchema: {
      type: 'object',
      properties: {
        marketId: MARKET_ID,
        range: { type: 'string', enum: ['1d', '1w', '1m', 'all'], description: 'Default 1w.' },
        venue: { type: 'string', enum: ['live', 'paper'], description: 'live (default) or paper.' },
        maxPoints: { type: 'integer', minimum: 10, maximum: 2000, description: 'Most points (default 500).' },
      },
      required: ['marketId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { marketId, ...q } = args as { marketId: string };
      return apiGet(`/v1/vault-markets/predictions/markets/${enc(marketId)}/history`, q);
    },
  },
  {
    name: 'list_vault_prediction_trades',
    operation: 'getVaultMarketPredictionMarketTrade',
    description: `${PM}A market's trade tape, newest first (anonymous). Page with before = the last seq.`,
    inputSchema: {
      type: 'object',
      properties: {
        marketId: MARKET_ID,
        venue: { type: 'string', enum: ['live', 'paper', 'all'], description: 'Default all.' },
        before: { type: 'integer', minimum: 1, description: 'Only trades before this seq.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many (default 50).' },
      },
      required: ['marketId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { marketId, ...q } = args as { marketId: string };
      return apiGet(`/v1/vault-markets/predictions/markets/${enc(marketId)}/trades`, q);
    },
  },

  /* ── Orders ── */
  {
    name: 'amend_vault_prediction_order',
    operation: 'createVaultMarketPredictionOrderAmend',
    description: `${PM}Change a resting order's price (in its own terms) and/or whole size. It keeps its queue place only when the size goes down at the same price.${LIVE}`,
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'The order id.' },
        priceCents: { type: 'integer', minimum: 1, maximum: 99, description: 'New price, cents.' },
        quantity: { type: 'integer', minimum: 1, description: 'New whole size, filled part included.' },
      },
      required: ['orderId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { orderId, ...change } = args as { orderId: string };
      return apiPost(`/v1/vault-markets/predictions/orders/${enc(orderId)}/amend`, change);
    },
  },
  {
    name: 'place_vault_prediction_orders_batch',
    operation: 'createVaultMarketPredictionOrderBatch',
    description: `${PM}Place up to 20 orders at once; each answers on its own.${LIVE}`,
    inputSchema: { type: 'object', properties: { orders: { type: 'array', minItems: 1, maxItems: 20, items: ORDER, description: 'The orders.' } }, required: ['orders'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/orders/batch', args),
  },
  {
    name: 'cancel_vault_prediction_orders_batch',
    operation: 'createVaultMarketPredictionOrderBatchCancel',
    description: `${PM}Cancel up to 20 orders at once; each answers on its own.`,
    inputSchema: { type: 'object', properties: { orderIds: { type: 'array', minItems: 1, maxItems: 20, items: { type: 'string' }, description: 'The order ids.' } }, required: ['orderIds'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/orders/batch-cancel', args),
  },
  {
    name: 'close_vault_prediction_position',
    operation: 'createVaultMarketPredictionPositionClose',
    description: `${PM}Close a position: cancel the user's resting sells there and sell everything held now (market) or at priceCents.${LIVE}`,
    inputSchema: { type: 'object', properties: { marketId: MARKET_ID, venue: VENUE, priceCents: { type: 'integer', minimum: 1, maximum: 99, description: 'Sell at this limit instead of the market (cents).' } }, required: ['marketId'], additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/positions/close', args),
  },
  {
    name: 'close_all_vault_prediction_positions',
    operation: 'createVaultMarketPredictionPositionCloseAll',
    description: `${PM}Sell all: close every open position on a venue, or one event's.${LIVE}`,
    inputSchema: { type: 'object', properties: { venue: VENUE, eventId: { type: 'string', description: 'Only this event\'s positions.' } }, additionalProperties: false },
    handler: (args) => apiPost('/v1/vault-markets/predictions/positions/close-all', args),
  },
];

// Renamed so no tool name here is also a @crossly/buyer-mcp tool on another endpoint; the old names stay one
// release (src/deprecations.ts).
vaultMarketsPredictionsQ1Tools.push(
  ...deprecatedAliases(vaultMarketsPredictionsQ1Tools, [
    { name: 'get_vault_prediction_event', replacedBy: 'get_hub_vault_prediction_event' },
    { name: 'list_vault_prediction_comments', replacedBy: 'list_hub_vault_prediction_comments' },
    { name: 'get_vault_prediction_leaderboard', replacedBy: 'get_hub_vault_prediction_leaderboard' },
    { name: 'get_vault_prediction_history', replacedBy: 'get_hub_vault_prediction_history' },
  ]),
);
