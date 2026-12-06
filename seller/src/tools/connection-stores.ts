/**
 * Which stores may use each marketplace account (STORE-SCOPE-PLAN wave 2, audit p3-160): /v1/connections/stores*.
 * Credentials stay on the account; attaching only lets a store pick it. Detach keeps it connected for the other
 * stores; disconnect_platform removes it everywhere.
 */
import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const ACCOUNT = {
  kind: { type: 'string', enum: ['api', 'cookie'], description: "'api' for an OAuth connection, 'cookie' for a browser-session account." },
  connectionId: { type: 'string', description: 'The account id (an attachment row\'s connectionId from list_connection_stores).' },
} as const;

const split = (args: Record<string, unknown>) => {
  const { idempotencyKey, ...rest } = args as Record<string, unknown> & { idempotencyKey?: string };
  return { idempotencyKey, rest };
};

export const connectionStoresTools: ToolDef[] = [
  {
    name: 'list_connection_stores',
    operation: 'getConnectionStore',
    description:
      "The seller's stores and which marketplace accounts each may use: per attachment its store, platform, kind, " +
      "whether it is that store's default on the platform, and whether the account was connected from that store (home).",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/connections/stores', args),
  },
  {
    name: 'attach_connection_store',
    operation: 'createConnectionStoreAttach',
    description: 'Let a store (storefrontId, else the default store) use one of the seller\'s marketplace accounts.',
    inputSchema: { type: 'object', properties: { ...ACCOUNT, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP }, required: ['kind', 'connectionId'], additionalProperties: false },
    handler: (args) => {
      const { idempotencyKey, rest } = split(args);
      return storeSend('POST', '/v1/connections/stores/attach', rest, idempotencyKey);
    },
  },
  {
    name: 'detach_connection_store',
    operation: 'createConnectionStoreDetach',
    description: 'Stop a store using a marketplace account. It stays connected for the seller\'s other stores (remaining).',
    inputSchema: { type: 'object', properties: { ...ACCOUNT, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP }, required: ['kind', 'connectionId'], additionalProperties: false },
    handler: (args) => {
      const { idempotencyKey, rest } = split(args);
      return storeSend('POST', '/v1/connections/stores/detach', rest, idempotencyKey);
    },
  },
  {
    name: 'copy_connection_stores',
    operation: 'createConnectionStoreCopy',
    description: 'Let several of the seller\'s stores use one marketplace account at once. Returns the stores it was newly added to.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ACCOUNT,
        storefrontIds: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 50,
          description: 'The store ids (from list_stores) that should also use this account, 1-50.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['kind', 'connectionId', 'storefrontIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = split(args);
      return storeSend('POST', '/v1/connections/stores/copy', rest, idempotencyKey);
    },
  },
];
