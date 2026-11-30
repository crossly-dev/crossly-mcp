/**
 * Insurance, signature and customs on a Crossly Shipping label (the api's shared constants/shipping-add-ons.ts):
 * the `order_rates` input properties, and the `get_order_shipping_protection` read.
 */
import { apiGet } from '../../api.js';
import type { ToolDef } from '../types.js';

/** Spread into order_rates' inputSchema.properties. */
export const SHIPPING_ADD_ON_PROPS = {
  insurance: {
    type: 'object',
    description:
      'Insurance cover for the parcel: { amountCents } in USD CENTS (at most 5000000). amountCents 0 = no ' +
      "insurance. Omit to follow the store's rule (by default every order of $100+ is insured for its total). The " +
      'cost is priced into every quoted rate.',
    properties: { amountCents: { type: 'integer', minimum: 0, maximum: 5_000_000 } },
    required: ['amountCents'],
    additionalProperties: false,
  },
  signature: {
    type: 'string',
    enum: ['none', 'standard', 'adult'],
    description:
      "Signature confirmation on delivery. Omit to follow the store's rule. adult = the recipient must be 21+ " +
      '(carrier-checked). Priced into every quoted rate.',
  },
  customs: {
    type: 'object',
    description:
      'Only for a label that crosses a border. Omit to declare the order’s own lines (title, price paid, the ' +
      "listing's HS code and origin); get_order_shipping_protection returns them to edit. Declared values must be " +
      'what the buyer paid: under-declaring is a customs offence the seller answers for.',
    properties: {
      contentsType: {
        type: 'string',
        enum: ['MERCHANDISE', 'GIFT', 'DOCUMENTS', 'SAMPLE', 'RETURN_MERCHANDISE', 'HUMANITARIAN_DONATION', 'OTHER'],
        description: 'Default MERCHANDISE (a sale). OTHER needs contentsExplanation.',
      },
      contentsExplanation: { type: 'string', maxLength: 200 },
      items: {
        type: 'array',
        minItems: 1,
        maxItems: 50,
        items: {
          type: 'object',
          properties: {
            description: { type: 'string', maxLength: 200 },
            quantity: { type: 'integer', minimum: 1 },
            valueCents: { type: 'integer', minimum: 1, description: 'Per unit, USD cents.' },
            weightOz: { type: 'number', description: 'Per unit, ounces; omit to share the parcel weight.' },
            hsCode: { type: 'string', description: 'HS / Schedule B number, e.g. 9504.40.' },
            originCountry: { type: 'string', description: 'ISO 3166 alpha-2 where the item was made.' },
          },
          required: ['description', 'quantity', 'valueCents', 'originCountry'],
          additionalProperties: false,
        },
      },
      eelPfc: {
        type: 'string',
        enum: ['NOEEI_30_37_a', 'NOEEI_30_37_h', 'NOEEI_30_37_f', 'NOEEI_30_36'],
        description: 'US exports only: the EEI exemption. Default NOEEI_30_37_a (under $2,500 a line).',
      },
    },
    required: ['items'],
    additionalProperties: false,
  },
} as const;

export const shippingProtectionTools: ToolDef[] = [
  {
    name: 'get_order_shipping_protection',
    description:
      "Insurance, signature and customs starting values for an order's Crossly Shipping label: the store's rules " +
      '(insure orders over $X, require a signature over $Y) applied to the order total, whether the label crosses a ' +
      'border (international) and, when it does, the order lines as customs items. Show these to the seller, then ' +
      'pass any changes as insurance / signature / customs to order_rates. orders:read.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Order UUID from list_orders.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/orders/${encodeURIComponent(args.id as string)}/shipping-protection`),
  },
];
