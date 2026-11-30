import { apiGet, apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

const ID_PROP = {
  type: 'string',
  description:
    'Crossly order UUID. The order must be on a marketplace that supports this label action (400 otherwise).',
} as const;

const PACKAGE_PROPS = {
  weightOz: { type: 'number', description: 'Package weight in OUNCES.' },
  lengthIn: { type: 'number', description: 'Box length in inches (send all three or none).' },
  widthIn: { type: 'number', description: 'Box width in inches.' },
  heightIn: { type: 'number', description: 'Box height in inches.' },
} as const;

const idOnly: ToolDef['inputSchema'] = { type: 'object', properties: { id: ID_PROP }, required: ['id'], additionalProperties: false };

/**
 * Marketplace-issued shipping labels, one set of tools for every platform. Mirrors
 * /api/v1/orders/:id/platform-label/*. What each marketplace supports is its label capability: pulling an
 * existing label works wherever a label exists (pull_platform_label); some marketplaces SELL extra labels
 * (options / quote / purchase: Poshmark), some GENERATE the label once the package is confirmed (state / package /
 * purchase / packing slip: Whatnot). The order_whatnot_* tools are kept aliases.
 */
export const orderPlatformLabel: ToolDef[] = [
  {
    name: 'order_platform_label_pull',
    operation: 'createOrderPlatformLabelPull',
    description:
      "Pull the label the marketplace already made for this order into Crossly: stores the label URL on the order and " +
      'pushes an ORDER_STATUS_UPDATE. Same as order_pull_platform_label (its older route). 400 ' +
      'platform_does_not_provide_label where the marketplace issues none; use order_rates + order_label there.',
    inputSchema: {
      type: 'object',
      properties: { id: ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/platform-label/pull`, {}, idempotencyKey);
    },
  },
  {
    name: 'order_platform_label_state',
    operation: 'getOrderPlatformLabelState',
    description:
      "Read the marketplace's shipment for an order: status, package (weightOz, dimensionsIn), labelUrl, " +
      'trackingNumber, carrier, canGenerateLabel. A label already on it is recorded on the Crossly order as a side ' +
      'effect (recorded: true). Marketplaces that generate labels (Whatnot).',
    inputSchema: idOnly,
    handler: (args) => {
      // A plain `${encodeURIComponent(id)}` — the v1-parity scanner reads the route from this template.
      const id = String((args as { id: string }).id);
      return apiGet(`/v1/orders/${encodeURIComponent(id)}/platform-label/state`);
    },
  },
  {
    name: 'order_platform_label_options',
    operation: 'getOrderPlatformLabelOption',
    description:
      'What buying a marketplace label offers for this order: weight tiers with what each costs the seller, and ' +
      'whether an email account is connected (email-only labels need one). Marketplaces that sell labels (Poshmark).',
    inputSchema: idOnly,
    handler: (args) => {
      const id = String((args as { id: string }).id);
      return apiGet(`/v1/orders/${encodeURIComponent(id)}/platform-label/options`);
    },
  },
  {
    name: 'order_platform_label_url',
    operation: 'getOrderPlatformLabelUrl',
    description:
      "A fresh link to the marketplace's label sheet. It expires in minutes: fetch again rather than store it.",
    inputSchema: idOnly,
    handler: (args) => {
      const id = String((args as { id: string }).id);
      return apiGet(`/v1/orders/${encodeURIComponent(id)}/platform-label/url`);
    },
  },
  {
    name: 'order_platform_label_quote',
    operation: 'createOrderPlatformLabelQuote',
    description:
      'Quote what buying a replacement / heavier / additional marketplace label costs, before the seller is ' +
      'charged. Read-only. Body as for order_platform_label_purchase.',
    inputSchema: {
      type: 'object',
      properties: {
        id: ID_PROP,
        labelReason: {
          type: 'string',
          description: 'wrong_size | overweight_package | additional_label | label_expired | never_received',
        },
        labelWeightOz: { type: 'number', description: 'A weight tier from order_platform_label_options.' },
        labelQuantity: { type: 'integer', description: 'Additional labels only, 1-10.' },
      },
      required: ['id', 'labelReason', 'labelWeightOz'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as Record<string, unknown> & { id: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/platform-label/quote`, body);
    },
  },
  {
    name: 'order_platform_label_purchase',
    operation: 'createOrderPlatformLabelPurchase',
    description:
      'Buy a marketplace label (Poshmark: replacement / heavier / additional, CHARGED to the seller; quote first) or ' +
      'have the marketplace generate it (Whatnot: base postage paid by Whatnot; refuses a surcharge unless ' +
      'acceptSurchargeCents covers it), and record it on the order. Additional Poshmark labels arrive by email only.',
    inputSchema: {
      type: 'object',
      properties: {
        id: ID_PROP,
        labelReason: { type: 'string', description: 'Poshmark: why a new label is needed.' },
        labelWeightOz: { type: 'number', description: 'Poshmark: a weight tier.' },
        labelQuantity: { type: 'integer', description: 'Poshmark additional labels only, 1-10.' },
        acceptSurchargeCents: { type: 'integer', description: 'Whatnot: CENTS of surcharge the seller agreed to.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/platform-label/purchase`, body, idempotencyKey);
    },
  },
  {
    name: 'order_platform_label_quote_package',
    operation: 'createOrderPlatformLabelPackageQuote',
    description:
      "Quote what changing the marketplace shipment's package would cost the seller, in CENTS (costCents). Read-only.",
    inputSchema: {
      type: 'object',
      properties: { id: ID_PROP, ...PACKAGE_PROPS },
      required: ['id', 'weightOz'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as Record<string, unknown> & { id: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/platform-label/package/quote`, body);
    },
  },
  {
    name: 'order_platform_label_update_package',
    operation: 'createOrderPlatformLabelPackage',
    description:
      'Save the package (weight + box) the marketplace prices the label from. Refuses a change that costs money ' +
      'unless acceptCostCents >= the quoted cost — quote first with order_platform_label_quote_package.',
    inputSchema: {
      type: 'object',
      properties: {
        id: ID_PROP,
        ...PACKAGE_PROPS,
        acceptCostCents: {
          type: 'integer',
          description: 'CENTS the seller agreed the marketplace may charge. Default 0.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'weightOz'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/orders/${encodeURIComponent(id)}/platform-label/package`, body, idempotencyKey);
    },
  },
  {
    name: 'order_platform_label_packing_slip',
    operation: 'getOrderPlatformLabelPackingSlip',
    description:
      "A fresh link to the marketplace's own packing slip PDF for this order (fetch again rather than store).",
    inputSchema: idOnly,
    handler: (args) => {
      const id = String((args as { id: string }).id);
      return apiGet(`/v1/orders/${encodeURIComponent(id)}/platform-label/packing-slip`);
    },
  },
];
