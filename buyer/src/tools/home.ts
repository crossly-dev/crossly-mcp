import { apiDelete, apiGet, apiPatch, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Your home in Crossly World (spec WD8): a home belongs to the person, not a store, so it is on the Buyer API.
 * Reads need buyer:home:read, changes buyer:home:write. Nothing here spends money: furniture and pets are bought
 * like any listing and delivered into the home.
 */
const none: ToolDef['inputSchema'] = { type: 'object', properties: {}, additionalProperties: false };

export const homeTools: ToolDef[] = [
  {
    name: 'get_my_home',
    description:
      "The person's home in Crossly World (made on first read): privacy (open / friends / locked), lighting theme, " +
      'decor, what is placed and the guestbook. Requires buyer:home:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/home'),
  },
  {
    name: 'update_my_home',
    description:
      'Change who may walk into the home (privacy), its lighting (theme), wallpaper/floor/mood decor, or whether ' +
      'visitors see the vault wall values. Only the fields given change. Requires buyer:home:write.',
    inputSchema: {
      type: 'object',
      properties: {
        privacy: {
          type: 'string',
          enum: ['open', 'friends', 'locked'],
          description: 'Who may walk in. open: anyone. friends: people you follow who follow you back. locked: only you.',
        },
        theme: {
          type: 'string',
          enum: ['studio', 'daylight', 'storybook', 'noir', 'vitrine'],
          description:
            'The lighting. studio: neutral photo-studio light. daylight: bright natural light. storybook: a soft ' +
            'illustrated look. noir: dark and moody. vitrine: gallery display-case light for collections.',
        },
        vaultWallValues: { type: 'boolean', description: 'Visitors see the marks on the vault trophy wall.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPatch('/v1/buyer/home', args),
  },
  {
    name: 'set_my_home_layout',
    description:
      'Arrange the home: replaces the whole layout (at most 200 pieces), checked against what the person owns; a ' +
      'piece they do not own is refused. Read get_my_home first and send the full list back. Requires buyer:home:write.',
    inputSchema: {
      type: 'object',
      properties: {
        layout: {
          type: 'array',
          maxItems: 200,
          items: { type: 'object' },
          description:
            'Every piece in the home, as get_my_home returns them: { kind: "prop" | "display", model, ref?, position ' +
            '{ x, y, z }, rotationY (radians, a multiple of pi/2), slot?, set?, tint? }. [] empties the home.',
        },
      },
      required: ['layout'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/buyer/home/layout', { layout: args.layout }),
  },
  {
    name: 'list_my_home_placeable',
    description: 'What the person could place in their home: their items and delivered furniture. Requires buyer:home:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/home/placeable'),
  },
  {
    name: 'list_my_home_builders',
    description: 'The friends who may arrange the home with the person (co-builders). Requires buyer:home:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/home/builders'),
  },
  {
    name: 'set_my_home_builders',
    description:
      'Replace the co-builders: friends only (people who follow each other), at most 4. Requires buyer:home:write.',
    inputSchema: {
      type: 'object',
      properties: {
        userIds: {
          type: 'array',
          items: { type: 'string' },
          maxItems: 4,
          description: 'User ids of up to 4 friends (mutual follows) who may arrange the home; replaces the whole list ([] removes all).',
        },
      },
      required: ['userIds'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/buyer/home/builders', { userIds: args.userIds }),
  },
  {
    name: 'hide_my_home_guestbook_entry',
    description: "Hide one line from the person's home guestbook (the id from get_my_home). Requires buyer:home:write.",
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The guestbook entry id.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiDelete(`/v1/buyer/home/guestbook/${encodeURIComponent(args.id as string)}`),
  },
  {
    name: 'list_my_pets',
    description:
      "The person's companion pets in Crossly World: every pet, whether they have earned it, how to earn the rest " +
      '(quests and reputation; pets are never sold) and the one walking with them. Requires buyer:home:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/home/pets'),
  },
  {
    name: 'set_my_active_pet',
    description:
      'Walk one of the pets the person has earned beside them in Crossly World, or none (kind: null). A pet not yet ' +
      'earned is refused. Requires buyer:home:write.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: ['string', 'null'], enum: ['cat', 'dog', 'slab_bot', null], description: 'The pet, or null for none.' },
      },
      required: ['kind'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/buyer/home/pets/active', { kind: (args as { kind: string | null }).kind }),
  },
  {
    name: 'list_homes_i_co_build',
    description: 'The homes other people made the person a co-builder of. Requires buyer:home:read.',
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/homes/building'),
  },
];
