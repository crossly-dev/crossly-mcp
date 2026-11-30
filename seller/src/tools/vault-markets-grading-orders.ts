import { apiGet, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Grading through Crossly (api routes/v1/write/vault-markets-grading-orders.ts; docs/TRADE-PLATFORM.md §V6): the
 * price book, what can be graded, submissions (one grader + one service, paid up front, every card back into the
 * vault), the submission page, cancelling a draft and paying on the saved card. Money is integer cents of US dollars.
 */
const STATUS = {
  type: 'string',
  enum: ['draft', 'paid', 'shipped_to_grader', 'received', 'grading', 'graded', 'returned', 'cancelled'],
  description:
    'Only submissions at this step: draft (not paid yet), paid (charged, cards gathering at the vault), shipped_to_grader (on the way to the grader), received (the grader has them), grading (being graded), graded (grades in, coming back), returned (back in your vault), cancelled.',
} as const;
const orderId: ToolDef['inputSchema'] = {
  type: 'object',
  properties: { orderId: { type: 'string', description: 'Grading submission (order) id, uuid.' }, ...STOREFRONT_ID_PROP },
  required: ['orderId'],
  additionalProperties: false,
};
const idOf = (args: unknown) => encodeURIComponent(String((args as { orderId: string }).orderId));
const store = (args: unknown) => ({ storefrontId: (args as { storefrontId?: string }).storefrontId });

export const vaultMarketsGradingOrdersTools: ToolDef[] = [
  {
    name: 'get_grading_price_book',
    operation: 'getGradingPriceBook',
    description:
      'The grading price book: every grader with its services (tiers: per-card priceCents, null = paused; minCards; maxDeclaredCents; turnaroundDays), its add-ons (raw review, autograph authentication, crossover…) and Crossly handlingCents per card.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/grading/price-book'),
  },
  {
    name: 'list_grading_candidates',
    operation: 'listVaultMarketGradingCandidates',
    description:
      'What you can send to grading: raw units in your vault (source vault) and inventory items (source inventory, sent into the vault first), each with declaredValueCents to start from, eligible and the reason when not.',
    inputSchema: {
      type: 'object',
      properties: { q: { type: 'string', description: 'Search by name.' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/vault-markets/grading/candidates', (args ?? {}) as Record<string, unknown>),
  },
  {
    name: 'list_grading_submissions_through_crossly',
    operation: 'listVaultMarketGradingOrders',
    description:
      'Your grading submissions through Crossly, newest first, with each one’s contents (thumbnails, count, graded count). Filter by status, active, grader, tier, from/to (ISO dates); q searches the number, card names and cert numbers.',
    inputSchema: {
      type: 'object',
      properties: {
        status: STATUS,
        active: { type: 'boolean', description: 'Only the ones still on their way.' },
        grader: { type: 'string', description: 'Only this grader, by slug (from get_grading_price_book), e.g. psa.' },
        tier: { type: 'string', description: 'Only this service tier, by slug (from get_grading_price_book).' },
        q: { type: 'string', description: 'Search the submission number, card names and cert numbers.' },
        from: { type: 'string', description: 'ISO date.' },
        to: { type: 'string', description: 'ISO date.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size (1-100).' },
        offset: { type: 'integer', minimum: 0, description: 'How many submissions to skip, for paging.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const a = (args ?? {}) as Record<string, unknown>;
      return storeGet('/v1/vault-markets/grading/orders', {
        ...a,
        ...(a.active == null ? {} : { active: a.active ? '1' : '0' }),
        ...(a.limit == null ? {} : { limit: String(a.limit) }),
        ...(a.offset == null ? {} : { offset: String(a.offset) }),
      });
    },
  },
  {
    name: 'create_grading_submission',
    operation: 'createVaultMarketGradingOrder',
    description:
      'Start a grading submission: cards to one grader at one service (from get_grading_price_book). Each card is a vault unit (source vault + vaultItemId) or an inventory item matched to a catalogue product (source inventory + inventoryItemId: it is sent into the vault first, graded there, and returns into the vault), with declaredValueCents, optional notes and per-card addOns. A draft: vault units are held, nothing is charged until pay_grading_submission.',
    inputSchema: {
      type: 'object',
      properties: {
        graderSlug: { type: 'string', description: 'The grader, by slug (from get_grading_price_book), e.g. psa.' },
        tierSlug: { type: 'string', description: 'The grader’s service tier, by slug (from get_grading_price_book).' },
        cards: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          description:
            'The cards, each { source, vaultItemId | inventoryItemId, declaredValueCents, notes?, addOns? }: source vault = a unit already in the vault (vaultItemId), source inventory = an inventory item sent into the vault first (inventoryItemId); declaredValueCents is the declared value in CENTS (US dollars x 100); notes go to the grader; addOns are per-card add-on slugs.',
          items: {
            type: 'object',
            properties: {
              source: { type: 'string', enum: ['vault', 'inventory'] },
              vaultItemId: { type: 'string' },
              inventoryItemId: { type: 'string' },
              declaredValueCents: { type: 'integer', minimum: 0 },
              notes: { type: 'string' },
              addOns: { type: 'array', items: { type: 'string' } },
            },
            required: ['source', 'declaredValueCents'],
            additionalProperties: false,
          },
        },
        addOns: { type: 'array', items: { type: 'string' }, description: 'Order-level add-on slugs.' },
        note: { type: 'string', description: 'A note for the whole submission.' },
        ...IDEMPOTENCY_PROP,
        ...STOREFRONT_ID_PROP,
      },
      required: ['graderSlug', 'tierSlug', 'cards'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return storeSend('POST', '/v1/vault-markets/grading/orders', body, idempotencyKey);
    },
  },
  {
    name: 'get_grading_submission',
    operation: 'getVaultMarketGradingOrder',
    description:
      'One grading submission: its timeline (draft, paid, cards at the vault, shipped to the grader, received, grading, graded, returned to your vault), every card with its grade, cert number and photos, the costs and the tracking.',
    inputSchema: orderId,
    handler: (args) => storeGet(`/v1/vault-markets/grading/orders/${idOf(args)}`, store(args)),
  },
  {
    name: 'cancel_grading_submission',
    operation: 'createVaultMarketGradingOrderCancel',
    description: 'Cancel a DRAFT grading submission; its vault units go back on their shelf. A paid one cannot be cancelled here.',
    inputSchema: orderId,
    handler: (args) => storeSend('POST', `/v1/vault-markets/grading/orders/${idOf(args)}/cancel`, store(args)),
  },
  {
    name: 'pay_grading_submission',
    operation: 'createVaultMarketGradingOrderPay',
    description:
      'Pay a draft grading submission on your saved card (its total, from get_grading_submission). Needs a full-access token and an idempotencyKey (reuse it on retries). status requires_action means a 3-D Secure step: finish it, then confirm_grading_payment.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'Grading submission id, uuid.' },
        ...IDEMPOTENCY_PROP,
        ...STOREFRONT_ID_PROP,
      },
      required: ['orderId', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey } = args as { idempotencyKey?: string };
      return storeSend(
        'POST',
        `/v1/vault-markets/grading/orders/${idOf(args)}/pay`,
        { savedCard: true, ...store(args) },
        idempotencyKey,
      );
    },
  },
  {
    name: 'confirm_grading_payment',
    operation: 'createVaultMarketGradingOrderPayConfirm',
    description: 'After a 3-D Secure step: check the PaymentIntent with Stripe and mark the grading submission paid.',
    inputSchema: {
      type: 'object',
      properties: {
        orderId: { type: 'string', description: 'Grading submission id, uuid.' },
        paymentIntentId: { type: 'string', description: 'The Stripe PaymentIntent id (pi_…) pay_grading_submission returned for the 3-D Secure step.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['orderId', 'paymentIntentId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { paymentIntentId } = args as { paymentIntentId: string };
      return storeSend('POST', `/v1/vault-markets/grading/orders/${idOf(args)}/pay/confirm`, {
        paymentIntentId,
        ...store(args),
      });
    },
  },
];
