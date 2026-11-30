import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const MANUAL_REASONS = ['received', 'recount', 'damaged', 'lost', 'found', 'written_off', 'returned', 'transfer', 'correction'];
const ALL_REASONS = [...MANUAL_REASONS, 'sold', 'reserved', 'released'];

/**
 * Stock adjustments with reason codes and the adjustments ledger: adjust an item's available stock saying why
 * (received, damaged, lost, recount…), and read every stock move with its reason. Lost and written-off stock posts
 * its cost to Books as an inventory write-off.
 */
export const stockAdjustmentsTools: ToolDef[] = [
  {
    name: 'adjust_stock',
    description:
      "Adjust one inventory item's AVAILABLE stock with a reason. Send `delta` (signed: +3 received, -1 damaged) or " +
      '`setTo` (the count to end at), never both. `reason` must match the direction: received, found and returned ' +
      'add; damaged, lost and written_off remove; recount, transfer and correction go either way. Lost and ' +
      "written_off post the units' cost to Books as an inventory write-off. `unitIds` (damaged / lost / " +
      'written_off) also marks those serialised units written off. The new count is pushed to every marketplace ' +
      '(a drop to 0 ends listings) unless `syncMarketplaces` is false. This changes live stock: do it only when ' +
      'the seller asked. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: { type: 'string', description: 'UUID of the inventory item.' },
        delta: { type: 'number', description: 'Signed whole-number change to available stock.' },
        setTo: { type: 'number', description: 'The available count to end at (0 or more).' },
        reason: { type: 'string', enum: MANUAL_REASONS, description: 'Why the stock changed.' },
        note: { type: 'string', description: 'A note kept on the ledger row (500 characters max).' },
        unitIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Identified unit UUIDs to mark written off (damaged, lost, written_off only).',
        },
        syncMarketplaces: { type: 'boolean', description: 'Push the new count to the marketplaces. Default true.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['inventoryItemId', 'reason'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { inventoryItemId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        inventoryItemId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/inventory/${encodeURIComponent(inventoryItemId)}/adjust`, body, idempotencyKey);
    },
  },
  {
    name: 'list_stock_adjustments',
    description:
      'The adjustments ledger: every stock move newest first with `delta`, `quantityBefore` / `quantityAfter`, ' +
      '`reason` (null when it predates reasons), `note`, who made it and `writeOffCents` for lost / written-off ' +
      "stock. Use it to explain why an item's stock is what it is. Page with `before` = the previous `meta.nextBefore`.",
    inputSchema: {
      type: 'object',
      properties: {
        reason: { type: 'string', enum: ALL_REASONS, description: 'Only moves with this reason.' },
        from: { type: 'string', description: 'First UTC day, YYYY-MM-DD.' },
        to: { type: 'string', description: 'Last UTC day, YYYY-MM-DD.' },
        itemId: { type: 'string', description: 'Only this inventory item (UUID).' },
        limit: { type: 'number', description: 'At most this many (1-200, default 50).' },
        before: { type: 'string', description: "Cursor: the previous page's meta.nextBefore." },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const query: Record<string, string> = {};
      for (const k of ['reason', 'from', 'to', 'itemId', 'before'] as const) {
        if (typeof args[k] === 'string') query[k] = args[k] as string;
      }
      if (typeof args.limit === 'number') query.limit = String(args.limit);
      return apiGet('/v1/inventory/adjustments', Object.keys(query).length > 0 ? query : undefined);
    },
  },
];
