import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * W5 invoice adjustments and the W6 trade site (docs/TRADE-PLATFORM.md W5/W6), over /v1 (api-v1 routes/v1/write/
 * invoice-adjustments.ts, trade-site.ts). Nothing here moves money: a credit note lowers what is owed, it is not a refund.
 */
const enc = encodeURIComponent;
const invoiceId = { type: 'string', description: 'Invoice id.' } as const;

export const wholesaleW5W6Tools: ToolDef[] = [
  {
    name: 'issue_wholesale_credit_note',
    operation: 'createWholesaleInvoiceCreditNote',
    description:
      'Issue a credit note on an on-account invoice, at most its balance due: reason short_shipment | damaged | pricing_error | returned | goodwill | other. ' +
      'Numbered <invoice>-CN<n>; settling the rest closes the invoice paid. NOT a refund. Confirm with the seller first. Scope wholesale:write.',
    inputSchema: {
      type: 'object',
      properties: {
        invoiceId,
        amountCents: { type: 'integer', minimum: 1, description: 'The credit in CENTS (US dollars x 100), at most the invoice balance due.' },
        reason: {
          type: 'string',
          enum: ['short_shipment', 'damaged', 'pricing_error', 'returned', 'goodwill', 'other'],
          description:
            'Why: short_shipment (fewer units arrived than billed), damaged (goods arrived damaged), pricing_error (billed at the wrong price), returned (goods came back), goodwill (a courtesy credit), other (say why in note).',
        },
        note: { type: 'string', maxLength: 1000, description: 'A note printed on the credit note for the buyer.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['invoiceId', 'amountCents', 'reason'],
      additionalProperties: false,
    },
    handler: ({ invoiceId: id, idempotencyKey, ...body }) =>
      apiPost(`/v1/wholesale/invoices/${enc(String(id))}/credit-notes`, body, idempotencyKey as string | undefined),
  },
  {
    name: 'write_off_wholesale_invoice',
    operation: 'createWholesaleInvoiceWriteOff',
    description: "Write off what is left on an on-account invoice (bad debt); it closes as written_off. Confirm with the seller first. Scope wholesale:write.",
    inputSchema: {
      type: 'object',
      properties: { invoiceId, note: { type: 'string', maxLength: 1000, description: 'Why the balance is written off, kept on the invoice.' }, ...IDEMPOTENCY_PROP },
      required: ['invoiceId'],
      additionalProperties: false,
    },
    handler: ({ invoiceId: id, idempotencyKey, ...body }) =>
      apiPost(`/v1/wholesale/invoices/${enc(String(id))}/write-off`, body, idempotencyKey as string | undefined),
  },
  {
    name: 'add_wholesale_late_fee',
    operation: 'createWholesaleInvoiceLateFee',
    description: "Add the seller's late fee (invoice settings lateFeeBps) to an invoice by hand, once. The hourly sweep adds it on its own when an invoice goes overdue. Scope wholesale:write.",
    inputSchema: { type: 'object', properties: { invoiceId, ...IDEMPOTENCY_PROP }, required: ['invoiceId'], additionalProperties: false },
    handler: ({ invoiceId: id, idempotencyKey }) => apiPost(`/v1/wholesale/invoices/${enc(String(id))}/late-fee`, {}, idempotencyKey as string | undefined),
  },
  {
    name: 'get_trade_site',
    operation: 'getStorefrontTradeSite',
    description: "The store's trade (wholesale) website at /site/:slug/trade: draft, live design, on/off and gating (public | prices_private | approved_only). Scope storefronts:read.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/storefront/trade-site'),
  },
  {
    name: 'save_trade_site_draft',
    operation: 'updateStorefrontTradeSiteDraft',
    description:
      'Save the trade site draft: the COMPLETE SiteDesign (read it with get_trade_site). Besides the retail section kinds it takes the trade kinds ' +
      'trade_catalog_grid, trade_catalog_spotlight, trade_apply_banner, trade_terms_strip, trade_brands, trade_categories. Scope storefronts:write.',
    inputSchema: {
      type: 'object',
      properties: { design: { type: 'object', description: 'The complete SiteDesign (version: 1).' }, ...IDEMPOTENCY_PROP },
      required: ['design'],
      additionalProperties: false,
    },
    handler: ({ design, idempotencyKey }) => apiPut('/v1/storefront/trade-site/draft', { design }, idempotencyKey as string | undefined),
  },
  {
    name: 'publish_trade_site',
    operation: 'createStorefrontTradeSitePublish',
    description: 'Publish the trade site draft (a version is kept). Scope storefronts:write.',
    inputSchema: { type: 'object', properties: { label: { type: 'string', maxLength: 80, description: 'A name for the version this publish keeps, e.g. "Spring line".' }, ...IDEMPOTENCY_PROP }, additionalProperties: false },
    handler: ({ label, idempotencyKey }) => apiPost('/v1/storefront/trade-site/publish', label ? { label } : {}, idempotencyKey as string | undefined),
  },
  {
    name: 'set_trade_site_enabled',
    operation: 'updateStorefrontTradeSiteEnabled',
    description: 'Switch the trade site on (it must be published first) or off. Scope storefronts:write.',
    inputSchema: { type: 'object', properties: { enabled: { type: 'boolean', description: 'true = the trade site is on (it must be published first); false = off.' } }, required: ['enabled'], additionalProperties: false },
    handler: ({ enabled }) => apiPut('/v1/storefront/trade-site/enabled', { enabled }),
  },
  {
    name: 'set_trade_site_gating',
    operation: 'updateStorefrontTradeSiteGating',
    description:
      'Who sees the trade site: public (everyone, with prices), prices_private (everyone; prices only for approved buyers) or approved_only ' +
      '(approved buyers; others get the branded apply page). Scope storefronts:write.',
    inputSchema: {
      type: 'object',
      properties: {
        gating: {
          type: 'string',
          enum: ['public', 'prices_private', 'approved_only'],
          description:
            'public = everyone sees the site with prices; prices_private = everyone sees it, prices only approved buyers; approved_only = only approved buyers, others get the apply page.',
        },
      },
      required: ['gating'],
      additionalProperties: false,
    },
    handler: ({ gating }) => apiPut('/v1/storefront/trade-site/gating', { gating }),
  },
  {
    name: 'apply_trade_site_starter',
    operation: 'createStorefrontTradeSiteStarter',
    description:
      'Replace the trade site draft with a trade starter: trade_classic (hero, terms, catalogs, apply, FAQ), trade_line_sheet (catalog-led), ' +
      'trade_brand_house (brands and categories, for distributors) or trade_apply_first (for approved-only sites). The old draft is kept as a version. Scope storefronts:write.',
    inputSchema: {
      type: 'object',
      properties: {
        starterId: {
          type: 'string',
          enum: ['trade_classic', 'trade_line_sheet', 'trade_brand_house', 'trade_apply_first'],
          description:
            'The starter: trade_classic (hero, terms, catalogs, apply, FAQ), trade_line_sheet (catalog-led), trade_brand_house (brands and categories, for distributors), trade_apply_first (for approved-only sites).',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['starterId'],
      additionalProperties: false,
    },
    handler: ({ starterId, idempotencyKey }) => apiPost('/v1/storefront/trade-site/starter', { starterId }, idempotencyKey as string | undefined),
  },
  {
    name: 'suggest_trade_site_sections',
    operation: 'createStorefrontTradeSiteSuggest',
    description: 'Trade Auto-build: trade site sections proposed from your wholesale catalogs (a spotlight, a rail per catalog, terms, apply banner). Not saved: put them in a draft with save_trade_site_draft. Scope storefronts:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/storefront/trade-site/suggest', {}),
  },
  {
    name: 'resolve_trade_site_source',
    operation: 'createStorefrontTradeSiteResolve',
    description:
      'The listings a ListingSource selects on the trade site: only items in your active wholesale catalogs, narrowed further by source.catalogIds, ' +
      'and how many match. Scope storefronts:read.',
    inputSchema: {
      type: 'object',
      properties: { source: { type: 'object', description: 'A ListingSource: { mode, sort, limit, catalogIds?, ... }.' } },
      required: ['source'],
      additionalProperties: false,
    },
    handler: ({ source }) => apiPost('/v1/storefront/trade-site/resolve', { source }),
  },
];
