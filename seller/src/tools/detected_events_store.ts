/**
 * Detected events, per store (DE plan §5 T4): the Overview, one rule by its ref, the situation catalog with its
 * choice cards, starting points, dismiss / "not this item", and copying a rule to other stores. Spread into
 * detectedEventsTools (detected_events.ts). Each takes the optional storefrontId (sent as X-Storefront-Id).
 */
import { apiGet, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

const STARTING_POINT = {
  type: 'string',
  enum: ['hands_on', 'balanced', 'hands_off'],
  description:
    'hands_on: Crossly asks about anything uncertain and tells you more; balanced (recommended): acts on clear ' +
    'evidence, asks about likely matches; hands_off: acts on its own wherever the safety checks allow, fewer notices.',
} as const;

const EVENT_ID = { id: { type: 'string', description: 'Event UUID from list_detected_events.' } } as const;

const RULE_REF = {
  ref: {
    type: 'string',
    description:
      'A rule id from list_detection_rules, or default.<key> for a situation (key from list_detection_situations).',
  },
} as const;

/** Split the path argument off, keep storefrontId and the body fields. */
function withoutKey(args: Record<string, unknown>, key: string): { value: string; rest: Record<string, unknown> } {
  const { [key]: value, ...rest } = args;
  return { value: String(value ?? ''), rest };
}

export const detectedEventsStoreTools: ToolDef[] = [
  {
    name: 'get_detected_events_overview',
    operation: 'getDetectedEventOverview',
    description:
      "What Crossly does today in each situation for the store (a sale of an item in Crossly, a sale not in Crossly, " +
      'a cancelled order, a return opened, a listing ended, a new offer, a connection lost…), resolved from the ' +
      "store's real rules: the outcome in words, the rule ref that decides it (open with get_detection_rule), " +
      'whether it differs from the recommended default, and narrower rules for one marketplace, account or app. ' +
      'Also the starting point, how many rules are your own and how many events wait for you (needsYou: list them ' +
      'with list_detected_events statuses=asked). Start here for "what does Crossly do when…".',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/detected-events/overview', args),
  },
  {
    name: 'list_detection_situations',
    operation: 'listDetectedEventSituations',
    description:
      'Read-only. Every situation Crossly decides, by topic (sales, orders, listings, buyers, account): its key, title, why ' +
      'the default is what it is, and the choice cards offered for it (each a complete rule body, the recommended ' +
      'one first, e.g. "Record it / Ask me / Just tell me / Ignore"). To pick a card for a store, call ' +
      'update_detection_rule with id default:<key>, the card body and a name.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/detected-events/situations'),
  },
  {
    name: 'get_detection_rule',
    operation: 'getDetectedEventRule',
    description:
      "Read-only. One detection rule by ref: a rule id, or default.<key> for the store's effective rule of a situation (your " +
      'edit when there is one, else the shipped default). Returns the rule, its situation (topic, title, why), the ' +
      'choice cards and which card the rule is (custom when none).',
    inputSchema: {
      type: 'object',
      properties: { ...RULE_REF, ...STOREFRONT_ID_PROP },
      required: ['ref'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { value, rest } = withoutKey(args, 'ref');
      return storeGet(`/v1/detected-events/rules/${encodeURIComponent(value)}`, rest);
    },
  },
  {
    name: 'get_detection_starting_point',
    operation: 'getDetectedEventStartingPoint',
    description:
      "The store's starting point: hands_on, balanced (recommended), hands_off, or custom once a default was " +
      'edited by hand.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/detected-events/starting-point', args),
  },
  {
    name: 'preview_detection_starting_point',
    operation: 'createDetectedEventStartingPointPreview',
    description:
      'What applying a starting point would change for the store, nothing saved: per situation the outcome now and ' +
      'after, and whether a default you edited by hand would be overwritten (it is not: edits and your own rules ' +
      'stay). Show this to the seller before apply_detection_starting_point.',
    inputSchema: {
      type: 'object',
      properties: { startingPoint: STARTING_POINT, ...STOREFRONT_ID_PROP },
      required: ['startingPoint'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/detected-events/starting-point/preview', args),
  },
  {
    name: 'apply_detection_starting_point',
    operation: 'updateDetectedEventStartingPoint',
    description:
      "Apply a starting point to the store: rewrites the store's untouched default rules (balanced brings the " +
      'shipped defaults back). Defaults edited by hand and your own rules stay as they are; starting points do not ' +
      'stack. Preview it first with preview_detection_starting_point.',
    inputSchema: {
      type: 'object',
      properties: { startingPoint: STARTING_POINT, ...STOREFRONT_ID_PROP },
      required: ['startingPoint'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('PUT', '/v1/detected-events/starting-point', args),
  },
  {
    name: 'dismiss_detected_event',
    operation: 'createDetectedEventEventDismiss',
    description:
      'Close an open ask (an event with canConfirm true) without acting: nothing runs, the event becomes dismissed. ' +
      'Use when the seller says to leave it. To act instead use confirm_detected_event.',
    inputSchema: {
      type: 'object',
      properties: {
        ...EVENT_ID,
        reason: { type: 'string', description: 'Optional: why, kept with the event (at most 500 characters).' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { value, rest } = withoutKey(args, 'id');
      return storeSend('POST', `/v1/detected-events/events/${encodeURIComponent(value)}/dismiss`, rest);
    },
  },
  {
    name: 'reject_detected_event_match',
    operation: 'createDetectedEventEventReject',
    description:
      '"Not this item": the item Crossly suggested for an open ask is wrong. itemId drops that one candidate; ' +
      'omitted, every candidate is dropped. The ask stays open, so the seller can still pick the right item with ' +
      'confirm_detected_event or dismiss it.',
    inputSchema: {
      type: 'object',
      properties: {
        ...EVENT_ID,
        itemId: { type: 'string', description: 'Optional: the candidate inventory item UUID that is wrong.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { value, rest } = withoutKey(args, 'id');
      return storeSend('POST', `/v1/detected-events/events/${encodeURIComponent(value)}/reject`, rest);
    },
  },
  {
    name: 'copy_detection_rule_to_stores',
    operation: 'createDetectedEventRuleCopy',
    description:
      'Copy one detection rule from this store into other stores of the seller, at the same relative position. A ' +
      'target store that already has its own rule for that situation is skipped (listed with why) unless overwrite ' +
      'is true: ask the seller before overwriting.',
    inputSchema: {
      type: 'object',
      properties: {
        ...RULE_REF,
        storefrontIds: {
          type: 'array',
          items: { type: 'string' },
          description: 'The store ids to copy into (from list_stores), 1-100.',
        },
        overwrite: { type: 'boolean', description: "Replace a target store's own rule for the same situation." },
        ...STOREFRONT_ID_PROP,
      },
      required: ['ref', 'storefrontIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { value, rest } = withoutKey(args, 'ref');
      return storeSend('POST', `/v1/detected-events/rules/${encodeURIComponent(value)}/copy`, rest);
    },
  },
];
