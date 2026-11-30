import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const FIELDS = ['title', 'description', 'tags', 'brand'];

const RULE_PROPS = {
  platform: { type: 'string', description: 'A marketplace id (ebay, poshmark, vinted…) or "all" for every one.' },
  pattern: {
    type: 'string',
    maxLength: 200,
    description: 'The word or phrase (match "word"), or a regular expression (match "regex"). Any case.',
  },
  match: {
    type: 'string',
    enum: ['word', 'regex'],
    description: 'word = the whole word or phrase, spaces and hyphens loose; regex = your own pattern.',
  },
  fields: {
    type: 'array',
    items: { type: 'string', enum: FIELDS },
    description: 'Which fields it reads; [] = title, description, tags and brand.',
  },
  severity: {
    type: 'string',
    enum: ['warn', 'block'],
    description: "warn = shown in the editor; block = that marketplace's publish is stopped with the reason.",
  },
  note: { type: 'string', maxLength: 300, description: 'Why it matters, shown with every hit.' },
  enabled: { type: 'boolean', description: 'Whether it is checked.' },
};

const ID_PROP = {
  id: { type: 'string', description: 'The rule id from list_listing_word_rules (a uuid, or default:<key> for a built-in).' },
};

/**
 * Word alerts (feature word-alert): the store's prohibited and risky words per marketplace, checked before every
 * publish, and the word check itself. Over /v1/listing-word-rules and /v1/listings/word-check.
 */
export const listingWordRulesTools: ToolDef[] = [
  {
    name: 'list_listing_word_rules',
    description:
      "List the store's word alerts: Crossly's built-ins first (id default:<key>: replica, counterfeit, knockoff, " +
      'off-site payment on the marketplaces that take payment, Vinted stock photos, Poshmark trades…), then the ' +
      "store's own. Each has platform, pattern, match, fields, severity (warn | block), note and enabled.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/listing-word-rules', args),
  },
  {
    name: 'check_listing_words',
    description:
      "Check a listing's title, description, tags and brand against the store's word alerts before publishing. " +
      'Returns, per marketplace, every hit (field, start/end character range, the matched text, severity, note) ' +
      'and whether a block hit stops that marketplace (with the reason). Nothing is saved. Use it after drafting ' +
      'or editing listing text, and fix block hits before crossposting.',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'The listing title.' },
        description: { type: 'string', description: 'The listing description.' },
        tags: { type: 'array', items: { type: 'string' }, description: 'The listing tags; each is checked on its own.' },
        brand: { type: 'string', description: 'The brand field.' },
        platforms: {
          type: 'array',
          items: { type: 'string' },
          description: 'Marketplace ids to check for; omit for only the rules that apply everywhere.',
        },
        overrides: {
          type: 'object',
          description: "A marketplace's own fields, checked instead for it: { ebay: { title: '…' } }.",
          additionalProperties: {
            type: 'object',
            properties: {
              title: { type: 'string', description: "That marketplace's own title." },
              description: { type: 'string', description: "That marketplace's own description." },
              tags: { type: 'array', items: { type: 'string' }, description: "That marketplace's own tags." },
              brand: { type: 'string', description: "That marketplace's own brand." },
            },
            additionalProperties: false,
          },
        },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/listings/word-check', args),
  },
  {
    name: 'add_listing_word_rule',
    description:
      "Add a word alert of the store's own: a word, phrase or pattern to watch for on one marketplace or all. " +
      'A block rule stops publishing to that marketplace while the listing contains it. Tell the seller first.',
    inputSchema: {
      type: 'object',
      properties: { ...RULE_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['pattern'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args;
      return storeSend('POST', '/v1/listing-word-rules', rest, idempotencyKey as string | undefined);
    },
  },
  {
    name: 'update_listing_word_rule',
    description:
      'Change a word alert; only the fields you send change. A built-in (id default:<key>) takes only enabled ' +
      'and severity, so it can be switched off or made to warn instead of block.',
    inputSchema: {
      type: 'object',
      properties: { ...ID_PROP, ...RULE_PROPS, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args;
      return storeSend(
        'PATCH',
        `/v1/listing-word-rules/${encodeURIComponent(String(id))}`,
        rest,
        idempotencyKey as string | undefined,
      );
    },
  },
  {
    name: 'delete_listing_word_rule',
    description:
      "Remove one of the store's own word alerts. For a built-in (default:<key>) it removes the store's changes, " +
      "so Crossly's version applies again; use update_listing_word_rule with enabled false to switch one off.",
    inputSchema: {
      type: 'object',
      properties: { ...ID_PROP, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args;
      return storeSend(
        'DELETE',
        `/v1/listing-word-rules/${encodeURIComponent(String(id))}`,
        rest,
        idempotencyKey as string | undefined,
      );
    },
  },
];
