/**
 * The Crossly Discord app (/v1/discord, SDK `discord`): the person's Discord link, which alerts reach their DMs, and the
 * store feeds they set up in server channels. Linking happens in a browser (Discord's consent), so no tool links.
 *
 * No `operation` yet: the v1 routes are new and the generated operation table (src/generated, from the API's OpenAPI
 * emit) picks them up on the next `generate` run; then each tool names its operationId.
 */
import { apiDelete, apiGet, apiPatch } from '../api.js';
import { ToolDef } from './types.js';

const ALERT_KEYS = ['sale', 'offer', 'message', 'delist_failed', 'publish_failed', 'disconnected', 'stale_listing', 'ship_by', 'other'];

export const discordTools: ToolDef[] = [
  {
    name: 'get_discord_link',
    description:
      'The Crossly Discord app for you: whether a Discord account is linked (username), whether DMs reach you (dmBlocked = ' +
      'Discord refused a DM; it clears when you use the app again), the install links (installUrl adds the app to your ' +
      'Discord account, serverInstallUrl to a server), alert settings (muted alert kinds; mode instant or daily with ' +
      'dailyHour in your timezone) and the store feeds you set up in server channels.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/discord'),
  },
  {
    name: 'update_discord_alerts',
    description:
      'Choose which alerts reach your Discord DMs and how. muted: the alert kinds to keep out of Discord (the phone\'s own ' +
      'switches apply first). mode: "instant" (each alert, bursts within a minute merged) or "daily" (one summary at ' +
      'dailyHour, 0-23, your timezone). Send any subset.',
    inputSchema: {
      type: 'object',
      properties: {
        muted: {
          type: 'array',
          items: { type: 'string', enum: ALERT_KEYS },
          description: "The alert kinds to keep out of Discord (the phone's own switches apply first). Replaces the whole list.",
        },
        mode: {
          type: 'string',
          enum: ['instant', 'daily'],
          description: 'instant = each alert as it happens (bursts within a minute merged); daily = one summary at dailyHour.',
        },
        dailyHour: { type: 'integer', minimum: 0, maximum: 23, description: 'Hour (0-23, your timezone) the daily summary is sent in daily mode.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPatch('/v1/discord/alerts', args),
  },
  {
    name: 'unlink_discord',
    description: 'Disconnect your Discord account from Crossly: alerts and store commands in Discord stop until you link again.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiDelete('/v1/discord'),
  },
  {
    name: 'turn_off_discord_feed',
    description: 'Turn off a store feed (sales / new listings) you set up in a Discord channel. id: a feed id from get_discord_link.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', format: 'uuid', description: 'The feed id, from get_discord_link.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/discord/feeds/${encodeURIComponent(String(args.id))}`),
  },
];
