import { apiDelete, apiGet, apiPost, apiPut, STOREFRONT_ID_PROP, storeGet } from '../api.js';
import { detectedEventsStoreTools } from './detected_events_store.js';
import { ToolDef } from './types.js';

const RULE_PROPS = {
  name: { type: 'string', description: 'What the rule does, in words (shown in the rules list).' },
  enabled: { type: 'boolean', description: 'False keeps the rule but skips it. Default true.' },
  order: {
    type: 'number',
    description: 'Evaluation position, lowest first (rules are numbered 10, 20, 30…). Omit on create to auto-place.',
  },
  filter: {
    type: 'object',
    description:
      'Which events the rule applies to: { kinds: event kinds (sale, multi_item_sale, order_cancelled, ' +
      'listing_ended, listing_created, listing_changed, offer_received, message_received, …), platforms?, accounts?, ' +
      'apps?, tags?, itemIds? }. kinds is required.',
  },
  when: {
    type: 'object',
    description:
      'Optional condition over event axes: { and: [...] } | { or: [...] } | { not: {...} } | { const: true } | ' +
      "{ field, op, value? }, e.g. { field: 'match.level', op: 'eq', value: 'exact' }. ops: eq, neq, in, nin, all, " +
      'gt, gte, lt, lte, exists, missing. An unknown field or a wrong op for its type is rejected.',
  },
  then: {
    type: 'array',
    items: { type: 'object' },
    description:
      "Actions when the rule matches, in order: { type, params? }, e.g. { type: 'record_sale' }, " +
      "{ type: 'notify', params: { urgency: 'high' } }, { type: 'ask', params: { reason: '…' } }.",
  },
  else: {
    type: 'array',
    items: { type: 'object' },
    description: 'Actions when the filter matches but the condition does not (else the next rule is tried).',
  },
  continue: { type: 'boolean', description: 'True: after this rule runs, keep evaluating the rules below it.' },
  allowWeakEvidence: {
    type: 'boolean',
    description:
      'Let destructive actions run on weak evidence (a similarity match, a fuzzy correlation, a bare email). ' +
      'Default false: they become an ask.',
  },
  meta: { type: 'object', description: 'Optional client data stored with the rule as is; evaluation ignores it.' },
} as const;

const ruleBody = (args: Record<string, unknown>) => {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(RULE_PROPS)) if (args[k] !== undefined) out[k] = args[k];
  return out;
};

export const detectedEventsTools: ToolDef[] = [
  {
    name: 'list_detection_rules',
    operation: 'listDetectedEventRules',
    description:
      "The seller's detection rules in evaluation order: what Crossly does when it detects an event (a sale, a " +
      'cancelled order, a listing ended or changed elsewhere, an offer, a message). First match wins top-down unless ' +
      "a rule says continue. Lists the seller's rules, translations of their event-policy rules (source legacy) and " +
      'the shipped defaults (source default, ids default:<key>). Use the ids with the other rule tools.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/detected-events/rules'),
  },
  {
    name: 'create_detection_rule',
    operation: 'createDetectedEventRule',
    description:
      'Create a detection rule: which events (filter + optional condition) and what Crossly does (then / else). ' +
      'Without order it is placed most-specific-first above the defaults. Try it first with simulate_detected_event ' +
      'passing the draft in rules.',
    inputSchema: {
      type: 'object',
      properties: RULE_PROPS,
      required: ['name', 'filter', 'then'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/detected-events/rules', ruleBody(args)),
  },
  {
    name: 'update_detection_rule',
    operation: 'updateDetectedEventRule',
    description:
      'Replace a detection rule (every field; read it from list_detection_rules first). An id default:<key> ' +
      'stores your edit of that shipped default.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Rule id from list_detection_rules.' }, ...RULE_PROPS },
      required: ['id', 'name', 'filter', 'then'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/detected-events/rules/${encodeURIComponent(args.id as string)}`, ruleBody(args)),
  },
  {
    name: 'delete_detection_rule',
    operation: 'deleteDetectedEventRule',
    description:
      'Delete a detection rule. Deleting your edit of a default brings the shipped default back; deleting a ' +
      'translated event-policy rule deletes that policy rule too.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Rule id from list_detection_rules.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/detected-events/rules/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'reorder_detection_rules',
    operation: 'createDetectedEventRuleReorder',
    description:
      'Set the evaluation order of the detection rules: every rule id top-down, defaults included. Rules are ' +
      're-numbered 10, 20, 30…; a default moved above one of your rules becomes your edit of it.',
    inputSchema: {
      type: 'object',
      properties: {
        ids: { type: 'array', items: { type: 'string' }, description: 'Rule ids from list_detection_rules, top-down.' },
      },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/detected-events/rules/reorder', { ids: args.ids }),
  },
  {
    name: 'reset_default_detection_rules',
    operation: 'createDetectedEventRuleResetDefault',
    description: 'Drop your edits of the shipped default detection rules, so the shipped ones apply again.',
    inputSchema: {
      type: 'object',
      properties: {
        keys: {
          type: 'array',
          items: { type: 'string' },
          description: 'Default keys (the part after default: in the id, or defaultKey). Omit to reset every default.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost('/v1/detected-events/rules/reset-defaults', Array.isArray(args.keys) ? { keys: args.keys } : {}),
  },
  {
    name: 'simulate_detected_event',
    operation: 'createDetectedEventSimulate',
    description:
      'Run one detected event through the detection rules WITHOUT acting: the winning rule, the rules it shadowed, ' +
      'the evaluation trace, the guards that held actions back, and the plan per target with how each would run ' +
      '(direct, relay, ask, skip). The event needs only kind; every other axis takes its default, e.g. ' +
      "{ kind: 'sale', known: 'not_in_crossly', scope: { platform: 'poshmark' } }. Pass rules to preview an unsaved " +
      'rule list.',
    inputSchema: {
      type: 'object',
      properties: {
        event: {
          type: 'object',
          description:
            'The event: kind (required), and any of channel, timing, actor, known (linked / not_in_crossly), ' +
            'managedBy, origin, power, scope { platform, account, appId, itemId }, match, item, siblings, payload.',
        },
        rules: {
          type: 'array',
          items: { type: 'object' },
          description: 'Optional: a full draft rule list (each with id and order) to use instead of the stored rules.',
        },
      },
      required: ['event'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        '/v1/detected-events/simulate',
        args.rules ? { event: args.event, rules: args.rules } : { event: args.event },
      ),
  },
  {
    name: 'simulate_detection_rules_impact',
    operation: 'createDetectedEventSimulateImpact',
    description:
      'What a rule edit would change: your detected events of the last days (default 30, at most 500) re-resolved ' +
      'against a draft rule list and against the stored rules, nothing executed. Per event: the winning rule and ' +
      'actions before and after, and whether it changed. Take the list from list_detection_rules, edit it, pass it.',
    inputSchema: {
      type: 'object',
      properties: {
        rules: {
          type: 'array',
          items: { type: 'object' },
          description: 'The full draft rule list (each with id and order), defaults included or not.',
        },
        days: { type: 'number', description: 'How many days back, 1-30 (default 30).' },
      },
      required: ['rules'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        '/v1/detected-events/simulate/impact',
        args.days ? { rules: args.rules, days: args.days } : { rules: args.rules },
      ),
  },
  {
    name: 'place_detection_rule',
    operation: 'createDetectedEventRulePlace',
    description:
      'Save one detection rule and the whole evaluation order in one step: rule.id is an existing id (replace) or ' +
      'any new id you make up (create); ids is every rule id top-down with the rule named by that id.',
    inputSchema: {
      type: 'object',
      properties: {
        rule: { type: 'object', description: 'The rule (name, filter, then, ...) with id.' },
        ids: { type: 'array', items: { type: 'string' }, description: 'Every rule id top-down, the rule included.' },
      },
      required: ['rule', 'ids'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/detected-events/rules/place', { rule: args.rule, ids: args.ids }),
  },
  {
    name: 'list_detected_events',
    operation: 'listDetectedEventEvents',
    description:
      'Every event Crossly detected, newest first, with the rule that decided it, the plan, how each action went, ' +
      'canConfirm (an open ask waiting for the seller: answer with confirm_detected_event) and canUndo ' +
      '(undo_detected_event). Answers "what did Crossly do when that sold". Page with cursor (pagination.nextCursor).',
    inputSchema: {
      type: 'object',
      properties: {
        kinds: { type: 'string', description: 'Comma-separated event kinds, e.g. sale,order_cancelled.' },
        platforms: { type: 'string', description: 'Comma-separated platform ids, e.g. ebay,poshmark.' },
        accounts: { type: 'string', description: 'Comma-separated platform account ids (from the accounts list).' },
        statuses: {
          type: 'string',
          description:
            'Comma-separated: acted (Crossly acted), held (waiting on a confirmation or not decided yet), asked ' +
            '(waiting for the seller), confirmed (the seller answered an ask), ignored, undone, failed, dismissed ' +
            '(an ask closed without acting).',
        },
        channels: {
          type: 'string',
          description:
            'Comma-separated, how it was reported: platform_webhook, platform_poll, cookie_poll, health_probe, listing_discovery, app_push, email, extension, manual.',
        },
        itemId: { type: 'string', description: 'Only events about this inventory item UUID.' },
        listingId: { type: 'string', description: 'Only events about this platform listing UUID.' },
        orderId: { type: 'string', description: 'Only events about this order UUID.' },
        ruleId: { type: 'string', description: 'Only events this rule decided (a rule id, or default:<key>).' },
        ownership: {
          type: 'string',
          description: 'Comma-separated, who manages the item: crossly, imported, app_managed, other_tool, untracked.',
        },
        since: { type: 'string', description: 'ISO time: only events detected since then.' },
        cursor: { type: 'string', description: 'pagination.nextCursor from the previous page.' },
        limit: { type: 'number', description: '1-100, default 25.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) =>
      storeGet('/v1/detected-events/events', {
        ...(args.storefrontId ? { storefrontId: args.storefrontId } : {}),
        ...(args.kinds ? { kinds: args.kinds } : {}),
        ...(args.platforms ? { platforms: args.platforms } : {}),
        ...(args.accounts ? { accounts: args.accounts } : {}),
        ...(args.statuses ? { statuses: args.statuses } : {}),
        ...(args.channels ? { channels: args.channels } : {}),
        ...(args.itemId ? { itemId: args.itemId } : {}),
        ...(args.listingId ? { listingId: args.listingId } : {}),
        ...(args.orderId ? { orderId: args.orderId } : {}),
        ...(args.ruleId ? { ruleId: args.ruleId } : {}),
        ...(args.ownership ? { ownership: args.ownership } : {}),
        ...(args.since ? { since: args.since } : {}),
        ...(args.cursor ? { cursor: args.cursor } : {}),
        ...(args.limit !== undefined ? { limit: args.limit } : {}),
      }),
  },
  {
    name: 'get_detected_event',
    operation: 'getDetectedEventEvent',
    description:
      'One detected event in full: every report of it (first and corroborations, correlation, contradictions), the ' +
      "guards, the plan, each action's outcome and whether it can be undone, and match candidate titles for an ask.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Event UUID from list_detected_events.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/detected-events/events/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'confirm_detected_event',
    operation: 'createDetectedEventEventConfirm',
    description:
      'Answer an open ask (an event with canConfirm true): which item it is (itemId, one of the match candidates) ' +
      "and/or which actions to run instead of the ask's preselected ones. Returns the event as it stands after.",
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Event UUID from list_detected_events.' },
        itemId: { type: 'string', description: 'Inventory item UUID the event is about (from candidateTitles).' },
        actions: {
          type: 'array',
          items: { type: 'object' },
          description: "Optional actions { type, params? } to run instead of the ask's preselected ones.",
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/detected-events/events/${encodeURIComponent(args.id as string)}/confirm`, {
        ...(args.itemId ? { itemId: args.itemId } : {}),
        ...(args.actions ? { actions: args.actions } : {}),
      }),
  },
  {
    name: 'undo_detected_event',
    operation: 'createDetectedEventEventUndo',
    description:
      'Undo what Crossly did for a detected event (canUndo true): the inverse of every executed action runs, newest ' +
      'first (restore stock, relist, unlink the sale…). Returns the event as it stands after.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Event UUID from list_detected_events.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiPost(`/v1/detected-events/events/${encodeURIComponent(args.id as string)}/undo`, {}),
  },
  ...detectedEventsStoreTools,
];
