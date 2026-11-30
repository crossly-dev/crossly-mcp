import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';
import { deprecatedAliases } from '../deprecations.js';

/**
 * Vault Shares (api routes/v1/write/vault-markets-shares.ts): fractional
 * shares of one vaulted, authenticated, insured item. Each item is its own
 * series of a Reg A+ Tier 2 series LLC, offered through a registered
 * broker-dealer (partner mode) or with Crossly as the ATS / broker-dealer
 * (self mode); every dollar and share sits at the venue in the investor's own
 * name. Without a venue everything runs on paper (play money). A share price
 * times the share count is an implied item value for display only, never a
 * mark. Shares are never collateral, lent or shorted. Money is integer cents of
 * US dollars; quantities are whole shares.
 */
const SERIES_ID = { type: 'string', description: 'The Vault Shares series id (uuid), from list_vault_share_series.' } as const;
const REQUEST_ID = { type: 'string', description: 'Your own id for this call (8-80 characters): a retry with the same id never acts twice.' } as const;
const NONE: ToolDef['inputSchema'] = { type: 'object', properties: {}, additionalProperties: false };
const ONE = (key: string, spec: { type: 'string'; description: string }): ToolDef['inputSchema'] => ({ type: 'object', properties: { [key]: spec }, required: [key], additionalProperties: false });

const q = (args: Record<string, unknown>) => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null));
const e = (s: string) => encodeURIComponent(s);

const ORDER_PROPS = {
  side: { type: 'string', enum: ['buy', 'sell'], description: 'buy = acquire shares; sell = sell shares you hold (never short).' },
  type: { type: 'string', enum: ['limit', 'market'], description: 'limit = at limitCents or better; market = immediate-or-cancel inside a 10% band around the reference price.' },
  tif: { type: 'string', enum: ['gtc', 'gtd', 'ioc'], description: 'Time in force: gtc = until cancelled; gtd = until expiresAt (at most 90 days); ioc = fill now or cancel the rest. Default gtc for limit, ioc for market.' },
  shares: { type: 'integer', minimum: 1, maximum: 100000, description: 'Whole shares. Give this or amountCents.' },
  amountCents: { type: 'integer', minimum: 100, description: 'A buy by dollar amount, in cents: turned into the most whole shares it can pay for at its limit, with fees.' },
  limitCents: { type: 'integer', minimum: 1, maximum: 10000000, description: 'Limit price, integer cents a share (limit orders).' },
  expiresAt: { type: 'string', description: 'ISO date-time a good-till-date order expires.' },
  postOnly: { type: 'boolean', description: 'Refuse the order rather than let it take liquidity (rests on the book only).' },
} as const;

export const vaultMarketsSharesTools: ToolDef[] = [
  {
    name: 'get_vault_shares_rules',
    operation: 'getVaultMarketShare',
    description: 'Vault Shares at a glance: the venue mode in force (self = Crossly as the registered venue, partner = a broker-dealer, paper = practice only) and the env it still needs, the rules (about $5 a share, 100-100,000 shares, originator keeps 0-50%, 3% origination, maker 0 / taker 100 bps, 90-day lockup, buyouts at the mark x 1.10 with a two-thirds vote) and the disclosure.',
    inputSchema: NONE,
    handler: () => apiGet('/v1/vault-markets/shares'),
  },
  {
    name: 'list_hub_vault_share_series',
    operation: 'listVaultMarketShareSeries',
    description: 'Vault Shares series: open offerings first, then trading, then the rest. Each with its terms, progress, last share price, implied item value (display only, never a mark) and your holding.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['proposed', 'qualifying', 'offering', 'closing', 'lockup', 'trading', 'exit_pending', 'wound_up', 'failed'], description: 'Only series in this state: offering = primary sale open; lockup = closed, not trading yet; trading = share book open; exit_pending = the item is being sold; wound_up = paid out; failed = did not proceed; proposed/qualifying/closing = before or between those.' },
        bookKey: { type: 'string', description: 'Only series of this item: a book key variantId:condition:gradeKey.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many, 1-200; default 50.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/shares/series', q(args)),
  },
  {
    name: 'get_hub_vault_share_series',
    operation: 'getVaultMarketShareSery',
    description: 'One Vault Shares series: the offering, the share book depth, the latest fills, holders as share percentages (nobody named), buyouts and your vote, your orders and subscriptions.',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiGet(`/v1/vault-markets/shares/series/${e(String((args as Record<string, unknown>).seriesId))}`),
  },
  {
    name: 'get_vault_share_book',
    operation: 'getVaultMarketShareSeryBook',
    description: 'A series’ share book: whole shares per price level (integer cents a share), best first.',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiGet(`/v1/vault-markets/shares/series/${e(String((args as Record<string, unknown>).seriesId))}/book`),
  },
  {
    name: 'get_vault_share_tape',
    operation: 'listVaultMarketShareSeryTape',
    description: 'The latest fills on a series’ share book, newest first, with which side made the market.',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiGet(`/v1/vault-markets/shares/series/${e(String((args as Record<string, unknown>).seriesId))}/tape`),
  },
  {
    name: 'get_my_hub_vault_shares',
    operation: 'getVaultMarketShareMe',
    description: 'Your Vault Shares: shares and percent of each item, cost, implied value at the last share price, your subscriptions and the payouts you were sent.',
    inputSchema: NONE,
    handler: () => apiGet('/v1/vault-markets/shares/me'),
  },
  {
    name: 'get_vault_share_world_tiles',
    operation: 'listVaultMarketShareWorld',
    description: 'The world vault home’s fractional tiles: each item you own a share of, captioned "you own 3.2%".',
    inputSchema: NONE,
    handler: () => apiGet('/v1/vault-markets/shares/world'),
  },
  {
    name: 'list_my_vault_share_subscriptions',
    operation: 'listVaultMarketShareSubscriptions',
    description: 'Your Vault Shares offering subscriptions, newest first: pending, escrowed, allocated, refunded.',
    inputSchema: NONE,
    handler: () => apiGet('/v1/vault-markets/shares/subscriptions'),
  },
  {
    name: 'get_vault_shares_investor',
    operation: 'getVaultMarketShareInvestor',
    description: 'Your Vault Shares investor account at the venue in force: status, the investor terms you accepted, and your Reg A+ limit for one offering.',
    inputSchema: NONE,
    handler: () => apiGet('/v1/vault-markets/shares/investor'),
  },
  {
    name: 'open_vault_shares_investor',
    operation: 'createVaultMarketShareInvestor',
    description: 'Open or update your Vault Shares investor account: accept the current investor terms and state accredited status or your annual income and net worth (non-accredited investors may put up to 10% of the greater of the two into one offering). Needs a verified ID.',
    inputSchema: {
      type: 'object',
      properties: {
        acceptTerms: { type: 'string', description: 'The investor terms version in force, from get_vault_shares_investor.' },
        accredited: { type: 'boolean', description: 'You are an accredited investor (no Reg A+ limit).' },
        annualIncomeCents: { type: 'integer', minimum: 0, description: 'Your annual income, in cents.' },
        netWorthCents: { type: 'integer', minimum: 0, description: 'Your net worth excluding your home, in cents.' },
      },
      required: ['acceptTerms'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/shares/investor', args),
  },
  {
    name: 'preview_vault_shares_fractionalize',
    operation: 'getVaultMarketSharePreview',
    description: 'Fractionalize instead: whether one of your vault units can become a Vault Shares series now (stored, tier A or B market, reliable mark of $1,000+, declared and insured, free) and the offering terms it would get.',
    inputSchema: {
      type: 'object',
      properties: {
        vaultItemId: { type: 'string', description: 'Your vault unit (uuid).' },
        retainedShares: { type: 'integer', minimum: 0, description: 'Shares you would keep (0-50%).' },
        minRaiseShares: { type: 'integer', minimum: 1, description: 'Shares that must sell for the offering to close (at least half of all shares).' },
        days: { type: 'integer', minimum: 7, maximum: 60, description: 'Offering length in days, 7-60.' },
      },
      required: ['vaultItemId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/shares/preview', q(args)),
  },
  {
    name: 'propose_vault_share_series',
    operation: 'createVaultMarketShareSery',
    description: 'Propose a Vault Shares series for one of your vault units. Ops then qualify it (valuation statement), attach the qualified offering circular and open the offering. With no venue registered it is a practice series.',
    inputSchema: {
      type: 'object',
      properties: {
        vaultItemId: { type: 'string', description: 'Your vault unit (uuid).' },
        retainedShares: { type: 'integer', minimum: 0, description: 'Shares you keep (0-50% of all shares).' },
        minRaiseShares: { type: 'integer', minimum: 1, description: 'Shares that must sell for the offering to close; default every offered share.' },
        days: { type: 'integer', minimum: 7, maximum: 60, description: 'Offering length in days, 7-60; default 30.' },
        reserveCents: { type: 'integer', minimum: 0, description: 'Reserve in CENTS: a whole-item bid at or above this sells the item; at least the offering valuation x 1.10, default x 1.25.' },
        requestId: REQUEST_ID,
      },
      required: ['vaultItemId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/shares/series', args),
  },
  {
    name: 'withdraw_vault_share_proposal',
    operation: 'createVaultMarketShareSeryWithdrawProposal',
    description: 'Withdraw your own Vault Shares proposal before its offering opens.',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiPost(`/v1/vault-markets/shares/series/${e(String((args as Record<string, unknown>).seriesId))}/withdraw-proposal`, {}),
  },
  {
    name: 'subscribe_vault_shares',
    operation: 'createVaultMarketShareSerySubscribe',
    description: 'Subscribe for whole shares in an open Vault Shares offering at its fixed price. The money goes into the venue’s escrow in your own name and is refunded if the offering misses its minimum. Reg A+ limits apply.',
    inputSchema: {
      type: 'object',
      properties: {
        seriesId: SERIES_ID,
        shares: { type: 'integer', minimum: 1, maximum: 100000, description: 'Whole shares to subscribe for.' },
        jointVaultId: { type: 'string', description: 'Subscribe for a joint vault you have trade rights in (uuid).' },
        requestId: REQUEST_ID,
      },
      required: ['seriesId', 'shares'],
      additionalProperties: false,
    },
    handler: (args) => { const { seriesId, ...body } = args as { seriesId: string }; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/subscribe`, body); },
  },
  {
    name: 'cancel_vault_share_subscription',
    operation: 'createVaultMarketShareSubscriptionCancel',
    description: 'Cancel an escrowed Vault Shares subscription while its offering is still open; the escrow is refunded.',
    inputSchema: ONE('subscriptionId', { type: 'string', description: 'The subscription id (uuid).' }),
    handler: (args) => apiPost(`/v1/vault-markets/shares/subscriptions/${e(String((args as Record<string, unknown>).subscriptionId))}/cancel`, {}),
  },
  {
    name: 'list_my_vault_share_orders',
    operation: 'listVaultMarketShareOrders',
    description: 'Your Vault Shares share-book orders, newest first.',
    inputSchema: {
      type: 'object',
      properties: {
        seriesId: { type: 'string', description: 'Only orders on this series (uuid).' },
        open: { type: 'boolean', description: 'Only orders still working.' },
        limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many, 1-200.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/shares/orders', q(args)),
  },
  {
    name: 'place_vault_share_order',
    operation: 'createVaultMarketShareSeryOrder',
    description: 'Place an order on a Vault Shares share book (open after the 90-day lockup). Fees: maker 0, taker 100 bps plus the broker-dealer pass-through. Self-trades are prevented. Settles through the venue in your own name.',
    inputSchema: {
      type: 'object',
      properties: { seriesId: SERIES_ID, ...ORDER_PROPS, requestId: REQUEST_ID, jointVaultId: { type: 'string', description: 'Trade for a joint vault you have trade rights in (uuid).' } },
      required: ['seriesId', 'side', 'type'],
      additionalProperties: false,
    },
    handler: (args) => { const { seriesId, ...body } = args as { seriesId: string }; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/orders`, body); },
  },
  {
    name: 'cancel_vault_share_order',
    operation: 'createVaultMarketShareOrderCancel',
    description: 'Cancel one of your open Vault Shares share-book orders.',
    inputSchema: ONE('orderId', { type: 'string', description: 'The order id (uuid).' }),
    handler: (args) => apiPost(`/v1/vault-markets/shares/orders/${e(String((args as Record<string, unknown>).orderId))}/cancel`, {}),
  },
  {
    name: 'offer_vault_share_buyout',
    operation: 'createVaultMarketShareSeryBuyout',
    description: 'Bid for the whole item behind a Vault Shares series (at least the mark x 1.10). The bid is escrowed, then holders vote by shares: two-thirds yes accepts, a majority against rejects, 14 days with no majority against accepts. Accepted, the item is yours and the price is paid out pro rata after storage and insurance.',
    inputSchema: {
      type: 'object',
      properties: { seriesId: SERIES_ID, offerCents: { type: 'integer', minimum: 1, description: 'Your bid for the whole item, in cents.' }, requestId: REQUEST_ID },
      required: ['seriesId', 'offerCents'],
      additionalProperties: false,
    },
    handler: (args) => { const { seriesId, ...body } = args as { seriesId: string }; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/buyouts`, body); },
  },
  {
    name: 'vote_vault_share_buyout',
    operation: 'createVaultMarketShareBuyoutVote',
    description: 'Vote on a Vault Shares buyout with the shares you held when the vote opened. You can change your vote while it is open.',
    inputSchema: {
      type: 'object',
      properties: {
        buyoutId: { type: 'string', description: 'The buyout id (uuid), from get_vault_share_series.' },
        choice: { type: 'string', enum: ['yes', 'no'], description: 'yes = sell the whole item at the bid; no = keep it.' },
      },
      required: ['buyoutId', 'choice'],
      additionalProperties: false,
    },
    handler: (args) => { const { buyoutId, ...body } = args as { buyoutId: string }; return apiPost(`/v1/vault-markets/shares/buyouts/${e(buyoutId)}/vote`, body); },
  },
  {
    name: 'fund_vault_share_buyout',
    operation: 'createVaultMarketShareBuyoutFund',
    description: 'Your whole-unit bid reached a series’ reserve: fund the price through your investor account within 72 hours to buy the item from its holders (no vote).',
    inputSchema: ONE('buyoutId', { type: 'string', description: 'The reserve-sale purchase id (uuid).' }),
    handler: (args) => apiPost(`/v1/vault-markets/shares/buyouts/${e(String((args as Record<string, unknown>).buyoutId))}/fund`, {}),
  },
  {
    name: 'withdraw_vault_share_buyout',
    operation: 'createVaultMarketShareBuyoutWithdraw',
    description: 'Withdraw your Vault Shares buyout bid before its vote opens; the escrow is refunded.',
    inputSchema: ONE('buyoutId', { type: 'string', description: 'The buyout id (uuid).' }),
    handler: (args) => apiPost(`/v1/vault-markets/shares/buyouts/${e(String((args as Record<string, unknown>).buyoutId))}/withdraw`, {}),
  },
  {
    name: 'recombine_vault_shares',
    operation: 'createVaultMarketShareSeryRecombine',
    description: 'You hold every share of a series: take the item back whole into your vault. With withdrawSpeed it ships home at once (any receipt token is burned as it leaves).',
    inputSchema: {
      type: 'object',
      properties: { seriesId: SERIES_ID, withdrawSpeed: { type: 'string', enum: ['standard', 'expedited'], description: 'Ship it home at once: standard or express shipping. Omit to keep it in the vault.' } },
      required: ['seriesId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { seriesId, withdrawSpeed } = args as { seriesId: string; withdrawSpeed?: 'standard' | 'expedited' };
      return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/recombine`, withdrawSpeed ? { withdraw: { speed: withdrawSpeed } } : {});
    },
  },
  {
    name: 'get_vault_shares_paper_account',
    operation: 'getVaultMarketSharePaper',
    description: 'Your Vault Shares practice account (play money only, never real, never convertible): cash, practice holdings, open practice orders, recent practice fills.',
    inputSchema: NONE,
    handler: () => apiGet('/v1/vault-markets/shares/paper'),
  },
  {
    name: 'get_vault_shares_paper_book',
    operation: 'getVaultMarketSharePaperSeryBook',
    description: 'A series’ practice book: practice orders and the house quote 1% either side of the reference price.',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiGet(`/v1/vault-markets/shares/paper/series/${e(String((args as Record<string, unknown>).seriesId))}/book`),
  },
  {
    name: 'place_vault_shares_paper_order',
    operation: 'createVaultMarketSharePaperSeryOrder',
    description: 'Place a practice (play money) Vault Shares order with the same rules as the real share book.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, ...ORDER_PROPS }, required: ['seriesId', 'side', 'type'], additionalProperties: false },
    handler: (args) => { const { seriesId, ...body } = args as { seriesId: string }; return apiPost(`/v1/vault-markets/shares/paper/series/${e(seriesId)}/orders`, body); },
  },
  {
    name: 'cancel_vault_shares_paper_order',
    operation: 'createVaultMarketSharePaperOrderCancel',
    description: 'Cancel an open practice Vault Shares order.',
    inputSchema: ONE('orderId', { type: 'string', description: 'The practice order id (uuid).' }),
    handler: (args) => apiPost(`/v1/vault-markets/shares/paper/orders/${e(String((args as Record<string, unknown>).orderId))}/cancel`, {}),
  },
  {
    name: 'subscribe_vault_shares_paper',
    operation: 'createVaultMarketSharePaperSerySubscribe',
    description: 'Subscribe with play money to a practice Vault Shares offering.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, shares: { type: 'integer', minimum: 1, maximum: 100000, description: 'Whole practice shares.' } }, required: ['seriesId', 'shares'], additionalProperties: false },
    handler: (args) => { const { seriesId, ...body } = args as { seriesId: string }; return apiPost(`/v1/vault-markets/shares/paper/series/${e(seriesId)}/subscribe`, body); },
  },
  {
    name: 'reset_vault_shares_paper',
    operation: 'createVaultMarketSharePaperReset',
    description: 'Start the Vault Shares practice account over with fresh play money (once a day).',
    inputSchema: NONE,
    handler: () => apiPost('/v1/vault-markets/shares/paper/reset', {}),
  },
];

// Renamed so no tool name here is also a @crossly/buyer-mcp tool on another endpoint; the old names stay one
// release (src/deprecations.ts).
vaultMarketsSharesTools.push(
  ...deprecatedAliases(vaultMarketsSharesTools, [
    { name: 'list_vault_share_series', replacedBy: 'list_hub_vault_share_series' },
    { name: 'get_vault_share_series', replacedBy: 'get_hub_vault_share_series' },
    { name: 'get_my_vault_shares', replacedBy: 'get_my_hub_vault_shares' },
  ]),
);
