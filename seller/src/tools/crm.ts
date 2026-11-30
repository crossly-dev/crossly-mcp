import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * CRM connections and the store's other integrations (spec IN3-IN6): CRMs, email senders, design apps and print &
 * mail accounts. Backed by /v1/crm/integrations, /v1/email-providers, /v1/design-tools, /v1/print-mail/credentials.
 * Every tool takes an optional storefrontId (X-Storefront-Id); omitted = the default store.
 */
const CRM_ID = { type: 'string', description: 'CRM connection id (uuid) from list_crm_integrations.' };
const SENDER_ID = { type: 'string', description: 'Email sender id (uuid) from list_email_providers.' };
const PRINT_ID = { type: 'string', description: 'Print and mail account id (uuid) from list_print_mail_credentials.' };
const TOOL = { type: 'string', enum: ['figma', 'canva'], description: 'The design app.' };
const SYNC = {
  type: 'object',
  description:
    'What the CRM receives: sources (any of orders, wholesale_buyers, lookbook_optins, group_buys, loyalty; empty = manual exports only), marketingConsentOnly (only buyers who agreed to marketing; always true for Mailchimp), fieldMap ({crosslyField: crmField}; fields handle, email, name, phone, platforms, total_orders, total_spent, first_order_at, last_order_at).',
};
const PROVIDER_PRINT = { type: 'string', enum: ['lob', 'postgrid'], description: 'The print and mail provider: lob (Lob) or postgrid (PostGrid).' };
const PRINT_KEY = { type: 'string', description: "The provider's API key (a test key is free and never mails). Never echoed back." };
const RETURN_ADDRESS = { type: ['object', 'null'], description: '{name, company?, line1, line2?, city, state, zip, country (2 letters)}; null clears it.' };
const PIECE_PRICES = {
  type: 'object',
  description:
    "The seller's own price per piece, in integer CENTS, keyed by format (postcard_4x6, postcard_6x9, postcard_6x11, booklet_8x5); used for estimates only.",
};
const SENDER_FIELDS = {
  label: { type: 'string', description: 'A name for this sender in the dashboard, up to 80 characters.' },
  fromEmail: { type: 'string', description: 'The From address; its domain must be verified with the provider.' },
  fromName: { type: ['string', 'null'], description: 'The From display name, up to 80 characters; null clears it.' },
  replyTo: { type: ['string', 'null'], description: 'The Reply-To address; null clears it (replies go to the From address).' },
  makeDefault: { type: 'boolean', description: "true = the store's default sender for lookbook emails, invoices and receipts." },
};
const enc = (v: unknown) => encodeURIComponent(String(v));
const split = (args: unknown) => {
  const { id, ...rest } = (args ?? {}) as Record<string, unknown>;
  return { id, rest };
};
const withKey = (args: unknown) => {
  const { idempotencyKey, ...rest } = (args ?? {}) as Record<string, unknown> & { idempotencyKey?: string };
  return { idempotencyKey, rest };
};
const byTool = (args: unknown) => {
  const { tool, ...rest } = (args ?? {}) as Record<string, unknown>;
  return { tool, rest };
};

export const crmTools: ToolDef[] = [
  {
    name: 'list_crm_integrations',
    operation: 'listCrmIntegrations',
    description: "List the store's CRM connections: provider, name, enabled, sync settings and health (last used, last error). Secrets are redacted.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/crm/integrations', args as Record<string, unknown>),
  },
  {
    name: 'create_crm_integration',
    operation: 'createCrmIntegration',
    description:
      'Connect a custom webhook CRM (config {url (https), method?, headers?, bodyTemplate?, hmacSecret?}) or Mailchimp (config {apiKey, listId}). HubSpot, Salesforce, Pipedrive and Zoho connect by signing in from the dashboard (Settings › Integrations).',
    inputSchema: {
      type: 'object',
      properties: {
        provider: {
          type: 'string',
          enum: ['custom', 'mailchimp'],
          description: 'custom = your own webhook endpoint; mailchimp = a Mailchimp audience (API key + list id).',
        },
        name: { type: 'string', description: 'A name for this connection, 1-80 characters.' },
        enabled: { type: 'boolean', description: 'false = connected but paused: nothing is sent until it is turned on.' },
        config: { type: 'object', description: 'Provider settings (see the description).' },
        sync: SYNC,
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['provider', 'name', 'config'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return storeSend('POST', '/v1/crm/integrations', rest, idempotencyKey);
    },
  },
  {
    name: 'update_crm_integration',
    operation: 'updateCrmIntegration',
    description: 'Rename, pause, re-key or change what a CRM receives. Blank secret fields keep the stored ones.',
    inputSchema: {
      type: 'object',
      properties: {
        id: CRM_ID,
        name: { type: 'string', description: 'A new name for the connection, 1-80 characters.' },
        enabled: { type: 'boolean', description: 'false pauses the connection (nothing is sent); true resumes it.' },
        config: { type: 'object', description: 'Provider settings to change (as create_crm_integration); blank secrets keep the stored ones.' },
        sync: SYNC,
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('PATCH', `/v1/crm/integrations/${enc(id)}`, rest);
    },
  },
  {
    name: 'delete_crm_integration',
    operation: 'deleteCrmIntegration',
    description: 'Disconnect a CRM. Only call this after the seller confirmed.',
    inputSchema: { type: 'object', properties: { id: CRM_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('DELETE', `/v1/crm/integrations/${enc(id)}`, rest);
    },
  },
  {
    name: 'test_crm_integration',
    operation: 'createCrmIntegrationTest',
    description: 'Send a sample buyer to the CRM and report whether it arrived, in one line.',
    inputSchema: { type: 'object', properties: { id: CRM_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('POST', `/v1/crm/integrations/${enc(id)}/test`, rest);
    },
  },
  {
    name: 'list_crm_integration_logs',
    operation: 'listCrmIntegrationLogs',
    description: "A CRM connection's delivery log, newest first: event, status, response code, when.",
    inputSchema: {
      type: 'object',
      properties: {
        id: CRM_ID,
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Entries per page, 1-100.' },
        status: {
          type: 'string',
          enum: ['pending', 'sent', 'failed', 'retrying'],
          description: 'Only deliveries in this state: pending (queued), sent (accepted by the CRM), failed (gave up), retrying (failed, will retry).',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeGet(`/v1/crm/integrations/${enc(id)}/logs`, rest);
    },
  },
  {
    name: 'connect_email_provider',
    operation: 'createEmailProvider',
    description:
      'Connect an email sender for lookbook emails, invoices and receipts: resend, postmark, sendgrid, mailgun, ses, brevo, mailjet, sparkpost, mailersend, mandrill, plunk, mailtrap, maileroo, lettermint, smtp or jmap. fromEmail must be on a domain the provider has verified. Returns the event webhook URL once.',
    inputSchema: {
      type: 'object',
      properties: {
        provider: { type: 'string', description: 'The sender: one of the providers listed in the description (e.g. resend, smtp).' },
        ...SENDER_FIELDS,
        config: { type: 'object', description: "The provider's fields (API key, region, SMTP host/port/user/password...)." },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['provider', 'fromEmail', 'config'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return storeSend('POST', '/v1/email-providers', rest, idempotencyKey);
    },
  },
  {
    name: 'update_email_provider',
    operation: 'updateEmailProvider',
    description: 'Edit an email sender (label, from, reply-to, default, settings). Blank secrets keep the stored ones.',
    inputSchema: {
      type: 'object',
      properties: {
        id: SENDER_ID,
        ...SENDER_FIELDS,
        config: { type: 'object', description: "The provider's fields to change; blank secrets keep the stored ones." },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('PATCH', `/v1/email-providers/${enc(id)}`, rest);
    },
  },
  {
    name: 'delete_email_provider',
    operation: 'deleteEmailProvider',
    description: 'Disconnect an email sender. Only call this after the seller confirmed.',
    inputSchema: { type: 'object', properties: { id: SENDER_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('DELETE', `/v1/email-providers/${enc(id)}`, rest);
    },
  },
  {
    name: 'test_email_provider',
    operation: 'createEmailProviderTest',
    description: 'Send a real test email through a sender to an address the seller gives; reports the result in one line.',
    inputSchema: {
      type: 'object',
      properties: { id: SENDER_ID, to: { type: 'string', description: 'The address the test email goes to (one the seller gave).' }, ...STOREFRONT_ID_PROP },
      required: ['id', 'to'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('POST', `/v1/email-providers/${enc(id)}/test`, rest);
    },
  },
  {
    name: 'rotate_email_provider_webhook',
    operation: 'createEmailProviderWebhookUrl',
    description: "Make a new event webhook URL for an email sender (the old one stops working). The URL is returned once; the seller pastes it into the provider's dashboard.",
    inputSchema: { type: 'object', properties: { id: SENDER_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('POST', `/v1/email-providers/${enc(id)}/webhook-url`, rest);
    },
  },
  {
    name: 'get_design_tool',
    operation: 'getDesignTool',
    description: 'Whether Figma or Canva is connected for the store, and as whom (never the token).',
    inputSchema: { type: 'object', properties: { tool: TOOL, ...STOREFRONT_ID_PROP }, required: ['tool'], additionalProperties: false },
    handler: (args) => {
      const { tool, rest } = byTool(args);
      return storeGet(`/v1/design-tools/${enc(tool)}`, rest);
    },
  },
  {
    name: 'connect_design_tool',
    operation: 'updateDesignTool',
    description:
      "Connect Figma ({token}: a personal access token) or save the seller's own Canva Connect app ({clientId, clientSecret}; the seller finishes the Canva sign-in in the dashboard).",
    inputSchema: {
      type: 'object',
      properties: {
        tool: TOOL,
        token: { type: 'string', description: 'Figma personal access token (tool figma).' },
        clientId: { type: 'string', description: "The seller's Canva Connect app client id (tool canva)." },
        clientSecret: { type: 'string', description: "The seller's Canva Connect app client secret (tool canva). Never echoed back." },
        ...STOREFRONT_ID_PROP,
      },
      required: ['tool'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { tool, rest } = byTool(args);
      return storeSend('PUT', `/v1/design-tools/${enc(tool)}`, rest);
    },
  },
  {
    name: 'disconnect_design_tool',
    operation: 'deleteDesignTool',
    description: 'Disconnect Figma or Canva for the store.',
    inputSchema: { type: 'object', properties: { tool: TOOL, ...STOREFRONT_ID_PROP }, required: ['tool'], additionalProperties: false },
    handler: (args) => {
      const { tool, rest } = byTool(args);
      return storeSend('DELETE', `/v1/design-tools/${enc(tool)}`, rest);
    },
  },
  {
    name: 'import_design',
    operation: 'createDesignToolImport',
    description:
      'Import Figma frames (tool figma: file = file URL or key, nodeIds = frame ids from the dashboard picker) or Canva pages ' +
      '(tool canva: design = design URL or id) as images on the Crossly CDN, for a surface: site-editor, share-cards, ads, ' +
      'branding or lookbooks. Returns { images: [{ url }] }; place the URLs yourself. Needs the app connected for the store.',
    inputSchema: {
      type: 'object',
      properties: {
        tool: TOOL,
        file: { type: 'string', description: 'Figma file URL or key (tool figma).' },
        nodeIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 24, description: 'Figma frame ids (tool figma).' },
        design: { type: 'string', description: 'Canva design URL or id (tool canva).' },
        use: {
          type: 'string',
          enum: ['site-editor', 'share-cards', 'ads', 'branding', 'lookbooks'],
          description: 'Where the images will be used: the site editor, share cards, ads, branding or lookbooks.',
        },
        ...IDEMPOTENCY_PROP,
        ...STOREFRONT_ID_PROP,
      },
      required: ['tool', 'use'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...rest } = args as Record<string, unknown> & { idempotencyKey?: string };
      return storeSend('POST', '/v1/design-tools/import', rest, idempotencyKey);
    },
  },
  {
    name: 'list_print_mail_credentials',
    operation: 'listPrintMailCredentials',
    description: "The store's Lob and PostGrid accounts: mode (test/live), key as last 4, return address, per-piece prices.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/print-mail/credentials', args as Record<string, unknown>),
  },
  {
    name: 'save_print_mail_credential',
    operation: 'createPrintMailCredential',
    description:
      "Save a Lob or PostGrid key (tested with the provider first; a test key is free and never mails), with the return address and the seller's own per-piece prices in cents per format (postcard_4x6, postcard_6x9, postcard_6x11, booklet_8x5) used for estimates.",
    inputSchema: {
      type: 'object',
      properties: {
        provider: PROVIDER_PRINT,
        apiKey: PRINT_KEY,
        label: { type: 'string', description: 'A name for this account in the dashboard.' },
        returnAddress: RETURN_ADDRESS,
        piecePriceCents: PIECE_PRICES,
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['provider', 'apiKey'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, rest } = withKey(args);
      return storeSend('POST', '/v1/print-mail/credentials', rest, idempotencyKey);
    },
  },
  {
    name: 'test_print_mail_key',
    operation: 'createPrintMailCredentialTest',
    description: 'Check a Lob or PostGrid key with the provider before saving it. Saves nothing and mails nothing; reports test or live mode in one line.',
    inputSchema: {
      type: 'object',
      properties: { provider: PROVIDER_PRINT, apiKey: PRINT_KEY, ...STOREFRONT_ID_PROP },
      required: ['provider', 'apiKey'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/print-mail/credentials/test', args as Record<string, unknown>),
  },
  {
    name: 'update_print_mail_credential',
    operation: 'updatePrintMailCredential',
    description: "Change a print and mail account's label, return address ({name, company?, line1, line2?, city, state, zip, country}) or per-piece prices in cents per format.",
    inputSchema: {
      type: 'object',
      properties: {
        id: PRINT_ID,
        label: { type: 'string', description: 'A new name for this account in the dashboard.' },
        returnAddress: RETURN_ADDRESS,
        piecePriceCents: PIECE_PRICES,
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('PATCH', `/v1/print-mail/credentials/${enc(id)}`, rest);
    },
  },
  {
    name: 'retest_print_mail_credential',
    operation: 'createPrintMailCredentialTestById',
    description: 'Re-check a saved Lob or PostGrid key with the provider; reports the result in one line.',
    inputSchema: { type: 'object', properties: { id: PRINT_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('POST', `/v1/print-mail/credentials/${enc(id)}/test`, rest);
    },
  },
  {
    name: 'estimate_print_mail',
    operation: 'getPrintMailEstimate',
    description:
      "Estimate mailing a lookbook in print: pieces × the seller's own per-piece price, per format the account's provider prints. Lob and PostGrid publish no price API, so it is an estimate; it mails nothing.",
    inputSchema: {
      type: 'object',
      properties: {
        lookbookId: { type: 'string', description: 'The lookbook to mail (id from the lookbook tools).' },
        count: { type: 'integer', minimum: 1, maximum: 2000, description: 'How many pieces to mail, 1-2000.' },
        credentialId: { type: 'string', description: 'Print and mail account id; omitted = the live one, else the test one.' },
        format: {
          type: 'string',
          enum: ['postcard_4x6', 'postcard_6x9', 'postcard_6x11', 'booklet_8x5'],
          description: 'One format to estimate (4x6, 6x9 or 6x11 inch postcard, or an 8x5 inch booklet); omitted = every format the provider prints.',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['lookbookId', 'count'],
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/print-mail/estimate', args as Record<string, unknown>),
  },
  {
    name: 'delete_print_mail_credential',
    operation: 'deletePrintMailCredential',
    description: 'Remove a print and mail account. Only call this after the seller confirmed.',
    inputSchema: { type: 'object', properties: { id: PRINT_ID, ...STOREFRONT_ID_PROP }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, rest } = split(args);
      return storeSend('DELETE', `/v1/print-mail/credentials/${enc(id)}`, rest);
    },
  },
];
