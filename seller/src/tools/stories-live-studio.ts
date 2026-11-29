import { apiDelete, apiGet, apiPatch, apiPost, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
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
  const a = args as { action: string; storyId?: string; slides?: unknown[]; audience?: string; expiresInHours?: number };
  switch (a.action) {
    case 'list': return apiGet('/v1/stories');
    case 'create': return apiPost('/v1/stories', { slides: a.slides ?? [], ...(a.audience ? { audience: a.audience } : {}), ...(a.expiresInHours ? { expiresInHours: a.expiresInHours } : {}) });
    case 'delete': return apiDelete(`/v1/stories/${need(a.storyId, "storyId")}`);
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

function liveStudio(args: Record<string, unknown>): Promise<unknown> {
  const a = args as {
    action: string; streamId?: string; title?: string; scheduledAt?: string; description?: string; coverImageUrl?: string;
    category?: string; platformListingIds?: string[]; connectionMethod?: string;
  };
  const show = () => ({
    ...(a.title ? { title: a.title } : {}), ...(a.scheduledAt ? { scheduledAt: a.scheduledAt } : {}),
    ...(a.description ? { description: a.description } : {}), ...(a.coverImageUrl ? { coverImageUrl: a.coverImageUrl } : {}),
    ...(a.category ? { category: a.category } : {}),
  });
  switch (a.action) {
    case 'list': return apiGet('/v1/live-streams');
    case 'schedule': return apiPost('/v1/live-streams', { ...show(), ...(a.platformListingIds ? { platformListingIds: a.platformListingIds } : {}) });
    case 'update': return apiPatch(`/v1/live-streams/${need(a.streamId, "streamId")}`, { ...show(), ...(a.connectionMethod ? { connectionMethod: a.connectionMethod } : {}) });
    case 'connection': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/connection`, {});
    case 'rotate_key': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/connection/rotate`, {});
    case 'start': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/start`, {});
    case 'end': return apiPost(`/v1/live-streams/${need(a.streamId, "streamId")}/end`, {});
    case 'recap': return apiGet(`/v1/live-streams/${need(a.streamId, "streamId")}/recap`);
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
    description: "Your Crossly stories. list: active slides with their overlays. create: share 1–10 slides played in order — each { mediaUrl, mediaKind?, caption?, fit?: cover|contain, overlays? }, where overlays are text / listing (your own Crossly platform listing id — also tags the slide as shoppable) / mention (@shop username) / link (http(s) url + label) / emoji / drawing, positioned with x/y as fractions of the 9:16 frame (0..1), scale and rotation (degrees). audience: everyone | followers; expiresInHours: 6, 12, 24 or 48 (default 24). delete: take one slide down. Needs listings:read / listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'delete'], description: 'list: your active slides with their overlays. create: share new slides (slides required). delete: take one slide down (storyId required).' },
        slides: { type: 'array', items: { type: 'object' }, description: 'create: the slides, in play order.' },
        audience: { type: 'string', enum: ['everyone', 'followers'], description: 'create: who sees it.' },
        expiresInHours: { type: 'number', enum: [6, 12, 24, 48], description: 'create: how long it stays up.' },
        storyId: { type: 'string', description: 'delete: the slide id.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => stories(args),
  },
  {
    name: 'live_studio',
    description: "Run a live show. list: your shows. schedule: title + scheduledAt (ISO) with optional description, coverImageUrl, category and platformListingIds (the lineup, in order). update: edit a show that has not ended, incl. connectionMethod browser|phone|encoder. connection: the video connection — RTMP(S) server + stream key, SRT, WHIP (browser publishing; null when the ingest has none) and HLS playback; configured=false with a reason when the deployment has no streaming provider. rotate_key: a new stream key (not while live). start / end: go live (followers notified once) / end it. recap: duration, peak viewers, items sold, gross, tips, chat, auctions. Needs listings:read / listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'schedule', 'update', 'connection', 'rotate_key', 'start', 'end', 'recap'], description: 'list: your shows. schedule: create a show (title + scheduledAt). update: edit a show that has not ended. connection: its RTMP(S)/SRT/WHIP ingest + HLS playback. rotate_key: issue a new stream key (not while live). start: go live, followers notified once. end: end the show. recap: its numbers after it ends. Every action but list/schedule needs streamId.' },
        streamId: { type: 'string', description: 'Every action but list/schedule: the show id.' },
        title: { type: 'string', description: 'schedule (required) / update: the show title buyers see.' },
        scheduledAt: { type: 'string', description: 'ISO date-time.' },
        description: { type: 'string', description: 'schedule / update: what the show is about, shown on its page.' },
        coverImageUrl: { type: 'string', description: 'schedule / update: an http(s) URL of the cover image shown before and during the show.' },
        category: { type: 'string', description: 'schedule / update: the show category, free text up to 60 characters (e.g. sneakers, cards).' },
        platformListingIds: { type: 'array', items: { type: 'string' }, description: 'schedule: listings to feature, in order.' },
        connectionMethod: { type: 'string', enum: ['browser', 'phone', 'encoder'], description: 'update: how you will send video.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => liveStudio(args),
  },
];
