import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly's own trading card games (free to play): the card pool, your
 * collection and decks, practice against the house bot, 1v1 challenges, moves
 * the server's engine checks, and opening packs earned by play.
 */
const game = { type: 'string', enum: ['grail-hunters', 'vault-heist', 'living-relics'], description: 'The game: grail-hunters, vault-heist or living-relics.' };
const uuid = (d: string) => ({ type: 'string', format: 'uuid', description: d });

export const tcgTools: ToolDef[] = [
  {
    name: 'list_tcg_cards',
    operation: 'listTcgCards',
    description: "The card pool of a Crossly TCG game, with every card's rules text, stats and rarity.",
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(g)}/cards`, {}); },
  },
  {
    name: 'get_tcg_collection',
    operation: 'getTcgMe',
    description: 'Your Crossly TCG starter, collection (card id -> copies), decks and earned packs.',
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(g)}/me`, {}); },
  },
  {
    name: 'claim_tcg_starter',
    operation: 'createTcgStarter',
    description: 'Claim the free Crossly TCG starter deck for a faction (once per account; account-bound).',
    inputSchema: { type: 'object', properties: { game, faction: { type: 'string', maxLength: 32, description: "The starter's key -- a faction: Grail Hunters card-district, sneaker-row, vintage-alley, vinyl-lane, the-vault; Vault Heist fences, inside-men, muscle, forgers, lookouts; Living Relics slabbed, sole, pressed, minted, boxed." } }, required: ['game', 'faction'], additionalProperties: false },
    handler: (args) => { const { game: g, ...rest } = args as { game: string } & Record<string, unknown>; return apiPost(`/v1/tcg/${encodeURIComponent(g)}/starter`, rest); },
  },
  {
    name: 'save_tcg_deck',
    operation: 'createTcgDeck',
    description: 'Create (no id) or update a Crossly TCG deck: its lead (Crew Boss, Mastermind or Keeper) and 40 cards you own.',
    inputSchema: { type: 'object', properties: { game, id: uuid('The deck to update; omit to create.'), name: { type: 'string', maxLength: 60, description: 'Deck name.' }, boss: { type: 'string', maxLength: 64, description: 'The lead card id (Crew Boss, Mastermind or Keeper).' }, cards: { type: 'array', items: { type: 'string', maxLength: 64 }, maxItems: 60, description: 'Card ids, one per copy.' } }, required: ['game', 'name', 'boss', 'cards'], additionalProperties: false },
    handler: (args) => { const { game: g, ...rest } = args as { game: string } & Record<string, unknown>; return apiPost(`/v1/tcg/${encodeURIComponent(g)}/decks`, rest); },
  },
  {
    name: 'delete_tcg_deck',
    operation: 'deleteTcgDeck',
    description: 'Delete one of your Crossly TCG decks.',
    inputSchema: { type: 'object', properties: { id: uuid('The deck.') }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id } = args as { id: string }; return apiDelete(`/v1/tcg/decks/${encodeURIComponent(id)}`); },
  },
  {
    name: 'start_tcg_practice',
    operation: 'createTcgPractice',
    description: 'Start a Crossly TCG practice match against the house bot with one of your decks.',
    inputSchema: { type: 'object', properties: { game, deckId: uuid('Your deck.') }, required: ['game', 'deckId'], additionalProperties: false },
    handler: (args) => { const { game: g, ...rest } = args as { game: string } & Record<string, unknown>; return apiPost(`/v1/tcg/${encodeURIComponent(g)}/practice`, rest); },
  },
  {
    name: 'sit_at_tcg_table',
    operation: 'createTcgTable',
    description: 'Sit at a Crossly TCG table with your free starter deck (claimed now if you never did): joins the oldest open 1v1 challenge, or opens one for the next player.',
    inputSchema: { type: 'object', properties: { game, starter: { type: 'string', maxLength: 32, description: "Which free starter to claim if you have none yet (a faction key); omitted, one is picked for you." } }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g, ...rest } = args as { game: string } & Record<string, unknown>; return apiPost(`/v1/tcg/${encodeURIComponent(g)}/table`, rest); },
  },
  {
    name: 'open_tcg_challenge',
    operation: 'createTcgChallenge',
    description: 'Open a Crossly TCG 1v1 challenge with one of your decks for another player to join.',
    inputSchema: { type: 'object', properties: { game, deckId: uuid('Your deck.') }, required: ['game', 'deckId'], additionalProperties: false },
    handler: (args) => { const { game: g, ...rest } = args as { game: string } & Record<string, unknown>; return apiPost(`/v1/tcg/${encodeURIComponent(g)}/challenges`, rest); },
  },
  {
    name: 'join_tcg_challenge',
    operation: 'createTcgMatchJoin',
    description: 'Join an open Crossly TCG 1v1 challenge with one of your decks.',
    inputSchema: { type: 'object', properties: { id: uuid('The match.'), deckId: uuid('Your deck.') }, required: ['id', 'deckId'], additionalProperties: false },
    handler: (args) => { const { id, ...rest } = args as { id: string } & Record<string, unknown>; return apiPost(`/v1/tcg/matches/${encodeURIComponent(id)}/join`, rest); },
  },
  {
    name: 'get_tcg_print_files',
    operation: 'getTcgPrint',
    description: "Print files for one of Crossly's own card games: a per-card proof, 3 x 3 Letter/A4 home sheets with crop marks, and the set's print file (63 x 88 mm, 3 mm bleed). Returns links to public PDFs.",
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(g)}/print`, {}); },
  },
  {
    name: 'list_tcg_matches',
    operation: 'getTcgMatch',
    description: 'Your recent Crossly TCG matches, and open challenges you could join.',
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(g)}/matches`, {}); },
  },
  {
    name: 'get_tcg_match',
    operation: 'getTcgMatchById',
    description: 'Your view of a Crossly TCG match (no hidden cards) and, on your turn, every legal move.',
    inputSchema: { type: 'object', properties: { id: uuid('The match.') }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id } = args as { id: string }; return apiGet(`/v1/tcg/matches/${encodeURIComponent(id)}`, {}); },
  },
  {
    name: 'make_tcg_move',
    operation: 'createTcgMatchAct',
    description: "Make one move in a Crossly TCG match: pass an action exactly as listed in the match's legal moves.",
    inputSchema: { type: 'object', properties: { id: uuid('The match.'), action: { type: 'object', additionalProperties: true, description: 'One entry from the legal list, e.g. {"t":"end"}.' } }, required: ['id', 'action'], additionalProperties: false },
    handler: (args) => { const { id, ...rest } = args as { id: string } & Record<string, unknown>; return apiPost(`/v1/tcg/matches/${encodeURIComponent(id)}/act`, rest); },
  },
  {
    name: 'open_tcg_pack',
    operation: 'createTcgPackOpen',
    description: 'Open one of your earned Crossly TCG packs; its cards join your collection.',
    inputSchema: { type: 'object', properties: { id: uuid('The pack.') }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id } = args as { id: string }; return apiPost(`/v1/tcg/packs/${encodeURIComponent(id)}/open`, {}); },
  },
];
