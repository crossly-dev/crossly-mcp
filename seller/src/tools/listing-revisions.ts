import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const SOURCES = ['editor', 'bulk_edit', 'grid', 'ai_improve', 'repricer', 'workflow', 'api', 'mcp', 'restore', 'revert'];

function pageQuery(args: Record<string, unknown>, keys: readonly string[]): Record<string, string> | undefined {
  const query: Record<string, string> = {};
  for (const k of keys) if (typeof args[k] === 'string') query[k] = args[k] as string;
  if (typeof args.limit === 'number') query.limit = String(args.limit);
  return Object.keys(query).length > 0 ? query : undefined;
}

/**
 * Listing revision history and undo: every edit to a listing (editor save, bulk edit, workflow, API call) is a
 * revision inside a change set. Read a listing's history, list change sets, undo one, or restore a listing to an
 * earlier version. Kept 90 days.
 */
export const listingRevisionsTools: ToolDef[] = [
  {
    name: 'list_listing_revisions',
    description:
      "A listing's edit history, newest first: each revision's `diff` ({ field: { from, to } } over title, " +
      'description, price, quantity, condition, brand, size, color, tags, sku, images, category), the change set ' +
      'it belongs to (`changeSetId`, `source`), who made it (`actor.kind`: user, member, workflow, ai, api, mcp) and ' +
      '`revertedAt` when it was undone. Use it to explain how a listing got its current values. Page with `before` ' +
      '= the previous `meta.nextBefore`.',
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'UUID of the listing.' },
        limit: { type: 'number', description: 'At most this many (1-200, default 50).' },
        before: { type: 'string', description: "Cursor: the previous page's meta.nextBefore." },
      },
      required: ['listingId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        `/v1/listings/${encodeURIComponent(String(args.listingId))}/revisions`,
        pageQuery(args as Record<string, unknown>, ['before']),
      ),
  },
  {
    name: 'list_listing_change_sets',
    description:
      'Change sets newest first: each action that changed listings (an editor save, a bulk edit, a workflow step, ' +
      'an undo) with `source`, `rowCount`, the `fields` it touched, who made it, `revertedAt` once undone and a ' +
      'sample of its listings. Find the change to undo here, then call revert_listing_change_set.',
    inputSchema: {
      type: 'object',
      properties: {
        source: { type: 'string', enum: SOURCES, description: 'Only change sets from this tool.' },
        limit: { type: 'number', description: 'At most this many (1-200, default 50).' },
        before: { type: 'string', description: "Cursor: the previous page's meta.nextBefore." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/listings/change-sets', pageQuery(args as Record<string, unknown>, ['source', 'before'])),
  },
  {
    name: 'get_listing_change_set',
    description: 'One change set with its revisions (each listing it changed, with the field diff).',
    inputSchema: {
      type: 'object',
      properties: { changeSetId: { type: 'string', description: 'UUID of the change set.' } },
      required: ['changeSetId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/listings/change-sets/${encodeURIComponent(String(args.changeSetId))}`),
  },
  {
    name: 'revert_listing_change_set',
    description:
      'Undo a change set: every listing it changed goes back to its old values, pushed to the marketplaces it is ' +
      'live on. Fields edited again since are left alone and returned in `skipped`. The undo is a change set too ' +
      '(`changeSetId`), so it can itself be undone. This changes live listings: do it only when the seller asked. ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        changeSetId: { type: 'string', description: 'UUID of the change set to undo.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['changeSetId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { changeSetId, idempotencyKey } = args as { changeSetId: string; idempotencyKey?: string };
      return apiPost(`/v1/listings/change-sets/${encodeURIComponent(changeSetId)}/revert`, {}, idempotencyKey);
    },
  },
  {
    name: 'restore_listing_revision',
    description:
      'Put a listing back to how it was BEFORE a revision: every field that revision or a later one changed gets ' +
      'its earlier value, pushed to the marketplaces. This changes a live listing: do it only when the seller ' +
      'asked. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        listingId: { type: 'string', description: 'UUID of the listing.' },
        revisionId: { type: 'string', description: 'UUID of the revision to go back before.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listingId', 'revisionId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listingId, revisionId, idempotencyKey } = args as {
        listingId: string;
        revisionId: string;
        idempotencyKey?: string;
      };
      return apiPost(
        `/v1/listings/${encodeURIComponent(listingId)}/revisions/${encodeURIComponent(revisionId)}/restore`,
        {},
        idempotencyKey,
      );
    },
  },
];
