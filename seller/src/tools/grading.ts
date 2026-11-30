import { apiGet, apiPost, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Crossly Grading — send cards to PSA, CGC, SGC, TAG and others.
 *
 * A Grading Run is one bulk submission Crossly sends to a grader at one tier.
 * Reserving a slot is free; when the run reaches the grader's minimum by its
 * cutoff it LOCKS and every reserved card is charged on the seller's saved
 * card. (Direct, a card sent on the seller's own grader account, was removed:
 * grading only goes through Crossly.)
 *
 * Cards out for grading belong to ONE storefront: the optional `storefrontId`
 * names it (the default store when omitted); another store's card is not found.
 */
const MISS_MODE = {
  type: 'string',
  enum: ['roll_over', 'release'],
  description:
    'If the run misses its minimum: roll the card into the next open run at this tier (default), or release it.',
} as const;
/** A graded card always goes into the Crossly vault (p5-23 / p5-70); ship it home from the vault afterwards. */
const RETURN_MODE = {
  type: 'string',
  enum: ['vault'],
  description: 'After grading the slab always goes into your Crossly vault; ship it home from the vault later if you want it.',
} as const;

export const gradingTools: ToolDef[] = [
  {
    name: 'list_grading_runs',
    operation: 'listGradingRuns',
    description:
      'List Grading Runs taking reservations now, soonest cutoff first: grader, tier, price per card, handling fee, ' +
      'slots held vs capacity and minimum, cutoff, and what the run saves against sending one card alone. ' +
      '`meta.open` is false while runs are switched off.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/grading/runs', {}),
  },
  {
    name: 'get_grading_rate_card',
    operation: 'listGradingRateCard',
    description:
      'Every grader and tier Crossly can send to, with the per-card price in cents (null = paused at the grader), minimum cards and declared-value cap.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/grading/rate-card', {}),
  },
  {
    name: 'list_grading_submissions',
    operation: 'listGradingSubmissions',
    description:
      'List your cards out for grading, newest first, with their status, charges, the inbound ' +
      'label to mail a card to the hub once its run locks, and the grade once it is back.',
    inputSchema: {
      type: 'object',
      properties: {
        active: { type: 'boolean', description: 'true = only cards still in flight. Omit for every card.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { active, storefrontId } = args as { active?: boolean; storefrontId?: string };
      return storeGet(
        '/v1/grading/submissions',
        active == null ? { storefrontId } : { active: active ? '1' : '0', storefrontId },
      );
    },
  },
  {
    name: 'get_grading_worth',
    operation: 'getGradingWorth',
    description:
      'Is this inventory item worth grading? Its raw market value, what each grade it could come back at is worth at ' +
      'each grader, the cost, and the lowest grade that breaks even. It never predicts the grade.',
    inputSchema: {
      type: 'object',
      properties: { inventoryItemId: { type: 'string', description: 'Inventory item UUID.' } },
      required: ['inventoryItemId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { inventoryItemId } = args as { inventoryItemId: string };
      return apiGet(`/v1/grading/worth/${encodeURIComponent(inventoryItemId)}`, {});
    },
  },
  {
    name: 'reserve_grading_slot',
    operation: 'createGradingRunReserve',
    description:
      'Hold a slot for one card in a Grading Run. Free now; the card is charged on the saved card ONLY if the run ' +
      'locks. Needs a full-access token and an idempotencyKey (derive it from the card, reuse it on retries).',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'Grading Run UUID, from list_grading_runs.' },
        inventoryItemId: {
          type: 'string',
          description: 'Inventory item UUID of the card. Omit to name it with `title` instead.',
        },
        title: { type: 'string', description: 'The card, when it is not in your inventory. Up to 200 characters.' },
        declaredValueCents: {
          type: 'integer',
          minimum: 0,
          description: 'What the card is worth, in CENTS (integer). Some tiers cap it.',
        },
        prescreen: {
          type: 'boolean',
          description: 'A person checks centering and surface before the grader sees it, for a fee.',
        },
        missMode: MISS_MODE,
        returnMode: RETURN_MODE,
        ...IDEMPOTENCY_PROP,
        ...STOREFRONT_ID_PROP,
      },
      required: ['runId', 'declaredValueCents', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { runId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        runId: string;
        idempotencyKey?: string;
      };
      return storeSend('POST', `/v1/grading/runs/${encodeURIComponent(runId)}/reserve`, body, idempotencyKey);
    },
  },
  {
    name: 'cancel_grading_reservation',
    operation: 'createGradingSubmissionCancel',
    description:
      'Pull a reserved card out of its run. Only while it is still reserved: nothing was charged. Once the run locks it is on its way.',
    inputSchema: {
      type: 'object',
      properties: { submissionId: { type: 'string', description: 'Grading submission UUID.' }, ...STOREFRONT_ID_PROP },
      required: ['submissionId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { submissionId, storefrontId } = args as { submissionId: string; storefrontId?: string };
      return storeSend('POST', `/v1/grading/submissions/${encodeURIComponent(submissionId)}/cancel`, { storefrontId });
    },
  },
  {
    name: 'mark_grading_shipped',
    operation: 'createGradingSubmissionShipped',
    description: 'Say you mailed a charged card to the hub (use the inbound label on the submission).',
    inputSchema: {
      type: 'object',
      properties: {
        submissionId: { type: 'string', description: 'Grading submission UUID.' },
        tracking: { type: 'string', description: 'Optional tracking number for the parcel to the hub.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['submissionId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { submissionId, tracking, storefrontId } = args as {
        submissionId: string;
        tracking?: string;
        storefrontId?: string;
      };
      return storeSend('POST', `/v1/grading/submissions/${encodeURIComponent(submissionId)}/shipped`, {
        tracking: tracking ?? null,
        storefrontId,
      });
    },
  },
  {
    name: 'verify_grading_cert',
    operation: 'createGradingVerifyCert',
    description: 'Look a cert number up with its grader. Returns found=false when the grader has no record of it.',
    inputSchema: {
      type: 'object',
      properties: {
        graderSlug: { type: 'string', description: 'Grader slug, e.g. psa, cgc_cards, sgc, bgs.' },
        certNumber: { type: 'string', description: 'Cert number on the slab, 4 to 20 characters.' },
      },
      required: ['graderSlug', 'certNumber'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { graderSlug, certNumber } = args as { graderSlug: string; certNumber: string };
      return apiPost('/v1/grading/verify-cert', { graderSlug, certNumber });
    },
  },
  // Spec CN5: the Vault's grading settings.
  {
    name: 'get_grading_settings',
    operation: 'getGradingSetting',
    description:
      'Your grading defaults, which a new Grading Run reservation starts with: defaultGrader (null = ask each time), defaultMissMode (if a run does not fill), defaultReturnMode (always vault: graded cards go into your vault) and defaultPrescreen.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/grading/settings', {}),
  },
  {
    name: 'update_grading_settings',
    operation: 'updateGradingSetting',
    description:
      'Change any of your grading defaults. Logged to Activity. Confirm with the seller first: every new reservation starts from these.',
    inputSchema: {
      type: 'object',
      properties: {
        defaultGrader: {
          type: ['string', 'null'],
          description: 'Grader slug (psa, cgc_cards, sgc, bgs, …), or null to ask each time.',
        },
        defaultMissMode: MISS_MODE,
        defaultReturnMode: RETURN_MODE,
        defaultPrescreen: {
          type: 'boolean',
          description: 'Pre-screen by default: a person checks centering and surface before the grader sees it.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/grading/settings', args),
  },
];
