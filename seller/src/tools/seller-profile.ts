import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The SELLER PROFILE: the person's public page at crossly.net/seller/<handle>, built to show off verified numbers
 * ("$100k+ verified sales") and share them (Discord, X). Backed by /v1/profile* and /v1/sellers/:handle/profile
 * (profile:read / profile:write). It is the person's own page, never a store's.
 */
const noArgs = { type: 'object', properties: {}, additionalProperties: false } as const;
const idem = (args: unknown) => (args as { idempotencyKey?: string }).idempotencyKey;

const STAT_KEYS_DOC =
  'Stat keys: gmv (verified sales, USD cents), items_sold, orders, avg_sale_price, best_sale, best_month, ' +
  'sell_through_rate (bps), median_days_to_sale, repeat_buyers, repeat_buyer_rate, rating (stars x100), feedback_count, ' +
  'top_categories, top_brands, platform_split, marketplaces, sales_streak_current, sales_streak_longest (weeks), ' +
  'active_listings, vault_value, vault_items, graded_items, wholesale_gmv, countries_shipped, followers, response_time ' +
  '(hours), net_profit (never verified), member_since, years_selling.';
const TIMEFRAME_DOC =
  'Timeframe: 7d, 30d, 90d, 6mo, 12mo, ytd, all, or a custom inclusive range cYYYYMMDD-YYYYMMDD (seller time zone, ' +
  'at most 10 years). Keys without a timeframe (rating, marketplaces, streaks, vault, member_since…) answer for all.';
const DISPLAY_DOC =
  'Display: exact ($212,480), rounded ($210k+) or tier ($100k+, the band only). Rates, days and stars are exact only. ' +
  'The public page never reveals the exact number behind a rounded or tier stat.';

const DOCUMENT_DOC =
  'ProfileDocument (version 1): theme { preset, colors, fonts, radius, buttonStyle, density, mode: light|dark|auto, ' +
  'cardStyle: glass|solid|outline|elevated }, hero { layout: banner|centered|split|card|minimal, cover, avatar, ' +
  'showHandle, showMemberSince, showVerifiedBadge, headlineStats: StatRef[] (≤4), buttons }, sections: ordered list ' +
  '(≤40) of { id, kind, enabled, visibility { desktop, mobile }, style, settings } with kind one of stat_grid, ' +
  'stat_spotlight, sales_chart, mix_chart, platforms, stores, milestones, vault_showcase, featured_listings, ' +
  'recent_sales, about, socials, game_badges, reviews, rich_text, image_with_text, image_gallery, video, cta_banner, ' +
  'faq, testimonials, divider, spacer; socials: [{ kind, handle, href }] (≤20; discord_user, discord_server, x, ' +
  'instagram, tiktok, youtube, twitch, whatnot, ebay_store, linktree, website, threads, bluesky, reddit, facebook, ' +
  'telegram); contact; sources { toggles: [{ ownerUserId, storefrontId, platform, connectionId, shown, showStats }] }; ' +
  'share (the share card design); seo { title, description }; privacy { basis: verified|all, hideZeroStats, ' +
  'recentSalesShowPrice }. StatRef: { key, timeframe, display, basis?, label? }.';

export const sellerProfileTools: ToolDef[] = [
  {
    name: 'get_seller_profile',
    operation: 'getProfile',
    description:
      "Read the caller's seller profile: handle, the PUBLISHED document (what crossly.net/seller/<handle> shows), the " +
      'DRAFT, publishedAt, draftUpdatedAt and hasUnpublishedChanges. A never-edited profile reads as the default ' +
      'profile Crossly builds from the account. Read this before update_seller_profile.',
    inputSchema: noArgs,
    handler: () => apiGet('/v1/profile'),
  },
  {
    name: 'update_seller_profile',
    operation: 'updateProfileDocument',
    description:
      'Replace the seller profile DRAFT with a complete document (read it with get_seller_profile, change it, send it ' +
      'back). Nothing public changes until publish_seller_profile. Validated strictly: a bad field is an error naming ' +
      'its path. Add a stat to the hero, reorder sections, switch the theme, toggle which marketplaces and team stores ' +
      'show (sources; list them with get_profile_sources). ' + DOCUMENT_DOC,
    inputSchema: {
      type: 'object',
      properties: { document: { type: 'object', description: 'The complete ProfileDocument (version: 1).' } },
      required: ['document'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/profile/document', { document: (args as { document: unknown }).document }),
  },
  {
    name: 'publish_seller_profile',
    operation: 'createProfilePublish',
    description:
      'Publish the profile draft: the public page, its share cards and link previews switch to it, and a version is ' +
      'kept. Confirm with the person first: the page is public. label names the version (optional, ≤80 chars).',
    inputSchema: {
      type: 'object',
      properties: {
        label: { type: 'string', maxLength: 80, description: 'Optional name for the version kept, e.g. "Spring refresh".' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { label } = args as { label?: string };
      return apiPost('/v1/profile/publish', label ? { label } : {}, idem(args));
    },
  },
  {
    name: 'get_profile_sources',
    operation: 'listProfileSources',
    description:
      'Which accounts, stores and marketplace connections the profile may show: the caller\'s own account, plus every ' +
      'team whose owner granted them profile:showcase. Returns [{ ownerUserId, ownerHandle, role: self|team, stores, ' +
      'connections }]. Toggle them in the document\'s sources.toggles.',
    inputSchema: noArgs,
    handler: () => apiGet('/v1/profile/sources'),
  },
  {
    name: 'query_profile_stats',
    operation: 'listProfileStats',
    description:
      'Profile stats in the OWNER view (exact values, coverage, verified flag, as-of time), e.g. "how much have I sold ' +
      'in the last 12 months" or "my sell-through this year". Returns { data: StatValue[] } with display.text as the ' +
      'public page would print it. verified is true only for marketplace-reported or Crossly-checkout sales. ' +
      STAT_KEYS_DOC + ' ' + TIMEFRAME_DOC + ' ' + DISPLAY_DOC,
    inputSchema: {
      type: 'object',
      properties: {
        keys: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 30,
          description: 'Stat keys to read, e.g. ["gmv", "items_sold"] (money comes back in USD cents).',
        },
        timeframe: { type: 'string', default: 'all', description: 'One timeframe token for every key: 12mo, ytd, c20260101-20261031…' },
        display: {
          type: 'string',
          enum: ['exact', 'rounded', 'tier'],
          description: "How display.text reads; omitted = each key’s default. value is always exact here.",
        },
        basis: { type: 'string', enum: ['verified', 'all'], description: 'verified (default) counts only verified sales.' },
      },
      required: ['keys'],
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as { keys: string[]; timeframe?: string; display?: string; basis?: string };
      return apiGet('/v1/profile/stats', {
        keys: a.keys.join(','),
        timeframe: a.timeframe,
        display: a.display,
        basis: a.basis,
      });
    },
  },
  {
    name: 'list_profile_milestones',
    operation: 'listProfileMilestones',
    description:
      'Milestones the seller earned (first sale, $10k…$5M verified sales, 100…100k items, 1-year sales streak, 10 ' +
      'countries…) with when, and progress to the next ones. Each earned milestone can become a share card ' +
      '(create_profile_share_card kind milestone).',
    inputSchema: noArgs,
    handler: () => apiGet('/v1/profile/milestones'),
  },
  {
    name: 'create_profile_share_card',
    operation: 'createProfileShareCard',
    description:
      'Make a share card for the profile, one stat or one earned milestone. Returns { pageUrl, imageUrl, discordText }: ' +
      'post pageUrl (Discord, X and iMessage unfurl it with the 1200x630 card) or paste discordText. kind stat needs ' +
      'ref { key, timeframe }; kind milestone needs ref { key }. A stat the profile does not show, or a milestone not ' +
      'earned, is a 404. settings draws this one card with a COMPLETE design (the saved profile is unchanged): ' +
      'template spotlight|grid|minimal|leaderboard, stats (≤4 ' +
      'StatRef), background { kind: theme } | { kind: preset, preset: aurora|midnight|sunset|mono|holo|gold|neon|paper } ' +
      '| { kind: gradient, from, to, angle }, accent, showVerified, showPlatforms, showTimeframe, headline (≤60).',
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: ['profile', 'stat', 'milestone'], description: 'What the card shows.' },
        ref: {
          type: 'object',
          description: 'What the card is of: required for kind stat and milestone.',
          properties: {
            key: { type: 'string', description: 'A stat key (kind stat) or a milestone key such as gmv_100k (kind milestone).' },
            timeframe: { type: 'string', description: 'Stat cards only: the timeframe token, e.g. 12mo.' },
          },
          required: ['key'],
          additionalProperties: false,
        },
        settings: { type: 'object', description: "A complete card design (see above); omitted = the profile’s saved card design." },
        ...IDEMPOTENCY_PROP,
      },
      required: ['kind'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey: _k, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/profile/share-cards', body, idem(args));
    },
  },
  {
    name: 'celebrate_profile_milestone',
    operation: 'createProfileMilestoneCelebrate',
    description:
      'Celebrate an earned milestone with a storefront code: a percent-off discount code (default 10%) that ends hours ' +
      '(default 48) from now and shows a storefront banner (default like "We just hit 1,000 sales"). One code per ' +
      'milestone: calling again returns the same code with existing: true. Get the keys from list_profile_milestones; ' +
      'a milestone not earned is a 404.',
    inputSchema: {
      type: 'object',
      properties: {
        key: { type: 'string', description: 'The earned milestone key, e.g. items_1k or gmv_100k.' },
        percentOff: { type: 'integer', minimum: 1, maximum: 90, description: 'Percent off (default 10).' },
        hours: { type: 'integer', minimum: 1, maximum: 336, description: 'How long the code runs, in hours (default 48).' },
        bannerText: { type: 'string', maxLength: 140, description: 'The storefront banner (default: a line naming the milestone).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['key'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey: _k, key, ...body } = args as Record<string, unknown> & { idempotencyKey?: string; key: string };
      return apiPost(`/v1/profile/milestones/${encodeURIComponent(String(key))}/celebrate`, body, idem(args));
    },
  },
  {
    name: 'get_public_seller_profile',
    operation: 'getSellerProfile',
    description:
      "Any seller's public profile by @handle, exactly as crossly.net/seller/<handle> draws it: the person, published " +
      'document, resolved stats (rounded or tier stats carry no exact value), shown marketplaces, stores, milestones ' +
      'and share card URLs. Not found when the handle does not exist or the profile is private.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: { type: 'string', minLength: 1, maxLength: 40, description: 'The seller handle, with or without the @.' },
      },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) => {
      const handle = encodeURIComponent(String((args as { handle: string }).handle).replace(/^@/, ''));
      return apiGet(`/v1/sellers/${handle}/profile`);
    },
  },
];
