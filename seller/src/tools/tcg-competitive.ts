import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly TCG competitive play (free): the ranked ladder and queue, and Swiss
 * tournaments whose prizes are earned packs.
 */
const game = { type: 'string', minLength: 3, maxLength: 24, description: 'The game id, e.g. grail-hunters, vault-heist or living-relics (or a creator game).' };
const uuid = (d: string) => ({ type: 'string', format: 'uuid', description: d });

export const tcgCompetitiveTools: ToolDef[] = [
  {
    name: 'list_tcg_games',
    operation: 'listTcgGames',
    description: "Crossly's own card games (free to play): id, name, seats and card count.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/tcg/games', {}),
  },
  {
    name: 'get_tcg_ladder',
    operation: 'getTcgLadder',
    description: "A Crossly card game's ranked leaderboard this season: place, rating, tier and record.",
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(g)}/ladder`, {}); },
  },
  {
    name: 'get_my_tcg_ladder',
    operation: 'getTcgLadderMe',
    description: 'Your ranked rating, tier, place and record this season in a Crossly card game, and whether you are queued.',
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(g)}/ladder/me`, {}); },
  },
  {
    name: 'join_tcg_ranked_queue',
    operation: 'createTcgQueue',
    description: 'Join the free ranked queue of a Crossly card game with one of your owned, legal decks; returns the match if an opponent fits now.',
    inputSchema: { type: 'object', properties: { game, deckId: uuid('Your deck.') }, required: ['game', 'deckId'], additionalProperties: false },
    handler: (args) => { const { game: g, ...rest } = args as { game: string } & Record<string, unknown>; return apiPost(`/v1/tcg/${encodeURIComponent(g)}/queue`, rest); },
  },
  {
    name: 'leave_tcg_ranked_queue',
    operation: 'deleteTcgQueue',
    description: 'Leave the ranked queue of a Crossly card game.',
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiDelete(`/v1/tcg/${encodeURIComponent(g)}/queue`); },
  },
  {
    name: 'list_tcg_tournaments',
    operation: 'listTcgTournaments',
    description: "A Crossly card game's recent and upcoming Swiss tournaments (free to enter; prizes are earned packs).",
    inputSchema: { type: 'object', properties: { game }, required: ['game'], additionalProperties: false },
    handler: (args) => { const { game: g } = args as { game: string }; return apiGet(`/v1/tcg/${encodeURIComponent(g)}/tournaments`, {}); },
  },
  {
    name: 'create_tcg_tournament',
    operation: 'createTcgTournament',
    description: 'Host a free Swiss tournament for a Crossly card game.',
    inputSchema: {
      type: 'object',
      properties: {
        game,
        name: { type: 'string', minLength: 1, maxLength: 80, description: 'Tournament name.' },
        topCut: { type: 'integer', enum: [0, 4, 8], description: 'Single-elimination top cut after Swiss (0 = none).' },
        roundMinutes: { type: 'integer', minimum: 10, maximum: 120, description: 'Minutes per round.' },
        maxPlayers: { type: 'integer', minimum: 4, maximum: 256, description: 'Player cap.' },
        startsAt: { type: ['string', 'null'], format: 'date-time', description: 'When it starts by itself; omit to start it yourself.' },
      },
      required: ['game', 'name'],
      additionalProperties: false,
    },
    handler: (args) => { const { game: g, ...rest } = args as { game: string } & Record<string, unknown>; return apiPost(`/v1/tcg/${encodeURIComponent(g)}/tournaments`, rest); },
  },
  {
    name: 'get_tcg_tournament',
    operation: 'getTcgTournament',
    description: "A Crossly card tournament's standings, this round's pairings and your seat.",
    inputSchema: { type: 'object', properties: { id: uuid('The tournament.') }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id } = args as { id: string }; return apiGet(`/v1/tcg/tournaments/${encodeURIComponent(id)}`, {}); },
  },
  {
    name: 'register_tcg_tournament',
    operation: 'createTcgTournamentRegister',
    description: 'Enter a Crossly card tournament with one of your owned, legal decks before it starts.',
    inputSchema: { type: 'object', properties: { id: uuid('The tournament.'), deckId: uuid('Your deck.') }, required: ['id', 'deckId'], additionalProperties: false },
    handler: (args) => { const { id, ...rest } = args as { id: string } & Record<string, unknown>; return apiPost(`/v1/tcg/tournaments/${encodeURIComponent(id)}/register`, rest); },
  },
  {
    name: 'drop_tcg_tournament',
    operation: 'createTcgTournamentDrop',
    description: 'Leave a Crossly card tournament before it starts, or drop from it (your results stand).',
    inputSchema: { type: 'object', properties: { id: uuid('The tournament.') }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id } = args as { id: string }; return apiPost(`/v1/tcg/tournaments/${encodeURIComponent(id)}/drop`, {}); },
  },
  {
    name: 'start_tcg_tournament',
    operation: 'createTcgTournamentStart',
    description: 'As the host, start a Crossly card tournament: rounds are sized to the field and round 1 is dealt.',
    inputSchema: { type: 'object', properties: { id: uuid('The tournament.') }, required: ['id'], additionalProperties: false },
    handler: (args) => { const { id } = args as { id: string }; return apiPost(`/v1/tcg/tournaments/${encodeURIComponent(id)}/start`, {}); },
  },
];
