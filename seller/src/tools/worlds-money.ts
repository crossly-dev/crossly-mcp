import { apiGet, apiPatch, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival money (docs/creator/05, 09 §4.7): what an experience sells,
 * paid random drop tables (odds pre-simulated by Crossly), receipts, revenue,
 * earnings, payouts, the commerce affiliate and the published payout formula;
 * and, as a player, purchase sheets, subscriptions and mistaken-purchase
 * refunds. No tool pays for anything: a purchase opens a checkout the player
 * completes in the Crossly checkout sheet.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const PRODUCT = { type: 'string', format: 'uuid', description: 'The product.' } as const;
const KINDS = ['pass', 'product', 'subscription', 'private_server', 'paid_access'] as const;

const PRODUCT_FIELDS = {
  name: { type: 'string', maxLength: 80, description: 'What players see the product called.' },
  description: {
    type: 'string',
    maxLength: 2000,
    description: 'What it gives the player, shown on the checkout sheet.',
  },
  iconUrl: { type: ['string', 'null'], description: 'https URL of the icon.' },
  priceCents: { type: 'integer', description: 'USD cents, 50-100000 (a private server may be 0 = free).' },
  regionalPrices: {
    type: 'object',
    additionalProperties: { type: 'integer' },
    description: 'Per-country overrides in cents, e.g. {"GB": 449}.',
  },
  hourlyLimit: {
    type: 'integer',
    minimum: 1,
    maximum: 600,
    description: 'Developer products: purchases per player per hour (default 30).',
  },
  active: { type: 'boolean', description: 'On sale (true) or hidden from the store (false).' },
} as const;

export const worldsMoneyTools: ToolDef[] = [
  {
    name: 'list_worlds_products',
    operation: 'listWorldExperienceProducts',
    description:
      'What an experience sells: passes, developer products, subscriptions, private servers and paid access.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        includeArchived: { type: 'boolean', description: 'Also list products taken off sale for good.' },
      },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, includeArchived } = args as { experienceId: string; includeArchived?: boolean };
      return apiGet(
        `/v1/worlds/experiences/${experienceId}/products`,
        includeArchived ? { includeArchived: 'true' } : {},
      );
    },
  },
  {
    name: 'create_worlds_product',
    operation: 'createWorldExperienceProduct',
    description:
      'Create a product. Creators get 70% of net. A paid random item is kind "product" with paidRandom true and an approved dropTableId; it is never tradeable. A private server names its placeId. Needs a Starter plan or higher.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        kind: {
          type: 'string',
          enum: [...KINDS],
          description:
            'pass = permanent perk; product = consumable granted in onReceipt; subscription = monthly benefit; private_server = monthly reserved server of one place; paid_access = one-time entry price.',
        },
        ...PRODUCT_FIELDS,
        placeId: {
          type: 'string',
          format: 'uuid',
          description: 'private_server only: the place the reserved server runs.',
        },
        paidRandom: {
          type: 'boolean',
          description: 'A paid random item (kind product only): needs dropTableId, odds are shown, never tradeable.',
        },
        dropTableId: {
          type: 'string',
          format: 'uuid',
          description: 'An approved drop table of this experience (create_worlds_drop_table).',
        },
      },
      required: ['experienceId', 'kind', 'name', 'priceCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/products`, body);
    },
  },
  {
    name: 'update_worlds_product',
    operation: 'updateWorldExperienceProduct',
    description:
      'Edit a product: name, description, icon, price, regional prices, hourly limit, on/off sale. Kind and place never change.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, productId: PRODUCT, ...PRODUCT_FIELDS },
      required: ['experienceId', 'productId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, productId, ...body } = args as { experienceId: string; productId: string } & Record<
        string,
        unknown
      >;
      return apiPatch(`/v1/worlds/experiences/${experienceId}/products/${productId}`, body);
    },
  },
  {
    name: 'archive_worlds_product',
    operation: 'createWorldExperienceProductArchive',
    description: 'Take a product off sale for good. Owned passes and running subscriptions keep working.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, productId: PRODUCT },
      required: ['experienceId', 'productId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, productId } = args as { experienceId: string; productId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/products/${productId}/archive`, {});
    },
  },
  {
    name: 'list_worlds_drop_tables',
    operation: 'listWorldExperienceDropTables',
    description: 'Declared drop tables of an experience with their odds, 10^6-draw simulation result and hash.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/drop-tables`, {});
    },
  },
  {
    name: 'create_worlds_drop_table',
    operation: 'createWorldExperienceDropTable',
    description:
      "Declare a paid random item's table: 2-100 outcomes, each cosmetic or in_experience (never cash, CBX, COSM or real goods), with integer weights. Crossly pre-simulates and hashes it; odds are shown to players before purchase.",
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        name: { type: 'string', maxLength: 80, description: 'A label for the table.' },
        entries: {
          type: 'array',
          minItems: 2,
          maxItems: 100,
          description: 'The outcomes and their integer weights; odds = weight / total.',
          items: {
            type: 'object',
            properties: {
              id: { type: 'string', description: 'Stable id, 1-40 letters, digits, _ or -.' },
              name: { type: 'string', description: 'What the player sees.' },
              weight: { type: 'integer', minimum: 1, description: 'Relative weight.' },
              kind: {
                type: 'string',
                enum: ['cosmetic', 'in_experience'],
                description:
                  'cosmetic = a look; in_experience = usable only inside this experience. Nothing redeemable is allowed.',
              },
              rarity: { type: 'string', description: 'Optional label such as rare or legendary.' },
            },
            required: ['id', 'name', 'weight', 'kind'],
            additionalProperties: false,
          },
        },
      },
      required: ['experienceId', 'name', 'entries'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string } & Record<string, unknown>;
      return apiPost(`/v1/worlds/experiences/${experienceId}/drop-tables`, body);
    },
  },
  {
    name: 'list_worlds_receipts',
    operation: 'listWorldExperienceReceipts',
    description:
      'Every purchase in an experience, newest first: orderId, player sub (never an account), product, price, net, state (paid/delivered/granted/refunded/revoked). Cursor-paged.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        cursor: { type: 'string', description: 'pagination.nextCursor from the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size (default 50).' },
        since: { type: 'string', description: 'Only purchases at or after this ISO date.' },
      },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...q } = args as { experienceId: string } & Record<string, unknown>;
      return apiGet(`/v1/worlds/experiences/${experienceId}/receipts`, q);
    },
  },
  {
    name: 'ack_worlds_receipt',
    operation: 'createWorldExperienceReceiptAck',
    description:
      'Acknowledge a grant your back-end made off-server (by order id). Idempotent: a second ack reports duplicate.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        orderId: { type: 'string', description: 'The receipt order id (or receipt id).' },
      },
      required: ['experienceId', 'orderId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, orderId } = args as { experienceId: string; orderId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/receipts/${orderId}/ack`, {});
    },
  },
  {
    name: 'get_worlds_revenue',
    operation: 'getWorldExperienceRevenue',
    description:
      'Revenue of an experience: gross, tax, refunds, chargebacks, net and your share per product, plus pending / available / paid and commerce affiliate.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/revenue`, {});
    },
  },
  {
    name: 'get_worlds_earnings',
    operation: 'getWorldEarning',
    description:
      'Your Crossly Carnival earnings: pending (30-day window), available, held, paid; next payout (15th, $25 minimum, carries forward); what cashing out still needs (18+, ID, payout account).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/earnings', {}),
  },
  {
    name: 'list_worlds_ledger',
    operation: 'listWorldEarningLedger',
    description:
      'Your Crossly Carnival creator ledger, newest first: every earning, reversal and affiliate credit. Cursor-paged.',
    inputSchema: {
      type: 'object',
      properties: {
        cursor: { type: 'string', description: 'pagination.nextCursor from the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/worlds/earnings/ledger', args as Record<string, unknown>),
  },
  {
    name: 'list_worlds_payouts',
    operation: 'listWorldEarningPayouts',
    description: 'Your monthly Crossly Carnival payouts.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/earnings/payouts', {}),
  },
  {
    name: 'get_creator_payout_account',
    operation: 'getWorldEarningPayoutAccount',
    description:
      'Your creator payout account: your own Stripe account for creator earnings, separate from any store payout account. Status not_started, pending, restricted, active or payouts_unavailable. Until it is active, payouts go to your own store Stripe account.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/earnings/payout-account', {}),
  },
  {
    name: 'start_creator_payout_onboarding',
    operation: 'createWorldEarningPayoutAccountOnboard',
    description:
      'Start or resume Stripe onboarding for your creator payout account. Returns a one-time Stripe URL to open. The country is fixed once the account exists.',
    inputSchema: {
      type: 'object',
      properties: {
        country: {
          type: 'string',
          description: 'ISO 3166-1 alpha-2 country for a new account (default: your preferred country, else US).',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/worlds/earnings/payout-account/onboard', args as Record<string, unknown>),
  },
  {
    name: 'list_worlds_affiliate',
    operation: 'listWorldEarningAffiliate',
    description:
      "Real-goods orders attributed to your worlds (shown, tried on or sold in-world within 60 days): Crossly's fee, your 20% share, posted or void and why.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/earnings/affiliate', {}),
  },
  {
    name: 'get_worlds_economy',
    operation: 'getWorldEconomy',
    description:
      "The published payout formula: every split, threshold and window, scheduled changes (always 90+ days' notice) and the creator guarantees.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/economy', {}),
  },
  {
    name: 'get_worlds_store',
    operation: 'getWorldExperienceStore',
    description:
      "An experience's store as you see it: your regional price, odds for paid random items, what you already own.",
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP },
      required: ['experienceId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/store`, {});
    },
  },
  {
    name: 'open_worlds_purchase',
    operation: 'createWorldExperiencePurchase',
    description:
      'Open a purchase sheet for a product (paid access, a pass…). Returns checkoutPath on crossly.net: the player completes payment there, in the Crossly checkout. Nothing is charged by this tool.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, productId: PRODUCT },
      required: ['experienceId', 'productId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, productId } = args as { experienceId: string; productId: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/purchases`, { productId });
    },
  },
  {
    name: 'get_worlds_purchase',
    operation: 'getWorldPurchase',
    description: 'A purchase sheet: item, price, tax, total, odds, status.',
    inputSchema: {
      type: 'object',
      properties: {
        intentId: { type: 'string', format: 'uuid', description: 'The purchase sheet id (open_worlds_purchase).' },
      },
      required: ['intentId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { intentId } = args as { intentId: string };
      return apiGet(`/v1/worlds/purchases/${intentId}`, {});
    },
  },
  {
    name: 'cancel_worlds_purchase',
    operation: 'createWorldPurchaseCancel',
    description: 'Cancel an unpaid purchase sheet.',
    inputSchema: {
      type: 'object',
      properties: {
        intentId: { type: 'string', format: 'uuid', description: 'The purchase sheet id (open_worlds_purchase).' },
      },
      required: ['intentId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { intentId } = args as { intentId: string };
      return apiPost(`/v1/worlds/purchases/${intentId}/cancel`, {});
    },
  },
  {
    name: 'list_worlds_subscriptions',
    operation: 'listWorldMeSubscriptions',
    description: 'Your experience subscriptions and private servers.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/me/subscriptions', {}),
  },
  {
    name: 'cancel_worlds_subscription',
    operation: 'createWorldMeSubscriptionCancel',
    description:
      'Cancel a subscription or private server: no more charges; the benefit lasts to the end of the paid month.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid', description: 'The subscription id (list_worlds_subscriptions).' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiPost(`/v1/worlds/me/subscriptions/${id}/cancel`, {});
    },
  },
  {
    name: 'get_worlds_private_server_code',
    operation: 'createWorldMeSubscriptionPrivateServerCode',
    description:
      'A fresh access code for your private server (the previous one stops working). Join with it as reservedCode.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', format: 'uuid', description: 'The subscription id (list_worlds_subscriptions).' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiPost(`/v1/worlds/me/subscriptions/${id}/private-server-code`, {});
    },
  },
  {
    name: 'refund_worlds_purchase',
    operation: 'createWorldMeReceiptRefund',
    description:
      'Refund a developer product bought by mistake: within the self-refund window and before the experience granted it.',
    inputSchema: {
      type: 'object',
      properties: {
        receiptId: { type: 'string', format: 'uuid', description: 'The receipt id of the purchase to refund.' },
      },
      required: ['receiptId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { receiptId } = args as { receiptId: string };
      return apiPost(`/v1/worlds/me/receipts/${receiptId}/refund`, {});
    },
  },
];
