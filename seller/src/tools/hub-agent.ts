/**
 * Approval-gated Hub tools for agents (api routes/v1/write/hub-agent-changes.ts; Hub › Agent changes). Every WRITE
 * tool here stages a change instead of making it: the seller sees it on their phone and in the Hub, approves or
 * rejects it there (an agent can never approve its own change), and then `hub_agent_change_apply` runs it with this
 * same token. Staging is refused (400 agent_guardrail) past the store's agent guardrails: the biggest discount, the
 * price floor and the most items one change may touch (`hub_agent_guardrails_get`).
 *
 *   hub_attention_list           GET  /v1/hub/agent-changes               what is waiting (open by default)
 *   hub_agent_change_get         GET  /v1/hub/agent-changes/{id}          one change, its status and result
 *   hub_agent_change_apply       POST /v1/hub/agent-changes/{id}/apply    run an approved change
 *   hub_agent_change_withdraw    POST /v1/hub/agent-changes/{id}/withdraw drop a change nobody applied
 *   hub_agent_guardrails_get     GET  /v1/hub/agent-guardrails            the store's limits for agents
 *   brand_kit_get                GET  /v1/storefronts/{id}/brand-kit      read (nothing to approve)
 *   campaign_draft               POST /v1/lookbook-campaigns/preview      preview a campaign (nothing sent)
 *   discount_code_create … campaigns_send                                POST /v1/hub/agent-changes (staged)
 */
import { apiGet, apiPost, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, type ToolDef } from './types.js';

const enc = encodeURIComponent;
const CHANGE_ID = { type: 'string', description: 'The agent change id (uuid), from a staging tool or hub_attention_list.' };
const SUMMARY = {
  type: 'string',
  minLength: 3,
  maxLength: 200,
  description: 'One line the seller reads on the approval, saying what the change does ("20% off winter coats, Fri-Sun").',
};
const REASON = { type: 'string', maxLength: 1000, description: 'Why you are proposing it, shown to the seller (optional).' };
const NEXT =
  ' Staged, not applied: the seller approves or rejects it in Crossly (the push on their phone, or Hub › Agent changes). ' +
  'Poll hub_agent_change_get; once its status is approved, call hub_agent_change_apply.';

interface StagedTool {
  name: string;
  /** The direct tool whose fields this takes (for the description). */
  like: string;
  does: string;
  /** Path ids: [arg name, description]. */
  params?: ReadonlyArray<readonly [string, string]>;
  /** The tool has no body of its own. */
  noFields?: boolean;
}

const STAGED: readonly StagedTool[] = [
  { name: 'discount_code_create', like: 'create_discount_code', does: 'Propose a new discount code.' },
  { name: 'discount_code_update', like: 'update_discount_code', does: 'Propose a change to a discount code.', params: [['id', 'The discount code id, from list_discount_codes.']] },
  { name: 'discount_code_archive', like: 'set_discount_code_status', does: 'Propose archiving a discount code (retired, no longer usable).', params: [['id', 'The discount code id, from list_discount_codes.']], noFields: true },
  { name: 'promo_rule_create', like: 'save_automatic_discount', does: 'Propose a new automatic discount (buy more, save more) rule.' },
  {
    name: 'sale_create',
    like: 'use_workflow_template',
    does: 'Propose starting a sale from a sale workflow template (fields: setup, name, activate: true).',
    params: [['templateId', 'The sale template id (e.g. weekend-sale), from the workflow templates list.']],
  },
  { name: 'sale_end', like: 'end_workflow_sale', does: 'Propose ending a running sale now (its prices go back).', params: [['saleEventId', 'The sale id (uuid), from the active sales list.']], noFields: true },
  { name: 'drop_create', like: 'create_branding_drop', does: 'Propose a new drop (created as a draft).' },
  { name: 'drop_schedule', like: 'publish_branding_drop', does: 'Propose publishing a drop so it goes on sale at its time.', params: [['id', 'The drop id, from list_branding_drops.']], noFields: true },
  { name: 'live_show_create', like: 'live_studio (action schedule)', does: 'Propose scheduling a live show (title, scheduledAt, platformListingIds…).' },
  { name: 'campaign_send', like: 'send_lookbook_campaign', does: 'Propose emailing a lookbook campaign to customers (preview it first with campaign_draft).' },
  { name: 'gift_card_issue', like: 'issue_store_gift_card', does: 'Propose issuing a gift card emailed to a customer, no payment taken (amountCents in CENTS).' },
  { name: 'review_reply', like: 'reviews_reply', does: 'Propose a public reply to a review (fields: body).', params: [['id', 'The review id, from reviews_list.']] },
  { name: 'brand_kit_update', like: 'update_store_brand_kit', does: "Propose a change to the store's brand kit.", params: [['id', "The store id; omitted = this store."]] },
  { name: 'wholesale_lot_create', like: 'create_trade_drop', does: 'Propose a new wholesale lot (a trade drop of your listings for trade buyers).' },
  {
    name: 'campaigns_create',
    like: 'POST /v1/marketing/campaigns',
    does: 'Propose a new store email campaign, created as a draft (fields: name, subject, preheader, blocks, audience, footerAddress; check it first with preview_campaign_content).',
  },
  {
    name: 'campaigns_send',
    like: 'POST /v1/marketing/campaigns/{id}/send',
    does: 'Propose sending a draft campaign to its audience now or at a time (fields: scheduledAt, optional ISO time). Preview it first with preview_campaign.',
    params: [['id', 'The campaign id, from list_campaigns or campaigns_create once applied.']],
  },
];

/** Stage one change for the seller to approve. */
function stage(t: StagedTool) {
  return (args: Record<string, unknown>) => {
    const { summary, reason, fields, storefrontId, idempotencyKey, ...rest } = args;
    const params: Record<string, string> = {};
    for (const [p] of t.params ?? []) if (typeof rest[p] === 'string' && rest[p]) params[p] = rest[p] as string;
    return storeSend(
      'POST',
      '/v1/hub/agent-changes',
      {
        tool: t.name,
        params,
        ...(t.noFields || fields === undefined ? {} : { fields }),
        summary,
        ...(reason ? { reason } : {}),
        ...(typeof storefrontId === 'string' ? { storefrontId } : {}),
      },
      typeof idempotencyKey === 'string' ? idempotencyKey : undefined,
    );
  };
}

function stagedDef(t: StagedTool): ToolDef {
  const params = Object.fromEntries((t.params ?? []).map(([p, d]) => [p, { type: 'string', description: d }]));
  const required = [...(t.params ?? []).filter(([p]) => !(t.name === 'brand_kit_update' && p === 'id')).map(([p]) => p), 'summary'];
  return {
    name: t.name,
    description: `${t.does} Takes the same fields as ${t.like}, in \`fields\`.${NEXT}`,
    inputSchema: {
      type: 'object',
      properties: {
        ...params,
        ...(t.noFields
          ? {}
          : { fields: { type: 'object', additionalProperties: true, description: `The change itself: the fields ${t.like} takes.` } }),
        summary: SUMMARY,
        reason: REASON,
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: t.noFields || t.params?.length ? required : [...required, 'fields'],
      additionalProperties: false,
    },
    handler: stage(t),
  };
}

export const hubAgentTools: ToolDef[] = [
  {
    name: 'hub_attention_list',
    description:
      "What is waiting in the Hub for agents: this store's agent changes, newest first, with each one's status " +
      '(pending = waiting for the seller, approved = ready for hub_agent_change_apply, rejected, applied, failed, cancelled, expired). meta.total is the full count.',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['open', 'all', 'pending', 'approved', 'rejected', 'applied', 'failed', 'cancelled', 'expired'],
          description: 'open = pending and approved (default); all = every change; or one status.',
        },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Changes per page (default 25, at most 100).' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/hub/agent-changes', args as Record<string, unknown>),
  },
  {
    name: 'hub_agent_change_get',
    description: "One agent change: what it does, its status, the seller's decision and note, and once applied the route's answer (result).",
    inputSchema: { type: 'object', properties: { id: CHANGE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/hub/agent-changes/${enc(String(args.id))}`),
  },
  {
    name: 'hub_agent_change_apply',
    description:
      'Run an agent change the seller APPROVED. Only the token that staged it may apply it. Returns the change and the ' +
      "route's own answer (statusCode, response): a 4xx marks it failed, a 5xx leaves it approved to try again. 409 while it is not approved.",
    inputSchema: { type: 'object', properties: { id: CHANGE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/hub/agent-changes/${enc(String(args.id))}/apply`, {}),
  },
  {
    name: 'hub_agent_change_withdraw',
    description: 'Withdraw an agent change nobody applied yet (pending or approved): it never runs.',
    inputSchema: { type: 'object', properties: { id: CHANGE_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/hub/agent-changes/${enc(String(args.id))}/withdraw`, {}),
  },
  {
    name: 'hub_agent_guardrails_get',
    description:
      "The store's limits for agents, set by the seller: maxDiscountPct (the biggest discount, in percent), offerFloorPct " +
      '(no price under this percent of list), maxBatchItems (most items one change may touch), expiryHours (how long a change waits). Stay inside them or staging is refused.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/hub/agent-guardrails', args as Record<string, unknown>),
  },
  {
    name: 'brand_kit_get',
    description: "A store's brand kit (logo, palette, fonts, voice): `kit` as saved and `effective` with gaps filled from the theme. A read: nothing to approve.",
    inputSchema: { type: 'object', properties: { id: { type: 'string', description: 'The store id, from list_stores.' } }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/storefronts/${enc(String(args.id))}/brand-kit`),
  },
  {
    name: 'campaign_draft',
    description:
      'Draft a lookbook email campaign without sending: how many customers can receive it and the rendered email. Nothing is sent; to send, stage campaign_send with the same fields.',
    inputSchema: {
      type: 'object',
      properties: { fields: { type: 'object', additionalProperties: true, description: 'The campaign: the fields preview_lookbook_campaign takes (collectionId, subject, footerAddress, audience…).' } },
      required: ['fields'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/lookbook-campaigns/preview', args.fields),
  },
  ...STAGED.map(stagedDef),
];
