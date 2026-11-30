import { apiGet, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * In-experience ads in Crossly Carnival (roadmap N3; docs/creator/05 §3.11).
 *
 * A creator designates ad surfaces in Studio (a part tagged CrosslyAdSurface,
 * optional AdFace attribute) and turns ads on for the game (opt-in, default
 * off). Sponsored Listings fill them, labelled "Ad", only for signed-in adults
 * (never anyone under 18, never the game's own team); the creator earns a
 * published share of Crossly's ad revenue on charged clicks.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience (game).' } as const;

export const worldsAdsTools: ToolDef[] = [
  {
    name: 'get_worlds_experience_ads',
    operation: 'getWorldExperienceAd',
    description: 'The ads a game\'s in-world ad surfaces would show the token\'s owner right now (1–4 slots), with whether they are eligible and why not. Needs worlds:play.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, slots: { type: 'integer', minimum: 1, maximum: 4, description: 'How many surfaces to fill (default 1).' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, slots } = args as { experienceId: string; slots?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/ads`, slots ? { slots } : {});
    },
  },
  {
    name: 'get_worlds_ad_settings',
    operation: 'getWorldExperienceAdSetting',
    description: 'Whether a game shows in-game ads (opt-in, default off) and the creator\'s revenue share in force.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/ad-settings`, {});
    },
  },
  {
    name: 'set_worlds_ad_settings',
    operation: 'updateWorldExperienceAdSetting',
    description: 'Turn in-game ads on or off for a game you own or monetize (Starter+ plan). Ads fill parts tagged CrosslyAdSurface; nothing shows until the game has one.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, enabled: { type: 'boolean', description: 'true = show ads on the game\'s ad surfaces.' } }, required: ['experienceId', 'enabled'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, enabled } = args as { experienceId: string; enabled: boolean };
      return apiPut(`/v1/worlds/experiences/${experienceId}/ad-settings`, { enabled });
    },
  },
  {
    name: 'get_worlds_ads_report',
    operation: 'getWorldExperienceAdReport',
    description: 'In-game ads for a game over the last N days (default 30, max 90): impressions, clicks, charged clicks, advertiser spend and your earned share, per day.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, days: { type: 'integer', minimum: 1, maximum: 90, description: 'Days back (default 30).' } }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, days } = args as { experienceId: string; days?: number };
      return apiGet(`/v1/worlds/experiences/${experienceId}/ads/report`, days ? { days } : {});
    },
  },
];
