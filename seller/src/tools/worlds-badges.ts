import { apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival badges (docs/creator/03 §5 BadgeService, 06 §11): define a game's badges;
 * the game's SERVER scripts award them with BadgeService.AwardBadge(player, badgeId) — once per
 * player, never through the API. Badges are never deleted (players keep what they earned): turn
 * one off with enabled=false. Icons are png uploads (upload_world_interactive_asset, kind png),
 * shown once a person approved them. CLI: `crossly worlds badges <verb>`.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience (game) — yours, or one you collaborate on as admin.' } as const;
const BADGE = { type: 'string', format: 'uuid', description: 'The badge id (from list_worlds_badges; scripts use the same id).' } as const;
const NAME = { type: 'string', minLength: 1, maxLength: 50, description: 'Shown to players (1-50 characters).' } as const;
const DESC = { type: 'string', maxLength: 1000, description: 'How it is earned (up to 1000 characters).' } as const;
const ICON = { type: ['string', 'null'], pattern: '^[0-9a-f]{64}$', description: 'The sha256 a png upload answered (kind png); null removes the icon. A new icon is shown once a person approves it.' } as const;
const ENABLED = { type: 'boolean', description: 'false turns the badge off: hidden from the game page and profiles, and AwardBadge refuses it.' } as const;
const GAME = { type: 'string', minLength: 1, maxLength: 80, description: 'A Worlds experience id or experience key (worlds:<id>).' } as const;

export const worldsBadgesTools: ToolDef[] = [
  {
    name: 'list_worlds_badges',
    operation: 'getWorldExperienceBadge',
    description: 'A game\'s badges, oldest first: id (what scripts pass to BadgeService.AwardBadge), name, description, icon and its review state, on/off, how many players hold each; plus the game\'s player count and the limits.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/badges`, {});
    },
  },
  {
    name: 'create_worlds_badge',
    operation: 'createWorldExperienceBadge',
    description: 'Add a badge to a game (at most 100). Scripts then award it with BadgeService.AwardBadge(player, badgeId); each player holds it once.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, name: NAME, description: DESC, iconSha256: ICON, enabled: ENABLED }, required: ['experienceId', 'name'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; name: string; description?: string; iconSha256?: string | null; enabled?: boolean };
      return apiPost(`/v1/worlds/experiences/${experienceId}/badges`, body);
    },
  },
  {
    name: 'update_worlds_badge',
    operation: 'updateWorldExperienceBadge',
    description: 'Edit a badge: name, description, icon (null removes it), or turn it off/on. Its id never changes; badges are never deleted.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, badgeId: BADGE, name: NAME, description: DESC, iconSha256: ICON, enabled: ENABLED }, required: ['experienceId', 'badgeId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, badgeId, ...body } = args as { experienceId: string; badgeId: string; name?: string; description?: string; iconSha256?: string | null; enabled?: boolean };
      return apiPatch(`/v1/worlds/experiences/${experienceId}/badges/${badgeId}`, body);
    },
  },
  {
    name: 'get_worlds_game_badges',
    operation: 'getWorldGameBadge',
    description: 'A Crossly Carnival game\'s badges as players see them: name, description, approved icon, how many hold it, rarity (% of its players, with a word like "Hard") and when you earned each.',
    inputSchema: { type: 'object', properties: { game: GAME }, required: ['game'], additionalProperties: false },
    handler: (args) => {
      const { game } = args as { game: string };
      return apiGet(`/v1/worlds/games/${game}/badges`, {});
    },
  },
  {
    name: 'get_worlds_player_badges',
    operation: 'getWorldPlayerBadge',
    description: 'The game badges a person shows on their person page (empty unless they switched it on; Mature and non-public games never appear).',
    inputSchema: { type: 'object', properties: { username: { type: 'string', minLength: 1, maxLength: 64, description: 'Their Crossly username.' } }, required: ['username'], additionalProperties: false },
    handler: (args) => {
      const { username } = args as { username: string };
      return apiGet(`/v1/worlds/players/${username}/badges`, {});
    },
  },
  {
    name: 'get_worlds_badges_mine',
    operation: 'getWorldBadgeMine',
    description: 'Every game badge the signed-in user holds, newest first, and whether their person page shows them.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/badges/mine', {}),
  },
  {
    name: 'set_worlds_badges_profile',
    operation: 'updateWorldBadgeProfile',
    description: 'Show (true) or hide (false) the signed-in user\'s game badges on their person page. Off by default.',
    inputSchema: { type: 'object', properties: { show: { type: 'boolean', description: 'true shows them.' } }, required: ['show'], additionalProperties: false },
    handler: (args) => {
      const { show } = args as { show: boolean };
      return apiPut('/v1/worlds/badges/profile', { show });
    },
  },
];
