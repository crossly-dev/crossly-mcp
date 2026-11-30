import { storeGet, storeSend } from '../api.js';
import type { ToolDef } from './types.js';

/**
 * Store email campaigns and flows (api routes/v1/write/marketing-campaigns.ts; Hub → Marketing → Campaigns, Flows).
 * Reads, previews and flow settings are direct. Creating and sending a campaign emails real people, so those are the
 * approval-gated staged tools `campaigns_create` and `campaigns_send` (tools/hub-agent.ts): the seller approves in
 * Crossly, then hub_agent_change_apply runs them.
 *
 * No `operation` yet: the routes' OpenAPI operations are emitted by CI (pnpm ci:pull-generated); the tools name
 * their paths here.
 */
const storefrontId = { type: 'string', description: 'Store id; omitted = your default store.' };
const campaignId = { type: 'string', description: 'Campaign id (uuid), from list_campaigns.' };
const FLOW_KINDS = ['abandoned_cart', 'browse_abandon', 'win_back', 'back_in_stock', 'post_purchase'];

const BLOCKS = {
  type: 'array',
  maxItems: 30,
  description:
    'The email, top to bottom. Each block is one of: { type: "hero", heading, body?, imageUrl?, buttonLabel?, buttonUrl? }; ' +
    '{ type: "text", body }; { type: "listings", title?, source: { kind: "picks", ids: [platformListingId…] } | ' +
    '{ kind: "newest", limit? } | { kind: "saved_view", viewId, limit? } }; { type: "discount", code, headline? } ' +
    '(an existing discount code); { type: "live", showId }; { type: "drop", dropId }; { type: "button", label, url }.',
  items: { type: 'object' },
};
const CONTENT = {
  name: { type: 'string', maxLength: 120, description: 'The campaign name, for the seller (buyers never see it).' },
  subject: { type: 'string', maxLength: 200, description: 'The email subject line.' },
  preheader: { type: 'string', maxLength: 200, description: 'The preview text inbox lists show after the subject.' },
  blocks: BLOCKS,
  audience: {
    type: 'object',
    description: '{ kind: "subscribers" } (the whole subscribed list) or { kind: "segment", segmentId } (from list_segments).',
  },
  footerAddress: { type: 'string', maxLength: 300, description: 'The postal address in the footer (required to send).' },
};

const enc = encodeURIComponent;

export const campaignTools: ToolDef[] = [
  {
    name: 'list_campaigns',
    description: "The store's email campaigns, newest first: name, subject, status (draft, scheduled, sending, sent, partial, failed, canceled), schedule and counts (recipients, sent, opened, clicked, unsubscribed).",
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Name contains.' },
        status: {
          type: 'string',
          enum: ['draft', 'scheduled', 'sending', 'sent', 'partial', 'failed', 'canceled'],
          description:
            'Only campaigns in this state: draft (not sent), scheduled (waiting for its time), sending, sent, partial ' +
            '(some addresses failed), failed, canceled.',
        },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Campaigns per page, 1-100.' },
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/marketing/campaigns', args as Record<string, unknown>),
  },
  {
    name: 'get_campaign',
    description: 'One campaign: its blocks, audience, status and counts.',
    inputSchema: { type: 'object', properties: { id: campaignId, storefrontId }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeGet(`/v1/marketing/campaigns/${enc(id)}`, rest);
    },
  },
  {
    name: 'preview_campaign',
    description: 'Before staging campaigns_send: who would get a saved campaign (eligible, skipped) and the email rendered for one sample address, plus any block that no longer resolves. `edits` previews changes on top. Nothing is sent.',
    inputSchema: {
      type: 'object',
      properties: {
        id: campaignId,
        edits: { type: 'object', properties: CONTENT, additionalProperties: false, description: 'Unsaved changes to preview on top of the saved campaign (the campaign fields).' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/marketing/campaigns/${enc(id)}/preview`, rest);
    },
  },
  {
    name: 'preview_campaign_content',
    description: 'Before staging campaigns_create: render unsaved campaign content (the same fields) and count its audience. Nothing is saved or sent.',
    inputSchema: {
      type: 'object',
      properties: {
        edits: { type: 'object', properties: CONTENT, additionalProperties: false, description: 'The unsaved campaign content to render (the campaign fields).' },
        storefrontId,
      },
      required: ['edits'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/marketing/campaigns/preview', args as Record<string, unknown>),
  },
  {
    name: 'cancel_campaign',
    description: 'Unschedule a scheduled campaign (it goes back to draft) or stop one that is sending (what went stays sent). Sends nothing.',
    inputSchema: { type: 'object', properties: { id: campaignId, storefrontId }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('POST', `/v1/marketing/campaigns/${enc(id)}/cancel`, rest);
    },
  },
  {
    name: 'update_campaign',
    description:
      'Change a draft campaign: any of its content fields (name, subject, preheader, blocks, audience, footerAddress). A ' +
      'scheduled campaign must be unscheduled with cancel_campaign first. Sends nothing; check it with preview_campaign.',
    inputSchema: {
      type: 'object',
      properties: { id: campaignId, ...CONTENT, storefrontId },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('PUT', `/v1/marketing/campaigns/${enc(id)}`, rest);
    },
  },
  {
    name: 'delete_campaign',
    description: 'Delete a draft or canceled campaign. A sent campaign keeps its results. Confirm with the seller first.',
    inputSchema: { type: 'object', properties: { id: campaignId, storefrontId }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeSend('DELETE', `/v1/marketing/campaigns/${enc(id)}`, rest);
    },
  },
  {
    name: 'list_campaign_sends',
    description: "A campaign's per-recipient log: each address with its status (queued, sent, skipped and why, failed), and when it was opened and clicked.",
    inputSchema: {
      type: 'object',
      properties: {
        id: campaignId,
        status: {
          type: 'string',
          enum: ['queued', 'sent', 'failed', 'skipped'],
          description: 'Only these recipients: queued (not sent yet), sent, failed (the send errored), skipped (not eligible, with why).',
        },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 200, description: 'Recipients per page, 1-200.' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as { id: string } & Record<string, unknown>;
      return storeGet(`/v1/marketing/campaigns/${enc(id)}/sends`, rest);
    },
  },
  {
    name: 'list_flows',
    description: "The store's five prebuilt email flows (abandoned cart, browse abandonment, win-back, back in stock, post-purchase): on or off, delay, auto-code (single-use % off, 7 days), subject and intro.",
    inputSchema: { type: 'object', properties: { storefrontId }, additionalProperties: false },
    handler: (args) => storeGet('/v1/marketing/flows', args as Record<string, unknown>),
  },
  {
    name: 'update_flow',
    description:
      'Change one flow. `delay` is in the flow’s unit (hours; days for win_back and post_purchase). Switching it on needs `footerAddress` (or one saved) and an email sender for the store; confirm with the person first: a flow emails their customers automatically.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: FLOW_KINDS,
          description:
            'The flow: abandoned_cart (a cart left at checkout), browse_abandon (an item viewed, not bought), win_back ' +
            '(a customer gone quiet), back_in_stock (a waitlisted item restocked), post_purchase (after an order).',
        },
        enabled: { type: 'boolean', description: 'Switch the flow on (it emails customers by itself) or off.' },
        delay: { type: 'integer', minimum: 0, maximum: 365, description: 'Wait before it sends: hours, or days for win_back and post_purchase.' },
        autoCode: {
          type: 'object',
          properties: {
            enabled: { type: 'boolean', description: 'Add a single-use code to the email.' },
            percentOff: { type: 'integer', minimum: 5, maximum: 90, description: 'The code’s percent off, 5-90.' },
          },
          required: ['enabled', 'percentOff'],
          additionalProperties: false,
          description: 'A single-use percent-off code (valid 7 days) the email carries.',
        },
        subject: { type: 'string', maxLength: 200, description: 'The email subject line.' },
        intro: { type: 'string', maxLength: 1000, description: 'The opening paragraph of the email.' },
        footerAddress: { type: 'string', maxLength: 300, description: 'The postal address the footer shows (the law asks for one in marketing email).' },
        storefrontId,
      },
      required: ['kind'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { kind, ...rest } = args as { kind: string } & Record<string, unknown>;
      return storeSend('PUT', `/v1/marketing/flows/${enc(kind)}`, rest);
    },
  },
];
