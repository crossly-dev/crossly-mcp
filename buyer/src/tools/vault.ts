import { apiGet } from '../api.js';
import { ToolDef } from './types.js';
import { vaultSharesPlusTools } from './vault-shares-plus.js';

/**
 * Vault Markets tools — "what is my vault worth", read only.
 *
 * For an agent holding the person's buyer token. Every tool is a GET: none
 * places an order, takes an Instant Exit, lends or sells. Selling happens on
 * Crossly with the person present; never tell someone you sold or listed
 * anything for them.
 *
 * How to report the numbers honestly:
 *   - Value AT THE MARKS and the SELL-NOW estimate are different answers.
 *     Report them separately; never present the mark value as cash in hand.
 *   - A mark of quality C is indicative (few recent trades): say so. Quality
 *     "none" means no market price; such units count at nothing.
 *   - Money is in cents of US dollars.
 */
export const vaultTools: ToolDef[] = [
  {
    name: 'get_my_vault_worth',
    description:
      "What the person's Crossly vault is worth right now. Returns valueCents (cents of US dollars, at the market prices; " +
      'marks come only from trades on the order book), split into marks.reliableCents (A/B marks) and marks.indicativeCents ' +
      '(C marks, few recent trades) with marks.unmarkedUnits (no price yet, counted at nothing); costCents and pnlCents; ' +
      "today (change against yesterday's close); and sellNow, a SEPARATE estimate of what the units free to sell would fetch " +
      "from the bids resting on the book now, down to each item's Instant Exit floor. Repeat the `note` fields; do not blend " +
      'the two numbers. Read only. Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/vault-markets/worth'),
  },
  {
    name: 'list_my_vault_holdings',
    description:
      'Every unit the person holds in the Crossly vault, each at its market price in cents of US dollars with the mark quality ' +
      '("A" or "B" reliable, "C" indicative, "none" no price), cost, P&L and where it stands (stored, listed, lent, pledged, at ' +
      'the grader). meta.totals sums them; meta.onLoan lists units they lent out. Read only. Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/vault-markets/holdings'),
  },
  {
    name: 'get_my_vault_history',
    description:
      "The person's Vault Markets value by day at the marks (oldest first, today live) in cents of US dollars, and today's " +
      "change against yesterday's close. Read only. Requires buyer:orders:read.",
    inputSchema: {
      type: 'object',
      properties: {
        days: { type: 'integer', minimum: 1, maximum: 1825, default: 90, description: 'How many days back to chart (1-1825). Default 90.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { days } = args as { days?: number };
      return apiGet('/v1/buyer/vault-markets/history', { days });
    },
  },
  {
    name: 'list_my_vault_watchlist',
    description:
      'The vault items (book keys) the person watches, each with its mark in cents of US dollars and the mark quality, the ' +
      '24 hour and 7 day change in basis points, and the last 30 daily marks. Read only. Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/vault-markets/watchlist'),
  },
  {
    name: 'list_my_instant_exit_quotes',
    description:
      'Instant Exit quotes for everything the person holds in the vault, one per item: the best resting bid in cents of US ' +
      'dollars (their own bids left out), its share of the mark, the bid levels, units held and which unit ids are free to sell, ' +
      'and `reason` when an item cannot be sold instantly (paused, trades in call auctions, no bid, bid under the floor). A ' +
      'quote only: this tool sells nothing and nothing is reserved. Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/vault-markets/instant-exit'),
  },
  {
    name: 'get_my_instant_exit_quote',
    description:
      'The Instant Exit quote for ONE vault unit the person holds: best resting bid in cents of US dollars, share of the mark, ' +
      'and whether it can be sold now (and why not). A quote only; sells nothing. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: {
        vaultItemId: { type: 'string', format: 'uuid', description: 'The vault unit id (the `id` from list_my_vault_holdings, or one of `sellableUnitIds`).' },
      },
      required: ['vaultItemId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { vaultItemId } = args as { vaultItemId: string };
      return apiGet(`/v1/buyer/vault-markets/instant-exit/${encodeURIComponent(vaultItemId)}`);
    },
  },
  {
    name: 'list_vault_indexes',
    description:
      "Crossly indexes over vault items (per category, per brand, curated, composite, segment, and the person's own), each with " +
      'its level now (base 1000 at inception) and change since the last daily close in basis points. Valued only from the order ' +
      "book's marks; `value` is null with a `notice` when an index has too few trades to publish. Requires buyer:catalog:read.",
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['category', 'brand', 'curated', 'custom', 'composite', 'segment'],
          description: 'Only one kind: "category", "brand", "curated", "custom" (their own), "composite" or "segment". Omit for all.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { kind } = args as { kind?: string };
      return apiGet('/v1/buyer/vault-markets/indexes', { kind });
    },
  },
  {
    name: 'get_vault_index',
    description:
      'One Crossly index with its published daily closes (oldest first) and its level now. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        slug: { type: 'string', description: 'The index slug, from list_vault_indexes.' },
        days: { type: 'integer', minimum: 1, maximum: 1825, default: 365, description: 'How many days of closes (1-1825). Default 365.' },
      },
      required: ['slug'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { slug, days } = args as { slug: string; days?: number };
      return apiGet(`/v1/buyer/vault-markets/indexes/${encodeURIComponent(slug)}`, { days });
    },
  },
  {
    name: 'get_my_vault_shares',
    description:
      'Vault Shares the person owns: fractional shares of vaulted items (each item its own Reg A+ series at a registered venue), ' +
      'with shares and percent of each item, cost, implied value at the last share price (display only, never a mark), their ' +
      'offering subscriptions and payouts. Read only. Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/vault-markets/shares'),
  },
  {
    name: 'list_vault_share_series',
    description:
      'Vault Shares series, open offerings first, then trading: terms, offering progress, last share price and implied item value ' +
      '(display only), and the person’s holding. Read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['proposed', 'qualifying', 'offering', 'closing', 'lockup', 'trading', 'exit_pending', 'wound_up', 'failed'],
          description: 'Only series in this state: "offering" = primary sale open, "lockup" = closed, not trading yet, "trading" = share book open, "exit_pending" = the item is being sold, "wound_up" = paid out, "failed" = did not proceed; "proposed", "qualifying" and "closing" are the steps around the offering. Omit for all.',
        },
        bookKey: { type: 'string', description: 'Only series of this item: a book key variantId:condition:gradeKey.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many series (1-200). Default 50.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { status, bookKey, limit } = args as { status?: string; bookKey?: string; limit?: number };
      return apiGet('/v1/buyer/vault-markets/shares/series', { status, bookKey, limit });
    },
  },
  {
    name: 'get_vault_share_series',
    description:
      'One Vault Shares series: the offering, the share book depth, the latest fills, holders as share percentages (nobody named) ' +
      'and buyouts. Read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: { seriesId: { type: 'string', description: 'The series id (uuid), from list_vault_share_series.' } },
      required: ['seriesId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { seriesId } = args as { seriesId: string };
      return apiGet(`/v1/buyer/vault-markets/shares/series/${encodeURIComponent(seriesId)}`);
    },
  },
  // Round 13 fractional options: market data (buyer:catalog:read) and your own positions (buyer:orders:read). Read only.
  {
    name: 'list_vault_option_series',
    description:
      'Fractional options series on Crossly prices: Crossly indexes, and tier A item keys with 90 days of reliable marks. Underlying, status and eligibility. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['active', 'all'], description: 'active (default) or all.' } },
      additionalProperties: false,
    },
    handler: (args) => {
      const { status } = args as { status?: string };
      return apiGet('/v1/buyer/vault-markets/options/series', { status });
    },
  },
  {
    name: 'get_vault_option_chain',
    description:
      'The option chain for an underlying: expiries, and for one expiry each strike call and put with bid / ask, last, open interest, theoretical price, implied vol (display only) and Greeks. Prices are cents per contract. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        underlying: { type: 'string', description: 'An index slug or an item book key variantId:condition:gradeKey.' },
        expiry: { type: 'string', description: 'Expiry day YYYY-MM-DD; default the nearest.' },
      },
      required: ['underlying'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { underlying, expiry } = args as { underlying: string; expiry?: string };
      return apiGet(`/v1/buyer/vault-markets/options/chain/${encodeURIComponent(underlying)}`, { expiry });
    },
  },
  {
    name: 'get_vault_option_implied_vol',
    description:
      'The at-the-money implied vol of the nearest expiry on an underlying, for display: derived from the options book, never a mark. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: { underlying: { type: 'string', description: 'An index slug or an item book key.' } },
      required: ['underlying'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { underlying } = args as { underlying: string };
      return apiGet(`/v1/buyer/vault-markets/options/iv/${encodeURIComponent(underlying)}`);
    },
  },
  {
    name: 'list_my_vault_option_positions',
    description:
      'Your fractional options positions: signed milli-contracts, average price, mark, P&L in cents and Greeks. Read only. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['open', 'all'], description: 'open (default) or all.' } },
      additionalProperties: false,
    },
    handler: (args) => {
      const { status } = args as { status?: string };
      return apiGet('/v1/buyer/vault-markets/options/positions', { status });
    },
  },
  // Round 14 options: strategies, analytics (market data) and your strategies, risk and notices. Read only.
  {
    name: 'list_vault_option_strategies',
    description: 'The options strategies (vertical, calendar, diagonal, straddle, strangle, butterfly, iron condor, collar): how many strikes and expiries each takes and what it does. Read only. Requires buyer:catalog:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/buyer/vault-markets/options/strategies'),
  },
  {
    name: 'get_vault_options_analytics',
    description: 'Options analytics on an underlying: vol surface and smile, IV rank and percentile, open interest and volume, put/call ratios, the expected move and historical vol. Derived, display only, never a mark. Read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        underlying: { type: 'string', description: 'Index slug, item book key or Vault Shares series id.' },
        expiry: { type: 'string', description: 'The expiry whose smile to show (YYYY-MM-DD); default the nearest.' },
      },
      required: ['underlying'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { underlying, expiry } = args as { underlying: string; expiry?: string };
      return apiGet(`/v1/buyer/vault-markets/options/analytics/${encodeURIComponent(underlying)}`, { expiry });
    },
  },
  {
    name: 'get_my_vault_options_risk',
    description: 'Your options portfolio Greeks, a scenario P&L (price, vol and days) and the beta-weighted delta against an index. Read only. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: {
        book: { type: 'string', enum: ['live', 'practice'], description: 'Live positions (default) or the practice book.' },
        priceShift: { type: 'number', minimum: -0.5, maximum: 0.5, description: 'Underlying move as a share (0.1 = +10%).' },
        volShift: { type: 'number', minimum: -0.5, maximum: 1, description: 'Vol move as a share of each vol.' },
        daysForward: { type: 'integer', minimum: 0, maximum: 90, description: 'Days to pass.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/buyer/vault-markets/options/risk', args as Record<string, unknown>),
  },
  {
    name: 'list_my_vault_option_strategies',
    description: 'Your options strategies (one net price for every leg): legs, net per unit in cents, filled size, status. Read only. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: { status: { type: 'string', enum: ['working', 'done', 'all'], description: 'working (default), done or all.' } },
      additionalProperties: false,
    },
    handler: (args) => {
      const { status } = args as { status?: string };
      return apiGet('/v1/buyer/vault-markets/options/combos', { status });
    },
  },
  {
    name: 'list_my_vault_option_notices',
    description: 'Your options notices: expiry warnings, auto-closes, exercises, assignments, expiries worthless and rolls. Read only. Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many.' } }, additionalProperties: false },
    handler: (args) => {
      const { limit } = args as { limit?: number };
      return apiGet('/v1/buyer/vault-markets/options/notices', { limit });
    },
  },
  {
    name: 'list_vault_prediction_markets',
    description:
      '"Will it hit?" prediction markets on Crossly prices (yes/no contracts that pay $1 if true): strike, expiry, best Yes bid and ask in cents, and the probability (the market’s own price, display only). Read only; the user trades on the site. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        bookKey: { type: 'string', description: 'Only markets on this vault key (variantId:condition:gradeKey).' },
        index: { type: 'string', description: 'Only markets on this index (its slug, from list_vault_indexes).' },
        status: { type: 'string', enum: ['open', 'closed', 'settled', 'all'], description: 'Market status (default open).' },
        q: { type: 'string', description: 'Text in the market title.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many, 1 to 200 (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { bookKey, index, status, q, limit } = args as { bookKey?: string; index?: string; status?: string; q?: string; limit?: number };
      return apiGet('/v1/buyer/vault-markets/predictions/markets', { bookKey, index, status, q, limit });
    },
  },
  {
    name: 'get_vault_prediction_market',
    description:
      'One prediction market: terms, the Yes ladder (live and practice, cents), recent trades, settlement history with hashes, and the series rules. Read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: { marketId: { type: 'string', description: 'The market id, from list_vault_prediction_markets.' } },
      required: ['marketId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { marketId } = args as { marketId: string };
      return apiGet(`/v1/buyer/vault-markets/predictions/markets/${encodeURIComponent(marketId)}`);
    },
  },
  {
    name: 'list_my_prediction_positions',
    description:
      'The person’s prediction-market positions (practice and live): side, contracts, cost and value in cents, payout or refund once settled. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: {
        venue: { type: 'string', enum: ['paper', 'live', 'all'], description: 'Practice (play money), live (real money) or all (default).' },
        status: { type: 'string', enum: ['open', 'settled', 'all'], description: 'Open, settled or all (default).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { venue, status } = args as { venue?: string; status?: string };
      return apiGet('/v1/buyer/vault-markets/predictions/positions', { venue, status });
    },
  },
  {
    name: 'get_vault_predictions_board',
    description:
      'The busiest open prediction markets and their odds (the Trading Floor board). Anonymous and read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 50, description: 'How many rows, 1 to 50 (default 12).' } },
      additionalProperties: false,
    },
    handler: (args) => {
      const { limit } = args as { limit?: number };
      return apiGet('/v1/buyer/vault-markets/predictions/board', { limit });
    },
  },
  {
    name: 'get_vault_prediction_history',
    description:
      'A prediction market’s probability over time (the market’s own price, display only), candles on the Yes price, volume and open interest. Read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        marketId: { type: 'string', description: 'The market id, from list_vault_prediction_markets.' },
        range: { type: 'string', enum: ['1d', '1w', '1m', 'all'], description: 'How far back (default 1w).' },
        venue: { type: 'string', enum: ['live', 'paper'], description: 'The live book (default) or the practice book.' },
      },
      required: ['marketId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { marketId, range, venue } = args as { marketId: string; range?: string; venue?: string };
      return apiGet(`/v1/buyer/vault-markets/predictions/markets/${encodeURIComponent(marketId)}/history`, { range, venue });
    },
  },
  {
    name: 'get_vault_prediction_event',
    description:
      'One expiry of a prediction series: its markets, the person’s holdings in each and the real worst and best case of those holdings together. Read only. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: {
        eventId: { type: 'string', description: 'The event id (a market’s eventId).' },
        venue: { type: 'string', enum: ['paper', 'live'], description: 'Practice (default) or live holdings.' },
      },
      required: ['eventId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { eventId, venue } = args as { eventId: string; venue?: string };
      return apiGet(`/v1/buyer/vault-markets/predictions/events/${encodeURIComponent(eventId)}`, { venue });
    },
  },
  {
    name: 'get_vault_prediction_leaderboard',
    description:
      'Opt-in prediction forecaster leaderboards by P&L, accuracy or Brier score, for a week, a month or all time. Read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        period: { type: 'string', enum: ['week', 'month', 'all'], description: 'Default month.' },
        metric: { type: 'string', enum: ['pnl', 'accuracy', 'brier'], description: 'Default pnl.' },
        venue: { type: 'string', enum: ['live', 'paper'], description: 'The live board (default) or the practice board.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { period, metric, venue } = args as { period?: string; metric?: string; venue?: string };
      return apiGet('/v1/buyer/vault-markets/predictions/leaderboard', { period, metric, venue });
    },
  },
  {
    name: 'list_vault_prediction_comments',
    description:
      'A prediction market’s (or series’) discussion thread, newest first with replies. Read only. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        marketId: { type: 'string', description: 'The market (give this or seriesId).' },
        seriesId: { type: 'string', description: 'The series (give this or marketId).' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { marketId, seriesId } = args as { marketId?: string; seriesId?: string };
      return apiGet('/v1/buyer/vault-markets/predictions/comments', { marketId, seriesId });
    },
  },
  // Round 14 Vault Shares reads: drops, baskets, history, perks, auto-invest, gifts (vault-shares-plus.ts).
  ...vaultSharesPlusTools,
];
