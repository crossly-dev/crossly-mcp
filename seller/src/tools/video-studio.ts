/**
 * Listing-video upload by URL — the path Crossly's Video Studio saves a rendered edit through.
 * Backed by POST /v1/video-studio/upload-url and POST /v1/video-studio/finalize.
 */
import { apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const videoStudioTools: ToolDef[] = [
  {
    name: 'create_video_upload_url',
    operation: 'createVideoStudioUploadUrl',
    description:
      'Presign an upload URL for ONE listing video. Returns `{ uploadUrl, objectKey, publicUrl, contentType, ' +
      'expiresAt, maxBytes }`. PUT the MP4 to `uploadUrl` with the header `Content-Type: video/mp4` within 15 ' +
      'minutes (any size up to `maxBytes`), then call finalize_video_upload with `objectKey`. Only MP4 is accepted.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: async () => apiPost('/v1/video-studio/upload-url', {}),
  },
  {
    name: 'finalize_video_upload',
    operation: 'createVideoStudioFinalize',
    description:
      'After the PUT to a create_video_upload_url URL: check the uploaded video (it must exist, be video/mp4 and ' +
      "fit the listing-video size limit) and, with `listingId`, set it as that listing's video. Returns " +
      '`{ videoUrl, objectKey, bytes, contentType, width, height, listingId }`. Without `listingId`, pass ' +
      '`videoUrl` as the listing\'s videoUrl when creating/updating it. Safe to retry: the same objectKey answers ' +
      'the same. 404 if the upload has not arrived yet; 400 (and the object is deleted) if it is not an MP4 or too big.',
    inputSchema: {
      type: 'object',
      properties: {
        objectKey: { type: 'string', description: 'The objectKey create_video_upload_url returned.' },
        listingId: { type: 'string', format: 'uuid', description: 'A listing the seller owns, to set its video.' },
        width: { type: 'integer', minimum: 1, description: 'The video width in pixels, if known (recorded).' },
        height: { type: 'integer', minimum: 1, description: 'The video height in pixels, if known (recorded).' },
        jobId: { type: 'string', description: "A renderer's job id, if any (recorded with the upload)." },
        credits: { type: 'number', minimum: 0, description: 'Render credits the job used, if any (recorded).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['objectKey'],
      additionalProperties: false,
    },
    handler: async (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/video-studio/finalize', body, idempotencyKey);
    },
  },
];
