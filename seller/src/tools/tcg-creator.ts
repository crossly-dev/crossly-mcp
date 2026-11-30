import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Creator card games on Crossly: browse live games, check and submit a whole
 * card game (cards, art, rules) for review, claim a starter, see your
 * collection and boosters, open a booster. Buying spends COSM and goes through
 * the COSM tools with the design ids `get_tcg_creator_shelf` returns.
 */
const id = { type: 'string', pattern: '^[a-z0-9-]{3,24}$', description: 'The game id.' };
const files = { type: 'array', maxItems: 600, items: { type: 'object', properties: { path: { type: 'string', description: 'Package path, e.g. art/golden-crate.png.' }, base64: { type: 'string', description: 'The file, base64.' } }, required: ['path', 'base64'], additionalProperties: false }, description: 'The package: game.json, cards.json, rules/game.js, thumb.png and art/*.png, each base64.' };
const gid = (args: unknown) => encodeURIComponent((args as { id: string }).id);

export const tcgCreatorTools: ToolDef[] = [
  {
    name: 'list_tcg_creator_games',
    operation: 'listTcgCreatorGames',
    description: 'Live creator card games on Crossly: name, set, description, match length, thumbnail.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/tcg/creator/games', {}),
  },
  {
    name: 'get_tcg_creator_game',
    operation: 'getTcgCreatorGame',
    description: "One live creator card game: its set and every card's rules text, rarity, art and data, plus its COSM prices.",
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/tcg/creator/games/${gid(args)}`, {}),
  },
  {
    name: 'get_tcg_creator_shelf',
    operation: 'getTcgCreatorGameShelf',
    description: "A creator game's COSM shelf: the booster and each single with its COSM design id (buy with the COSM tools), price, edition cap and copies issued.",
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/tcg/creator/games/${gid(args)}/shelf`, {}),
  },
  {
    name: 'get_tcg_creator_popularity',
    operation: 'getTcgCreatorGamePopularity',
    description: "A creator set's progress toward going on chain (collectors, packs opened, resales vs the bar). Past it, holders may mint their cards as NFTs.",
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/tcg/creator/games/${gid(args)}/popularity`, {}),
  },
  {
    name: 'list_my_tcg_creator_games',
    operation: 'listTcgCreatorMine',
    description: 'Your creator card games and every version with its review state and note.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/tcg/creator/mine', {}),
  },
  {
    name: 'check_tcg_creator_game',
    operation: 'createTcgCreatorGameCheck',
    description: 'Check a card-game package exactly as a submission is checked (static report + bot games played against the rules in the sandbox) without storing anything.',
    inputSchema: { type: 'object', properties: { files }, required: ['files'], additionalProperties: false },
    handler: (args) => apiPost('/v1/tcg/creator/games/check', args as Record<string, unknown>),
  },
  {
    name: 'submit_tcg_creator_game',
    operation: 'createTcgCreatorGame',
    description: 'Submit a card-game package version for review (checked, conformance-run, art quarantined, then reviewed by a person).',
    inputSchema: { type: 'object', properties: { files }, required: ['files'], additionalProperties: false },
    handler: (args) => apiPost('/v1/tcg/creator/games', args as Record<string, unknown>),
  },
  {
    name: 'withdraw_tcg_creator_version',
    operation: 'createTcgCreatorGameVersionWithdraw',
    description: 'Withdraw one of your card-game versions that is still waiting for review.',
    inputSchema: { type: 'object', properties: { id, version: { type: 'integer', minimum: 1, description: 'The version number.' } }, required: ['id', 'version'], additionalProperties: false },
    handler: (args) => { const { version } = args as { version: number }; return apiPost(`/v1/tcg/creator/games/${gid(args)}/versions/${version}/withdraw`, {}); },
  },
  {
    name: 'claim_tcg_creator_starter',
    operation: 'createTcgCreatorGameStarter',
    description: "Claim a creator card game's free starter deck by its key (once per account; account-bound, never tradeable).",
    inputSchema: { type: 'object', properties: { id, key: { type: 'string', maxLength: 32, description: 'The starter key, from get_tcg_creator_game or the game page.' } }, required: ['id', 'key'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/tcg/creator/games/${gid(args)}/starter`, { key: (args as { key: string }).key }),
  },
  {
    name: 'get_tcg_creator_collection',
    operation: 'getTcgCreatorGameCollection',
    description: 'Your playable copies in a creator card game: card id -> copies (free starter plus every COSM copy you hold).',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/tcg/creator/games/${gid(args)}/collection`, {}),
  },
  {
    name: 'list_tcg_creator_packs',
    operation: 'listTcgCreatorGamePacks',
    description: 'Your unopened boosters of a creator card game.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/tcg/creator/games/${gid(args)}/packs`, {}),
  },
  {
    name: 'open_tcg_creator_pack',
    operation: 'createTcgCreatorGamePackOpen',
    description: "Open a creator-game booster you hold: the game's rules pick the pulls and the cards join your collection.",
    inputSchema: { type: 'object', properties: { id, packId: { type: 'string', format: 'uuid', description: 'The booster, from list_tcg_creator_packs.' } }, required: ['id', 'packId'], additionalProperties: false },
    handler: (args) => { const { packId } = args as { packId: string }; return apiPost(`/v1/tcg/creator/games/${gid(args)}/packs/${encodeURIComponent(packId)}/open`, {}); },
  },
  {
    name: 'get_tcg_creator_print_files',
    operation: 'getTcgCreatorGamePrint',
    description: 'Print file links for your own creator card game (owner only): the set print file, 3 x 3 home sheets and a proof, as PDFs fetched with your token.',
    inputSchema: { type: 'object', properties: { id }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/tcg/creator/games/${gid(args)}/print`, {}),
  },
];
