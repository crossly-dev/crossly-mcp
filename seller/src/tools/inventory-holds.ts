import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The inventory holds ledger: WHY units on the shelf are not for sale. An item's `quantityReserved` is derived —
 * units owed to open orders plus units under holds in force — and these tools read and end the holds.
 */
export const inventoryHoldsTools: ToolDef[] = [
  {
    name: 'list_inventory_holds',
    description:
      'List the holds on an inventory item: which program set units aside (`sourceKind`: wholesale_quote, ' +
      'rental_booking, live_lineup, cart, vault_submission, consignment, manual), its record (`sourceId`, e.g. the ' +
      'quote id), how many units (`qty`) and until when (`expiresAt`). `state` is `active`, `lapsed` (past its ' +
      'expiry but not released yet, units still off sale) or `released`. Use this to explain why an item shows ' +
      'reserved units with no open order. Holds in force only unless `history` is true.',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: {
          type: 'string',
          description:
            'UUID of the inventory ITEM (`inventory_items.id`), not a listing id or a unit id. Must belong to the ' +
            'calling account, otherwise 404.',
        },
        history: {
          type: 'boolean',
          description: 'Also return holds that already ended (released, converted to an order, expired). Default false.',
        },
      },
      required: ['inventoryItemId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        `/v1/inventory/${encodeURIComponent(args.inventoryItemId as string)}/holds`,
        args.history ? { history: 'true' } : undefined,
      ),
  },
  {
    name: 'release_inventory_hold',
    description:
      'Release one inventory hold now: its units go back on sale on every channel at once. Do this only when the ' +
      'program it was held for no longer needs the stock (the seller says so, or the quote / booking fell through) — ' +
      'releasing a live wholesale quote\'s hold lets a retail buyer take the units the trade buyer was promised. ' +
      'Returns 409 `hold_already_released` when it already ended. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        holdId: { type: 'string', description: 'UUID of the hold, from list_inventory_holds (`id`).' },
        reason: {
          type: 'string',
          enum: ['released', 'cancelled'],
          description: '`released` (default): freed early. `cancelled`: the program it was held for fell through.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['holdId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { holdId, idempotencyKey, ...body } = args as Record<string, unknown> & { holdId: string; idempotencyKey?: string };
      return apiPost(`/v1/inventory/holds/${encodeURIComponent(holdId)}/release`, body, idempotencyKey);
    },
  },
  {
    name: 'list_inventory_hold_issues',
    description:
      'List the stock problems the holds ledger finds across the account: `held_but_listed` (every unit of an item ' +
      'is held for a program, yet a marketplace listing is still live, so a buyer there could order a promised unit) ' +
      'and `expired_hold_unreleased` (a hold ran past its expiry but still keeps its units off sale; `holdIds` lists ' +
      'them, release with release_inventory_hold).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/inventory/holds/issues'),
  },
];
