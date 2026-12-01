import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const ORDER =
  'Evaluation order: (0) a per-listing per-platform price override wins and no rule runs; (1) the most specific enabled ' +
  'rule is picked: account+category > category > account > platform-wide, longest category prefix first; (2) FX: the ' +
  "master price (in the listing's currency, USD when unset) is converted to targetCurrency at the ECB reference rate " +
  'and multiplied by (1 + fxBufferPercent/100); (3) x (1 + adjustPercent/100); (4) + adjustFixed; (5) rounding, always ' +
  'UP; (6) clamp to maxPrice, then minPrice (the floor wins). A result of 0 or less, or a missing FX rate, refuses the publish. ' +
  'With mode "net_equalize", steps 3-4 are replaced by a solve before FX: the price on this platform whose payout after ' +
  'its fees equals the payout of the master price on primaryPlatform.';

/** Price rules are Pricing policies now (spec PO); these tools keep working over them. */
const NOW_PRICING_POLICIES =
  'Note: rules are now Pricing policies (kind "pricing" on list_policy_presets / create_policy_preset, placed per ' +
  'account with set_policy_applications); a rule id is its pricing policy id, and these tools keep working on them.';

/** Rule fields shared by set and update. */
const RULE_FIELDS = {
  enabled: {
    type: 'boolean',
    description: 'false keeps the rule saved but stops it applying. Default true on create.',
  },
  adjustPercent: {
    type: ['number', 'null'],
    minimum: -90,
    maximum: 500,
    description:
      'Markup (positive) or markdown (negative) as a PERCENT of the price after currency conversion: 10 = +10%, ' +
      '-5 = 5% off. null clears it. Range -90..500.',
  },
  adjustFixed: {
    type: ['number', 'null'],
    description:
      'A fixed amount added after the percent, in the OUTPUT currency (targetCurrency when set, else the ' +
      "listing's own currency), in major units: 2.5 = 2.50, not cents. Negative subtracts. null clears it.",
  },
  rounding: {
    type: 'string',
    enum: ['none', '99', '95', 'whole'],
    description:
      'Price ending, always rounding UP so the rule never undercuts its own markup: "99" = next X.99, "95" = next ' +
      'X.95, "whole" = next whole unit, "none" = to the cent.',
  },
  minPrice: {
    type: ['number', 'null'],
    description:
      'Floor in the OUTPUT currency (targetCurrency when set, else the listing currency), major units (dollars, ' +
      'euros...). Applied last and wins over maxPrice. null clears it.',
  },
  maxPrice: {
    type: ['number', 'null'],
    description:
      'Ceiling in the OUTPUT currency (targetCurrency when set, else the listing currency), major units. null clears it.',
  },
  targetCurrency: {
    type: ['string', 'null'],
    description:
      'ISO 4217 currency code (e.g. "EUR", "GBP") the platform lists in. Prices are converted automatically at the ' +
      "daily ECB reference rate. null = no conversion (the listing's own currency). Rejected when Crossly has no rate.",
  },
  fxBufferPercent: {
    type: 'number',
    minimum: 0,
    maximum: 50,
    description:
      'Extra PERCENT added on top of the exchange rate when converting, to absorb rate moves and conversion fees: ' +
      '2 = the converted price x 1.02. Only applies when a conversion happens. Default 0.',
  },
  mode: {
    type: 'string',
    enum: ['adjust', 'net_equalize'],
    description:
      '"adjust" (default): the percent / fixed adjustment. "net_equalize": list at the price whose payout after this ' +
      "platform's fees equals the payout of the master price on primaryPlatform (adjustPercent / adjustFixed are " +
      'ignored; currency, rounding, floor and ceiling still apply).',
  },
  primaryPlatform: {
    type: ['string', 'null'],
    description: 'Required with mode "net_equalize": the platform id whose net payout every other platform matches, e.g. "ebay".',
  },
};

export const priceRulesTools: ToolDef[] = [
  {
    name: 'list_price_rules',
    operation: 'listPriceRules',
    description:
      "List the seller's per-channel price rules (markup/markdown, rounding, floor/ceiling and automatic currency " +
      'conversion per marketplace, optionally per account and category). ' + ORDER + ' ' + NOW_PRICING_POLICIES,
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          description: 'Only rules for this platform id (e.g. "ebay", "vinted"). Omit for all.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/price-rules', { platform: args.platform }),
  },
  {
    name: 'set_price_rule',
    operation: 'updatePriceRule',
    description:
      'Create the price rule for a scope (platform, plus optional accountSlot and categoryPrefix) or REPLACE the ' +
      'rule already there for exactly that scope (fields left out are reset to their defaults). It applies to every ' +
      'later publish and master-price update on that platform; listings already live are re-priced on their next ' +
      'price change. ' + ORDER + ' ' + NOW_PRICING_POLICIES,
    inputSchema: {
      type: 'object',
      properties: {
        platform: {
          type: 'string',
          description: 'Platform id the rule prices (e.g. "ebay", "vinted", "depop"). Not "crossly", which converts to USD itself.',
        },
        accountSlot: {
          type: ['integer', 'null'],
          minimum: 1,
          description: 'Limit to one of your accounts on the platform (1 = first). null/omitted = every account.',
        },
        categoryPrefix: {
          type: ['string', 'null'],
          description:
            'Limit to a category branch, e.g. "Women > Shoes" matches "Women > Shoes > Boots". Case-insensitive. ' +
            'null/omitted = every category.',
        },
        ...RULE_FIELDS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut('/v1/price-rules', body, idempotencyKey);
    },
  },
  {
    name: 'update_price_rule',
    operation: 'updatePriceRuleById',
    description:
      'Change some fields of one price rule (PATCH); fields left out stay as they are. The scope (platform, account, ' +
      'category) cannot change: set a new rule and delete this one instead. ' + ORDER,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Rule id (UUID) from list_price_rules. 404 when it is not yours.' },
        ...RULE_FIELDS,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPatch(`/v1/price-rules/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_price_rule',
    operation: 'deletePriceRule',
    description:
      'Delete one price rule. Idempotent: an id already gone still returns ok:true. Listings already live keep their ' +
      'current platform price until their next price change.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Rule id (UUID) from list_price_rules.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey } = args as { id: string; idempotencyKey?: string };
      return apiDelete(`/v1/price-rules/${encodeURIComponent(id)}`, idempotencyKey);
    },
  },
  {
    name: 'preview_channel_prices',
    operation: 'createPriceRulePreview',
    description:
      'Compute the price each platform would list at (the exact computation publish uses) for a saved listing ' +
      '(listingId) and/or unsaved values (price, currency, category, platformOverrides; explicit values win). Each ' +
      'result says its source: "override" (the listing\'s own price for that platform), "ruled" (with the steps ' +
      'applied), "unruled" (master price as-is) or "refused" (with the reason a publish would fail). Every result carries ' +
      '`fee` and `net` (the platform fee on that price and the payout after it). Pass `policy` to preview an unsaved ' +
      'pricing policy body instead of the saved ones.',
    inputSchema: {
      type: 'object',
      properties: {
        platforms: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          description: 'Platform ids to price, e.g. ["ebay","vinted"].',
        },
        listingId: { type: 'string', description: 'A saved listing to read price, currency, category and overrides from.' },
        price: {
          type: ['number', 'string'],
          description: "Master price in the listing's currency (major units: dollars, euros...; not cents). Overrides the saved price.",
        },
        currency: {
          type: ['string', 'null'],
          description: "ISO 4217 currency of `price`; null/omitted = the saved listing's currency, else USD.",
        },
        category: {
          type: ['string', 'array', 'object'],
          items: { type: 'string' },
          description: 'Master category ("A > B > C", an array, or {main,sub,sub2}) used to match category rules.',
        },
        platformOverrides: {
          type: 'object',
          description: 'Per-platform overrides, e.g. {"vinted":{"price":"45"}}. An override price (same currency as `price`) wins over any rule.',
        },
        accountSlot: { type: 'integer', minimum: 1, description: 'Which of your accounts to price for (default 1).' },
        policy: {
          type: 'object',
          description:
            'A pricing policy body to preview in place of your saved policies, e.g. {"mode":"net_equalize",' +
            '"primaryPlatform":"ebay","rounding":"99"}. It prices every platform listed except its own primary.',
        },
      },
      required: ['platforms'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/price-rules/preview', args),
  },
];
