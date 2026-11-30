import { apiGet, apiPatch } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Reorder points and par levels: an item's own low-stock threshold ("Reorder at") and the stock a restock brings it
 * back to ("Restock to"), and the To restock list they feed (suggested order, 30-day velocity, last cost, supplier).
 */
export const reorderPointsTools: ToolDef[] = [
  {
    name: 'list_reorder_items',
    description:
      'The To restock list: inventory items whose available stock is at or below their own reorder point, most ' +
      'urgent first (fewest days of cover). Each has `available`, `reorderPoint`, `parLevel`, `suggestedQty` ' +
      '(par level minus available; null without a par level), `sold30d` and `dailyVelocity` (live sales of the last ' +
      '30 days), `daysOfCover`, `lastCostCents` (unit cost) and `preferredSupplier`. `meta.total` counts every due ' +
      'item. Use it to draft a purchase order.',
    inputSchema: {
      type: 'object',
      properties: {
        limit: { type: 'number', description: 'At most this many (1-500, default 100).' },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/inventory/reorder', typeof args.limit === 'number' ? { limit: String(args.limit) } : undefined),
  },
  {
    name: 'set_reorder_point',
    description:
      "Set one inventory item's reorder point (`reorderPoint`, \"Reorder at\": due a restock once available stock " +
      'is at or below it), par level (`parLevel`, "Restock to": the suggested order is par minus available) and/or ' +
      '`preferredSupplier`. null clears a value; an omitted one is left alone. The low-stock workflow trigger then ' +
      'fires once when the item crosses its reorder point. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: { type: 'string', description: 'UUID of the inventory item.' },
        reorderPoint: { type: ['integer', 'null'], minimum: 0, description: 'Whole number, 0 or more; null clears.' },
        parLevel: { type: ['integer', 'null'], minimum: 0, description: 'Whole number, 0 or more; null clears.' },
        preferredSupplier: { type: ['string', 'null'], description: 'Who you reorder from (200 characters max).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['inventoryItemId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { inventoryItemId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        inventoryItemId: string;
        idempotencyKey?: string;
      };
      return apiPatch(`/v1/inventory/${encodeURIComponent(inventoryItemId)}`, body, idempotencyKey);
    },
  },
];
