import { apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Sponsored Listings funds, billing history, statements and quick settings. Backed by /v1/sponsored-ads/{funds,
 * billing/*,settings} (PAT scopes ads:read / ads:write). A top-up link is a Stripe Checkout page: money only moves
 * when the seller pays it in their browser.
 */
export const adsBillingTools: ToolDef[] = [
  {
    name: 'get_ads_settings',
    operation: 'getSponsoredAdSetting',
    description:
      "The seller's ads quick settings: adsPaused (every ad paused), accountDailyCapCents with spentTodayCents (the most all campaigns may spend in a UTC day), defaultBidStrategy for new campaigns (auto | manual), and autoTopup {enabled, thresholdCents, amountCents, hasPaymentMethod}.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/sponsored-ads/settings'),
  },
  {
    name: 'update_ads_settings',
    operation: 'updateSponsoredAdSetting',
    description:
      'Change ads quick settings. adsPaused true pauses every ad at once (campaign states are kept); accountDailyCapCents sets or (null) removes the account-wide daily cap; defaultBidStrategy is what new campaigns start with; autoTopup turns automatic top-ups on or off (needs a saved payment method). Confirm with the seller before pausing everything.',
    inputSchema: {
      type: 'object',
      properties: {
        adsPaused: { type: 'boolean', description: 'true pauses every ad at once (campaign states are kept); false resumes.' },
        accountDailyCapCents: { type: ['integer', 'null'], minimum: 100, maximum: 10000000, description: 'The most all campaigns together may spend per UTC day, in cents (100 = $1); null removes the cap.' },
        defaultBidStrategy: { type: 'string', enum: ['auto', 'manual'], description: 'What new campaigns start with: auto = suggested bid per listing, capped at the campaign bid; manual = the seller bids.' },
        autoTopup: {
          type: 'object',
          description: 'Automatic top-ups: {enabled, thresholdCents (top up below this, cents), amountCents (how much, cents)}. Needs a saved payment method.',
          properties: {
            enabled: { type: 'boolean' },
            thresholdCents: { type: 'integer', minimum: 0, maximum: 100000, description: 'Top up when the ad balance drops below this.' },
            amountCents: { type: 'integer', minimum: 500, maximum: 1000000, description: 'How much each auto top-up adds.' },
          },
          required: ['enabled'],
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPatch('/v1/sponsored-ads/settings', args),
  },
  {
    name: 'get_ads_funds',
    operation: 'getSponsoredAdFund',
    description:
      'What can pay for clicks right now: the billing rails in effect (ad balance and/or CBX), the ad balance and ad credit (spent first), CBX headroom, unbilled clicks, availableCents, auto top-up, the saved payment method and the refundable paid balance.',
    inputSchema: { type: 'object', properties: { refresh: { type: 'boolean', description: 'Re-read CBX now.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/sponsored-ads/funds', args.refresh ? { refresh: 'true' } : {}),
  },
  {
    name: 'list_ads_billing_history',
    operation: 'listSponsoredAdBillingHistory',
    description:
      'Ads billing history, newest first: top-ups (status, receipt number), click charges with how each was paid (ad balance, credit, CBX, written off), credits, refunds and Boost fees. Page with meta.nextBefore as before.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['topup', 'charge', 'credit', 'refund', 'boost_fee'], description: 'Only this kind: topup = money added; charge = click spend settled; credit = ad credit granted; refund = paid balance returned; boost_fee = pay-on-sale Boost fees.' },
        before: { type: 'string', description: 'ISO time: rows before it (from meta.nextBefore).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page (default 30).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/sponsored-ads/billing/history', args as Record<string, string>),
  },
  {
    name: 'list_ads_statements',
    description:
      'Monthly ads statements. Without month: the months (YYYY-MM) with any billing activity. With month: that statement (opening and closing ad balance, top-ups, click spend by campaign, how clicks were paid, credits, refunds, Boost fees). The PDF is at /v1/sponsored-ads/billing/statements/{month}/pdf.',
    inputSchema: {
      type: 'object',
      properties: { month: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', description: 'YYYY-MM.' } },
      additionalProperties: false,
    },
    handler: (args) =>
      args.month
        ? apiGet(`/v1/sponsored-ads/billing/statements/${encodeURIComponent(String(args.month))}`)
        : apiGet('/v1/sponsored-ads/billing/statements'),
  },
  {
    name: 'create_ads_topup_link',
    operation: 'createSponsoredAdBillingTopupLink',
    description:
      "Make a Stripe Checkout link that adds amountCents ($5 to $10,000) to the seller's ad balance once THEY pay it in the browser. Nothing is charged by this call. Give the seller the link; campaigns waiting for funds start on their own after payment.",
    inputSchema: {
      type: 'object',
      properties: {
        amountCents: { type: 'integer', minimum: 500, maximum: 1000000, description: 'How much to add, in cents (2500 = $25).' },
        returnUrl: { type: 'string', description: 'Optional crossly.net URL to come back to (default Ads > Billing).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['amountCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/sponsored-ads/billing/topup-link', body, idempotencyKey);
    },
  },
];
