/**
 * Inventory archive lifecycle — the half of it that lives outside
 * `tools/inventory.ts` (which sits at the 650-line limit). Spread into
 * `inventoryTools`, so these are `crossly inventory <verb>` like the rest.
 */
import { apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

export const inventoryArchiveToolDefs: ToolDef[] = [
  {
    name: 'inventory_bulk_restore',
    operation: 'createInventoryBulkRestore',
    description:
      'Restore archived inventory items — the undo of inventory_bulk_archive. Each item comes back as ' +
      '"active" when it has units available, or "sold_out" when it has none. Ids that are not archived, or ' +
      "not the seller's, are skipped; the response lists restoredIds so you can report exactly what came " +
      'back. Restoring does not relist anything on a marketplace. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 50000,
          description:
            'Inventory item UUIDs (inventory_items.id) to restore, 1-50000 of them. Find archived items with ' +
            'list_inventory status="archived".',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/inventory/bulk-restore', body, idempotencyKey);
    },
  },
];
