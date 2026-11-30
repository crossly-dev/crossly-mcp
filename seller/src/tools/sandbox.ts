import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The developer sandbox (`/v1/sandbox/*`). These tools work with a SANDBOX token
 * only (an app's sandbox client authorized as a sandbox seller); a live token is
 * refused with `sandbox_only`. Every simulation runs Crossly's real pipeline, so
 * the app's webhooks receive real-shaped events.
 */
const ADDRESS = {
  type: 'object',
  properties: {
    name: { type: 'string' },
    line1: { type: 'string' },
    line2: { type: 'string' },
    city: { type: 'string' },
    state: { type: 'string' },
    zip: { type: 'string' },
    country: { type: 'string', description: 'ISO 3166-1 alpha-2, e.g. "US".' },
    phone: { type: 'string' },
  },
  required: ['name', 'line1', 'city', 'state', 'zip', 'country'],
  additionalProperties: false,
} as const;

const ORDER_ID = { orderId: { type: 'string', description: 'The Crossly order id (from the order.created webhook or GET /v1/orders).' } } as const;

/** Body + idempotency key out of the tool args; each handler names its apiPost path literally (v1-parity scans for it). */
const split = (args: Record<string, unknown>): [Record<string, unknown>, string | undefined] => {
  const { idempotencyKey, ...body } = args;
  return [body, idempotencyKey as string | undefined];
};

export const sandboxTools: ToolDef[] = [
  {
    name: 'sandbox_info',
    operation: 'getSandbox',
    description: 'Sandbox only: which sandbox seller this token acts on, its simulated channels (Crossly shop, eBay, Shopify, Poshmark, ...) and the failure modes the Crossly-Sandbox-Simulate header accepts.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/sandbox'),
  },
  {
    name: 'sandbox_reset',
    operation: 'createSandboxReset',
    description: 'Sandbox only: restore the sandbox seller to its seed (inventory, listings, orders). The app\'s grant and webhook subscriptions are kept, so tokens and endpoints keep working.',
    inputSchema: { type: 'object', properties: { ...IDEMPOTENCY_PROP }, additionalProperties: false },
    handler: (args) => apiPost('/v1/sandbox/reset', ...split(args)),
  },
  {
    name: 'sandbox_simulate_order',
    operation: 'createSandboxSimulateOrder',
    description:
      'Sandbox only: simulate a sale through the real sale pipeline (order.created with line items, sale.detected, stock decrement, cross-channel delist/quantity updates). ' +
      'One line or several; from a marketplace or Crossly\'s shop ("crossly"). address "delayed" sends the order without the buyer address, which arrives a few seconds later.',
    inputSchema: {
      type: 'object',
      properties: {
        lines: {
          type: 'array',
          description: 'The order lines: each a listing (listingId or sku) and a quantity. Several lines make one multi-line order, one order row per line.',
          minItems: 1,
          maxItems: 20,
          items: {
            type: 'object',
            properties: {
              listingId: { type: 'string' },
              sku: { type: 'string', description: 'Instead of listingId: the listing\'s or inventory item\'s SKU.' },
              quantity: { type: 'integer', minimum: 1 },
              unitPrice: { type: 'number', minimum: 0, description: 'Dollars; defaults to the channel price.' },
            },
            additionalProperties: false,
          },
        },
        platform: { type: 'string', description: 'The channel: "crossly", "ebay", "shopify", "poshmark", ... Default: Crossly\'s shop when every line is on it.' },
        address: { type: 'string', enum: ['inline', 'delayed'], description: '"inline" (default): the order carries the buyer address. "delayed": it arrives a few seconds later, as on Poshmark or Mercari.' },
        buyer: {
          type: 'object',
          description: 'Optional buyer: username, email and shipping address. Omitted: a realistic simulated buyer.',
          properties: { username: { type: 'string' }, email: { type: 'string' }, address: ADDRESS },
          additionalProperties: false,
        },
        shippingCharged: { type: 'number', minimum: 0, description: 'Shipping the buyer paid, in DOLLARS (added to the order total).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['lines'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/sandbox/simulate/order', ...split(args)),
  },
  {
    name: 'sandbox_simulate_cancellation',
    operation: 'createSandboxSimulateOrder.cancelled',
    description: 'Sandbox only: the buyer or the marketplace cancels an order (order.cancelled; stock returns).',
    inputSchema: { type: 'object', properties: { ...ORDER_ID, reason: { type: 'string', description: 'The cancellation reason the marketplace reports.' }, ...IDEMPOTENCY_PROP }, required: ['orderId'], additionalProperties: false },
    handler: (args) => apiPost('/v1/sandbox/simulate/order.cancelled', ...split(args)),
  },
  {
    name: 'sandbox_simulate_refund',
    operation: 'createSandboxSimulateRefund',
    description: 'Sandbox only: refund an order in full or in part (refund.issued). Simulated: no money moves.',
    inputSchema: { type: 'object', properties: { ...ORDER_ID, amount: { type: 'number', exclusiveMinimum: 0, description: 'Refund in DOLLARS; omitted = the full sale price.' }, reason: { type: 'string', description: 'Why it was refunded.' }, ...IDEMPOTENCY_PROP }, required: ['orderId'], additionalProperties: false },
    handler: (args) => apiPost('/v1/sandbox/simulate/refund', ...split(args)),
  },
  {
    name: 'sandbox_simulate_delivery',
    operation: 'createSandboxSimulateOrder.delivered',
    description: 'Sandbox only: the carrier delivers a shipped order now (order.delivered). Pushing tracking also delivers it on its own after a short delay.',
    inputSchema: { type: 'object', properties: { ...ORDER_ID, ...IDEMPOTENCY_PROP }, required: ['orderId'], additionalProperties: false },
    handler: (args) => apiPost('/v1/sandbox/simulate/order.delivered', ...split(args)),
  },
  {
    name: 'sandbox_simulate_address',
    operation: 'createSandboxSimulateOrder.address',
    description: 'Sandbox only: the buyer address of an order simulated with address "delayed" arrives now (order.address_available fires).',
    inputSchema: { type: 'object', properties: { ...ORDER_ID, address: { ...ADDRESS, description: 'The address that arrives; omitted = the one held for the order, or a simulated one.' }, ...IDEMPOTENCY_PROP }, required: ['orderId'], additionalProperties: false },
    handler: (args) => apiPost('/v1/sandbox/simulate/order.address', ...split(args)),
  },
  {
    name: 'sandbox_simulate_sold_out',
    operation: 'createSandboxSimulateListing.soldOut',
    description: 'Sandbox only: a listing sells out on a marketplace with no order (stock moves, the other channels delist).',
    inputSchema: {
      type: 'object',
      properties: { listingId: { type: 'string', description: 'The listing that sold out.' }, platform: { type: 'string', description: 'The channel it sold out on, e.g. "ebay" or "crossly".' }, ...IDEMPOTENCY_PROP },
      required: ['listingId', 'platform'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/sandbox/simulate/listing.sold_out', ...split(args)),
  },
  {
    name: 'sandbox_simulate_inventory',
    operation: 'createSandboxSimulateInventory',
    description: 'Sandbox only: change stock (set, increase or decrease) by inventory item id or SKU; the new quantity is pushed to every channel.',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: { type: 'string', description: 'The inventory item; or give sku.' },
        sku: { type: 'string', description: 'The inventory item SKU, instead of inventoryItemId.' },
        mode: { type: 'string', enum: ['set', 'increase', 'decrease'], description: '"set": available becomes value. "increase"/"decrease": change it by value (never below 0).' },
        value: { type: 'integer', minimum: 0, description: 'Units.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['mode', 'value'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/sandbox/simulate/inventory', ...split(args)),
  },
  {
    name: 'sandbox_events',
    operation: 'listSandboxEvents',
    description: 'Sandbox only: the simulated marketplaces\' call log (verb, channel, outcome, latency), newest first.',
    inputSchema: { type: 'object', properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'How many calls to return, newest first (default 50).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/sandbox/events', args),
  },
];
