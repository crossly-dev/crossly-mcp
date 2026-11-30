import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Lookbooks: designed multi-page lookbooks, share links for outside
 * collaborators, emailing a lookbook to opted-in customers through the
 * seller's own (BYOK) email provider, and print-and-mail (beta).
 * Backed by /v1/lookbooks, /v1/email-providers, /v1/lookbook-campaigns, /v1/print-mail.
 */
const ID = { type: 'string', description: 'Lookbook id (uuid) from list_lookbooks.' };
const CAMPAIGN_ID = { type: 'string', description: 'Campaign id (uuid) from send_lookbook_campaign or list_lookbook_campaigns.' };

const CAMPAIGN_PROPS = {
  collectionId: { type: 'string', description: 'The lookbook to send (uuid). It must have a saved design.' },
  credentialId: { type: ['string', 'null'], description: 'Email provider id from list_email_providers; omit to use the default provider.' },
  subject: { type: 'string', description: 'Email subject, up to 200 characters.' },
  preheader: { type: ['string', 'null'], description: 'Inbox preview line shown after the subject, up to 200 characters.' },
  intro: { type: ['string', 'null'], description: 'A short note above the lookbook pages, up to 2000 characters.' },
  footerAddress: { type: 'string', description: 'The seller\'s postal address for the footer (required in commercial email, 10-300 characters).' },
  audience: {
    type: 'object',
    description: 'Who gets it: {kind:"subscribers"} everyone who opted in; {kind:"all"} every customer; {kind:"repeat"} customers with 2+ orders; {kind:"segment", filters:{search?, platforms?, minOrders?, minSpent? (dollars), lastOrderFrom?, lastOrderTo?}}; {kind:"handles", handles:[buyer handles]}. Only customers with marketing consent who have not unsubscribed, bounced or complained receive it.',
  },
  scheduledAt: { type: ['string', 'null'], description: 'ISO date-time to send at (up to 60 days ahead); omit to send now.' },
};

export const lookbookTools: ToolDef[] = [
  {
    name: 'list_lookbooks',
    operation: 'listLookbooks',
    description: "List the seller's lookbooks: id, slug, title, published, current design version and item count.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/lookbooks'),
  },
  {
    name: 'create_lookbook',
    operation: 'createLookbook',
    description: 'Create a lookbook, optionally started from a template styled with the seller\'s storefront brand kit (colours, fonts, logo).',
    inputSchema: {
      type: 'object',
      properties: {
        title: { type: 'string', description: 'Lookbook title, 1-120 characters.' },
        description: { type: ['string', 'null'], description: 'A line about the look, up to 2000 characters.' },
        templateId: { type: 'string', enum: ['classic', 'editorial', 'hero', 'magazine', 'drop', 'sale', 'postcard'], description: 'Start from a template: classic (cover + grid), editorial, hero (one page), magazine (tagged photo spread), drop, sale, postcard (landscape 6x4).' },
        isPublished: { type: 'boolean', description: 'true makes it visible to buyers on the shop (default false).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['title'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/lookbooks', body, idempotencyKey);
    },
  },
  {
    name: 'get_lookbook_design',
    operation: 'getLookbookDesign',
    description: 'Read a lookbook design document: pages of text, photo, listing-card, shape and sticker elements (positions in page pixels), with live listing title/price/photo, the brand kit and rendered page images.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/lookbooks/${encodeURIComponent(String(args.id))}/design`),
  },
  {
    name: 'save_lookbook_design',
    operation: 'updateLookbookDesign',
    description: 'Save a new version of a lookbook design (the document returned by get_lookbook_design, edited). Images must already be on the Crossly CDN and listings must be the seller\'s own Crossly listings.',
    inputSchema: {
      type: 'object',
      properties: {
        id: ID,
        document: { type: 'object', description: 'The full design document {schema:1, size:{w,h}, pages:[{id,name,background,elements}]}.' },
        baseVersion: { type: 'integer', description: 'The version you edited; the save fails with 409 if someone saved since. Omit to overwrite.' },
      },
      required: ['id', 'document'],
      additionalProperties: false,
    },
    handler: (args) => apiPut(`/v1/lookbooks/${encodeURIComponent(String(args.id))}/design`, { document: args.document, baseVersion: args.baseVersion }),
  },
  {
    name: 'create_lookbook_share_link',
    operation: 'createLookbookShareLink',
    description: 'Make a link that lets someone without a Crossly account view, comment on or edit one lookbook in the browser. Expires; the seller can revoke it.',
    inputSchema: {
      type: 'object',
      properties: {
        id: ID,
        role: { type: 'string', enum: ['view', 'comment', 'edit'], description: 'view = look and export; comment = also leave comments; edit = also change the design and upload photos.' },
        label: { type: ['string', 'null'], description: 'Who it is for, e.g. "Stylist — Maya".' },
        ttlHours: { type: 'integer', description: 'Hours until it expires, 1-2160 (default 168 = one week).' },
      },
      required: ['id', 'role'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as Record<string, unknown>;
      return apiPost(`/v1/lookbooks/${encodeURIComponent(String(id))}/share-links`, body);
    },
  },
  {
    name: 'list_email_providers',
    operation: 'listEmailProviders',
    description: 'The seller\'s connected email providers (SMTP, Mailgun, SendGrid, Amazon SES, Resend, Postmark, Brevo, Mailjet, SparkPost, MailerSend, Mandrill, Plunk, Mailtrap, Maileroo, Lettermint, JMAP): id, label, from address, default, last test result. No secrets.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/email-providers'),
  },
  {
    name: 'set_email_provider_uses',
    operation: 'updateEmailProviderUs',
    description:
      'Choose what one of the seller’s email providers sends. lookbooks is always on; add invoices to send wholesale ' +
      'invoices, reminders and quotes from it, and receipts for other buyer notices (wholesale invites). Unticked mail ' +
      'goes out from Crossly. If the provider refuses a message, it still reaches the buyer from Crossly.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Email provider id from list_email_providers.' },
        uses: {
          type: 'array',
          items: { type: 'string', enum: ['lookbooks', 'invoices', 'receipts'] },
          description:
            'What it sends: lookbooks (always on), invoices (wholesale invoices, reminders and quotes), receipts (other buyer notices, e.g. wholesale invites).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'uses'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut(`/v1/email-providers/${encodeURIComponent(String(args.id))}/uses`, { uses: args.uses }, args.idempotencyKey as string | undefined),
  },
  {
    name: 'preview_lookbook_campaign',
    operation: 'createLookbookCampaignPreview',
    description: 'Preview emailing a lookbook without sending: how many of the audience can receive it (and why the rest cannot: no consent, unsubscribed, no email) plus the rendered email HTML and text.',
    inputSchema: { type: 'object', properties: CAMPAIGN_PROPS, required: ['collectionId', 'subject', 'footerAddress', 'audience'], additionalProperties: false },
    handler: (args) => apiPost('/v1/lookbook-campaigns/preview', args),
  },
  {
    name: 'send_lookbook_campaign',
    operation: 'createLookbookCampaign',
    description: 'Email a lookbook to customers now or at scheduledAt, through the seller\'s own email provider. Every email carries a one-click unsubscribe; opens and clicks are tracked.',
    inputSchema: { type: 'object', properties: { ...CAMPAIGN_PROPS, ...IDEMPOTENCY_PROP }, required: ['collectionId', 'subject', 'footerAddress', 'audience'], additionalProperties: false },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/lookbook-campaigns', body, idempotencyKey);
    },
  },
  {
    name: 'list_lookbook_campaigns',
    operation: 'listLookbookCampaigns',
    description: 'Lookbook email campaigns, newest first, with status and sent / failed / skipped / opened / clicked / bounced / unsubscribed counts.',
    inputSchema: { type: 'object', properties: { collectionId: { type: 'string', description: 'Only campaigns for this lookbook (uuid).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/lookbook-campaigns', args),
  },
  {
    name: 'get_lookbook_campaign',
    operation: 'getLookbookCampaign',
    description: 'One lookbook campaign with its counts.',
    inputSchema: { type: 'object', properties: { id: CAMPAIGN_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/lookbook-campaigns/${encodeURIComponent(String(args.id))}`),
  },
  {
    name: 'list_lookbook_campaign_recipients',
    operation: 'listLookbookCampaignRecipients',
    description: 'Per-recipient results of a campaign: status (queued, sent, failed, skipped with the reason), opens, clicks, bounce and unsubscribe times.',
    inputSchema: {
      type: 'object',
      properties: {
        id: CAMPAIGN_ID,
        status: { type: 'string', enum: ['queued', 'sent', 'failed', 'skipped'], description: 'Only recipients in this state.' },
        page: { type: 'integer', description: '1-indexed page.' },
        limit: { type: 'integer', description: 'Rows per page, 1-500 (default 100).' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...q } = args as Record<string, unknown>;
      return apiGet(`/v1/lookbook-campaigns/${encodeURIComponent(String(id))}/recipients`, q);
    },
  },
  {
    name: 'cancel_lookbook_campaign',
    operation: 'createLookbookCampaignCancel',
    description: 'Cancel a scheduled lookbook campaign, or stop one that is sending (emails already sent stay sent).',
    inputSchema: { type: 'object', properties: { id: CAMPAIGN_ID }, required: ['id'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/lookbook-campaigns/${encodeURIComponent(String(args.id))}/cancel`, {}),
  },
  {
    name: 'list_print_mail_jobs',
    operation: 'listPrintMailJobs',
    description: 'Print-and-mail jobs (beta): provider (Lob or PostGrid), format, pieces, estimated cost in cents, status and per-piece results.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/print-mail/jobs'),
  },
  {
    name: 'draft_print_mail_job',
    operation: 'createPrintMailJob',
    description: 'Draft a printed lookbook mailing (beta): renders the print-ready PDF with bleed and estimates the cost from the seller\'s per-piece price. Mails nothing — confirm_print_mail_job is the billed step. Only buyers of the seller\'s own store, or addresses the seller attests to, can be mailed.',
    inputSchema: {
      type: 'object',
      properties: {
        collectionId: { type: 'string', description: 'The lookbook to print (uuid).' },
        credentialId: { type: 'string', description: 'The seller\'s Lob or PostGrid key id (set up in Settings → Add-ons).' },
        format: { type: 'string', enum: ['postcard_4x6', 'postcard_6x9', 'postcard_6x11', 'booklet_8x5'], description: 'Postcards print the first two pages as front and back; the booklet (Lob only, 10,000 minimum live) prints every page.' },
        handles: { type: 'array', items: { type: 'string' }, description: 'Customer handles to mail (addresses come from their own-store orders).' },
        addresses: { type: 'array', items: { type: 'object' }, description: 'Extra addresses {name, line1, line2?, city, state, zip, country (2-letter)}.' },
        attestAddresses: { type: 'boolean', description: 'Required true with addresses: the seller has permission to mail them.' },
      },
      required: ['collectionId', 'credentialId', 'format'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/print-mail/jobs', args),
  },
  {
    name: 'confirm_print_mail_job',
    operation: 'createPrintMailJobConfirm',
    description: 'Confirm (send to print) a drafted print-and-mail job. The seller\'s Lob or PostGrid account is billed. Only call this after the seller has explicitly approved the piece count and estimated cost.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Print job id (uuid) from draft_print_mail_job.' },
        acknowledgeCharges: { type: 'boolean', description: 'Must be true: the seller accepts their provider will bill them.' },
        pieces: { type: 'integer', description: 'Must equal the job\'s piece count, re-stated as the confirmation.' },
      },
      required: ['id', 'acknowledgeCharges', 'pieces'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as Record<string, unknown>;
      return apiPost(`/v1/print-mail/jobs/${encodeURIComponent(String(id))}/confirm`, body);
    },
  },
];
