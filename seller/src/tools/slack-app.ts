import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * The Crossly Slack app (Settings › Integrations › Slack): the store's linked Slack workspaces, the channel each posts
 * store events to, and which events. Backed by /v1/integrations/slack. Adding Crossly to a workspace needs a person
 * on Slack's consent screen (the status's settingsUrl). Every tool takes an optional storefrontId.
 */
const ID = { type: 'string', description: 'Slack installation id (uuid) from get_slack_status.' };
const NOTIFY = {
  type: 'object',
  description:
    'Event toggles to change (others stay): sale, order_shipped, offer (with Accept/Counter/Decline buttons), message, listing_published, publish_failed (with Retry), stock (low stock and sold out), disconnected (a marketplace connection lost). Each true or false.',
  additionalProperties: { type: 'boolean' },
};
const enc = (v: unknown) => encodeURIComponent(String(v));
const split = (args: unknown) => {
  const { id, ...rest } = (args ?? {}) as Record<string, unknown>;
  return { id, rest };
};

export const slackAppTools: ToolDef[] = [
  {
    name: 'get_slack_status',
    description:
      "The store's Slack workspaces: workspace name, the channel Crossly posts to, which events it posts and whether it is active. configured=false means this Crossly deployment has no Slack app. Never returns a token.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/integrations/slack', args as Record<string, unknown>),
  },
  {
    name: 'list_slack_channels',
    description:
      'Channels the Crossly bot can see in a linked workspace (id, name, private, whether the bot is in it). The bot must be in a channel to post: invite @Crossly there.',
    inputSchema: {
      type: 'object',
      properties: { id: ID, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeGet(`/v1/integrations/slack/${enc(id)}/channels`, rest);
    },
  },
  {
    name: 'update_slack_settings',
    description:
      'Set the channel Crossly posts store events to (channelId from list_slack_channels; null stops posting) and which events it posts (notify).',
    inputSchema: {
      type: 'object',
      properties: {
        id: ID,
        channelId: { type: ['string', 'null'], description: 'Slack channel id (C… or G…), or null.' },
        notify: NOTIFY,
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('PATCH', `/v1/integrations/slack/${enc(id)}`, rest);
    },
  },
  {
    name: 'send_slack_test',
    description: "Post a test message to the workspace's chosen channel.",
    inputSchema: {
      type: 'object',
      properties: { id: ID, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('POST', `/v1/integrations/slack/${enc(id)}/test`, rest);
    },
  },
  {
    name: 'disconnect_slack',
    description:
      'Disconnect a Slack workspace from the store: Slack revokes the bot token, Crossly deletes it and stops posting. Re-adding needs a person in the dashboard.',
    inputSchema: {
      type: 'object',
      properties: { id: ID, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('DELETE', `/v1/integrations/slack/${enc(id)}`, rest);
    },
  },
];
