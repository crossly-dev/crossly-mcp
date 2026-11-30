import { apiGet, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival discovery (docs/creator/06-DISCOVERY-LAUNCHER.md): the Play
 * hub's rows, charts, search, the Carnival Plaza district, thumbs votes and
 * favourites, and the buyer-led links between listings / shops / card games
 * and worlds. Charts and search are organic only; a paid tile is always
 * labelled "Sponsored". Votes count after 10 minutes of play.
 * CLI `crossly worlds discover|charts|search|plaza|...`.
 */
const KEY = {
  type: 'string',
  pattern: '^(classic|worlds):[0-9a-f-]{36}$|^(tcg):[a-z0-9-]{3,40}$|^(cards):[a-z0-9-]{1,40}$',
  description: 'The experience key from any discovery read: worlds:<experience id>, classic:<game package id>, tcg:<Crossly card game id>, cards:<Commons card game slug>.',
} as const;
const GENRE = {
  type: 'string',
  enum: ['hangout', 'obby', 'adventure', 'roleplay', 'shopping', 'social', 'sports', 'strategy', 'simulation', 'arcade', 'card_games', 'other'],
  description: 'Cut to one genre: hangout, obby, adventure, roleplay, shopping (showrooms), social, sports, strategy, simulation, arcade (Classic games), card_games, other.',
} as const;

export const worldsDiscoveryTools: ToolDef[] = [
  {
    name: 'worlds_discover',
    operation: 'getWorldDiscoverRow',
    description: "The Play hub's rows for you: Friends are playing, Featured (editorial), Top Playing, Trending, New & Rising, Top Rated, Crossly Carnival, Shop the world, card games, Classic games and genre rows. Each tile has players now, friends inside, thumbs-up %, favourites and where Play goes. At most one tile is paid and it is labelled Sponsored.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/discover/rows', {}),
  },
  {
    name: 'worlds_charts',
    operation: 'getWorldChart',
    description: 'One discovery chart, organic only: top-playing (players right now), trending (this week vs last, weighted by players who came back), top-rated (Wilson lower bound of thumbs up, 10+ votes), new-rising, friends (where your friends play), most-favorited.',
    inputSchema: {
      type: 'object',
      properties: {
        chart: { type: 'string', enum: ['top-playing', 'trending', 'top-rated', 'new-rising', 'friends', 'most-favorited'], description: 'Which chart.' },
        genre: GENRE,
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Most entries (default 50).' },
      },
      required: ['chart'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { chart, genre, limit } = args as { chart: string; genre?: string; limit?: number };
      return apiGet(`/v1/worlds/charts/${encodeURIComponent(chart)}`, { genre, limit });
    },
  },
  {
    name: 'worlds_search',
    operation: 'getWorldSearch',
    description: 'Search experiences by title, creator, tags and genre (typo-tolerant; synonyms such as obby / obstacle course). Exact title matches first, then relevance weighted by the ranking. No results returns a chart to try instead.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 80, description: 'What to look for (at most 80 characters). Empty lists everything that passes the filters.' },
        genre: GENRE,
        rating: { type: 'string', enum: ['everyone', 'teen', 'mature'], description: 'everyone keeps to Everyone experiences; teen allows Everyone + Teen; mature allows all three (Mature still shows only to an eligible account).' },
        device: { type: 'string', enum: ['phone', 'tablet', 'desktop', 'vr'], description: 'Only experiences that support this device.' },
        players: { type: 'integer', minimum: 1, maximum: 500, description: 'Only experiences one server of which holds at least this many players.' },
        minThumbs: { type: 'integer', minimum: 0, maximum: 100, description: 'Minimum thumbs-up percentage (experiences with no votes are left out when set).' },
        live: { type: 'boolean', description: 'Only experiences with players in them right now.' },
        friends: { type: 'boolean', description: 'Only experiences your friends are in right now.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Most results (default 50).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/worlds/search', { q: '', ...(args as Record<string, unknown>) }),
  },
  {
    name: 'worlds_plaza',
    operation: 'getWorldPlaza',
    description: "The Carnival Plaza district in Crossly World: the twelve-portal ring (a sponsored portal can only take the last slot, labelled), the new & rising row, the featured stage's editorial pick with its note, and the four chart boards (Top Playing, Trending, Top Rated, Friends Play).",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/plaza', {}),
  },
  {
    name: 'worlds_experience_discovery',
    operation: 'getWorldDiscoverExperience',
    description: "An experience's thumbs up and down, thumbs-up %, favourites, your own vote and favourite, and whether you have played long enough to vote (10 minutes; remainingSeconds says how long is left).",
    inputSchema: { type: 'object', properties: { key: KEY }, required: ['key'], additionalProperties: false },
    handler: (args) => {
      const { key } = args as { key: string };
      return apiGet(`/v1/worlds/discover/experiences/${encodeURIComponent(key)}`, {});
    },
  },
  {
    name: 'worlds_vote',
    operation: 'updateWorldVote',
    description: 'Thumbs up or down on an experience you played, or null to withdraw your vote. One vote per player per experience; it counts only after 10 minutes of play (refused with vote_needs_playtime before). You cannot vote on your own experience. A light ranking signal.',
    inputSchema: {
      type: 'object',
      properties: { key: KEY, vote: { type: ['string', 'null'], enum: ['up', 'down', null], description: 'up, down, or null to withdraw.' } },
      required: ['key', 'vote'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/worlds/votes', args),
  },
  {
    name: 'worlds_favorite',
    operation: 'updateWorldFavorite',
    description: 'Favourite or un-favourite an experience (idempotent). Favourites feed the Most Favourited chart and your favourites list.',
    inputSchema: {
      type: 'object',
      properties: { key: KEY, favorite: { type: 'boolean', description: 'true to favourite, false to remove it.' } },
      required: ['key', 'favorite'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/worlds/favorites', args),
  },
  {
    name: 'worlds_favorites',
    operation: 'listWorldFavorites',
    description: 'Your favourite experiences that are still open, newest first, as discovery tiles.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/favorites', {}),
  },
  {
    name: 'worlds_links',
    description: '"Try it in Crossly Carnival": worlds linked from commerce. kind listing: worlds whose live version shows that Crossly listing (its shop slug), then the seller\'s other worlds; seller: a seller\'s worlds; card_game: Crossly\'s card game, its Commons tables and creator worlds that tag it. Links only; a sale is credited to a world only through touches its server reports.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['listing', 'seller', 'card_game'], description: 'What the id names: a listing shop slug, a seller username, or a card game id/slug.' },
        id: { type: 'string', maxLength: 64, description: 'The listing slug, seller username or card game.' },
      },
      required: ['kind', 'id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { kind, id } = args as { kind: 'listing' | 'seller' | 'card_game'; id: string };
      if (kind === 'listing') return apiGet(`/v1/worlds/links/listing/${encodeURIComponent(id)}`, {});
      if (kind === 'seller') return apiGet(`/v1/worlds/links/seller/${encodeURIComponent(id)}`, {});
      return apiGet(`/v1/worlds/links/card-game/${encodeURIComponent(id)}`, {});
    },
  },
  {
    name: 'worlds_game',
    operation: 'getWorldGameByGame',
    description: "A game's page as the /games launcher shows it: players now, thumbs-up %, friends inside, description, tags, creator (Crossly for its own games), rating and content descriptors, visits, created/updated, release notes, gallery, what it sells (bought through Crossly checkout, never here) and the Crossly World app link.",
    inputSchema: { type: 'object', properties: { game: { type: 'string', maxLength: 80, description: 'A Crossly Carnival experience id, or any experience key (worlds:<id>, classic:<id>, tcg:<game>, cards:<game>).' } }, required: ['game'], additionalProperties: false },
    handler: (args) => {
      const { game } = args as { game: string };
      return apiGet(`/v1/worlds/games/${encodeURIComponent(game)}`, {});
    },
  },
  {
    name: 'worlds_game_servers',
    operation: 'getWorldGameServer',
    description: "A Crossly Carnival game's public servers that are up: players, max, whether a stranger still fits, your friends on each (friends' servers first, then the fullest with room), and the private servers you pay for. Joining a specific server is the join call with serverId.",
    inputSchema: { type: 'object', properties: { game: { type: 'string', maxLength: 80, description: 'The experience id (or worlds:<id>).' } }, required: ['game'], additionalProperties: false },
    handler: (args) => {
      const { game } = args as { game: string };
      return apiGet(`/v1/worlds/games/${encodeURIComponent(game)}/servers`, {});
    },
  },
  {
    name: 'worlds_recent',
    operation: 'listWorldRecent',
    description: 'Continue playing: what you played in the last 90 days that is still open, newest first, as discovery tiles.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/recent', {}),
  },
  {
    name: 'worlds_friends_playing',
    operation: 'getWorldFriendPlaying',
    description: 'Your friends (mutual follows) and where each is playing right now, with the link that joins them.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/friends/playing', {}),
  },
  {
    name: 'worlds_experience_shop',
    operation: 'getWorldExperienceShop',
    description: "An open Crossly Carnival experience's way back to commerce: its creator's shop (username, link) and how many live listings it has.",
    inputSchema: { type: 'object', properties: { experienceId: { type: 'string', format: 'uuid', description: 'The experience.' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${encodeURIComponent(experienceId)}/shop`, {});
    },
  },
];
