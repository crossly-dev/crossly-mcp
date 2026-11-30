import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const TEMPLATES = ['sku_qr_2x1', 'sku_barcode_2x1', 'bin_4x6', 'avery_5160'];
const FIELDS = ['title', 'sku', 'price', 'location', 'size'];

const TEMPLATE_PROP = {
  type: 'string',
  enum: TEMPLATES,
  description:
    'sku_qr_2x1 (2 x 1 in roll: QR + text), sku_barcode_2x1 (2 x 1 in roll: Code 128 of the SKU), bin_4x6 (4 x 6 in: ' +
    'code large, QR, barcode), avery_5160 (Letter sheet of 30). Default: the store default.',
};
const FIELDS_PROP = {
  type: 'array',
  items: { type: 'string', enum: FIELDS },
  maxItems: FIELDS.length,
  description: 'What the label shows besides its QR / barcode. Default: the store default.',
};

/**
 * Inventory labels: SKU / QR labels for items and bin labels for locations, as a PDF or on the seller's print
 * station, and the store's default template and fields.
 */
export const inventoryLabelsTools: ToolDef[] = [
  {
    name: 'print_inventory_labels',
    description:
      'Print labels for inventory items (`itemIds`: SKU / QR labels) OR locations (`locationIds`: bin labels), up ' +
      "to 500. Each label has a QR of the item's / location's Crossly page and, where the template has one, a Code " +
      '128 barcode of the SKU / location code. Goes to the seller\'s print station when one is online and prints the ' +
      'size (`mode: "agent"`, `jobId`); otherwise, or with `pdfOnly`, returns `mode: "pdf"` and `url`, a signed PDF ' +
      'link valid 10 minutes, with the `reason`. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        itemIds: { type: 'array', items: { type: 'string' }, maxItems: 500, description: 'Inventory item UUIDs.' },
        locationIds: { type: 'array', items: { type: 'string' }, maxItems: 500, description: 'Location UUIDs.' },
        template: TEMPLATE_PROP,
        fields: FIELDS_PROP,
        copies: { type: 'integer', minimum: 1, maximum: 10, description: 'Copies of each label (default 1).' },
        pdfOnly: { type: 'boolean', description: 'Skip the print station and return the PDF link.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/inventory/labels/print', body, idempotencyKey);
    },
  },
  {
    name: 'get_inventory_label_settings',
    description: "The store's default label template and fields (what a print uses when it names none), and every template.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/inventory/labels/print-settings'),
  },
  {
    name: 'update_inventory_label_settings',
    description: "Set the store's default label template and/or fields (Settings > Inventory > Label templates).",
    inputSchema: {
      type: 'object',
      properties: { template: TEMPLATE_PROP, fields: FIELDS_PROP, ...IDEMPOTENCY_PROP },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut('/v1/inventory/labels/print-settings', body, idempotencyKey);
    },
  },
];
