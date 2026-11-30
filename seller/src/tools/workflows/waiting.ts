import { z } from 'zod';

import { apiGet, apiPost } from '../../api.js';
import type { ToolDef } from '../types.js';
import { compact, IDEMPOTENCY_PROP, idempotencyKey, parseArgs, uuid } from './_args.js';

/**
 * The unified "Waiting for you" queue (GET /v1/approvals, POST /v1/approvals/:kind/:id/decide): workflow approval
 * steps, reprice proposals from rules that ask first, and detected events whose rule asked before acting, in one
 * list. Each item carries `kind`; a decision goes to that kind's own path (resume the run, apply / skip the price,
 * confirm / dismiss the ask).
 */

const enc = encodeURIComponent;
const KINDS = ['workflow', 'reprice', 'detected_event'] as const;

const ListArgs = z.object({
  kinds: z.array(z.enum(KINDS)).min(1).max(3).optional(),
  state: z.enum(['pending', 'decided']).optional(),
  page: z.number().int().min(1).optional(),
  limit: z.number().int().min(1).max(100).optional(),
});
const DecideArgs = z.object({
  kind: z.enum(KINDS),
  id: uuid,
  decision: z.enum(['approved', 'rejected']),
  note: z.string().max(2000).optional(),
  itemId: uuid.optional(),
  idempotencyKey,
});

export const workflowWaiting: ToolDef[] = [
  {
    name: 'approvals_list',
    description:
      'Everything waiting on the seller in one queue, newest first: workflow approval steps, reprice proposals ' +
      '(a price change a rule wants to make) and detected events whose rule asked before acting. Each item has a ' +
      'kind, a title, what it is about (subject), the proposed change and when it expires. Pending unless state ' +
      'says decided.',
    inputSchema: {
      type: 'object',
      properties: {
        kinds: {
          type: 'array',
          items: { type: 'string', enum: [...KINDS] },
          description: 'Kinds to include: workflow, reprice, detected_event. Default all three.',
        },
        state: { type: 'string', enum: ['pending', 'decided'], description: 'pending (default) or decided.' },
        page: { type: 'integer', minimum: 1, description: '1-indexed page. Default 1.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Rows per page (1-100). Default 25.' },
      },
      additionalProperties: false,
    },
    handler: async (args) => {
      const { kinds, ...rest } = parseArgs(ListArgs, args);
      return apiGet('/v1/approvals', compact({ ...rest, kinds: kinds?.join(',') }));
    },
  },
  {
    name: 'approvals_decide',
    description:
      'Approve or reject one item from approvals_list. workflow: the parked run resumes down that port. reprice: ' +
      'approved applies the recorded price, rejected skips it. detected_event: approved runs what the rule asked ' +
      'to do, rejected dismisses it. Only decide what the seller asked you to. 409 when it was already decided.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: [...KINDS], description: 'The item kind from approvals_list.' },
        id: { type: 'string', format: 'uuid', description: 'The item id from approvals_list.' },
        decision: { type: 'string', enum: ['approved', 'rejected'], description: 'approved goes ahead; rejected does not.' },
        note: {
          type: 'string',
          description: 'Optional note: kept with a workflow decision, the reason of a dismissed detected event.',
        },
        itemId: {
          type: 'string',
          format: 'uuid',
          description: 'detected_event + approved only: the inventory item the event is about, when not the suggested one.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['kind', 'id', 'decision'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { kind, id, idempotencyKey: key, ...body } = parseArgs(DecideArgs, args);
      return apiPost(`/v1/approvals/${enc(kind)}/${enc(id)}/decide`, compact(body), key);
    },
  },
];
