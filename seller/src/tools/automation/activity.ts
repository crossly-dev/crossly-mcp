import { apiGet } from '../../api.js';
import { ToolDef } from '../types.js';

/**
 * Sharing & bots activity — what the seller's engagement automations did (closet / community / party shares, relists,
 * bumps, offers sent to likers, follows and unfollows), what runs next, today's daily-limit usage and what it earned.
 * In the app: Automation › Activity. Read-only.
 */
const RANGES = ['24h', '7d', '30d'];
const VIEWS = ['shares', 'relists', 'offers', 'follows'];
const ACTIONS = ['self_share', 'community_share', 'party_share', 'relist', 'bump', 'offer_sent', 'follow', 'unfollow'];
const STATUSES = ['done', 'failed', 'skipped'];

/** The set options only (an unset one never reaches the query string). */
function query(params: Record<string, unknown>): Record<string, unknown> | undefined {
  const q = Object.fromEntries(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
  return Object.keys(q).length > 0 ? q : undefined;
}

export const automationActivity: ToolDef[] = [
  {
    name: 'automation_activity',
    description:
      "Read what the seller's sharing and engagement bots did. `view: 'summary'` (default): per marketplace, how many " +
      'closet / community / party shares, relists, bumps, offers sent, follows and unfollows went out in the range ' +
      '(`summary.platforms[].counts`, plus `failed` / `skipped`), the next scheduled fires of those workflows ' +
      "(`next`), and today's counters against the daily limits (`caps`). `view: 'events'`: the tracker, newest first: " +
      'time, marketplace, action, listing, status and why a step was skipped (`reasonLabel`: excluded by filter, ' +
      "daily cap reached, likers got an offer recently…); filter with `family`, `action`, `platform`, `status`. " +
      "`view: 'outcomes'`: likes, offers and sales per share / relist in the 72 hours after it, against listings " +
      'with none (`lift` = the ratio).',
    inputSchema: {
      type: 'object',
      properties: {
        view: { type: 'string', enum: ['summary', 'events', 'outcomes'], description: 'What to read (default summary).' },
        range: { type: 'string', enum: RANGES, description: 'Last 24 hours (default), 7 days or 30 days.' },
        family: { type: 'string', enum: VIEWS, description: 'events only: one family of actions.' },
        action: { type: 'string', enum: ACTIONS, description: 'events only.' },
        platform: { type: 'string', description: 'events only: a marketplace id, e.g. poshmark.' },
        status: { type: 'string', enum: STATUSES, description: 'events only.' },
        page: { type: 'integer', minimum: 1, description: 'events only.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'events only, default 25.' },
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const range = args.range as string | undefined;
      if (args.view === 'outcomes') return apiGet('/v1/automation/activity/outcomes', query({ range }));
      if (args.view === 'events') {
        return apiGet(
          '/v1/automation/activity/events',
          query({
            range,
            view: args.family,
            action: args.action,
            platform: args.platform,
            status: args.status,
            page: args.page,
            limit: args.limit,
          }),
        );
      }
      return apiGet('/v1/automation/activity', query({ range }));
    },
  },
];
