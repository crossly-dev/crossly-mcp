import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

const KEY = {
  type: 'string',
  pattern: '^[ab]-[0-9a-f]{16}$',
  description: 'The group key from orders_ship_groups_list (a-… = same address, b-… = same buyer, no address yet).',
};

/** Ship together (GET /v1/orders/ship-groups, POST /v1/orders/ship-groups/:key/label). */
export const orderShipGroups: ToolDef[] = [
  {
    name: 'orders_ship_groups_list',
    description:
      'Unshipped orders going to the SAME buyer at the SAME address, across every marketplace and the Crossly store, ' +
      'grouped so they can ship as one parcel with one label (saves postage). Each group has leadOrderId (get rates on ' +
      'it), parcelsSaved, namesDiffer (recipient names disagree: confirm with the user first) and the town it ships to. ' +
      'Orders on marketplaces that print their own label per order are never grouped.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/orders/ship-groups'),
  },
  {
    name: 'orders_ship_groups_get',
    description: 'One ship-together group by key. 404 once a member shipped or was cancelled.',
    inputSchema: { type: 'object', properties: { key: KEY }, required: ['key'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/orders/ship-groups/${encodeURIComponent(String((args as { key: string }).key))}`),
  },
  {
    name: 'orders_ship_groups_buy_label',
    description:
      'Buy ONE shipping label for a ship-together group and put its tracking on every order in it (each marketplace is ' +
      "told). FIRST get rates on the group's leadOrderId with the combined box's weight and size (order_rates), " +
      'then pass that rateId here. Charges the shipping wallet once; a short wallet answers 402 with requiredCents. ' +
      "refundShipping=true also refunds Crossly-store buyers the shipping the combined label did not use (needs " +
      'orders:refund); only when the user asks. Returns per-order results. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        key: KEY,
        rateId: { type: 'string', description: "A rate id from the lead order's rates." },
        labelSize: { type: 'string', enum: ['4x6', 'letter'], description: 'Label paper: 4x6 thermal (default) or letter.' },
        leadOrderId: { type: 'string', description: "The leadOrderId the rate was quoted on (refused with 409 if the group's lead changed)." },
        refundShipping: { type: 'boolean', default: false, description: "Refund Crossly buyers' unused shipping." },
        ...IDEMPOTENCY_PROP,
      },
      required: ['key', 'rateId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { key, idempotencyKey, ...body } = args as Record<string, unknown> & { key: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/ship-groups/${encodeURIComponent(key)}/label`, body, idempotencyKey);
    },
  },
];
