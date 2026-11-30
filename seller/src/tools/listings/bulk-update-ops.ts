/**
 * The `updates` object of list_bulk_update / list_bulk_update_preview (POST /v1/listings/bulk-update and /preview).
 * Mirrors the api's zod schema (packages/shared listing-bulk-edit.ts BulkEditUpdatesSchema): every op optional and
 * independent, an unknown op is a 400.
 */
const TEXT_OP = {
  type: 'object',
  properties: {
    action: { type: 'string', enum: ['set', 'insert_start', 'insert_end', 'find_replace', 'remove'] },
    value: { type: 'string' },
    find: { type: 'string' },
    replace: { type: 'string' },
  },
  required: ['action'],
  additionalProperties: false,
} as const;

const ROUNDING = { type: 'string', enum: ['up', 'down', 'none'], description: 'Default none.' } as const;
const NULLABLE_TEXT = { type: ['string', 'null'], description: 'null or "" clears it.' } as const;
const TAGS = { type: 'array', items: { type: 'string' }, maxItems: 100 } as const;
const NULLABLE_NUMBER = { type: ['number', 'null'], minimum: 0 } as const;

export const BULK_UPDATES_PROP = {
  type: 'object',
  description:
    'The edit, as independent ops (send at least one). title / description: { action: set | insert_start | '
    + 'insert_end | find_replace | remove, value?, find?, replace? }. price: { action: set | drop_percent | '
    + 'drop_amount | raise_percent | raise_amount, value, rounding? } where value is US DOLLARS for set / *_amount '
    + 'and a PERCENT for *_percent (25 = 25%); floored at $0, 2 decimals. Text and price ops run against the '
    + 'listing’s effective value and write the MASTER listing; only the edited fields are pushed to the '
    + 'marketplaces. platformPrice writes ONE marketplace’s own price instead (set = dollars, percent / amount = '
    + 'the master price moved by value, from_rule = drop its own price so the channel price rule applies). '
    + 'categoryId without a platform sets the master category; with one, that marketplace’s category id. '
    + 'acceptOffers / offerFloor apply on every offer-taking marketplace the listing is on. cogs is the item’s '
    + 'cost in dollars (never published; only listings holding exactly one inventory item). sku.fromPreset '
    + 'generates a SKU per listing from a saved SKU preset. policyPresetId.set applies a saved return / shipping / '
    + 'payment policy; clear removes one kind’s pick.',
  properties: {
    title: TEXT_OP,
    description: TEXT_OP,
    price: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['set', 'drop_percent', 'drop_amount', 'raise_percent', 'raise_amount'] },
        value: { type: 'number' },
        rounding: ROUNDING,
      },
      required: ['action', 'value'],
      additionalProperties: false,
    },
    condition: {
      type: 'object',
      properties: { set: { type: ['string', 'null'], enum: ['new', 'like_new', 'good', 'fair', 'poor', 'refurbished', null] } },
      required: ['set'],
      additionalProperties: false,
    },
    brand: { type: 'object', properties: { set: NULLABLE_TEXT }, required: ['set'], additionalProperties: false },
    size: { type: 'object', properties: { set: NULLABLE_TEXT }, required: ['set'], additionalProperties: false },
    colors: {
      type: 'object',
      properties: { set: { type: 'array', items: { type: 'string' }, maxItems: 10 } },
      required: ['set'],
      additionalProperties: false,
    },
    categoryId: {
      type: 'object',
      properties: {
        set: {
          description: 'A category name / id, or { main, sub?, sub2? } for the master category.',
          anyOf: [
            { type: 'string' },
            {
              type: 'object',
              properties: { main: { type: 'string' }, sub: { type: 'string' }, sub2: { type: 'string' } },
              required: ['main'],
            },
          ],
        },
        platform: { type: 'string', description: 'Marketplace slug; omit for the master category.' },
      },
      required: ['set'],
      additionalProperties: false,
    },
    tags: {
      type: 'object',
      description: 'set replaces the tags; add / remove edit them (case-insensitive, order kept).',
      properties: { add: TAGS, remove: TAGS, set: TAGS },
      additionalProperties: false,
    },
    quantity: {
      type: 'object',
      description: 'Exactly one: set (>= 0) or adjust (+/- n, never below 0).',
      properties: { set: { type: 'integer', minimum: 0 }, adjust: { type: 'integer' } },
      additionalProperties: false,
    },
    cogs: { type: 'object', properties: { set: NULLABLE_NUMBER }, required: ['set'], additionalProperties: false },
    sku: {
      type: 'object',
      description: 'Exactly one: set (null clears) or fromPreset (a SKU preset id).',
      properties: { set: NULLABLE_TEXT, fromPreset: { type: 'string', format: 'uuid' } },
      additionalProperties: false,
    },
    policyPresetId: {
      type: 'object',
      description: 'Exactly one: set (a policy preset id) or clear (shipping | return | payment).',
      properties: {
        set: { type: 'string', format: 'uuid' },
        clear: { type: 'string', enum: ['shipping', 'return', 'payment'] },
      },
      additionalProperties: false,
    },
    package: {
      type: 'object',
      description: 'Weight (lb, oz) and box (inches); omitted keys are left alone, null clears.',
      properties: {
        weightLb: NULLABLE_NUMBER,
        weightOz: NULLABLE_NUMBER,
        lengthIn: NULLABLE_NUMBER,
        widthIn: NULLABLE_NUMBER,
        heightIn: NULLABLE_NUMBER,
      },
      additionalProperties: false,
    },
    acceptOffers: {
      type: 'object',
      properties: { set: { type: 'boolean' } },
      required: ['set'],
      additionalProperties: false,
    },
    offerFloor: {
      type: 'object',
      description: 'Exactly one: set (dollars; null clears) or percentOfPrice (0-100).',
      properties: { set: NULLABLE_NUMBER, percentOfPrice: { type: 'number', minimum: 0, maximum: 100 } },
      additionalProperties: false,
    },
    platformPrice: {
      type: 'object',
      properties: {
        platform: { type: 'string' },
        op: { type: 'string', enum: ['set', 'percent', 'amount', 'from_rule'] },
        value: { type: 'number', description: 'Required unless op is from_rule.' },
        rounding: ROUNDING,
      },
      required: ['platform', 'op'],
      additionalProperties: false,
    },
    descriptionFooter: {
      type: 'object',
      description: 'Exactly one: append (added once, after a blank line) or remove.',
      properties: { append: { type: 'string' }, remove: { type: 'string' } },
      additionalProperties: false,
    },
  },
  additionalProperties: false,
} as const;
