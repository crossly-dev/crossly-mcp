import { storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Store marketing audiences (api routes/v1/write/marketing.ts; Hub → Marketing → Audiences): the store's email list
 * and its segments over customer facts. Adding or importing addresses needs `attested: true` (the people agreed to
 * get the store's emails); nobody who unsubscribed can be put back. Nothing here sends an email.
 */
const id = { type: 'string', description: 'Subscriber or segment id (uuid).' };
const storefrontId = { type: 'string', description: 'Store id; omitted = your default store.' };
const attested = { type: 'boolean', enum: [true], description: 'Must be true: you confirm every person agreed to get this store’s marketing email.' };
const tagList = { type: 'array', items: { type: 'string', maxLength: 40 }, maxItems: 20 };

const RULES = {
  type: 'object',
  description:
    'match: "all" (every condition) or "any"; conditions: [{ field, op, value }]. Number fields (op gte | lte | eq): ' +
    'orders_count, total_spent_cents, last_order_days, store_credit_cents. Yes/no fields (op is, value true|false): ' +
    'watched_not_bought, subscribed, rental_customer, wholesale_buyer. List fields (op in | not_in, value string[]): ' +
    'loyalty_tier (tier ids), bought_category, bought_brand, subscriber_source, subscriber_tag. includeHandles / ' +
    'includeEmails add people by hand.',
  properties: {
    match: { type: 'string', enum: ['all', 'any'], description: 'all = a member meets every condition; any = at least one.' },
    conditions: {
      type: 'array',
      maxItems: 20,
      items: { type: 'object' },
      description: 'Up to 20 { field, op, value } conditions (the fields and ops are listed on the rules description).',
    },
    includeHandles: { type: 'array', items: { type: 'string' }, description: 'Customer handles added by hand, whatever the conditions say.' },
    includeEmails: { type: 'array', items: { type: 'string' }, description: 'Email addresses added by hand, whatever the conditions say.' },
  },
};

const withId = (method: 'POST' | 'PUT' | 'DELETE', suffix: string) => (args: Record<string, unknown>) => {
  const { id: rowId, ...rest } = args as { id: string } & Record<string, unknown>;
  return storeSend(method, suffix.replace(':id', encodeURIComponent(rowId)), rest);
};

export const marketingTools: ToolDef[] = [
  {
    name: 'list_subscribers',
    operation: 'listMarketingSubscribers',
    description: "The store's email list, newest first: email, name, how they subscribed (source), tags, subscribed or unsubscribed. meta.total is the full count.",
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Email or name contains.' },
        source: { type: 'string', description: 'site_newsletter | site_popup | site_footer | checkout | live | lookbook | import | manual' },
        status: { type: 'string', enum: ['subscribed', 'unsubscribed', 'all'], description: 'Default subscribed.' },
        tag: { type: 'string', description: 'Only subscribers with this tag.' },
        sort: { type: 'string', enum: ['newest', 'oldest', 'email'], description: 'newest or oldest signup first, or by email A-Z. Default newest.' },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Subscribers per page, 1-100.' },
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/marketing/subscribers', args as Record<string, unknown>),
  },
  {
    name: 'add_subscriber',
    operation: 'createMarketingSubscriber',
    description: "Add one address to the store's list (source manual). Someone who unsubscribed cannot be re-added; only they can rejoin from the store's site.",
    inputSchema: {
      type: 'object',
      properties: {
        email: { type: 'string', description: 'The address to add.' },
        name: { type: 'string', description: 'Their name, if known.' },
        tags: { ...tagList, description: 'Tags for segments (up to 20, 40 characters each).' },
        attested,
        storefrontId,
      },
      required: ['email', 'attested'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/marketing/subscribers', args as Record<string, unknown>),
  },
  {
    name: 'import_subscribers',
    operation: 'createMarketingSubscriberImport',
    description: 'Import up to 5,000 addresses (source import). Answers added, updated (existing ones gain the tags) and each skipped row: invalid_email, duplicate, or unsubscribed.',
    inputSchema: {
      type: 'object',
      properties: {
        rows: {
          type: 'array',
          maxItems: 5000,
          description: 'Up to 5,000 people: { email, name?, tags? } each.',
          items: { type: 'object', properties: { email: { type: 'string' }, name: { type: 'string' }, tags: tagList }, required: ['email'] },
        },
        tags: { ...tagList, description: 'Tags every imported row gets.' },
        attested,
        storefrontId,
      },
      required: ['rows', 'attested'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/marketing/subscribers/import', args as Record<string, unknown>),
  },
  {
    name: 'tag_subscriber',
    operation: 'updateMarketingSubscriberTag',
    description: "Replace a subscriber's tags (the store's own labels; segments can use them).",
    inputSchema: {
      type: 'object',
      properties: { id, tags: { ...tagList, description: 'The tags to set (up to 20, 40 characters each).' }, storefrontId },
      required: ['id', 'tags'],
      additionalProperties: false,
    },
    handler: withId('PUT', '/v1/marketing/subscribers/:id/tags'),
  },
  {
    name: 'unsubscribe_subscriber',
    operation: 'createMarketingSubscriberUnsubscribe',
    description: "Take a subscriber off the store's list (at their request). Only the person can join again.",
    inputSchema: { type: 'object', properties: { id, storefrontId }, required: ['id'], additionalProperties: false },
    handler: withId('POST', '/v1/marketing/subscribers/:id/unsubscribe'),
  },
  {
    name: 'list_segments',
    operation: 'listMarketingSegments',
    description: "The store's segments with their rules and the last member count.",
    inputSchema: { type: 'object', properties: { storefrontId }, additionalProperties: false },
    handler: (args) => storeGet('/v1/marketing/segments', args as Record<string, unknown>),
  },
  {
    name: 'get_segment',
    operation: 'getMarketingSegment',
    description: 'One segment: name, rules, last member count.',
    inputSchema: { type: 'object', properties: { id, storefrontId }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id: segId, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeGet(`/v1/marketing/segments/${encodeURIComponent(segId)}`, rest);
    },
  },
  {
    name: 'preview_segment',
    operation: 'createMarketingSegmentPreview',
    description: 'Count who a rule set would hold without saving it: count, subscribedCount (members still on the list), a sample of 25, truncated.',
    inputSchema: { type: 'object', properties: { ...RULES.properties, storefrontId }, additionalProperties: false },
    handler: (args) => storeSend('POST', '/v1/marketing/segments/preview', args as Record<string, unknown>),
  },
  {
    name: 'create_segment',
    operation: 'createMarketingSegment',
    description: 'Create a segment from a name and rules (see rules). A discount code can be kept to it (requirements.segmentId).',
    inputSchema: {
      type: 'object',
      properties: { name: { type: 'string', maxLength: 80, description: 'The segment name (up to 80 characters).' }, rules: RULES, storefrontId },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/marketing/segments', args as Record<string, unknown>),
  },
  {
    name: 'update_segment',
    operation: 'updateMarketingSegment',
    description: 'Rename a segment or replace its rules; the member count is refreshed.',
    inputSchema: {
      type: 'object',
      properties: { id, name: { type: 'string', maxLength: 80, description: 'A new name (up to 80 characters).' }, rules: RULES, storefrontId },
      required: ['id'],
      additionalProperties: false,
    },
    handler: withId('PUT', '/v1/marketing/segments/:id'),
  },
  {
    name: 'delete_segment',
    operation: 'deleteMarketingSegment',
    description: 'Delete a segment. A discount code kept to it stops applying until another segment is picked.',
    inputSchema: { type: 'object', properties: { id, storefrontId }, required: ['id'], additionalProperties: false },
    handler: withId('DELETE', '/v1/marketing/segments/:id'),
  },
  {
    name: 'add_segment_members',
    operation: 'createMarketingSegmentMember',
    description: 'Add customers to a segment by hand (customer handles and/or emails, up to 500 each). They are members whatever the conditions say.',
    inputSchema: {
      type: 'object',
      properties: {
        id,
        handles: { type: 'array', items: { type: 'string' }, maxItems: 500, description: 'Customer handles to add (up to 500).' },
        emails: { type: 'array', items: { type: 'string' }, maxItems: 500, description: 'Email addresses to add (up to 500).' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: withId('POST', '/v1/marketing/segments/:id/members'),
  },
];
