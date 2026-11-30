import { apiGet, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Shared parameter shape for every payout tool.
 *
 * `weightOz` is called out in its description because omitting it does not
 * produce a slightly-worse answer — it produces one that does not deduct
 * shipping at all, which on a seller-buys-the-label platform is materially
 * optimistic. An agent reasoning about price needs to know that.
 */
const PAYOUT_PROPS = {
  weightOz: {
    type: 'number',
    description:
      'Total packed weight in ounces. WITHOUT this, shipping is NOT deducted on ' +
      'platforms where the seller buys their own label, so netCents will be optimistic. ' +
      'Check shippingSource in the response.',
  },
  shippingCents: {
    type: 'number',
    description: 'A known shipping cost in cents. Overrides every estimate.',
  },
  shippingPaidBy: {
    type: 'string',
    enum: ['buyer', 'seller'],
    description:
      "Who pays shipping. Use 'seller' for free shipping — that moves the cost onto " +
      'the seller even on platforms where the buyer would normally pay at checkout.',
  },
} as const;

export const payoutTools: ToolDef[] = [
  {
    name: 'estimate_payout',
    operation: 'getPayoutEstimate',
    description:
      'What a sale NETS on one platform after fees and shipping — the number that actually ' +
      'matters, as opposed to the list price. Returns grossCents, feeCents, shippingCents, ' +
      'netCents, takeHomePct, and an `assumptions` array. ALWAYS surface the assumptions when ' +
      'a decision rests on the figure: they say when shipping was excluded, when a fee model ' +
      'is missing, or when a per-item fee cap was not applied.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Platform id, e.g. "ebay", "poshmark".' },
        priceCents: {
          type: 'integer',
          minimum: 0,
          description:
            'The sale price in CENTS as an integer, so 4599 means $45.99. NOT dollars — sending 45.99 here is off by a factor of 100.',
        },
        ...PAYOUT_PROPS,
      },
      required: ['platform', 'priceCents'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/payout/estimate', args as Record<string, unknown>),
  },
  {
    name: 'compare_payout',
    operation: 'listPayoutCompare',
    description:
      'Rank platforms by what the same price NETS on each, highest first. Answers "where should ' +
      'I sell this" — and the answer is often not the platform with the biggest audience, ' +
      'because a 20% commission and a deducted prepaid label can cost more than a smaller ' +
      'audience does. Omit `platforms` to compare only the marketplaces the seller is actually ' +
      'connected to; listing one they cannot publish to is advice they cannot take.',
    inputSchema: {
      type: 'object',
      properties: {
        priceCents: {
          type: 'integer',
          minimum: 0,
          description:
            'The sale price in CENTS as an integer, so 4599 means $45.99. NOT dollars — sending 45.99 here is off by a factor of 100.',
        },
        platforms: {
          type: 'array',
          items: { type: 'string' },
          description: "Optional override. Defaults to the seller's connected platforms.",
        },
        ...PAYOUT_PROPS,
      },
      required: ['priceCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { platforms, ...rest } = args as Record<string, unknown> & { platforms?: string[] };
      return apiGet('/v1/payout/compare', {
        ...rest,
        ...(Array.isArray(platforms) ? { platforms: platforms.join(',') } : {}),
      });
    },
  },
  {
    name: 'gross_price_for_target_net',
    operation: 'getPayoutGrossForNet',
    description:
      'The LIST price needed to clear a target net on one platform — the inverse of ' +
      'estimate_payout. Use this to turn a payout floor into a price: "never net less than $40" ' +
      'is a different list price on every platform, so a single gross floor means four ' +
      'different promises. Returns the lowest qualifying grossCents plus the full estimate at ' +
      'that price.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          description:
            'Platform id to solve the price for, e.g. "ebay", "poshmark" — exactly one. Required: the ' +
            'answer is a different gross price on every marketplace.',
        },
        netCents: {
          type: 'integer',
          minimum: 0,
          description:
            'The target take-home in CENTS as an integer, so 4000 means $40.00. NOT dollars — sending 40 here asks for a 40-cent payout.',
        },
        ...PAYOUT_PROPS,
      },
      required: ['platform', 'netCents'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/payout/gross-for-net', args as Record<string, unknown>),
  },
  {
    name: 'get_payout_account',
    operation: 'getPayoutConnect',
    description:
      "The seller's Stripe payout account on Crossly: status, country, service agreement and the " +
      'currency they are paid out in. status is not_started (with defaultCountry), pending, active, ' +
      'restricted or payouts_unavailable. ONLY active means buyers can check out their Crossly ' +
      'listings; payouts_unavailable means Stripe offers Crossly no way to pay sellers in that ' +
      'country yet (anywhere outside the US, Canada, the UK, the EEA and Switzerland) — say so plainly ' +
      'rather than suggesting they finish onboarding. Read the message field to the seller when present. ' +
      "Per store: accountSource 'store' = the store's own account, 'owner' = it pays out to the owner's account " +
      '(the default store always; another store until it connects its own with start_payout_onboarding).',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/payout/connect', args as Record<string, unknown>),
  },
  {
    name: 'start_payout_onboarding',
    operation: 'createPayoutConnectOnboard',
    description:
      "Start or resume the seller's Stripe payout-account onboarding and get back a Stripe-hosted " +
      'URL. Nothing is set up until the SELLER opens that link and completes it — hand them the URL, ' +
      'never open or fill it yourself. country (ISO alpha-2) defaults to their storefront ship-from ' +
      'country, then US, and CANNOT be changed once the account exists (409 ' +
      'connect_country_mismatch). 422 connect_country_unsupported where Stripe cannot onboard. ' +
      'Check payoutsSupported in the response: false means the account can exist but cannot be paid yet. ' +
      "For a store other than the default one this onboards THAT store's own payout account.",
    inputSchema: {
      type: 'object',
      properties: {
        country: {
          type: 'string',
          minLength: 2,
          maxLength: 2,
          description: "ISO 3166-1 alpha-2 country of the seller's bank account, e.g. GB. Omit to use the default.",
        },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/payout/connect/onboard', args as Record<string, unknown>),
  },
  {
    name: 'get_payout_identity',
    operation: 'getPayoutIdentity',
    description:
      "Stripe's verification (KYC) of the seller's payout account and what Stripe still needs, in plain words. " +
      'status is not_started, pending (Stripe is checking), action_required (dueNow lists what to add), verified ' +
      '(payouts on) or restricted (disabledReasonText says why). dueNow / dueLater / inReview are lines { keys, label }: ' +
      "read the label to the seller, never the raw key. errors carry Stripe's own reason. Payouts depend on " +
      'payoutsEnabled only. fresh: "1" re-reads Stripe (otherwise up to 60 s old). Per store (storefrontId).',
    inputSchema: {
      type: 'object',
      properties: {
        fresh: { type: 'string', enum: ['0', '1'], description: '"1" asks Stripe now instead of the 60 s cache.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/payouts/identity', args as Record<string, unknown>),
  },
  {
    name: 'create_payout_identity_link',
    operation: 'createPayoutIdentityLink',
    description:
      'Continue with Stripe: a one-time Stripe-hosted link where the SELLER adds what Stripe needs to verify them ' +
      '(ID, SSN digits, address, bank, terms). Hand them the URL; never open or fill it yourself. It expires in ' +
      'minutes, so create it when they are ready. Creates the payout account first when there is none (country: ' +
      'ISO alpha-2, default their ship-from country). Per store (storefrontId).',
    inputSchema: {
      type: 'object',
      properties: {
        country: {
          type: 'string',
          minLength: 2,
          maxLength: 2,
          description: 'Only used when no payout account exists yet. Omit to use the default.',
        },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/payouts/identity/link', args as Record<string, unknown>),
  },
  {
    name: 'get_payout_wallet',
    operation: 'getPayoutWallet',
    description:
      "The seller's Crossly payout wallet (what Hub → Payouts shows): available, pending and instant-available " +
      'balance in CENTS, the automatic payout schedule, the next payout date (source scheduled = Stripe already ' +
      'created it, estimated = from the schedule), an instant-payout quote (available, feeCents, netCents, reason), ' +
      'payout methods, recent payouts with statuses and balance transactions. connected:false means no payout ' +
      'account yet — use start_payout_onboarding. Per store (storefrontId); accountSource says whose account it is.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/payout/wallet', args as Record<string, unknown>),
  },
  {
    name: 'create_payout',
    operation: 'createPayoutPayout',
    description:
      "Move money from the seller's Crossly balance to their bank NOW. method instant = minutes, to an " +
      'instant-eligible card/bank, for a fee (read get_payout_wallet.instant first and tell the seller the fee); ' +
      'method standard = free, 1-2 business days, only when the schedule is manual. amountCents defaults to ' +
      'everything eligible. ALWAYS confirm the amount and fee with the seller before calling. Pass an ' +
      'idempotencyKey so a retry does not pay out twice.',
    inputSchema: {
      type: 'object',
      properties: {
        method: {
          type: 'string',
          enum: ['instant', 'standard'],
          description:
            'instant = minutes, to an instant-eligible debit card/bank, for the fee in get_payout_wallet.instant; standard = free, 1-2 business days, only on a manual schedule.',
        },
        amountCents: {
          type: 'integer',
          minimum: 1,
          description: 'Amount in CENTS (2500 = $25.00). Omit for everything eligible.',
        },
        destination: {
          type: 'string',
          description: 'Payout method id from get_payout_wallet.methods. Omit for the default.',
        },
        idempotencyKey: { type: 'string', description: 'Any unique string; reuse it on a retry.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['method'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/payout/payouts', args as Record<string, unknown>),
  },
  {
    name: 'set_payout_schedule',
    operation: 'updatePayoutSchedule',
    description:
      'Change how often Crossly sales are paid out automatically: daily, weekly (with weeklyAnchor weekday), ' +
      'monthly (with monthlyAnchor day 1-31) or manual (only when the seller asks — use create_payout).',
    inputSchema: {
      type: 'object',
      properties: {
        interval: {
          type: 'string',
          enum: ['manual', 'daily', 'weekly', 'monthly'],
          description:
            'daily = every business day; weekly = once a week on weeklyAnchor; monthly = once a month on monthlyAnchor; manual = never automatically (pay out with create_payout).',
        },
        weeklyAnchor: {
          type: 'string',
          enum: ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'],
          description: 'Weekday of the weekly payout (interval weekly only). Defaults to monday.',
        },
        monthlyAnchor: {
          type: 'integer',
          minimum: 1,
          maximum: 31,
          description:
            'Day of the month of the monthly payout, 1-31 (interval monthly only; clamps to the last day of short months). Defaults to 1.',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['interval'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('PUT', '/v1/payout/schedule', args as Record<string, unknown>),
  },
];
