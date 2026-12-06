import { apiDelete, apiGet, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Creator Studio → Cards: the COSM card designer. Define a set (cards,
 * rarities, art, rules text, power/draw/guard), price it in COSM, check it
 * against the TCG framework's conformance, publish it for review, and watch
 * its road from COSM to NFT to print. Writes need items:write (or world:create) and a paid
 * seller plan; nothing here spends, mints or prints.
 */
const id = { type: 'string', format: 'uuid', description: 'The set draft id.' };
const gameId = { type: 'string', format: 'uuid', description: 'The composed card game id.' };
/** The composer fields every create/save takes. */
const gameFields = {
  description: { type: 'string', maxLength: 600, description: 'What the game is, shown on its page (text filtered).' },
  setTitle: { type: 'string', maxLength: 60, description: 'The printed set title.' },
  deckSize: { type: 'integer', minimum: 8, maximum: 40, description: 'Cards in one deck, 8-40.' },
  copiesPerCard: { type: 'integer', minimum: 1, maximum: 4, description: 'Copies of one card a deck may hold.' },
  win: {
    type: 'object',
    description: '{ kind: "most_points" } (every card played, higher score wins) or { kind: "first_to", target: 5-99 }.',
    properties: { kind: { type: 'string', enum: ['most_points', 'first_to'] }, target: { type: 'integer', minimum: 5, maximum: 99 } },
    required: ['kind'],
    additionalProperties: false,
  },
  cover: {
    type: 'object',
    description: '{ kind: "card", cardId } (a card with art, by its composed id) or { kind: "color", accent: "#rrggbb" }.',
    properties: { kind: { type: 'string', enum: ['card', 'color'] }, cardId: { type: 'string' }, accent: { type: 'string', pattern: '^#[0-9a-fA-F]{6}$' } },
    required: ['kind'],
    additionalProperties: false,
  },
};

export const creatorCardsTools: ToolDef[] = [
  {
    name: 'creator_cards_list_sets',
    operation: 'listCreatorCardSets',
    description: 'Your card set drafts, each with its progress: live on COSM, the mint threshold toward NFTs, and the print-run cost against what NFT sales have banked.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/cards/sets', {}),
  },
  {
    name: 'creator_cards_create_set',
    operation: 'createCreatorCardSet',
    description: 'Start a card set. Answers a starter draft (seven cards, COSM prices, a print plan) that already passes conformance. Needs a paid seller plan.',
    inputSchema: {
      type: 'object',
      properties: {
        gameId: { type: 'string', pattern: '^[a-z0-9-]{3,24}$', description: 'The game id, fixed forever (3-24 of a-z, 0-9, -).' },
        setCode: { type: 'string', pattern: '^[A-Z][A-Z0-9]{1,5}$', description: 'The set code, fixed forever: it prefixes every card id and NFT (e.g. MG1).' },
        name: { type: 'string', maxLength: 60, description: 'The game name.' },
      },
      required: ['gameId', 'setCode', 'name'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/creator/cards/sets', args),
  },
  {
    name: 'creator_cards_get_set',
    operation: 'getCreatorCardSet',
    description: 'One set draft with its check: draft issues by field and tcgStaticConformance problems.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: sid } = args as { id: string }; return apiGet(`/v1/creator/cards/sets/${sid}`, {}); },
  },
  {
    name: 'creator_cards_save_set',
    operation: 'updateCreatorCardSet',
    description: 'Save the whole draft. Every word is text-filtered; answers the check. Prices (cosm.pack, cosm.singles) are whole COSM, never cash.',
    inputSchema: {
      type: 'object',
      properties: {
        id,
        draft: {
          type: 'object',
          description: 'The draft as creator_cards_get_set returns it under draft (without gameId/setCode): name, description, setTitle, rating, minutes, frame {accent, ink}, cosm {pack, singles {common, uncommon, rare, legendary}, supply?} in whole COSM, chainAutoUnlock, print {edition, materialTier, complexity}, cards [{slug, name, type, rarity, text[], flavor?, power 0-9, draw 0-3, guard 0-5, art?}]. Leave art out to keep the stored art of a card (sending it as read also keeps it); art: null clears it; only creator_cards_upload_art sets art.',
        },
      },
      required: ['id', 'draft'],
      additionalProperties: false,
    },
    handler: (args) => { const { id: sid, draft } = args as { id: string; draft: unknown }; return apiPut(`/v1/creator/cards/sets/${sid}`, draft); },
  },
  {
    name: 'creator_cards_delete_set',
    operation: 'deleteCreatorCardSet',
    description: 'Delete a set draft that was never published.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: sid } = args as { id: string }; return apiDelete(`/v1/creator/cards/sets/${sid}`); },
  },
  {
    name: 'creator_cards_upload_art',
    operation: 'createCreatorCardSetArt',
    description: "Upload one card's art: a PNG (at most 1 MB and 2048 px), scanned and stored until the version is approved.",
    inputSchema: {
      type: 'object',
      properties: { id, slug: { type: 'string', pattern: '^[a-z0-9][a-z0-9-]{0,40}$', description: "The card's slug in the draft." }, pngBase64: { type: 'string', description: 'The PNG, base64.' } },
      required: ['id', 'slug', 'pngBase64'],
      additionalProperties: false,
    },
    handler: (args) => { const { id: sid, slug, pngBase64 } = args as { id: string; slug: string; pngBase64: string }; return apiPost(`/v1/creator/cards/sets/${sid}/art/${slug}`, { pngBase64 }); },
  },
  {
    name: 'creator_cards_check_set',
    operation: 'createCreatorCardSetCheck',
    description: 'The full check publish runs: draft issues, tcgStaticConformance and bot-vs-bot games.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: sid } = args as { id: string }; return apiPost(`/v1/creator/cards/sets/${sid}/check`, {}); },
  },
  {
    name: 'creator_cards_publish_set',
    operation: 'createCreatorCardSetPublish',
    description: 'Publish the set as a new immutable version for review (it must pass its check). Through review it goes on sale for COSM.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: sid } = args as { id: string }; return apiPost(`/v1/creator/cards/sets/${sid}/publish`, {}); },
  },
  {
    name: 'creator_cards_progress',
    operation: 'getCreatorCardSetProgress',
    description: "A set's three steps: live on COSM, the mint threshold toward NFTs, and the print-run cost against production funding banked.",
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: sid } = args as { id: string }; return apiGet(`/v1/creator/cards/sets/${sid}/progress`, {}); },
  },
  {
    name: 'creator_card_games_list',
    operation: 'listCreatorCardGames',
    description: 'Your card games composed from several of your card sets: the sets, deck size, copies per card, win condition and cover, each with its check.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/creator/cards/games', {}),
  },
  {
    name: 'creator_card_games_create',
    operation: 'createCreatorCardGame',
    description: 'Compose a card game from your card sets (creator_cards_list_sets ids). It gets its own game id and set code; deck size, copies, win and cover default to the designer rules and a colour cover. Needs a paid seller plan.',
    inputSchema: {
      type: 'object',
      properties: {
        gameId: { type: 'string', pattern: '^[a-z0-9-]{3,24}$', description: 'The game id, fixed forever.' },
        setCode: { type: 'string', pattern: '^[A-Z][A-Z0-9]{1,5}$', description: 'Its own set code, fixed forever: it prefixes every card id (not a picked set code).' },
        name: { type: 'string', maxLength: 60, description: 'The game name (text filtered).' },
        setIds: { type: 'array', items: { type: 'string', format: 'uuid' }, minItems: 1, maxItems: 8, description: 'Your card set ids, in deck order.' },
        ...gameFields,
      },
      required: ['gameId', 'setCode', 'name', 'setIds'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/creator/cards/games', args),
  },
  {
    name: 'creator_card_games_get',
    operation: 'getCreatorCardGame',
    description: 'One composed card game with its check: issues by field and conformance problems.',
    inputSchema: { type: 'object', properties: { id: gameId }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: gid } = args as { id: string }; return apiGet(`/v1/creator/cards/games/${gid}`, {}); },
  },
  {
    name: 'creator_card_games_save',
    operation: 'updateCreatorCardGame',
    description: 'Save the whole composition (every field; text filtered). Answers the check.',
    inputSchema: {
      type: 'object',
      properties: {
        id: gameId,
        name: { type: 'string', maxLength: 60, description: 'The game name (text filtered).' },
        setIds: { type: 'array', items: { type: 'string', format: 'uuid' }, minItems: 1, maxItems: 8, description: 'Your card set ids, in deck order.' },
        ...gameFields,
      },
      required: ['id', 'name', 'description', 'setTitle', 'setIds', 'deckSize', 'copiesPerCard', 'win', 'cover'],
      additionalProperties: false,
    },
    handler: (args) => { const { id: gid, ...spec } = args as { id: string } & Record<string, unknown>; return apiPut(`/v1/creator/cards/games/${gid}`, spec); },
  },
  {
    name: 'creator_card_games_delete',
    operation: 'deleteCreatorCardGame',
    description: 'Delete a composed card game that was never published.',
    inputSchema: { type: 'object', properties: { id: gameId }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: gid } = args as { id: string }; return apiDelete(`/v1/creator/cards/games/${gid}`); },
  },
  {
    name: 'creator_card_games_check',
    operation: 'createCreatorCardGameCheck',
    description: 'The full check publish runs on a composed card game: issues, tcgStaticConformance and bot-vs-bot games.',
    inputSchema: { type: 'object', properties: { id: gameId }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: gid } = args as { id: string }; return apiPost(`/v1/creator/cards/games/${gid}/check`, {}); },
  },
  {
    name: 'creator_card_games_publish',
    operation: 'createCreatorCardGamePublish',
    description: 'Package the composed card game and submit a new immutable version for review (it must pass its check), through the same intake as every card game.',
    inputSchema: { type: 'object', properties: { id: gameId }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id: gid } = args as { id: string }; return apiPost(`/v1/creator/cards/games/${gid}/publish`, {}); },
  },
];
