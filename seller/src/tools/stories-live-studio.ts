import { apiDelete, apiGet, apiPatch, apiPost, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Seller stories (slides with text, listing stickers, @mentions, links, emoji
 * and drawing) and the live studio (schedule a show, its video connection,
 * start/end, recap). Dispatches through functions declared above the array,
 * so the v1-parity scanner sees each method + path.
 */

const enc = encodeURIComponent;
const need = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required for this action`);
  return enc(v);
};

function stories(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; storyId?: string; slides?: unknown[]; audience?: string; expiresInHours?: number; publishAt?: string; kind?: string; enabled?: boolean };
  switch (a.action) {
    case 'list': return apiGet('/v1/stories');
    case 'create': return apiPost('/v1/stories', { slides: a.slides ?? [], ...(a.audience ? { audience: a.audience } : {}), ...(a.expiresInHours ? { expiresInHours: a.expiresInHours } : {}), ...(a.publishAt ? { publishAt: a.publishAt } : {}) });
    case 'delete': return apiDelete(`/v1/stories/${need(a.storyId, "storyId")}`);
    case 'analytics': return apiGet(`/v1/stories/${need(a.storyId, "storyId")}/analytics`);
    case 'auto_list': return apiGet('/v1/stories/auto');
    case 'auto_set': {
      if (typeof a.enabled !== 'boolean') throw new Error('enabled is required for this action');
      return apiPut(`/v1/stories/auto/${need(a.kind, "kind")}`, { enabled: a.enabled });
    }
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

function liveStudio(args: Record<string, unknown>): Promise<unknown> {
  const a = args as {
    action: string; streamId?: string; title?: string; scheduledAt?: string; description?: string; coverImageUrl?: string;
    category?: string; platformListingIds?: string[]; fromVault?: Array<{ platformListingId: string; vaultItemId?: string }>; connectionMethod?: string; storefrontId?: string;
    auctionSeconds?: number; chatBannedKeywords?: string[];
    clipId?: string; startSec?: number; endSec?: number; clipTitle?: string; listingIds?: string[];
    giveaway?: { entryMethod?: string; entryKeyword?: string | null; winnersCount?: number };
    promote?: Record<string, boolean | null>; settings?: Record<string, unknown>;
  };
  const show = () => ({
    ...(a.title ? { title: a.title } : {}), ...(a.scheduledAt ? { scheduledAt: a.scheduledAt } : {}),
    ...(a.description ? { description: a.description } : {}), ...(a.coverImageUrl ? { coverImageUrl: a.coverImageUrl } : {}),
    ...(a.category ? { category: a.category } : {}),
  });
  switch (a.action) {
    case 'list': return apiGet('/v1/live-streams');
    case 'schedule': return apiPost('/v1/live-streams', { ...show(), ...(a.platformListingIds ? { platformListingIds: a.platformListingIds } : {}), ...(a.fromVault ? { fromVault: a.fromVault } : {}), ...(a.promote ? { promote: a.promote } : {}) });
    case 'update': return apiPatch(`/v1/live-streams/${need(a.streamId, "streamId")}`, { ...show(), ...(a.connectionMethod ? { connectionMethod: a.connectionMethod } : {}) });
    case 'connection': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/connection`, {});
    case 'rotate_key': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/connection/rotate`, {});
    case 'start': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/start`, {});
    case 'end': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/end`, {});
    case 'recap': return apiGet(`/v1/live-streams/${need(a.streamId, "streamId")}/recap`);
    case 'analytics': return apiGet(`/v1/live-streams/${need(a.streamId, "streamId")}/analytics`);
    case 'clips': return apiGet(`/v1/live-streams/${need(a.streamId, "streamId")}/clips`);
    case 'create_clip': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/clips`, {
      startSec: a.startSec, endSec: a.endSec,
      ...(a.clipTitle ? { title: a.clipTitle } : {}), ...(a.listingIds ? { listingIds: a.listingIds } : {}),
    });
    case 'delete_clip': return apiDelete(`/v1/live-clips/${need(a.clipId, "clipId")}`);
    // The store's live-show defaults (store-scoped: storefrontId → X-Storefront-Id).
    case 'settings': return storeGet('/v1/live-settings', { storefrontId: a.storefrontId });
    case 'save_settings': return storeSend('PUT', '/v1/live-settings', {
      storefrontId: a.storefrontId,
      ...(a.auctionSeconds !== undefined ? { auctionSeconds: a.auctionSeconds } : {}),
      ...(a.chatBannedKeywords ? { chatBannedKeywords: a.chatBannedKeywords } : {}),
      ...(a.giveaway ? { giveaway: a.giveaway } : {}),
    });
    case 'promote_settings': return apiGet('/v1/live-streams/promote-settings');
    case 'set_promote_settings': return apiPut('/v1/live-streams/promote-settings', a.settings ?? {});
    case 'promote': return apiGet(`/v1/live-streams/${need(a.streamId, "streamId")}/promote`);
    case 'set_promote': return apiPut(`/v1/live-streams/${need(a.streamId, "streamId")}/promote`, a.promote ?? {});
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

/** Story highlights: store-scoped (storefrontId → X-Storefront-Id via storeGet / storeSend). */
function storyHighlights(args: Record<string, unknown>): Promise<unknown> {
  const a = args as {
    action: string; storefrontId?: string; highlightId?: string; itemId?: string; title?: string;
    coverUrl?: string | null; storyIds?: string[]; ids?: string[]; before?: string; limit?: number;
  };
  const store = { storefrontId: a.storefrontId };
  switch (a.action) {
    case 'list': return storeGet('/v1/storefront/highlights', store);
    case 'create': return storeSend('POST', '/v1/storefront/highlights', {
      ...store, title: a.title ?? '', ...(a.coverUrl !== undefined ? { coverUrl: a.coverUrl } : {}), ...(a.storyIds ? { storyIds: a.storyIds } : {}),
    });
    case 'update': return storeSend('PATCH', `/v1/storefront/highlights/${need(a.highlightId, "highlightId")}`, {
      ...store, ...(a.title !== undefined ? { title: a.title } : {}), ...(a.coverUrl !== undefined ? { coverUrl: a.coverUrl } : {}),
    });
    case 'delete': return storeSend('DELETE', `/v1/storefront/highlights/${need(a.highlightId, "highlightId")}`, store);
    case 'reorder': return storeSend('PUT', '/v1/storefront/highlights/order', { ...store, ids: a.ids ?? [] });
    case 'add_stories': return storeSend('POST', `/v1/storefront/highlights/${need(a.highlightId, "highlightId")}/items`, { ...store, storyIds: a.storyIds ?? [] });
    case 'remove_item': return storeSend('DELETE', `/v1/storefront/highlights/${need(a.highlightId, "highlightId")}/items/${need(a.itemId, "itemId")}`, store);
    case 'reorder_items': return storeSend('PUT', `/v1/storefront/highlights/${need(a.highlightId, "highlightId")}/items/order`, { ...store, ids: a.ids ?? [] });
    case 'archive': return storeGet('/v1/storefront/stories/archive', { ...store, ...(a.before ? { before: a.before } : {}), ...(a.limit ? { limit: a.limit } : {}) });
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

export const storiesLiveStudioTools: ToolDef[] = [
  {
    name: 'story_highlights',
    description: "Story highlights: your stories saved to the store's profile and website under titled tabs (like Instagram highlights). Each saved story is a copy, so it stays after the story expires. list: the store's highlights with their saved stories. create: title (up to 24 characters) + optional coverUrl and storyIds. update: rename / change cover (coverUrl null = first story). delete. reorder: every highlight id in order. add_stories: save storyIds (live or archived; see archive) into a highlight. remove_item. reorder_items: every item id in order. archive: your stories, live and expired, newest first (before = meta.nextCursor for the next page). Needs storefronts:read / storefronts:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'update', 'delete', 'reorder', 'add_stories', 'remove_item', 'reorder_items', 'archive'], description: 'What to do; see the tool description.' },
        highlightId: { type: 'string', description: 'update / delete / add_stories / remove_item / reorder_items: the highlight id.' },
        itemId: { type: 'string', description: 'remove_item: the saved story (item) id.' },
        title: { type: 'string', description: 'create (required) / update: the tab title, up to 24 characters.' },
        coverUrl: { type: ['string', 'null'], description: 'create / update: an http(s) image URL for the bubble; null = use the first story.' },
        storyIds: { type: 'array', items: { type: 'string' }, description: 'create / add_stories: story ids to save, in order (up to 30).' },
        ids: { type: 'array', items: { type: 'string' }, description: 'reorder: every highlight id; reorder_items: every item id of the highlight, first to last.' },
        before: { type: 'string', description: 'archive: the previous page’s meta.nextCursor.' },
        limit: { type: 'number', description: 'archive: page size, 1–60 (default 30).' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => storyHighlights(args),
  },
  {
    name: 'stories',
    description: "Your Crossly stories. list: active slides with their overlays. create: share 1–10 slides played in order — each { mediaUrl, mediaKind?, caption?, fit?: cover|contain, overlays? }, where overlays are text / listing (your own Crossly platform listing id — also tags the slide as shoppable) / mention (@shop username) / link (http(s) url + label) / emoji / drawing, positioned with x/y as fractions of the 9:16 frame (0..1), scale and rotation (degrees). audience: everyone | followers; expiresInHours: 6, 12, 24 or 48 (default 24); publishAt (ISO, up to 30 days ahead) schedules it. delete: take one slide down. analytics: one run's numbers by any of its slide ids (views, completionPct, sticker clicks, add-to-carts, sales within 24 h of a sticker tap, per-slide drop-off; live or expired). auto_list: the auto-story kinds (new_listings, drop_starting, price_drops, going_live) and whether each is on. auto_set: kind + enabled turns one on or off (it is a workflow you can edit). Needs listings:read / listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'delete', 'analytics', 'auto_list', 'auto_set'], description: 'list: your active and scheduled slides with their overlays. create: share new slides (slides required). delete: take one slide down (storyId required). analytics: storyId required. auto_list. auto_set: kind + enabled.' },
        slides: { type: 'array', items: { type: 'object' }, description: 'create: the slides, in play order.' },
        audience: { type: 'string', enum: ['everyone', 'followers'], description: 'create: who sees it.' },
        expiresInHours: { type: 'number', enum: [6, 12, 24, 48], description: 'create: how long it stays up.' },
        publishAt: { type: 'string', description: 'create: schedule it (ISO date-time, up to 30 days ahead); omit to post now.' },
        storyId: { type: 'string', description: 'delete / analytics: the slide id.' },
        kind: { type: 'string', enum: ['new_listings', 'drop_starting', 'price_drops', 'going_live'], description: 'auto_set: the auto-story kind.' },
        enabled: { type: 'boolean', description: 'auto_set: on or off.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => stories(args),
  },
  {
    name: 'live_studio',
    description: "Run a live show. list: your shows. schedule: title + scheduledAt (ISO) with optional description, coverImageUrl, category and platformListingIds (the lineup, in order; fromVault marks those that ship from your Crossly vault). update: edit a show that has not ended, incl. connectionMethod browser|phone|encoder. connection: the video connection — RTMP(S) server + stream key, SRT, WHIP (browser publishing; null when the ingest has none) and HLS playback; configured=false with a reason when the deployment has no streaming provider. rotate_key: a new stream key (not while live). start / end: go live (followers notified once) / end it. recap: duration, peak viewers, items sold, gross, tips, chat, auctions. analytics: viewers and sales per minute, gross and net (cents), average viewers, watch minutes, new followers, giveaway entries, a row per pinned / auctioned / sold item with its conversion (0-1), and a pin/auction/sale timeline. clips: the show's shoppable clips. create_clip: cut startSec..endSec (at most 180 s) from an ended show's replay (Cloudflare Stream), optional clipTitle and listingIds (up to 12 of yours) it sells; it shows in the store profile's Clips block. delete_clip: take one down (clipId). settings: the store's live-show defaults (auction length, blocked chat words new shows start with, giveaway entry rule + winners). save_settings: change any of them (auctionSeconds, chatBannedKeywords, giveaway). Promo autopilot (stories, follower pushes, subscriber email, share card, run by the 'Promote my live show' workflow): promote_settings / set_promote_settings read or change the store defaults (settings: story, push, email, shareCard booleans, emailLookbookId, emailFooterAddress); promote / set_promote read or set one show's own toggles (promote: { story, push, email, shareCard }, null = back to the default). Needs listings:read / listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'schedule', 'update', 'connection', 'rotate_key', 'start', 'end', 'recap', 'analytics', 'clips', 'create_clip', 'delete_clip', 'settings', 'save_settings', 'promote_settings', 'set_promote_settings', 'promote', 'set_promote'], description: 'list: your shows. schedule: create a show (title + scheduledAt). update: edit a show that has not ended. connection: its RTMP(S)/SRT/WHIP ingest + HLS playback. rotate_key: issue a new stream key (not while live). start: go live, followers notified once. end: end the show. recap: its numbers after it ends. analytics: per-minute viewers + sales, per-item conversion, timeline. clips / create_clip / delete_clip: shoppable clips of the replay. settings / save_settings: the store’s live-show defaults. promote_settings / set_promote_settings: the store promo defaults. promote / set_promote: one show promo toggles and sends. Every action but list, schedule, settings, save_settings, promote_settings, set_promote_settings and delete_clip needs streamId.' },
        streamId: { type: 'string', description: 'Every action but list/schedule: the show id.' },
        title: { type: 'string', description: 'schedule (required) / update: the show title buyers see.' },
        scheduledAt: { type: 'string', description: 'ISO date-time.' },
        description: { type: 'string', description: 'schedule / update: what the show is about, shown on its page.' },
        coverImageUrl: { type: 'string', description: 'schedule / update: an http(s) URL of the cover image shown before and during the show.' },
        category: { type: 'string', description: 'schedule / update: the show category, free text up to 60 characters (e.g. sneakers, cards).' },
        platformListingIds: { type: 'array', items: { type: 'string' }, description: 'schedule: listings to feature, in order.' },
        fromVault: { type: 'array', items: { type: 'object', properties: { platformListingId: { type: 'string' }, vaultItemId: { type: 'string' } }, required: ['platformListingId'], additionalProperties: false }, description: 'schedule: which of those listings ship from your vault (see list_vault_sell_sources).' },
        connectionMethod: { type: 'string', enum: ['browser', 'phone', 'encoder'], description: 'update: how you will send video.' },
        clipId: { type: 'string', description: 'delete_clip: the clip id.' },
        startSec: { type: 'number', description: 'create_clip: where the clip starts, whole seconds into the replay.' },
        endSec: { type: 'number', description: 'create_clip: where it ends (at most 180 s after startSec).' },
        clipTitle: { type: 'string', description: 'create_clip: the clip title (default: the show title).' },
        listingIds: { type: 'array', items: { type: 'string' }, description: 'create_clip: up to 12 of your platform listing ids the clip sells.' },
        auctionSeconds: { type: 'number', enum: [15, 30, 60, 120, 300], description: 'save_settings: the auction length the control room preselects.' },
        chatBannedKeywords: { type: 'array', items: { type: 'string' }, description: 'save_settings: blocked chat words (replaces the list; shows scheduled after this start with it).' },
        giveaway: {
          type: 'object',
          properties: {
            entryMethod: { type: 'string', enum: ['follow', 'comment', 'tip'] },
            entryKeyword: { type: ['string', 'null'], description: 'comment only: the word viewers type to enter.' },
            winnersCount: { type: 'number', description: '1–50.' },
          },
          additionalProperties: false,
          description: 'save_settings: the giveaway tool’s starting rule (merged into the saved one).',
        },
        ...STOREFRONT_ID_PROP,
        promote: {
          type: 'object',
          description: 'schedule / set_promote: the show promo toggles; a null key goes back to the store default.',
          properties: { story: { type: ['boolean', 'null'] }, push: { type: ['boolean', 'null'] }, email: { type: ['boolean', 'null'] }, shareCard: { type: ['boolean', 'null'] } },
          additionalProperties: false,
        },
        settings: {
          type: 'object',
          description: 'set_promote_settings: the store defaults to change (keys left out keep their value).',
          properties: {
            story: { type: 'boolean' }, push: { type: 'boolean' }, email: { type: 'boolean' }, shareCard: { type: 'boolean' },
            emailLookbookId: { type: ['string', 'null'], description: 'One of your lookbooks: the subscriber email features it.' },
            emailFooterAddress: { type: ['string', 'null'], description: 'Your postal address for the email footer (CAN-SPAM).' },
          },
          additionalProperties: false,
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => liveStudio(args),
  },
];
