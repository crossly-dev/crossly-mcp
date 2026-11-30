import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival data services (docs/creator/03 §16, 09 §4.5–4.6): the
 * DataStores, OrderedStores, MemoryStores and Messaging your experience's
 * servers use in-game — readable and writable here for support fixes, admin
 * tools and migrations. Scope `worlds:data`. In-game and API calls share one
 * budget per experience (429 with Retry-After past it). Writes need a Starter
 * plan; deletes never do. The CLI exposes these as `crossly worlds data …`.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience.' } as const;
const STORE = { type: 'string', pattern: '^[A-Za-z0-9_.:-]{1,50}$', description: 'Store name.' } as const;
const KEY = { type: 'string', minLength: 1, maxLength: 128, description: 'Key (e.g. Player_<sub>).' } as const;
const SCOPE = { type: 'string', pattern: '^[A-Za-z0-9_.:-]{1,50}$', description: 'Scope within the store (default "global").' } as const;
const NAME = { type: 'string', pattern: '^[A-Za-z0-9_.:-]{1,50}$', description: 'Queue or map name (1-50 of letters, digits, _ . : -).' } as const;
const USER_IDS = { type: 'array', items: { type: 'string' }, maxItems: 4, description: 'Player subs this value belongs to — erased when they delete their account.' } as const;
const TTL = { type: 'number', minimum: 1, maximum: 3_888_000, description: 'Seconds until the item expires (≤ 45 days).' } as const;
const CURSOR = {
  cursor: { type: 'string', description: 'pagination.nextCursor from the previous page.' },
  limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Page size (default 50).' },
} as const;
const IF_VERSION = { type: ['integer', 'null'], minimum: 1, description: 'Write only if the key is at this version (412 otherwise); null = only if it does not exist.' } as const;
const IF_VERSION_DEL = { type: 'integer', minimum: 1, description: 'Remove only if the key is at this version (412 otherwise).' } as const;
const VALUE = { description: 'Any JSON value.' } as const;
const ORDER = { type: 'string', enum: ['asc', 'desc'], description: 'Sort order.' } as const;
const BY = { type: 'number', description: 'Amount to add (default 1; may be negative).' } as const;
const e = (s: unknown): string => encodeURIComponent(String(s));

type A = Record<string, unknown>;

export const worldsDataTools: ToolDef[] = [
  {
    name: 'get_worlds_data_usage',
    operation: 'getWorldExperienceDataUsage',
    description: 'Live data quotas and usage for an experience: CCU, DataStore requests/min (300 + 10 × CCU), storage used vs 500 MB + 1 MB per lifetime player, MemoryStore ops and memory, Messaging publishes/min.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: ({ experienceId }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/data/usage`, {}),
  },
  {
    name: 'worlds_data_stores',
    operation: 'listWorldExperienceDatastores',
    description: 'The DataStores of an experience with key counts and bytes.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: ({ experienceId }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/datastores`, {}),
  },
  {
    name: 'list_worlds_data',
    operation: 'listWorldExperienceDatastoreEntries',
    description: 'Keys of a DataStore in key order (prefix filter, cursor-paged).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, prefix: { type: 'string', maxLength: 128, description: 'Only keys starting with this.' }, scope: SCOPE, ...CURSOR }, required: ['experienceId', 'store'], additionalProperties: false },
    handler: ({ experienceId, store, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/datastores/${e(store)}/entries`, query),
  },
  {
    name: 'get_worlds_data',
    operation: 'getWorldExperienceDatastoreEntry',
    description: 'A DataStore key: its current value, version, userIds and attributes (404 when absent).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE }, required: ['experienceId', 'store', 'key'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/datastores/${e(store)}/entries/${e(key)}`, query),
  },
  {
    name: 'set_worlds_data',
    operation: 'updateWorldExperienceDatastoreEntry',
    description: 'Write a new version of a DataStore key (JSON, ≤ 4 MB). Pass ifVersion to write only if the key is still at that version (412 otherwise); ifVersion null = only if it does not exist.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP, store: STORE, key: KEY, scope: SCOPE, value: VALUE, userIds: USER_IDS,
        attributes: { type: 'object', additionalProperties: { type: ['string', 'number', 'boolean'] }, description: 'Free-form tags (at most 300 bytes as JSON).' }, ifVersion: IF_VERSION,
      },
      required: ['experienceId', 'store', 'key', 'value'],
      additionalProperties: false,
    },
    handler: ({ experienceId, store, key, ...body }: A) => apiPut(`/v1/worlds/experiences/${e(experienceId)}/datastores/${e(store)}/entries/${e(key)}`, body),
  },
  {
    name: 'increment_worlds_data',
    operation: 'createWorldExperienceDatastoreEntryIncrement',
    description: 'Atomically add `by` (default 1) to a numeric DataStore key (absent counts as 0).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE, by: BY, userIds: USER_IDS }, required: ['experienceId', 'store', 'key'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...body }: A) => apiPost(`/v1/worlds/experiences/${e(experienceId)}/datastores/${e(store)}/entries/${e(key)}/increment`, body),
  },
  {
    name: 'delete_worlds_data',
    operation: 'deleteWorldExperienceDatastoreEntry',
    description: 'Remove a DataStore key (a tombstone version; history stays readable for 30 days). ifVersion makes it conditional.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE, ifVersion: IF_VERSION_DEL }, required: ['experienceId', 'store', 'key'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...query }: A) => apiDelete(`/v1/worlds/experiences/${e(experienceId)}/datastores/${e(store)}/entries/${e(key)}`, undefined, query),
  },
  {
    name: 'worlds_data_versions',
    operation: 'listWorldExperienceDatastoreEntryVersions',
    description: 'Versions of a DataStore key, newest first (30-day history; the current version is always kept), with author and size.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE, ...CURSOR }, required: ['experienceId', 'store', 'key'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/datastores/${e(store)}/entries/${e(key)}/versions`, query),
  },
  {
    name: 'get_worlds_data_version',
    operation: 'getWorldExperienceDatastoreEntryVersion',
    description: 'One version of a DataStore key (a removed one included) — read it, then set_worlds_data to restore it.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, version: { type: 'integer', minimum: 1, description: 'Version number (from worlds_data_versions).' }, scope: SCOPE }, required: ['experienceId', 'store', 'key', 'version'], additionalProperties: false },
    handler: ({ experienceId, store, key, version, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/datastores/${e(store)}/entries/${e(key)}/versions/${e(version)}`, query),
  },
  {
    name: 'worlds_data_ordered_top',
    operation: 'getWorldExperienceOrdered',
    description: 'An OrderedStore ranked by value (desc by default; asc, min/max bounds, cursor) — leaderboards.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, store: STORE, scope: SCOPE, order: ORDER, min: { type: 'integer', description: 'Lowest value to include.' }, max: { type: 'integer', description: 'Highest value to include.' }, ...CURSOR },
      required: ['experienceId', 'store'],
      additionalProperties: false,
    },
    handler: ({ experienceId, store, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/ordered/${e(store)}`, query),
  },
  {
    name: 'get_worlds_data_ordered_entry',
    operation: 'getWorldExperienceOrderedEntry',
    description: 'One OrderedStore entry.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE }, required: ['experienceId', 'store', 'key'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/ordered/${e(store)}/entries/${e(key)}`, query),
  },
  {
    name: 'set_worlds_data_ordered_entry',
    operation: 'updateWorldExperienceOrderedEntry',
    description: 'Set an OrderedStore entry to a whole number.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE, value: { type: 'integer', description: 'Whole number.' }, userIds: USER_IDS }, required: ['experienceId', 'store', 'key', 'value'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...body }: A) => apiPut(`/v1/worlds/experiences/${e(experienceId)}/ordered/${e(store)}/entries/${e(key)}`, body),
  },
  {
    name: 'increment_worlds_data_ordered_entry',
    operation: 'createWorldExperienceOrderedEntryIncrement',
    description: 'Atomically add `by` to an OrderedStore entry.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE, by: { type: 'integer', description: 'Whole amount to add (may be negative).' }, userIds: USER_IDS }, required: ['experienceId', 'store', 'key'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...body }: A) => apiPost(`/v1/worlds/experiences/${e(experienceId)}/ordered/${e(store)}/entries/${e(key)}/increment`, body),
  },
  {
    name: 'delete_worlds_data_ordered_entry',
    operation: 'deleteWorldExperienceOrderedEntry',
    description: 'Remove an OrderedStore entry.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, store: STORE, key: KEY, scope: SCOPE }, required: ['experienceId', 'store', 'key'], additionalProperties: false },
    handler: ({ experienceId, store, key, ...query }: A) => apiDelete(`/v1/worlds/experiences/${e(experienceId)}/ordered/${e(store)}/entries/${e(key)}`, undefined, query),
  },
  {
    name: 'worlds_data_memory_peek',
    operation: 'getWorldExperienceMemoryQueue',
    description: 'A MemoryStore queue: visible and in-flight counts and the head, without hiding anything.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, queue: NAME, count: { type: 'integer', minimum: 1, maximum: 100, description: 'How many items (default 1 for a read, 10 for a peek).' } }, required: ['experienceId', 'queue'], additionalProperties: false },
    handler: ({ experienceId, queue, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/memory/queues/${e(queue)}`, query),
  },
  {
    name: 'add_worlds_data_queue_item',
    operation: 'createWorldExperienceMemoryQueueItem',
    description: 'Add an item to a MemoryStore queue (priority 0-1000, higher read first).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, queue: NAME, value: VALUE, ttlSeconds: TTL, priority: { type: 'integer', minimum: 0, maximum: 1000, description: 'Higher is read first (default 0).' } }, required: ['experienceId', 'queue', 'value', 'ttlSeconds'], additionalProperties: false },
    handler: ({ experienceId, queue, ...body }: A) => apiPost(`/v1/worlds/experiences/${e(experienceId)}/memory/queues/${e(queue)}/items`, body),
  },
  {
    name: 'read_worlds_data_queue',
    operation: 'createWorldExperienceMemoryQueueRead',
    description: 'Read and hide up to `count` queue items for invisibilitySeconds; remove them with the readId (remove_worlds_data_queue_read) or they come back.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, queue: NAME, count: { type: 'integer', minimum: 1, maximum: 100, description: 'How many items (default 1 for a read, 10 for a peek).' }, invisibilitySeconds: { type: 'number', minimum: 1, maximum: 3600, description: 'How long read items stay hidden (default 30).' }, allOrNothing: { type: 'boolean', description: 'Read nothing unless count items are available.' } }, required: ['experienceId', 'queue'], additionalProperties: false },
    handler: ({ experienceId, queue, ...body }: A) => apiPost(`/v1/worlds/experiences/${e(experienceId)}/memory/queues/${e(queue)}/read`, body),
  },
  {
    name: 'remove_worlds_data_queue_read',
    operation: 'deleteWorldExperienceMemoryQueueRead',
    description: 'Remove the items of one queue read (409 when the read lapsed and they are visible again).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, queue: NAME, readId: { type: 'string', format: 'uuid', description: 'The readId read_worlds_data_queue returned.' } }, required: ['experienceId', 'queue', 'readId'], additionalProperties: false },
    handler: ({ experienceId, queue, readId }: A) => apiDelete(`/v1/worlds/experiences/${e(experienceId)}/memory/queues/${e(queue)}/reads/${e(readId)}`),
  },
  {
    name: 'list_worlds_data_map',
    operation: 'getWorldExperienceMemoryMap',
    description: 'Items of a MemoryStore hash map (unordered, cursor-paged).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, map: NAME, ...CURSOR }, required: ['experienceId', 'map'], additionalProperties: false },
    handler: ({ experienceId, map, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/memory/maps/${e(map)}`, query),
  },
  {
    name: 'get_worlds_data_map_item',
    operation: 'getWorldExperienceMemoryMapByKey',
    description: 'One MemoryStore hash map item with its version and expiry.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, map: NAME, key: KEY }, required: ['experienceId', 'map', 'key'], additionalProperties: false },
    handler: ({ experienceId, map, key }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/memory/maps/${e(map)}/${e(key)}`, {}),
  },
  {
    name: 'set_worlds_data_map_item',
    operation: 'updateWorldExperienceMemoryMap',
    description: 'Set a MemoryStore hash map item (ttlSeconds required; ifVersion for compare-and-set).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, map: NAME, key: KEY, value: VALUE, ttlSeconds: TTL, ifVersion: IF_VERSION }, required: ['experienceId', 'map', 'key', 'value', 'ttlSeconds'], additionalProperties: false },
    handler: ({ experienceId, map, key, ...body }: A) => apiPut(`/v1/worlds/experiences/${e(experienceId)}/memory/maps/${e(map)}/${e(key)}`, body),
  },
  {
    name: 'delete_worlds_data_map_item',
    operation: 'deleteWorldExperienceMemoryMap',
    description: 'Remove a MemoryStore hash map item.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, map: NAME, key: KEY, ifVersion: IF_VERSION_DEL }, required: ['experienceId', 'map', 'key'], additionalProperties: false },
    handler: ({ experienceId, map, key, ...query }: A) => apiDelete(`/v1/worlds/experiences/${e(experienceId)}/memory/maps/${e(map)}/${e(key)}`, undefined, query),
  },
  {
    name: 'list_worlds_data_sorted_map',
    operation: 'getWorldExperienceMemorySorted',
    description: 'A MemoryStore sorted map in order (sortKey, then key), asc or desc, cursor-paged.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, map: NAME, order: ORDER, ...CURSOR }, required: ['experienceId', 'map'], additionalProperties: false },
    handler: ({ experienceId, map, ...query }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/memory/sorted/${e(map)}`, query),
  },
  {
    name: 'get_worlds_data_sorted_item',
    operation: 'getWorldExperienceMemorySortedByKey',
    description: 'One MemoryStore sorted map item.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, map: NAME, key: KEY }, required: ['experienceId', 'map', 'key'], additionalProperties: false },
    handler: ({ experienceId, map, key }: A) => apiGet(`/v1/worlds/experiences/${e(experienceId)}/memory/sorted/${e(map)}/${e(key)}`, {}),
  },
  {
    name: 'set_worlds_data_sorted_item',
    operation: 'updateWorldExperienceMemorySorted',
    description: 'Set a MemoryStore sorted map item (ttlSeconds; sortKey orders it; ifVersion for compare-and-set).',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, map: NAME, key: KEY, value: VALUE, ttlSeconds: TTL, sortKey: { type: 'number', description: 'Orders the item (default 0); ties order by key.' }, ifVersion: IF_VERSION },
      required: ['experienceId', 'map', 'key', 'value', 'ttlSeconds'],
      additionalProperties: false,
    },
    handler: ({ experienceId, map, key, ...body }: A) => apiPut(`/v1/worlds/experiences/${e(experienceId)}/memory/sorted/${e(map)}/${e(key)}`, body),
  },
  {
    name: 'delete_worlds_data_sorted_item',
    operation: 'deleteWorldExperienceMemorySorted',
    description: 'Remove a MemoryStore sorted map item.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, map: NAME, key: KEY, ifVersion: IF_VERSION_DEL }, required: ['experienceId', 'map', 'key'], additionalProperties: false },
    handler: ({ experienceId, map, key, ...query }: A) => apiDelete(`/v1/worlds/experiences/${e(experienceId)}/memory/sorted/${e(map)}/${e(key)}`, undefined, query),
  },
  {
    name: 'publish_worlds_data_message',
    operation: 'createWorldExperienceMessaging',
    description: 'Publish a message (JSON, ≤ 1 KB) to every live server of the experience subscribed to the topic (Messaging.subscribe in scripts).',
    inputSchema: { type: 'object', properties: { experienceId: EXP, topic: { type: 'string', pattern: '^[A-Za-z0-9_.:\\-/]{1,80}$', description: 'Topic servers subscribe to with Messaging.subscribe.' }, message: { description: 'Any JSON value, at most 1 KB.' } }, required: ['experienceId', 'topic', 'message'], additionalProperties: false },
    handler: ({ experienceId, topic, message }: A) => apiPost(`/v1/worlds/experiences/${e(experienceId)}/messaging/${e(topic)}`, { message }),
  },
];
