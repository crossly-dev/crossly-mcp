import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const FIELDS = ['title', 'description', 'price', 'condition', 'brand', 'size', 'colors', 'tags'];
const AI_FIELDS = ['title', 'description', 'specifics', 'tags'];
const SOURCES = ['ai_bulk', 'mcp', 'workflow', 'manual', 'api'];

const ITEM_IDS_PROP = {
  type: 'array',
  items: { type: 'string', format: 'uuid' },
  minItems: 1,
  maxItems: 1000,
  description: 'Item ids from get_listing_proposal.',
};

const at = (id: unknown) => `/v1/listings/proposals/${encodeURIComponent(String(id))}`;

/**
 * Proposed listing changes: stage edits for the seller to approve instead of writing them. Use these whenever the
 * seller wants to review before anything changes: an AI rewrite of many listings, or values you worked out. Nothing
 * reaches a listing until apply_listing_proposal.
 */
export const listingProposalsTools: ToolDef[] = [
  {
    name: 'propose_listing_changes',
    description:
      'Stage listing changes for the seller to review in Crossly (Listings > Proposed changes), without writing ' +
      'anything. Either `items` [{ listingId, field, after }] (fields: title, description, price, condition, brand, ' +
      'size, colors, tags; `after` is the full new value: a string, a number for price, an array for colors/tags) or ' +
      '`listingIds` + `generate` { fields: [title, description, specifics, tags], instructions? } to have Crossly’s ' +
      'AI write them (answered while still `generating`: poll get_listing_proposal). Values equal to the listing’s ' +
      'are dropped; ones the store’s automation guardrails stop come back `blocked` with a reason. Returns the ' +
      'proposal with its items. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        items: {
          type: 'array',
          minItems: 1,
          maxItems: 1000,
          description: 'Staged values: one per listing and field (send this, or listingIds + generate).',
          items: {
            type: 'object',
            properties: {
              listingId: { type: 'string', format: 'uuid' },
              field: { type: 'string', enum: FIELDS },
              after: { description: 'The proposed value.' },
            },
            required: ['listingId', 'field', 'after'],
            additionalProperties: false,
          },
        },
        listingIds: {
          type: 'array',
          items: { type: 'string', format: 'uuid' },
          minItems: 1,
          maxItems: 100,
          description: 'Listings for the AI to improve (with generate), at most 100.',
        },
        generate: {
          type: 'object',
          description: 'Have the AI write the values: which fields (specifics = brand, size, color) and how.',
          properties: {
            fields: { type: 'array', items: { type: 'string', enum: AI_FIELDS }, minItems: 1 },
            instructions: { type: 'string', maxLength: 1000, description: 'How the AI should write them.' },
          },
          required: ['fields'],
          additionalProperties: false,
        },
        label: { type: 'string', maxLength: 200, description: 'What the seller sees as its title.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/proposals', body, idempotencyKey);
    },
  },
  {
    name: 'list_listing_proposals',
    description:
      'Proposals newest first: `source`, `status` (generating, open, closed, failed), item `counts` by status and ' +
      '`listingCount`. `status: open` lists those still waiting for the seller.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['open', 'closed', 'all'],
          description: 'open = waiting for review (or still generating), closed = reviewed or failed, all = both.',
        },
        source: {
          type: 'string',
          enum: SOURCES,
          description: 'ai_bulk = AI improve, mcp = an agent, workflow = a workflow step, manual = staged in the app, api = a PAT.',
        },
        limit: { type: 'number', description: '1-100, default 50.' },
        before: { type: 'string', description: "Cursor: the previous page's meta.nextBefore." },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as Record<string, unknown>;
      const query: Record<string, string> = {};
      for (const k of ['status', 'source', 'before']) if (typeof a[k] === 'string') query[k] = a[k] as string;
      if (typeof a.limit === 'number') query.limit = String(a.limit);
      return apiGet('/v1/listings/proposals', Object.keys(query).length > 0 ? query : undefined);
    },
  },
  {
    name: 'get_listing_proposal',
    description:
      'One proposal with every item: listing, field, before, after, status (pending, applied, rejected, blocked, ' +
      'failed) and the reason when blocked or failed.',
    inputSchema: {
      type: 'object',
      properties: { proposalId: { type: 'string', description: 'UUID of the proposal.' } },
      required: ['proposalId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(at(args.proposalId)),
  },
  {
    name: 'apply_listing_proposal',
    description:
      'Approve proposed changes: write `itemIds` (or every pending item with `all: true`) to the listings and push ' +
      'them to the marketplaces, as one change set (`changeSetId`, undo with revert_listing_change_set). This ' +
      'changes live listings: do it only when the seller approved. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        proposalId: { type: 'string', description: 'UUID of the proposal.' },
        itemIds: ITEM_IDS_PROP,
        all: { type: 'boolean', enum: [true], description: 'true = every pending item (instead of itemIds).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['proposalId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { proposalId, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`${at(proposalId)}/apply`, body, idempotencyKey);
    },
  },
  {
    name: 'reject_listing_proposal',
    description: 'Reject proposed changes: `itemIds`, or every pending item when none are given. Nothing is written.',
    inputSchema: {
      type: 'object',
      properties: {
        proposalId: { type: 'string', description: 'UUID of the proposal.' },
        itemIds: ITEM_IDS_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['proposalId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { proposalId, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`${at(proposalId)}/reject`, body, idempotencyKey);
    },
  },
  {
    name: 'regenerate_listing_proposal',
    description:
      'Have the AI rewrite pending items (`itemIds`, or all pending; at most 25 listings) following `instructions` ' +
      '("shorter titles", "mention it is vintage"). Each listing counts as one AI enhancement.',
    inputSchema: {
      type: 'object',
      properties: {
        proposalId: { type: 'string', description: 'UUID of the proposal.' },
        instructions: { type: 'string', minLength: 1, maxLength: 1000, description: 'What to change in the rewrite.' },
        itemIds: ITEM_IDS_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['proposalId', 'instructions'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { proposalId, idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost(`${at(proposalId)}/regenerate`, body, idempotencyKey);
    },
  },
];
