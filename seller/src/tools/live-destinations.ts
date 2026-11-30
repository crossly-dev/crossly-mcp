import { apiDelete, apiGet, apiPatch, apiPost, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Simulcast: re-broadcast a live show to the seller's own YouTube, Facebook, TikTok, Instagram or any RTMP server
 * (/api/v1/live/destinations + /api/v1/live-streams/:id/destinations; SDK liveStudio.destinations). Dispatches
 * through a function declared above the array, so the v1-parity scanner sees each method + path.
 */

const enc = encodeURIComponent;
const need = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required for this action`);
  return enc(v);
};

export function liveDestinations(args: Record<string, unknown>): Promise<unknown> {
  const a = args as {
    action: string; storefrontId?: string; destinationId?: string; streamId?: string; platform?: string;
    label?: string; rtmpUrl?: string; streamKey?: string; enabled?: boolean; destinationIds?: string[];
  };
  const fields = () => ({
    ...(a.label !== undefined ? { label: a.label } : {}), ...(a.rtmpUrl !== undefined ? { rtmpUrl: a.rtmpUrl } : {}),
    ...(a.streamKey !== undefined ? { streamKey: a.streamKey } : {}), ...(a.enabled !== undefined ? { enabled: a.enabled } : {}),
  });
  switch (a.action) {
    case 'list': return storeGet('/v1/live/destinations', { storefrontId: a.storefrontId });
    case 'create': return storeSend('POST', '/v1/live/destinations', { storefrontId: a.storefrontId, platform: a.platform, ...fields() });
    case 'update': return apiPatch(`/v1/live/destinations/${need(a.destinationId, 'destinationId')}`, fields());
    case 'delete': return apiDelete(`/v1/live/destinations/${need(a.destinationId, 'destinationId')}`);
    case 'test': return apiPost(`/v1/live/destinations/${need(a.destinationId, 'destinationId')}/test`, {});
    case 'show': return apiGet(`/v1/live-streams/${need(a.streamId, 'streamId')}/destinations`);
    case 'set_show': return apiPut(`/v1/live-streams/${need(a.streamId, 'streamId')}/destinations`, { destinationIds: a.destinationIds ?? [] });
    default: throw new Error(`Unknown action ${a.action}`);
  }
}

export const liveDestinationsTools: ToolDef[] = [
  {
    name: 'live_destinations',
    description: "Simulcast a live show to your own YouTube, Facebook, TikTok, Instagram or any RTMP server (chat and checkout stay on Crossly). list: the store's destinations (server URL, last four of the key, enabled = on for new shows, last test; supported=false when the deployment cannot re-broadcast). create: platform youtube|facebook|tiktok|instagram|custom + streamKey, optional label, rtmpUrl (rtmp:// or rtmps://; YouTube, Facebook and Instagram default to their standard server) and enabled. update: label / rtmpUrl / streamKey / enabled. delete (refused while a live show uses it). test: connect to the server (no key or video sent). show: where a show (streamId) is re-broadcast, each destination's on + status (off|pending|live|waiting|error|ended|unsupported), the show page URL and the overlay line. set_show: destinationIds = the full set for that show (a live show starts/stops each at once). Needs listings:read / listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['list', 'create', 'update', 'delete', 'test', 'show', 'set_show'], description: 'What to do; see the tool description.' },
        destinationId: { type: 'string', description: 'update / delete / test: the destination id.' },
        streamId: { type: 'string', description: 'show / set_show: the show id.' },
        platform: { type: 'string', enum: ['youtube', 'facebook', 'tiktok', 'instagram', 'custom'], description: 'create: the channel.' },
        label: { type: 'string', description: 'create / update: a name you recognise (default: the platform).' },
        rtmpUrl: { type: 'string', description: 'create / update: the server URL, rtmp:// or rtmps://.' },
        streamKey: { type: 'string', description: 'create (required) / update: the stream key from the platform. Stored encrypted, never returned.' },
        enabled: { type: 'boolean', description: 'create / update: on for every new show (each show can still turn it off).' },
        destinationIds: { type: 'array', items: { type: 'string' }, description: 'set_show: every destination the show goes to.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => liveDestinations(args),
  },
];
