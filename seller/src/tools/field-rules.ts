import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const TARGET_DESC =
  'What the rule rewrites, for this channel only: "title" or "description" (the text the platform receives), ' +
  '"attribute" (a master attribute — targetKey picks which: brand, size, color, condition, material, style, ' +
  'pattern, department, gender, customLabel), or "item_specific" (one eBay-style item specific — targetKey is its name, ' +
  'e.g. "Department"). The master listing is never changed and a per-listing platform override still wins.';

const ACTIONS_DESC =
  'Ordered transforms applied to the target field, each an object with a "type": ' +
  '{type:"set",value} replace the value ({tokens} like {brand} {title} {size} {categoryLeaf} {price} expand); ' +
  '{type:"combine",template} build from tokens, e.g. "{brand} {title} {size}" (blank tokens collapse cleanly); ' +
  '{type:"append"|"prepend",value,separator?}; ' +
  '{type:"replace",find,replace,mode:"literal"|"regex",caseSensitive?} (regex is guarded for safety and time); ' +
  '{type:"extract",pattern,group?,onNoMatch:"keep"|"clear"}; ' +
  '{type:"lookup",entries:[{from,to}],match:"whole"|"substring",fallback?} map values (e.g. condition names); ' +
  '{type:"trim",max?,ellipsis?} smart-trim to max (defaults to the platform\'s title/description limit) at a word boundary; ' +
  '{type:"case",mode:"title"|"upper"|"lower"|"sentence"}; {type:"strip_html"}; {type:"strip_emoji"}; {type:"collapse_whitespace"}.';

const CONDITIONS_DESC =
  'When the rule applies, tested against the SOURCE listing. {match:"all"|"any", items:[{field,op,value,valueMax?}]}. ' +
  'field: category, brand, price, tag, title, description, condition, size, color, sku, material. ' +
  'Text ops: equals, not_equals, contains, not_contains, starts_with, ends_with, in, not_in, matches (regex), is_empty, is_not_empty. ' +
  'price ops (value is a number in DOLLARS): eq, gt, gte, lt, lte, between (needs valueMax). An empty items list always matches.';

export const fieldRulesTools: ToolDef[] = [
  {
    name: 'list_field_rules',
    operation: 'listFieldRules',
    description:
      "List the seller's per-channel field rules (ordered title / description / attribute / item-specific transforms " +
      'applied when publishing or updating a listing on a platform). Optional `platform` filter.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Narrow to one platform id (e.g. "ebay", "poshmark"). Omit for every channel. Rules come back in run order.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/field-rules', { platform: args.platform }),
  },
  {
    name: 'create_field_rule',
    operation: 'createFieldRule',
    description:
      'Create a per-channel field rule. It transforms one field for ONE channel on the way out; the master listing is ' +
      'untouched and a per-listing override wins. Rules run in position order, each seeing the previous one\'s output. ' +
      'Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Platform id this rule applies to (e.g. "ebay", "depop"). Required.' },
        name: { type: 'string', maxLength: 120, description: 'Seller-facing label for the rule, 1-120 chars. Required.' },
        target: { type: 'string', enum: ['title', 'description', 'attribute', 'item_specific'], description: TARGET_DESC },
        targetKey: { type: 'string', description: 'For target "attribute", the attribute name (brand/size/color/condition/material/style/pattern/department/gender/customLabel); for "item_specific", the item specific name. Omit for title/description.' },
        actions: { type: 'array', description: ACTIONS_DESC },
        conditions: { type: 'object', description: CONDITIONS_DESC },
        accountSlot: { type: 'number', description: 'Restrict to one of this platform\'s account slots (1-based). Omit/null = every account on the platform.' },
        position: { type: 'number', description: 'Run order within the channel (ascending). Lower runs first. Defaults to 0.' },
        enabled: { type: 'boolean', description: 'Whether the rule runs. Defaults to true.' },
        stopAfter: { type: 'boolean', description: 'Stop evaluating later rules for this channel once this one matched. Defaults to false.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['platform', 'name', 'target', 'actions'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/field-rules', body, idempotencyKey);
    },
  },
  {
    name: 'update_field_rule',
    operation: 'updateFieldRule',
    description: 'Update a field rule (PATCH). Any subset of name / target / targetKey / actions / conditions / accountSlot / position / enabled / stopAfter. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'UUID of the rule to update, from list_field_rules. Must belong to the caller; 404 otherwise.' },
        name: { type: 'string', maxLength: 120, description: 'New label, 1-120 chars. Omit to leave unchanged.' },
        target: { type: 'string', enum: ['title', 'description', 'attribute', 'item_specific'], description: TARGET_DESC },
        targetKey: { type: 'string', description: 'Attribute or item-specific name (see target). Omit to leave unchanged.' },
        actions: { type: 'array', description: ACTIONS_DESC },
        conditions: { type: 'object', description: CONDITIONS_DESC },
        accountSlot: { type: 'number', description: 'Account slot restriction (1-based), or null for every account. Omit to leave unchanged.' },
        position: { type: 'number', description: 'Run order (ascending). Omit to leave unchanged.' },
        enabled: { type: 'boolean', description: 'Whether the rule runs. Omit to leave unchanged.' },
        stopAfter: { type: 'boolean', description: 'Stop later rules for this channel once matched. Omit to leave unchanged.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPatch(`/v1/field-rules/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'reorder_field_rules',
    operation: 'createFieldRuleReorder',
    description: 'Set the run order of several field rules at once. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        order: {
          type: 'array',
          description: 'Each {id, position}: the rule UUID and its new run position (ascending, lower runs first).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['order'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, order } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/field-rules/reorder', { order }, idempotencyKey);
    },
  },
  {
    name: 'get_field_rule',
    operation: 'getFieldRule',
    description: 'Get one field rule by id: its platform, target field, transform and order.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'UUID of the rule, from list_field_rules; must belong to the caller.' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/field-rules/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'delete_field_rule',
    operation: 'deleteFieldRule',
    description: 'Delete a field rule by id. Idempotent. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'UUID of the rule to delete, from list_field_rules; must belong to the caller.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/field-rules/${encodeURIComponent(args.id as string)}`, args.idempotencyKey as string | undefined),
  },
  {
    name: 'preview_field_rules',
    operation: 'createFieldRulePreview',
    description:
      'Preview what field rules would produce for a listing on one channel — the before/after of each field plus a ' +
      'per-rule trace (applied / unchanged / no_match / overridden). Changes nothing. Pass a listingId (a real listing) ' +
      'or an inline sample, and optionally draft rules to try before saving.',
    inputSchema: {
      type: 'object',
      properties: {
        platform: { type: 'string', description: 'Platform id to preview for. Required.' },
        accountSlot: { type: 'number', description: 'Account slot to preview (1-based), or omit for the platform default.' },
        listingId: { type: 'string', description: 'UUID of a listing to run the rules against. Provide this or `sample`.' },
        sample: { type: 'object', description: 'An inline listing-shaped object (title, description, brand, size, color, condition, category, material, sku, tags, price, platformOverrides) to run the rules against instead of a real listing.' },
        rules: { type: 'array', description: 'Draft rules (same shape as create_field_rule) to preview instead of the stored ones — lets you test before saving.' },
      },
      required: ['platform'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/field-rules/preview', args as Record<string, unknown>),
  },
];
