import { apiGet, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Inventory kits (composite SKUs): an inventory item made of other items (a card lot, a gift set, a multi-pack).
 * Its available stock is how many complete kits its components make; selling it takes the components off the
 * shelf and pushes the new counts to every marketplace the kit and its components are listed on.
 */
export const inventoryKitsTools: ToolDef[] = [
  {
    name: 'get_inventory_kit',
    description:
      "An inventory kit's contents: `isKit`, `available` (complete kits the components make, what the kit's " +
      'marketplaces advertise) and `components` (each item with its `qty` per kit, `available` stock, ' +
      '`kitsPossible` and whether it is the `limiting` one). A plain item returns `isKit: false`. List kits with ' +
      'list_inventory and `kits: "true"`.',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: { type: 'string', description: 'UUID of the inventory item.' },
      },
      required: ['inventoryItemId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/inventory/${encodeURIComponent(String(args.inventoryItemId))}/kit`),
  },
  {
    name: 'set_inventory_kit',
    description:
      "Make an inventory item a kit, or change what is in it: `components` is the FULL list of " +
      '`{ componentItemId, qty }` (qty = units of that item one kit uses). An empty list makes it a plain item ' +
      "again. A kit cannot contain itself or another kit. From then on the kit's stock follows its components and " +
      'cannot be adjusted directly; adjust the components. The new count is pushed to the kit\'s marketplaces ' +
      'unless `syncMarketplaces` is false. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: { type: 'string', description: 'UUID of the kit (an inventory item).' },
        components: {
          type: 'array',
          maxItems: 100,
          description: 'The FULL list of what one kit holds; [] makes it a plain item again.',
          items: {
            type: 'object',
            properties: {
              componentItemId: { type: 'string', description: 'UUID of an inventory item in the kit.' },
              qty: { type: 'integer', minimum: 1, maximum: 9999, description: 'Units of it one kit uses.' },
            },
            required: ['componentItemId', 'qty'],
            additionalProperties: false,
          },
        },
        syncMarketplaces: { type: 'boolean', description: "Push the kit's new count to its marketplaces (default true)." },
        ...IDEMPOTENCY_PROP,
      },
      required: ['inventoryItemId', 'components'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { inventoryItemId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        inventoryItemId: string;
        idempotencyKey?: string;
      };
      return apiPut(`/v1/inventory/${encodeURIComponent(inventoryItemId)}/kit`, body, idempotencyKey);
    },
  },
];
