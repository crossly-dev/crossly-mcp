import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const TONES = ['neutral', 'friendly', 'professional', 'humorous'];
const LENGTHS = ['standard', 'concise'];
const FITS = ['none', 'crop', 'pad_white', 'pad_black'];

/**
 * Settings › Listing defaults (feature listing-defaults-settings): how the AI writes the store's listings (tone,
 * length, per-field instructions, prompt templates picked in Fill with AI), the footer every published description
 * ends with (and one per marketplace), and the marketplaces a new listing starts on. Over /v1/listing-defaults.
 */
export const listingDefaultsTools: ToolDef[] = [
  {
    name: 'get_listing_defaults',
    description:
      "Read the store's listing defaults: `ai` ({ tone, length, fillOptionalFields, instructions { title, " +
      'description, condition }, templates [{ id, name, prompt }] }), `descriptionFooter` (appended to every ' +
      "published description), `marketplaceFooters` (a marketplace's own footer, used instead), " +
      '`defaultMarketplaces` (where a new listing starts; [] = every listable marketplace), `photoFit` (marketplace ' +
      'id → crop | pad_white | pad_black: how its photos are fitted to its frame; absent = as uploaded), ' +
      '`staleAfterDays`, ' +
      '`requireSku` and `version`.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/listing-defaults', args),
  },
  {
    name: 'update_listing_defaults',
    description:
      "Change the store's listing defaults; only the fields you send change. `ai` merges one level deep, so " +
      '{ ai: { tone: "friendly" } } keeps the instructions and templates. `ai.templates` replaces the whole list ' +
      '(at most 10; send each existing template back with its id, a new one without), as do `marketplaceFooters`, ' +
      '`defaultMarketplaces` and `photoFit`. The footer is added to the description when a listing is published or updated on ' +
      'a marketplace, never twice. Tell the seller what will change first.',
    inputSchema: {
      type: 'object',
      properties: {
        ai: {
          type: 'object',
          description: "How the AI writes this store's listings; merged one level deep onto what is saved.",
          properties: {
            tone: { type: 'string', enum: TONES, description: "neutral = Crossly's own voice." },
            length: { type: 'string', enum: LENGTHS, description: 'concise = shorter titles and descriptions.' },
            fillOptionalFields: {
              type: 'boolean',
              description: 'Fill with AI also writes the optional details (material, style, pattern, package).',
            },
            instructions: {
              type: 'object',
              description: "The seller's own instructions per field.",
              properties: {
                title: { type: 'string', maxLength: 1000, description: 'How to write titles.' },
                description: { type: 'string', maxLength: 10000, description: 'How to write descriptions.' },
                condition: { type: 'string', maxLength: 1000, description: 'How to judge and word the condition.' },
              },
              additionalProperties: false,
            },
            templates: {
              type: 'array',
              maxItems: 10,
              description: 'Named prompts the seller picks in Fill with AI; replaces the whole list.',
              items: {
                type: 'object',
                properties: {
                  id: { type: 'string', description: 'Keep an existing template id; omit for a new template.' },
                  name: { type: 'string', maxLength: 60, description: 'What the seller sees in the picker.' },
                  prompt: { type: 'string', maxLength: 10000, description: 'What the AI is told to do.' },
                },
                required: ['name', 'prompt'],
                additionalProperties: false,
              },
            },
          },
          additionalProperties: false,
        },
        descriptionFooter: { type: 'string', maxLength: 5000, description: "The store's footer; '' for none." },
        marketplaceFooters: {
          type: 'object',
          description: 'Marketplace id → its own footer, e.g. { "ebay": "Returns within 30 days" }.',
          additionalProperties: { type: 'string', maxLength: 5000 },
        },
        defaultMarketplaces: {
          type: 'array',
          items: { type: 'string' },
          description: 'Marketplace ids a new listing starts switched on for; [] = every listable one.',
        },
        photoFit: {
          type: 'object',
          description:
            'Marketplace id → how its photos are fitted to its frame when published: crop (fill the frame), ' +
            'pad_white / pad_black (the whole photo with a border) or none (as uploaded), e.g. { "depop": "crop" }. ' +
            'Replaces the whole map.',
          additionalProperties: { type: 'string', enum: FITS },
        },
        staleAfterDays: {
          type: 'integer',
          minimum: 1,
          maximum: 3650,
          description: 'Days listed after which a live listing shows as stale.',
        },
        requireSku: { type: 'boolean', description: 'A listing without a SKU shows as a listing issue.' },
        expectedVersion: { type: 'integer', description: 'The version you read; a newer stored one refuses the save.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args;
      return storeSend('PUT', '/v1/listing-defaults', rest, idempotencyKey as string | undefined);
    },
  },
];
