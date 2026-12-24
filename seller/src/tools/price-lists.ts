import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Price watch lists, the watchlist CSV export and the bulk watch import (docs/PRICE-HISTORY.md). PRIVACY: everything
 * here is the signed-in seller's OWN account. MONEY is integer CENTS in every argument; the CSV holds formatted text.
 */

const ID = (what: string) => ({ type: 'string', format: 'uuid', description: what });

export const priceListsTools: ToolDef[] = [
  {
    name: 'price_lists_list',
    description:
      "List the seller's own price watch lists (up to 20): each list's name and the ids of the watches in it. Read-only.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/price-lists'),
  },
  {
    name: 'price_list_create',
    description:
      "Create a price watch list (a named group of the seller's watches). Names are unique per account; at most 20 lists.",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 60, description: 'List name.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/price-lists', { name: args.name }, args.idempotencyKey as string | undefined),
  },
  {
    name: 'price_list_rename',
    description: "Rename one of the seller's price watch lists.",
    inputSchema: {
      type: 'object',
      properties: {
        listId: ID('List id (from price_lists_list).'),
        name: { type: 'string', minLength: 1, maxLength: 60, description: 'New name.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listId', 'name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listId } = args as { listId: string };
      return apiPatch(
        `/v1/price-lists/${encodeURIComponent(listId)}`,
        { name: args.name },
        args.idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'price_list_delete',
    description: "Delete one of the seller's price watch lists. Its watches stay watched.",
    inputSchema: {
      type: 'object',
      properties: { listId: ID('List id (from price_lists_list).'), ...IDEMPOTENCY_PROP },
      required: ['listId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listId } = args as { listId: string };
      return apiDelete(`/v1/price-lists/${encodeURIComponent(listId)}`, args.idempotencyKey as string | undefined);
    },
  },
  {
    name: 'price_list_watches_add',
    description: "Put some of the seller's price watches (1 to 200 watch ids) in one of their lists.",
    inputSchema: {
      type: 'object',
      properties: {
        listId: ID('List id (from price_lists_list).'),
        watchIds: {
          type: 'array',
          minItems: 1,
          maxItems: 200,
          items: { type: 'string', format: 'uuid' },
          description: 'Ids of your own price watches to put in the list.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['listId', 'watchIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listId } = args as { listId: string };
      return apiPost(
        `/v1/price-lists/${encodeURIComponent(listId)}/watches`,
        { watchIds: args.watchIds },
        args.idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'price_list_watch_remove',
    description: "Take one watch out of one of the seller's lists. The watch itself stays on the watchlist.",
    inputSchema: {
      type: 'object',
      properties: {
        listId: ID('List id (from price_lists_list).'),
        watchId: ID('Watch id (from price_watches_list).'),
        ...IDEMPOTENCY_PROP,
      },
      required: ['listId', 'watchId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { listId, watchId } = args as { listId: string; watchId: string };
      return apiDelete(
        `/v1/price-lists/${encodeURIComponent(listId)}/watches/${encodeURIComponent(watchId)}`,
        args.idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'price_watches_export',
    description:
      "Export the seller's price watchlist (or one list) as CSV text: current price, target, 30-day low, 30-day average, " +
      '90-day and all-time low, stock, store link and note per watch. Returns { filename, rowCount, csv }. Read-only.',
    inputSchema: {
      type: 'object',
      properties: { listId: ID('Export only this list (from price_lists_list). Omit for every watch.') },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/price-lists/export', { ...(args.listId ? { listId: args.listId } : {}) }),
  },
  {
    name: 'price_watches_import',
    description:
      'Watch up to 100 items at once from pasted barcodes (UPC/EAN), gtin:/mpn: product keys or https store product ' +
      'links. Returns one result per entry (added, exists, not_found, invalid, limit, error); one bad entry never ' +
      'fails the others. An item Crossly has never seen is not_found. Optionally add them to a list and set one ' +
      'target price (integer cents) on all of them.',
    inputSchema: {
      type: 'object',
      properties: {
        text: {
          type: 'string',
          description: 'Entries separated by whitespace, commas or semicolons. Pass text or lines.',
        },
        lines: { type: 'array', maxItems: 100, items: { type: 'string' }, description: 'One entry per item.' },
        listId: ID('Also put the watches in this list.'),
        targetPriceCents: {
          type: 'integer',
          minimum: 1,
          maximum: 100000000,
          description: 'Alert price in integer cents (1999 = $19.99) for every entry.',
        },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        '/v1/price-lists/import',
        {
          ...(args.text !== undefined ? { text: args.text } : {}),
          ...(args.lines !== undefined ? { lines: args.lines } : {}),
          ...(args.listId ? { listId: args.listId } : {}),
          ...(args.targetPriceCents !== undefined ? { targetPriceCents: args.targetPriceCents } : {}),
        },
        args.idempotencyKey as string | undefined,
      ),
  },
];
