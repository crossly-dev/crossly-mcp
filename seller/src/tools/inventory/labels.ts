/**
 * Inventory labels — the label tools, kept out of `tools/inventory.ts` (which
 * sits at the 650-line limit). Spread into `inventoryTools`, so these are
 * `crossly inventory <verb>` like the rest.
 */
import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

export const inventoryLabelToolDefs: ToolDef[] = [
  {
    name: 'inventory_bulk_labels',
    operation: 'createInventoryBulkLabel',
    description:
      'Bulk add/remove labels on inventory items. Pass addLabels and/or removeLabels arrays; at least one of the two must be ' +
      'non-empty. Idempotent — duplicates in the existing array are de-duplicated. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 50000,
          description:
            'Inventory item UUIDs (inventory_items.id) to relabel, 1-50000 of them. Get the set from ' +
            "list_inventory_ids. Ids that are not this seller's are silently skipped, so compare the returned " +
            '`updated` count against the length you sent.',
        },
        addLabels: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Label strings to ADD to every listed item, each max 100 chars. Merged into the existing labels and ' +
            'de-duplicated, so re-running is harmless. Defaults to [].',
        },
        removeLabels: {
          type: 'array',
          items: { type: 'string' },
          description:
            'Label strings to STRIP from every listed item, each max 100 chars; exact match, case-sensitive. Applied ' +
            'before addLabels. Defaults to []; the call 400s ("no_changes") if both arrays end up empty.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/inventory/bulk-labels', body, idempotencyKey);
    },
  },
  {
    name: 'inventory_labels_stats',
    operation: 'getInventoryLabelStat',
    description:
      'List every distinct label the seller has used across their catalog, with item-count and assigned color. Use this to ' +
      "show a 'manage labels' UI or audit which labels actually have items.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/inventory/labels/stats'),
  },
  {
    name: 'inventory_labels_rename',
    operation: 'createInventoryLabelRename',
    description:
      'Rename a label across every inventory item that carries it. Color metadata is migrated atomically. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        from: {
          type: 'string',
          description:
            'The existing label to rename, 1-100 chars. Exact, case-sensitive match — items that do not carry this ' +
            'exact string are untouched and the response `updated` count will be 0.',
        },
        to: {
          type: 'string',
          description:
            'The new label text, 1-100 chars. If an item already carries it the two labels MERGE and the duplicate ' +
            'collapses. Passing the same value as `from` is a no-op returning updated: 0.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['from', 'to'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/inventory/labels/rename', body, idempotencyKey);
    },
  },

  // ── Discovery helpers ──────────────────────────────────────────────────
  {
    name: 'list_inventory_labels',
    operation: 'getInventoryLabel',
    description:
      "List every distinct label across this user's inventory. Drives the labels filter chip in the web/mobile " +
      'inventory page. Pair with inventory_labels_stats for counts + colors.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/inventory/labels'),
  },
];
