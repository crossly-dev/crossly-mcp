import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Offer rules (/v1/offer-rules): per marketplace, the price bands an offer to likers / watchers is priced by, the
 * listings never offered, the delay and the follow-ups. Each rule set compiles into one workflow, read-only in the
 * workflow tools: change it here.
 */

const enc = encodeURIComponent;

const CONFIG_DESCRIPTION =
  'The rule set: {"bands":[{"fromCents":0,"toCents":2500,"discountPercent":10},{"fromCents":2500,"toCents":null,"discountPercent":15}], ' +
  '"basis":"current"|"original", "exclusions":{"conditions":["new"],"categories":[],"labels":[],"listedWithinHours":24,' +
  '"skuContains":[],"titleContains":[]}, "delayMinutes":15, "followUps":[{"afterHours":48,"extraPercent":5}], "shippingFree":false}. ' +
  'Prices in cents; bands in price order without overlap, toCents exclusive and null only on the last band. "conditions": "new" is New ' +
  'with tags. Up to 2 follow-ups, each no sooner than the marketplace allows (followUpMinHours from list) and each extraPercent points ' +
  'deeper; the deepest total stays within maxDiscountPercent. Every offer respects the seller\'s offer floor.';

export const offerRulesTools: ToolDef[] = [
  {
    name: 'list_offer_rules',
    description:
      'List the seller\'s offer rules: one rule set per marketplace with its price bands (a discount per price range), exclusions ' +
      '(condition, category, label, listed under N hours, SKU / title words), delay after the like / watch, follow-ups and whether it is ' +
      'on (`active`). `meta.platforms` lists where a rule set can be made, who it offers to there (`likers` or `watchers`), the shortest ' +
      'follow-up gap (`followUpMinHours`) and the deepest total discount (`maxDiscountPercent`).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/offer-rules'),
  },
  {
    name: 'get_offer_rules',
    description: "One marketplace's offer rule set: its price bands, exclusions, delay, follow-ups and whether it is on.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The rule set id (from list_offer_rules).' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/offer-rules/${enc(String(args.id))}`),
  },
  {
    name: 'save_offer_rules',
    description:
      'Make offer rules for a marketplace (no id) or change one (id): its name, its whole config, or `active` to turn it on / off. ' +
      'Making one starts it OFF unless active is true: it sends real offers to real buyers, so confirm the bands with the seller first. ' +
      '409 `offer_rule_set_exists` when the marketplace already has rules (update those instead); 400 with the reason when the config ' +
      'does not fit the marketplace. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The rule set to change (from list_offer_rules). Omit to make a new one.' },
        platform: { type: 'string', description: 'New rule set only: the marketplace id, e.g. "poshmark", "mercari", "ebay".' },
        name: { type: 'string', description: 'A name; default "<Marketplace> offers".' },
        config: { type: 'object', description: CONFIG_DESCRIPTION },
        active: { type: 'boolean', description: 'true = on (sends offers), false = paused.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id?: string; idempotencyKey?: string };
      if (id) {
        const { platform: _platform, ...patch } = body;
        return apiPatch(`/v1/offer-rules/${enc(id)}`, patch, idempotencyKey);
      }
      return apiPost('/v1/offer-rules', body, idempotencyKey);
    },
  },
  {
    name: 'delete_offer_rules',
    description: 'Remove a marketplace\'s offer rules: no more offers go out from them. Their past runs stay in the workflow history.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The rule set id (from list_offer_rules).' }, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/offer-rules/${enc(String(args.id))}`, args.idempotencyKey as string | undefined),
  },
  {
    name: 'copy_offer_rules',
    description:
      'Copy one rule set\'s bands, exclusions, delay and follow-ups to other marketplaces. Each platform reports `created` (new rules, ' +
      'OFF until turned on), `updated` (only with overwrite), `exists`, `unsupported` or `invalid` with the reason (e.g. a follow-up ' +
      'sooner than that marketplace allows).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'The rule set to copy from.' },
        platforms: { type: 'array', items: { type: 'string' }, description: 'Marketplace ids to copy to.' },
        overwrite: { type: 'boolean', description: 'Replace the config of marketplaces that already have rules. Default false.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'platforms'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & { id: string; idempotencyKey?: string };
      return apiPost(`/v1/offer-rules/${enc(id)}/copy`, body, idempotencyKey);
    },
  },
  {
    name: 'offer_rules_activity',
    description:
      'What the offer rules did, newest first: one row per like or watch with `outcome` (sent, skipped, waiting, failed), the step that ' +
      'decided it and the reason in plain words (an excluded condition, outside every band, under the floor, offered recently…), the ' +
      'deepest discount sent and how many offers went out.',
    inputSchema: {
      type: 'object',
      properties: {
        ruleSetId: { type: 'string', description: 'Only this rule set.' },
        limit: { type: 'number', description: 'Rows to return, 1-100. Default 50.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/offer-rules/activity', { ruleSetId: args.ruleSetId, limit: args.limit }),
  },
  {
    name: 'run_offer_rules_now',
    description:
      'Run the seller’s automatic offer answers now on the open incoming offers (threads with a pending offer). Without `confirm` it is ' +
      'a PREVIEW: nothing is sent and `results` says per offer what would happen (`action` accept, counter at `counterCents`, decline, or ' +
      'none with the `reason`: no rule covers it, it is between the rule’s lines, or the marketplace cannot take it). With `confirm: true` ' +
      'the answers are sent to the buyers on the marketplaces and `sent` says which went out. The seller’s offer floor and break-even guard ' +
      'always apply. Preview first and show the seller the list before confirming. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        confirm: { type: 'boolean', description: 'true = send the answers. Default false = preview only.' },
        conversationIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'Only these threads’ offers (at most 50). Omit for every open incoming offer.',
        },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/offer-rules/run-now', body, idempotencyKey);
    },
  },
];
