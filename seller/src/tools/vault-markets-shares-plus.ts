import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';
import { deprecatedAliases } from '../deprecations.js';

/**
 * Vault Shares round 14 (api routes/v1/write/vault-markets-shares-plus.ts),
 * part of vaultMarketsSharesTools: the drops calendar (Crossly One early
 * access moves when you may ask, never the price), recurring auto-invest in
 * whole shares, theme baskets (model portfolios of shares you own directly,
 * never a fund), gifts through the broker-dealer or transfer agent (a register
 * entry, never money), holder perks, and the full price history with
 * appraisals. Money is integer cents; quantities are whole shares.
 */
const SERIES_ID = { type: 'string', description: 'The Vault Shares series id (uuid), from list_vault_share_series or get_vault_share_drops.' } as const;
const REQUEST_ID = { type: 'string', description: 'Your own id for this call (8-80 characters): a retry with the same id never acts twice.' } as const;
const NONE: ToolDef['inputSchema'] = { type: 'object', properties: {}, additionalProperties: false };
const ONE = (key: string, spec: { type: 'string'; description: string }): ToolDef['inputSchema'] => ({ type: 'object', properties: { [key]: spec }, required: [key], additionalProperties: false });
const WEIGHTS = {
  type: 'array', description: 'Series with weights in basis points that add up to 10,000 (100%).',
  items: { type: 'object', properties: { seriesId: { type: 'string', description: 'Series id.' }, weightBps: { type: 'integer', minimum: 1, maximum: 10000, description: 'Weight in bps.' } }, required: ['seriesId', 'weightBps'] },
} as const;

const q = (args: Record<string, unknown>) => Object.fromEntries(Object.entries(args).filter(([, v]) => v !== undefined && v !== null));
const e = (s: unknown) => encodeURIComponent(String(s));
type A = Record<string, unknown>;

export const vaultMarketsSharesPlusTools: ToolDef[] = [
  {
    name: 'get_hub_vault_share_drops',
    operation: 'listVaultMarketShareDrops',
    description: 'The Vault Shares drops calendar: announced and open offerings, soonest first, each with its phase (announced, early_access, requests, open), the countdown, the allocation (first come, pro-rata, or a lottery with a per-person cap), your Crossly One early-access time (when you may ask, never a better price) and whether you asked to be told.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many drops, default 50.' } }, additionalProperties: false },
    handler: (args) => apiGet(`/v1/vault-markets/shares/drops`, q(args as A)),
  },
  {
    name: 'watch_vault_share_drop',
    operation: 'createVaultMarketShareSeryWatch',
    description: 'Ask to be told about a drop (kind notify: when your early access opens and when it opens to everyone), or join the waitlist of a sold-out first-come offering (kind waitlist, with the shares you want).',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, kind: { type: 'string', enum: ['notify', 'waitlist'], description: 'notify = tell me when it opens; waitlist = tell me when shares come back.' }, shares: { type: 'integer', minimum: 1, description: 'Waitlist: how many shares you want.' } }, required: ['seriesId', 'kind'], additionalProperties: false },
    handler: (args) => { const { seriesId, ...body } = args as A; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/watch`, q(body)); },
  },
  {
    name: 'unwatch_vault_share_drop',
    operation: 'createVaultMarketShareSeryUnwatch',
    description: 'Stop being told about a drop, or leave its waitlist.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, kind: { type: 'string', enum: ['notify', 'waitlist'], description: 'Which one to stop.' } }, required: ['seriesId', 'kind'], additionalProperties: false },
    handler: (args) => { const { seriesId, kind } = args as A; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/unwatch`, { kind }); },
  },
  {
    name: 'get_hub_vault_share_price_history',
    operation: 'getVaultMarketShareSeryHistory',
    description: 'A series’ full price history: OHLC candles of every share-book fill, the offering price, the change since the offering, and the appraisal history beside it. Share prices are display only, never a mark.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, interval: { type: 'string', enum: ['1h', '1d', '1w'], description: 'Candle size, default 1d.' } }, required: ['seriesId'], additionalProperties: false },
    handler: (args) => { const { seriesId, ...rest } = args as A; return apiGet(`/v1/vault-markets/shares/series/${e(seriesId)}/history`, q(rest)); },
  },
  {
    name: 'get_vault_share_appraisals',
    operation: 'listVaultMarketShareSeryAppraisals',
    description: 'The item’s appraisal history: the offering valuation, independent and insurance appraisals, any buyout or exit price.',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiGet(`/v1/vault-markets/shares/series/${e((args as A).seriesId)}/appraisals`),
  },
  {
    name: 'get_vault_share_updates',
    operation: 'listVaultMarketShareSeryUpdates',
    description: 'The item’s story, provenance, condition reports and news, newest first (holders also see holders-only updates).',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiGet(`/v1/vault-markets/shares/series/${e((args as A).seriesId)}/updates`),
  },
  {
    name: 'get_hub_vault_share_perks',
    operation: 'getVaultMarketShareSeryPerk',
    description: 'Your holder perks on a series: whether you hold it, your holder badge, the links to visit the item in the world vault room and in AR, viewing days with places left and your bookings.',
    inputSchema: ONE('seriesId', SERIES_ID),
    handler: (args) => apiGet(`/v1/vault-markets/shares/series/${e((args as A).seriesId)}/perks`),
  },
  {
    name: 'get_vault_share_holder_room',
    operation: 'getVaultMarketShareSeryRoom',
    description: 'The holder room of a series (shareholders only): posts under per-series aliases, never account names.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, before: { type: 'string', description: 'ISO date-time: posts before this (paging back).' } }, required: ['seriesId'], additionalProperties: false },
    handler: (args) => { const { seriesId, ...rest } = args as A; return apiGet(`/v1/vault-markets/shares/series/${e(seriesId)}/room`, q(rest)); },
  },
  {
    name: 'post_vault_share_holder_room',
    operation: 'createVaultMarketShareSeryRoom',
    description: 'Post in the holder room of a series you hold (up to 1,000 characters). Only on the user’s explicit request.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, body: { type: 'string', description: 'The post.' } }, required: ['seriesId', 'body'], additionalProperties: false },
    handler: (args) => { const { seriesId, body } = args as A; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/room`, { body }); },
  },
  {
    name: 'hide_vault_share_holder_post',
    operation: 'createVaultMarketShareRoomHide',
    description: 'Take down one of your own posts in a holder room. Only on the user’s explicit request.',
    inputSchema: { type: 'object', properties: { postId: { type: 'string', description: 'The post id (get_vault_share_holder_room).' }, reason: { type: 'string', description: 'Why (5-500 characters).' } }, required: ['postId', 'reason'], additionalProperties: false },
    handler: (args) => { const { postId, reason } = args as A; return apiPost(`/v1/vault-markets/shares/room/${e(postId)}/hide`, { reason }); },
  },
  {
    name: 'post_vault_share_update',
    operation: 'createVaultMarketShareSeryUpdate',
    description: 'Post an update on your own item’s series (you are its originator): kind story, provenance, condition, appraisal, exhibition or event. Holders are told. Only on the user’s explicit request.',
    inputSchema: {
      type: 'object',
      properties: {
        seriesId: SERIES_ID,
        kind: { type: 'string', enum: ['story', 'provenance', 'condition', 'appraisal', 'exhibition', 'event'], description: 'What the update is about.' },
        title: { type: 'string', description: 'A short title (3-160 characters).' },
        body: { type: 'string', description: 'The update (3-5,000 characters).' },
        mediaUrl: { type: 'string', description: 'An optional https link to a photo or document.' },
        holdersOnly: { type: 'boolean', description: 'Show it to shareholders only.' },
      },
      required: ['seriesId', 'kind', 'title', 'body'],
      additionalProperties: false,
    },
    handler: (args) => { const { seriesId, ...body } = args as A; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/updates`, q(body)); },
  },
  {
    name: 'book_vault_share_viewing',
    operation: 'createVaultMarketShareViewingBook',
    description: 'Book a place on a viewing day of an item you hold shares of (from get_vault_share_perks), with up to its guests. Bookings close a day before.',
    inputSchema: { type: 'object', properties: { dayId: { type: 'string', description: 'The viewing day id.' }, guests: { type: 'integer', minimum: 0, maximum: 2, description: 'Guests you bring.' } }, required: ['dayId'], additionalProperties: false },
    handler: (args) => { const { dayId, ...body } = args as A; return apiPost(`/v1/vault-markets/shares/viewings/${e(dayId)}/book`, q(body)); },
  },
  {
    name: 'cancel_vault_share_viewing',
    operation: 'createVaultMarketShareViewingBookingCancel',
    description: 'Cancel your viewing-day booking.',
    inputSchema: ONE('bookingId', { type: 'string', description: 'The booking id (myBooking.id in get_vault_share_perks).' }),
    handler: (args) => apiPost(`/v1/vault-markets/shares/viewing-bookings/${e((args as A).bookingId)}/cancel`, {}),
  },
  {
    name: 'list_my_hub_vault_share_gifts',
    operation: 'listVaultMarketShareGifts',
    description: 'Your Vault Shares gifts, sent and received, with where each stands.',
    inputSchema: NONE,
    handler: () => apiGet(`/v1/vault-markets/shares/gifts`),
  },
  {
    name: 'give_vault_shares',
    operation: 'createVaultMarketShareSeryGift',
    description: 'Give whole shares of a series to someone (@handle, email or user id). They are set aside until the person accepts (14 days); the broker-dealer or transfer agent then verifies them and moves the shares on the register. No money moves; your cost basis and holding date carry over. Only on the user’s explicit request.',
    inputSchema: { type: 'object', properties: { seriesId: SERIES_ID, to: { type: 'string', description: 'The recipient’s @handle, email or user id.' }, shares: { type: 'integer', minimum: 1, description: 'Whole shares to give.' }, message: { type: 'string', description: 'An optional note (up to 280 characters).' }, requestId: REQUEST_ID }, required: ['seriesId', 'to', 'shares'], additionalProperties: false },
    handler: (args) => { const { seriesId, ...body } = args as A; return apiPost(`/v1/vault-markets/shares/series/${e(seriesId)}/gifts`, q(body)); },
  },
  {
    name: 'respond_vault_share_gift',
    description: 'Accept or decline a gift offered to you, or cancel one you offered. Accepting needs your own verified investor account.',
    inputSchema: { type: 'object', properties: { giftId: { type: 'string', description: 'The gift id (list_my_vault_share_gifts).' }, action: { type: 'string', enum: ['accept', 'decline', 'cancel'], description: 'accept or decline (recipient); cancel (giver, before acceptance).' } }, required: ['giftId', 'action'], additionalProperties: false },
    handler: (args) => {
      const { giftId, action } = args as A;
      if (action === 'accept') return apiPost(`/v1/vault-markets/shares/gifts/${e(giftId)}/accept`, {});
      if (action === 'decline') return apiPost(`/v1/vault-markets/shares/gifts/${e(giftId)}/decline`, {});
      return apiPost(`/v1/vault-markets/shares/gifts/${e(giftId)}/cancel`, {});
    },
  },
  {
    name: 'list_vault_share_auto_invest',
    operation: 'listVaultMarketShareAutoInvest',
    description: 'Your recurring auto-invest plans: amount, cadence, targets, what rolled over (too small for a whole share; your money stays at the venue), the next run.',
    inputSchema: NONE,
    handler: () => apiGet(`/v1/vault-markets/shares/auto-invest`),
  },
  {
    name: 'start_vault_share_auto_invest',
    operation: 'createVaultMarketShareAutoInvest',
    description: 'Start auto-invest: amountCents ($5-$10,000) every week or month into seriesIds (equal weights) or targets (weights) or a basketId (rebalance keeps your own shares on its weights). Whole shares only; the rest rolls over. practice runs it on paper. Only on the user’s explicit request.',
    inputSchema: {
      type: 'object',
      properties: {
        amountCents: { type: 'integer', minimum: 500, maximum: 1000000, description: 'Dollars a run, in cents.' },
        every: { type: 'string', enum: ['weekly', 'monthly'], description: 'How often it runs.' },
        seriesIds: { type: 'array', items: { type: 'string' }, description: 'Series to buy in equal weights.' },
        targets: WEIGHTS,
        basketId: { type: 'string', description: 'A theme basket instead of series (get_vault_share_baskets).' },
        maxPremiumBps: { type: 'integer', minimum: 0, maximum: 1000, description: 'Pay at most this far over the indicative value on a trading book (default 200 = 2%).' },
        rebalance: { type: 'boolean', description: 'Basket plans: rebalance your own shares toward the weights on its dates (trades shares, never spends new CENTS).' },
        practice: { type: 'boolean', description: 'Run on paper with play money.' },
        startAt: { type: 'string', description: 'ISO date-time of the first run (default now).' },
        requestId: REQUEST_ID,
      },
      required: ['amountCents', 'every'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/vault-markets/shares/auto-invest`, q(args as A)),
  },
  {
    name: 'update_vault_share_auto_invest',
    operation: 'createVaultMarketShareAutoInvestUpdate',
    description: 'Change an auto-invest plan (amount, cadence, series or weights, cap, rebalance) or pause, resume or cancel it.',
    inputSchema: {
      type: 'object',
      properties: {
        planId: { type: 'string', description: 'The plan id.' },
        amountCents: { type: 'integer', minimum: 500, maximum: 1000000, description: 'New amount a run, in cents.' },
        every: { type: 'string', enum: ['weekly', 'monthly'], description: 'New cadence.' },
        seriesIds: { type: 'array', items: { type: 'string' }, description: 'New series, equal weights.' },
        targets: WEIGHTS,
        maxPremiumBps: { type: 'integer', minimum: 0, maximum: 1000, description: 'New cap over the indicative value.' },
        rebalance: { type: 'boolean', description: 'Basket plans: rebalance on or off (trades your own shares; amounts stay in CENTS).' },
        status: { type: 'string', enum: ['active', 'paused', 'cancelled'], description: 'Pause, resume or cancel.' },
      },
      required: ['planId'],
      additionalProperties: false,
    },
    handler: (args) => { const { planId, ...body } = args as A; return apiPost(`/v1/vault-markets/shares/auto-invest/${e(planId)}/update`, q(body)); },
  },
  {
    name: 'run_vault_share_auto_invest',
    operation: 'createVaultMarketShareAutoInvestRun',
    description: 'Run an auto-invest plan now (the schedule does not move). Only on the user’s explicit request.',
    inputSchema: ONE('planId', { type: 'string', description: 'The plan id.' }),
    handler: (args) => apiPost(`/v1/vault-markets/shares/auto-invest/${e((args as A).planId)}/run`, {}),
  },
  {
    name: 'list_vault_share_auto_invest_runs',
    operation: 'listVaultMarketShareAutoInvestRuns',
    description: 'An auto-invest plan’s runs: budget, what each series bought, spent and rolled over; rebalances too.',
    inputSchema: ONE('planId', { type: 'string', description: 'The plan id.' }),
    handler: (args) => apiGet(`/v1/vault-markets/shares/auto-invest/${e((args as A).planId)}/runs`),
  },
  {
    name: 'get_vault_share_baskets',
    operation: 'listVaultMarketShareBaskets',
    description: 'Theme baskets: curated model portfolios of Vault Shares series with target weights. You own every share directly; a basket is never a fund.',
    inputSchema: NONE,
    handler: () => apiGet(`/v1/vault-markets/shares/baskets`),
  },
  {
    name: 'get_hub_vault_share_basket',
    operation: 'getVaultMarketShareBasket',
    description: 'One theme basket (id or slug): its series, target and live weights, prices, and your own holdings against them.',
    inputSchema: ONE('basket', { type: 'string', description: 'Basket id or slug.' }),
    handler: (args) => apiGet(`/v1/vault-markets/shares/baskets/${e((args as A).basket)}`),
  },
  {
    name: 'buy_vault_share_basket',
    operation: 'createVaultMarketShareBasketBuy',
    description: 'Buy a theme basket once: amountCents split by its live weights into whole shares, in your own name. practice buys on paper. Only on the user’s explicit request.',
    inputSchema: { type: 'object', properties: { basket: { type: 'string', description: 'Basket id or slug.' }, amountCents: { type: 'integer', minimum: 500, description: 'Dollars, in cents.' }, practice: { type: 'boolean', description: 'Buy on paper with play money.' }, maxPremiumBps: { type: 'integer', minimum: 0, maximum: 1000, description: 'Pay at most this far over the indicative value (default 2%).' }, requestId: REQUEST_ID }, required: ['basket', 'amountCents'], additionalProperties: false },
    handler: (args) => { const { basket, ...body } = args as A; return apiPost(`/v1/vault-markets/shares/baskets/${e(basket)}/buy`, q(body)); },
  },
];

// Renamed so no tool name here is also a @crossly/buyer-mcp tool on another endpoint; the old names stay one
// release (src/deprecations.ts).
vaultMarketsSharesPlusTools.push(
  ...deprecatedAliases(vaultMarketsSharesPlusTools, [
    { name: 'get_vault_share_drops', replacedBy: 'get_hub_vault_share_drops' },
    { name: 'get_vault_share_price_history', replacedBy: 'get_hub_vault_share_price_history' },
    { name: 'get_vault_share_perks', replacedBy: 'get_hub_vault_share_perks' },
    { name: 'list_my_vault_share_gifts', replacedBy: 'list_my_hub_vault_share_gifts' },
    { name: 'get_vault_share_basket', replacedBy: 'get_hub_vault_share_basket' },
  ]),
);
