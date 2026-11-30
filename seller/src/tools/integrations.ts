/**
 * Settings › Integrations over MCP (spec IN2/IN8): the store's AI provider keys (scopes + priority), its AI routing,
 * and every connected integration. Same /v1 routes as the SDK's `aiIntegrations` resource. A key is never returned.
 */
import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

type Args = Record<string, unknown> & { id?: string; scope?: string; idempotencyKey?: string };

const KEY_ID = { id: { type: 'string', description: 'The AI key id (from list_ai_keys).' } } as const;

const PROVIDER_PROP = {
  provider: { type: 'string', description: 'openai, anthropic, gemini, groq, mistral, … or custom (an OpenAI-compatible endpoint).' },
} as const;
const API_KEY_PROP = { apiKey: { type: 'string', description: "The provider's API key (stored encrypted, never returned)." } } as const;
const LABEL_PROP = { label: { type: ['string', 'null'], description: 'A name for the key, e.g. "Team OpenAI".' } } as const;

const GRANTS_PROP = {
  grants: {
    type: 'array',
    description:
      'Which AI features this key serves, each with its priority: scope = an AI action id from get_ai_routing, ' +
      "'image-generate' (Images), or '*' (All); priority 1 = primary, 2 = first fallback… Omit on create to serve All " +
      'at the next priority.',
    items: {
      type: 'object',
      properties: {
        scope: { type: 'string', description: "An AI action id, 'image-generate', or '*' (All)." },
        priority: { type: 'integer', minimum: 1, maximum: 1000, description: '1 = primary, 2 = first fallback…' },
        model: { type: ['string', 'null'], description: "A model for this scope; null = the provider's default." },
      },
      required: ['scope', 'priority'],
      additionalProperties: false,
    },
  },
} as const;

const CUSTOM_PROP = {
  customConfig: {
    type: 'object',
    description: "Only for provider 'custom' (an OpenAI-compatible endpoint).",
    properties: {
      baseUrl: { type: 'string', description: 'The endpoint base URL, e.g. https://llm.example.com/v1.' },
      textModel: { type: 'string', description: 'The model id used for text features.' },
      visionModel: { type: ['string', 'null'], description: 'The model id used for photo features; null = none.' },
      supportsVision: { type: 'boolean', description: 'Whether the endpoint accepts images.' },
      supportsJsonMode: { type: 'boolean', description: 'Whether the endpoint supports JSON response mode.' },
    },
    required: ['baseUrl', 'textModel'],
    additionalProperties: false,
  },
} as const;

export const integrationTools: ToolDef[] = [
  {
    name: 'list_integrations',
    operation: 'getIntegration',
    description:
      'Every integration connected to the store, as uniform rows grouped by kind: AI providers, CRMs, email ' +
      'senders, design apps. Each row has its status (connected / failing / needs_attention / off), what it is used ' +
      'for, and when it was last used.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/integrations', args),
  },
  {
    name: 'list_ai_keys',
    operation: 'getAiKey',
    description:
      "The store's AI provider keys (never the key itself: last 4 at most), each with the features it serves and " +
      'its priority, and its test status.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/ai/keys', args),
  },
  {
    name: 'test_new_ai_key',
    operation: 'createAiKeyTest',
    description: 'Test an AI provider key before saving it. Returns { ok, message }; nothing is saved.',
    inputSchema: {
      type: 'object',
      properties: { ...PROVIDER_PROP, ...API_KEY_PROP, ...CUSTOM_PROP, ...STOREFRONT_ID_PROP },
      required: ['provider', 'apiKey'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/ai/keys/test', args),
  },
  {
    name: 'add_ai_key',
    operation: 'createAiKey',
    description:
      'Connect an AI provider key to the store with the features it serves and their priority. A store holds one ' +
      'key per provider (409 if it already has one: use update_ai_key). test=true refuses a key that fails its test.',
    inputSchema: {
      type: 'object',
      properties: {
        ...PROVIDER_PROP,
        ...API_KEY_PROP,
        ...LABEL_PROP,
        test: { type: 'boolean', description: 'Test the key first and refuse it when the test fails.' },
        ...GRANTS_PROP,
        ...CUSTOM_PROP,
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['provider', 'apiKey'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Args;
      return storeSend('POST', '/v1/ai/keys', rest, idempotencyKey);
    },
  },
  {
    name: 'update_ai_key',
    operation: 'updateAiKeyById',
    description: "Edit an AI key: replace the key, rename it, or change the features it serves, their priority and models.",
    inputSchema: {
      type: 'object',
      properties: { ...KEY_ID, ...API_KEY_PROP, ...LABEL_PROP, ...GRANTS_PROP, ...CUSTOM_PROP, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as Args;
      return storeSend('PATCH', `/v1/ai/keys/${encodeURIComponent(String(id))}`, rest);
    },
  },
  {
    name: 'remove_ai_key',
    operation: 'deleteAiKeyById',
    description: 'Disconnect an AI provider key from the store. Features it served fall to the next key in their chain.',
    inputSchema: { type: 'object', properties: { ...KEY_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as Args;
      return storeSend('DELETE', `/v1/ai/keys/${encodeURIComponent(String(id))}`, rest);
    },
  },
  {
    // Not test_ai_key: that name is ai.ts's test of a candidate key before saving it.
    name: 'retest_ai_key',
    operation: 'createAiKeyTestById',
    description: 'Re-test a saved AI key; the result is kept on the key (status ok / failing).',
    inputSchema: { type: 'object', properties: { ...KEY_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as Args;
      return storeSend('POST', `/v1/ai/keys/${encodeURIComponent(String(id))}/test`, rest);
    },
  },
  {
    name: 'get_ai_routing',
    operation: 'getAiRouting',
    description:
      'Which AI provider serves each AI feature of the store, in order (primary, then fallbacks), whether each ' +
      'feature is on, its model, and what serves it right now; plus the Images row.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/ai/routing', args),
  },
  {
    name: 'get_ai_key_resolution',
    description:
      'Which key runs each AI feature right now: the store provider its routing picks, your personal key (personal ' +
      "tools like the Studio assistant), Crossly's credits, off, or nothing; with its provider, model and how many " +
      'calls it made in the last 30 days.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/ai/keys/resolution', args),
  },
  {
    name: 'set_ai_routing',
    operation: 'updateAiRouting',
    description:
      "Set one AI feature's provider chain (keyIds in order; [] = only the All keys), its model, or switch it " +
      "on/off (enabled null = back to the default). scope = an AI action id or 'image-generate'.",
    inputSchema: {
      type: 'object',
      properties: {
        scope: { type: 'string', description: "The AI feature: an action id from get_ai_routing, or 'image-generate'." },
        chain: {
          type: 'array',
          description: 'The keys that serve this feature, first = primary; [] = only the All keys.',
          items: {
            type: 'object',
            properties: {
              keyId: { type: 'string', description: 'An AI key id from list_ai_keys.' },
              model: { type: ['string', 'null'], description: "The model on this step; null = the key's default." },
            },
            required: ['keyId'],
            additionalProperties: false,
          },
        },
        enabled: { type: ['boolean', 'null'], description: 'Switch the feature on or off; null = back to its default.' },
        model: { type: ['string', 'null'], description: "The feature's model; null = each provider's default." },
        ...STOREFRONT_ID_PROP,
      },
      required: ['scope'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { scope, ...rest } = args as Args;
      return storeSend('PUT', `/v1/ai/routing/${encodeURIComponent(String(scope))}`, rest);
    },
  },
];
