import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * A Crossly Carnival game's gallery (screenshots + videos on its /games page,
 * shown once a person approved them; migration 0923) and reward-pool top-up by
 * card (0925). Upload a file with get_worlds_gallery_upload_url (PUT the bytes
 * to uploadUrl), then add its publicUrl. A top-up opens a Crossly checkout the
 * OWNER pays at (checkoutUrl) — confirm the amount with the user first; nothing
 * here charges a card.
 */
const EXP = { type: 'string', format: 'uuid', description: 'The experience (game) id.' } as const;
const MEDIA = { type: 'string', format: 'uuid', description: 'A gallery item id (from get_worlds_gallery).' } as const;
const TOPUP = { type: 'string', format: 'uuid', description: 'A top-up id (from open_worlds_reward_topup).' } as const;
const CAPTION = { type: 'string', maxLength: 200, description: 'Shown under the item (filtered).' } as const;
const ROLE = {
  type: 'string',
  enum: ['gallery', 'icon', 'thumbnail', 'trailer'],
  description: 'Where it shows: gallery (default), icon (one square image), thumbnail (one wide image on the storefront card) or trailer (one video, plays first). Setting a single role moves the current holder back to the gallery.',
} as const;

export const worldsGalleryTools: ToolDef[] = [
  {
    name: 'get_worlds_gallery_upload_url',
    operation: 'createWorldExperienceGalleryUploadUrl',
    description: 'A presigned upload for a game gallery file: a screenshot (image/jpeg|png|webp|gif, at most 10 MB) or a video (video/mp4|quicktime|webm|x-m4v). PUT the bytes to uploadUrl with the same Content-Type and exact Content-Length, then call add_worlds_gallery_item with publicUrl.',
    inputSchema: {
      type: 'object',
      properties: {
        experienceId: EXP,
        kind: { type: 'string', enum: ['image', 'video'], description: 'image (a screenshot) or video (a short clip that plays in place).' },
        fileName: { type: 'string', maxLength: 200, description: 'The file name being uploaded (its extension picks the content type).' },
        contentType: { type: 'string', description: 'image/jpeg, image/png, image/webp, image/gif, video/mp4, video/quicktime, video/webm or video/x-m4v.' },
        contentLength: { type: 'integer', minimum: 1, description: 'The exact file size in bytes.' },
      },
      required: ['experienceId', 'kind', 'fileName', 'contentType', 'contentLength'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; kind: string; fileName: string; contentType: string; contentLength: number };
      return apiPost(`/v1/worlds/experiences/${experienceId}/gallery/upload-url`, body);
    },
  },
  {
    name: 'get_worlds_gallery',
    operation: 'getWorldExperienceGallery',
    description: 'A game\'s gallery: every screenshot and video with its review state (pending, approved = on the page, rejected with the reviewer\'s note), its position and caption, plus the limits (10 screenshots, 3 videos).',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/gallery`, {});
    },
  },
  {
    name: 'add_worlds_gallery_item',
    operation: 'createWorldExperienceGallery',
    description: 'Add an uploaded screenshot or video to a game\'s gallery (url = the publicUrl of YOUR upload; a video may carry posterUrl, another uploaded image). Images are scanned at once; every item waits for a person and shows on the game\'s page once approved. Needs a paid seller plan.',
    inputSchema: {
      type: 'object',
      properties: { experienceId: EXP, kind: { type: 'string', enum: ['image', 'video'], description: 'image (a screenshot) or video (a short clip that plays in place).' }, url: { type: 'string', maxLength: 1000, description: 'Where the uploaded file now lives (from the upload URL step).' }, posterUrl: { type: 'string', maxLength: 1000, description: 'A still image shown before a video plays (videos only).' }, caption: CAPTION, role: ROLE },
      required: ['experienceId', 'kind', 'url'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; kind: string; url: string; posterUrl?: string; caption?: string; role?: string };
      return apiPost(`/v1/worlds/experiences/${experienceId}/gallery`, body);
    },
  },
  {
    name: 'update_worlds_gallery_item',
    operation: 'updateWorldExperienceGallery',
    description: 'Change a gallery item\'s caption. An approved item with new words goes back to review before they show.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, mediaId: MEDIA, caption: CAPTION }, required: ['experienceId', 'mediaId', 'caption'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, mediaId, ...body } = args as { experienceId: string; mediaId: string; caption: string };
      return apiPatch(`/v1/worlds/experiences/${experienceId}/gallery/${mediaId}`, body);
    },
  },
  {
    name: 'order_worlds_gallery',
    operation: 'updateWorldExperienceGalleryOrder',
    description: 'Set the order of a game\'s gallery: the item ids you list come first, the rest after in their current order.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, ids: { type: 'array', items: MEDIA, maxItems: 50, description: 'Every gallery item id, in the order to show them.' } }, required: ['experienceId', 'ids'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; ids: string[] };
      return apiPut(`/v1/worlds/experiences/${experienceId}/gallery/order`, body);
    },
  },
  {
    name: 'set_worlds_gallery_item_role',
    operation: 'updateWorldExperienceGalleryRole',
    description: "Make a gallery item the game's icon or thumbnail (an image) or its trailer (a video), or put it back in the gallery. The item's review state does not change; the previous holder of that role goes back to the gallery.",
    inputSchema: { type: 'object', properties: { experienceId: EXP, mediaId: MEDIA, role: ROLE }, required: ['experienceId', 'mediaId', 'role'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, mediaId, role } = args as { experienceId: string; mediaId: string; role: string };
      return apiPut(`/v1/worlds/experiences/${experienceId}/gallery/${mediaId}/role`, { role });
    },
  },
  {
    name: 'set_worlds_gallery_trailer_url',
    operation: 'updateWorldExperienceGalleryTrailerUrl',
    description: "Set a game's trailer to a YouTube or Vimeo video link (https; youtube.com, youtu.be, vimeo.com, player.vimeo.com only — any other host is refused with trailer_host_not_allowed). It waits for review like any gallery item and plays on the game page in the provider's privacy-enhanced player.",
    inputSchema: { type: 'object', properties: { experienceId: EXP, url: { type: 'string', maxLength: 500, description: 'The YouTube or Vimeo video address.' } }, required: ['experienceId', 'url'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, url } = args as { experienceId: string; url: string };
      return apiPut(`/v1/worlds/experiences/${experienceId}/gallery/trailer-url`, { url });
    },
  },
  {
    name: 'remove_worlds_gallery_item',
    operation: 'deleteWorldExperienceGallery',
    description: 'Take an item off a game\'s gallery now.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, mediaId: MEDIA }, required: ['experienceId', 'mediaId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, mediaId } = args as { experienceId: string; mediaId: string };
      return apiDelete(`/v1/worlds/experiences/${experienceId}/gallery/${mediaId}`);
    },
  },
  {
    name: 'list_worlds_reward_topups',
    operation: 'listWorldExperienceRewardTopups',
    description: 'Card top-ups of a game\'s reward pool, newest first: the amount that went into the pool, the card fee, status, and what went back to the card or was refunded/disputed.',
    inputSchema: { type: 'object', properties: { experienceId: EXP }, required: ['experienceId'], additionalProperties: false },
    handler: (args) => {
      const { experienceId } = args as { experienceId: string };
      return apiGet(`/v1/worlds/experiences/${experienceId}/rewards/topups`, {});
    },
  },
  {
    name: 'open_worlds_reward_topup',
    operation: 'createWorldExperienceRewardTopup',
    description: 'Open a card top-up of a game\'s reward pool ($5-$10,000 into the pool, in cents; the 2.9% + 30c card fee is added on top). Returns checkoutUrl, where the OWNER pays with Crossly checkout; the pool is credited once when the payment lands. When the pool closes, unspent card money goes back to the card. Confirm the amount with the user first.',
    inputSchema: { type: 'object', properties: { experienceId: EXP, amountCents: { type: 'integer', minimum: 500, maximum: 1000000, description: 'How much to add to the reward pool, in CENTS (500 = $5.00), charged to a card.' } }, required: ['experienceId', 'amountCents'], additionalProperties: false },
    handler: (args) => {
      const { experienceId, ...body } = args as { experienceId: string; amountCents: number };
      return apiPost(`/v1/worlds/experiences/${experienceId}/rewards/topups`, body);
    },
  },
  {
    name: 'get_worlds_reward_topup',
    operation: 'getWorldRewardTopup',
    description: 'One reward-pool top-up: status (open, paying, paid, cancelled, expired, refused), amounts and the pool it funds.',
    inputSchema: { type: 'object', properties: { topupId: TOPUP }, required: ['topupId'], additionalProperties: false },
    handler: (args) => {
      const { topupId } = args as { topupId: string };
      return apiGet(`/v1/worlds/rewards/topups/${topupId}`, {});
    },
  },
  {
    name: 'cancel_worlds_reward_topup',
    operation: 'createWorldRewardTopupCancel',
    description: 'Cancel an unpaid reward-pool top-up sheet.',
    inputSchema: { type: 'object', properties: { topupId: TOPUP }, required: ['topupId'], additionalProperties: false },
    handler: (args) => {
      const { topupId } = args as { topupId: string };
      return apiPost(`/v1/worlds/rewards/topups/${topupId}/cancel`, {});
    },
  },
];
