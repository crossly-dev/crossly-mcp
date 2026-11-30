import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/** Magic List automated matching (v1 /magic/auto/*). Automated matching only ever creates DRAFTS. */
const MODE = {
  type: 'string',
  enum: ['off', 'auto', 'review_all'],
  description:
    'off = the seller swipes every match by hand; auto = confident matches become drafts on their own (never ' +
    'published, always undoable), the rest wait in the swipe deck; review_all = Crossly pre-marks its picks and the ' +
    'seller confirms each item.',
} as const;

export const magicAutoTools: ToolDef[] = [
  {
    name: 'magic_auto_get_settings',
    operation: 'getMagicAutoSetting',
    description: "The seller's Magic List automated-matching mode ({ mode }). Default review_all.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/magic/auto/settings'),
  },
  {
    name: 'magic_auto_set_settings',
    operation: 'updateMagicAutoSetting',
    description: "Set the seller's default Magic List automated-matching mode. Pass an idempotencyKey on retries.",
    inputSchema: {
      type: 'object',
      properties: { mode: MODE, ...IDEMPOTENCY_PROP },
      required: ['mode'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut('/v1/magic/auto/settings', body, idempotencyKey);
    },
  },
  {
    name: 'magic_auto_match_run',
    operation: 'createMagicAutoRun',
    description:
      'Score a prior magic_scan run automatically. Returns { verdict: accepted | review | none, draftId, ' +
      'suggestedKeys, decisionIds, confidence }. In auto mode a confident match becomes a DRAFT (never published); ' +
      'otherwise suggestedKeys are the matches Crossly would pick, for the seller to confirm. Undo with ' +
      'magic_auto_undo. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'magic_scan response.runId.' },
        mode: { ...MODE, description: `Overrides the seller's setting for this run. ${MODE.description}` },
        ...IDEMPOTENCY_PROP,
      },
      required: ['runId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { runId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        runId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/magic/auto/runs/${encodeURIComponent(runId)}`, body, idempotencyKey);
    },
  },
  {
    name: 'magic_auto_match_item',
    operation: 'createMagicAutoItem',
    description:
      'Scan one item from its photos and match it automatically in one call (magic_scan + magic_auto_match_run). ' +
      "Costs against the seller's scan budget. itemRef makes retries idempotent. Pass an idempotencyKey on retries.",
    inputSchema: {
      type: 'object',
      properties: {
        imageUrls: {
          type: 'array',
          items: { type: 'string', format: 'uri' },
          minItems: 1,
          maxItems: 4,
          description: 'Public HTTPS photo URLs, primary product shot first (as in magic_scan).',
        },
        hint: { type: 'string', maxLength: 120, description: 'Optional seller context, as in magic_scan.' },
        itemRef: { type: 'string', maxLength: 200, description: 'Your stable id for this item.' },
        mode: {
          type: 'string',
          enum: ['auto', 'review_all'],
          description:
            'auto = a confident match becomes a draft (never published); review_all = Crossly only pre-marks its ' +
            "picks for the seller to confirm. Omit to use the seller's setting (off is treated as review_all here).",
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['imageUrls'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/magic/auto/items', body, idempotencyKey);
    },
  },
  {
    name: 'magic_auto_list_decisions',
    operation: 'listMagicAutoRunDecisions',
    description:
      'Every match decision round for a Magic List run, oldest first: automated verdicts (actor auto: score, ' +
      'accepted keys, draftId, undoneAt) and seller swipe sessions (actor seller: accepted AND rejected keys).',
    inputSchema: {
      type: 'object',
      properties: { runId: { type: 'string', description: 'magic_scan response.runId.' } },
      required: ['runId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/magic/auto/runs/${encodeURIComponent(args.runId as string)}/decisions`),
  },
  {
    name: 'magic_auto_record_swipes',
    operation: 'createMagicAutoRunSwipe',
    description:
      "Store a seller's match review for a run: the keys they kept and the keys they rejected. Pass an " +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'magic_scan response.runId.' },
        acceptedKeys: {
          type: 'array',
          items: { type: 'string' },
          description: 'Match keys the seller kept ("<platform>:<listingUrl>" or "<platform>:<externalId>").',
        },
        rejectedKeys: {
          type: 'array',
          items: { type: 'string' },
          description: 'Match keys the seller rejected as not the same item. Stored so rejections are not lost.',
        },
        itemRef: {
          type: 'string',
          maxLength: 200,
          description: 'The item this review belongs to (a bulk item id). Omit for a single scan.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['runId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { runId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        runId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/magic/auto/runs/${encodeURIComponent(runId)}/swipes`, body, idempotencyKey);
    },
  },
  {
    name: 'magic_auto_undo',
    operation: 'createMagicAutoDecisionUndo',
    description:
      'Undo an automated Magic List decision (a decisionId from magic_auto_match_run). Deletes the draft it created ' +
      'unless that draft was already published (then 409). Returns suggestedKeys to review by hand.',
    inputSchema: {
      type: 'object',
      properties: {
        decisionId: { type: 'string', description: 'A decisionIds entry from magic_auto_match_run.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['decisionId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { decisionId, idempotencyKey } = args as { decisionId: string; idempotencyKey?: string };
      return apiPost(`/v1/magic/auto/decisions/${encodeURIComponent(decisionId)}/undo`, {}, idempotencyKey);
    },
  },
];
