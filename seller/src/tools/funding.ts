import { apiGet, apiPost, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Funding — inventory financing for the seller on their own Crossly
 * sales history (api routes/v1/write/funding.ts; PAT scopes funding:read /
 * funding:write). A draw is a DEBT with interest: an agent must show the
 * disclosure (draw_funding with quoteOnly) and have the seller agree before
 * drawing.
 *
 * Per store (2026-11-18): the line, offer, autorepay share and statements are
 * the account's (one credit line per seller); draws, invoice uploads,
 * repayments and applications belong to the store named by `storefrontId`
 * (STOREFRONT_ID_PROP, sent as X-Storefront-Id; omitted = the default store).
 */
export const fundingTools: ToolDef[] = [
  {
    name: 'get_funding_offer',
    operation: 'getFundingOffer',
    description:
      "The seller's pre-qualified Crossly Funding limit (25% of 90 days of settled Crossly payouts, in cents) and the " +
      'eligibility checklist: account age, completed sales, identity verified, payouts connected, disputes, standing. ' +
      'Each criterion says pass / fail / review and what to do. Works whether or not they have a line.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/funding/offer'),
  },
  {
    name: 'apply_for_funding',
    operation: 'createFundingApply',
    description:
      'Apply for Crossly Funding. Decided immediately on the checklist rules: `approved` opens a line at the formula ' +
      'limit (the requested amount does not raise it), `declined` lists every reason, `needs_review` goes to a person, ' +
      '`waitlisted` means the seller qualifies but the funding pool has no capacity yet (they are promoted in order). ' +
      'Funding is for verified businesses only (company, EIN, payouts on). Only one application can be in flight.',
    inputSchema: {
      type: 'object',
      properties: {
        requestedCents: {
          type: 'integer',
          minimum: 1,
          description:
            'How much the seller would like, in CENTS (500000 = $5,000). Informs a reviewer; the limit is the formula.',
        },
        uses: {
          type: 'array',
          minItems: 1,
          items: {
            type: 'string',
            enum: ['wholesale_on_crossly', 'verified_wholesaler', 'shipping_labels', 'crossly_fees', 'ads', 'vault_fees'],
          },
          description:
            'What the money is for. Funding can only be spent on these approved uses, never withdrawn as cash.',
        },
        termDays: { type: 'integer', enum: [30, 60, 90], description: 'Repayment term per draw, in days.' },
        autorepayPct: { type: 'integer', minimum: 10, maximum: 100, description: 'Share of each payout applied to the line.' },
        attest: { type: 'boolean', description: 'The seller confirms the business details are true (required with uses).' },
        acceptedTermsVersion: {
          type: 'string',
          description: 'The funding terms version the seller accepted (GET /v1/funding/offer termsVersion).',
        },
        intendedUse: {
          type: 'string',
          enum: ['wholesale_inventory', 'supplier_order', 'bulk_sourcing', 'other'],
          description: 'Deprecated: the old single-use field. Send uses instead.',
        },
        note: { type: 'string', maxLength: 400, description: 'Optional context for a reviewer.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['requestedCents'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/funding/apply', args),
  },
  {
    name: 'get_funding_line',
    operation: 'getFundingLine',
    description:
      "The seller's Crossly Funding line: limit, available, outstanding (principal + posted interest), APR in basis " +
      'points (1200 = 12%), interest accrued since the last posting, the payoff figure, next due date and amount, ' +
      'anything overdue, the per-draw schedule, and the auto-repay share of payouts. All money in CENTS. `line` is null ' +
      'when they have none: use get_funding_offer then.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/funding/line'),
  },
  {
    name: 'draw_funding',
    description:
      'Draw on the line for a SUPPLIER ORDER (inventory bought outside Crossly). This creates a debt: simple interest at ' +
      'the line APR, due after the term. ALWAYS call with quoteOnly first and show the seller the disclosure (amount, APR, ' +
      'estimated fee, total, due date); only draw once they agree, passing the quoted aprBps as acceptedAprBps (refused ' +
      'if the rate changed). The advance is held as in-platform Crossly balance, never cash. To pay for a Crossly ' +
      'wholesale order the seller chooses "Pay with Crossly Funding" at checkout instead.',
    inputSchema: {
      type: 'object',
      properties: {
        amountCents: {
          type: 'integer',
          minimum: 1,
          description:
            'The draw, in CENTS (20000 = $200). Must fit the available headroom and the per-draw cap ($5,000 for supplier orders).',
        },
        quoteOnly: {
          type: 'boolean',
          description: 'true = return the disclosure (APR, fee in cents, total in cents, due date) and draw nothing.',
        },
        supplierName: { type: 'string', description: 'Who the draw pays. Required to draw.' },
        invoiceRef: {
          type: 'string',
          description:
            'The supplier invoice number. One of invoiceRef, invoiceUrl or invoiceFileId is required to draw.',
        },
        invoiceUrl: { type: 'string', description: 'A link to the invoice hosted elsewhere.' },
        invoiceFileId: {
          type: 'string',
          description:
            'The id of an invoice uploaded with create_funding_invoice_upload (after the bytes were PUT). Preferred: stored privately with the draw.',
        },
        acceptedAprBps: {
          type: 'integer',
          description: 'The APR in basis points from the quote the seller accepted (1200 = 12% APR). Required to draw.',
        },
        idempotencyKey: {
          type: 'string',
          description: 'A unique key for this draw (8-100 chars). Retrying with the same key never draws twice.',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['amountCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { quoteOnly, ...rest } = args as Record<string, unknown> & { quoteOnly?: boolean };
      if (quoteOnly) return apiPost('/v1/funding/draws/quote', { amountCents: rest.amountCents });
      return storeSend('POST', '/v1/funding/draws', rest, rest.idempotencyKey as string | undefined);
    },
  },
  {
    name: 'repay_funding',
    operation: 'createFundingRepay',
    description:
      'Repay the Crossly Funding line. source "balance" (default) takes it from the seller\'s available Stripe payout ' +
      'balance and applies it at once; source "card" returns a Stripe PaymentIntent client secret the seller must confirm ' +
      '(an agent cannot enter a card); source "checkout" returns checkoutUrl, a hosted Stripe page to hand the seller. ' +
      'Never more than the payoff figure; paying the full payoff also settles accrued interest.',
    inputSchema: {
      type: 'object',
      properties: {
        amountCents: {
          type: 'integer',
          minimum: 100,
          description: 'Amount to repay, in CENTS (at least 100 = $1.00).',
        },
        source: {
          type: 'string',
          enum: ['balance', 'card', 'checkout', 'cbx'],
          description:
            'balance = from the available payout balance (applies now); card = a PaymentIntent for the seller to confirm; checkout = a hosted Stripe Checkout link (checkoutUrl) for the seller to pay on; cbx = early from earned CBX at the obligation rate (applies now).',
        },
        idempotencyKey: {
          type: 'string',
          description: 'A unique key for this repayment (8-100 chars). Retrying with it never charges twice.',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['amountCents', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend('POST', '/v1/funding/repay', args, (args as { idempotencyKey?: string }).idempotencyKey),
  },
  {
    name: 'set_funding_autorepay',
    operation: 'updateFundingAutorepay',
    description:
      'Set the share of every Crossly payout that automatically repays the Funding line: a whole percent from 10 to 100 ' +
      '(default 20). Never more than is owed is withheld; the rest of each payout is paid out as usual.',
    inputSchema: {
      type: 'object',
      properties: {
        pct: {
          type: 'integer',
          minimum: 10,
          maximum: 100,
          description: 'Percent of each payout applied to the line, 10-100.',
        },
      },
      required: ['pct'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/funding/autorepay', args),
  },
  {
    name: 'list_funding_statements',
    operation: 'getFundingStatement',
    description:
      'A monthly Crossly Funding statement: opening balance, every draw, interest posting and payment, and the closing ' +
      'balance (all CENTS), plus the months available. Omit month for the latest.',
    inputSchema: {
      type: 'object',
      properties: {
        month: {
          type: 'string',
          pattern: '^\\d{4}-(0[1-9]|1[0-2])$',
          description: 'The statement month as YYYY-MM, e.g. 2026-10.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/funding/statements', args as Record<string, unknown>),
  },
  {
    name: 'list_funding_draws',
    operation: 'listFundingDraws',
    description:
      'The draws one store made on your Crossly Funding line: what it paid for (a supplier order or a Crossly checkout), its APR, estimated fee and due date. Amounts in CENTS.' +
      " Per store: storefrontId picks which of the seller's stores (omit for the default store).",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/funding/draws', args as Record<string, unknown>),
  },
  {
    name: 'create_funding_invoice_upload',
    operation: 'createFundingInvoiceFile',
    description:
      'Sign an upload for a supplier invoice to attach to a supplier draw: a PDF or image, at most 15 MB. Returns file.id ' +
      'and a presigned uploadUrl; PUT exactly contentLength bytes there with the given Content-Type header, then call ' +
      'draw_funding with invoiceFileId = file.id. The file is stored privately and can back only one draw.',
    inputSchema: {
      type: 'object',
      properties: {
        fileName: { type: 'string', maxLength: 200, description: 'The invoice file name, e.g. "acme-inv-1042.pdf".' },
        contentType: {
          type: 'string',
          enum: ['application/pdf', 'image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'],
          description: 'The file type: application/pdf for a PDF, or an image type for a photo or scan.',
        },
        contentLength: {
          type: 'integer',
          minimum: 1,
          maximum: 15728640,
          description:
            'The exact file size in bytes (at most 15 MB). Signed into the upload URL, so the PUT must match it.',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['fileName', 'contentType', 'contentLength'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/funding/invoice-files', args),
  },
  {
    name: 'get_funding_draw_invoice',
    operation: 'getFundingDrawInvoice',
    description:
      "A 15-minute signed link to a supplier draw's uploaded invoice, with its file name, type and size. Errors when the draw has no uploaded file.",
    inputSchema: {
      type: 'object',
      properties: { drawId: { type: 'string', description: 'The draw id (from list_funding_draws).' } },
      required: ['drawId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/funding/draws/${encodeURIComponent(String(args.drawId))}/invoice`),
  },
  {
    name: 'list_funding_repayments',
    operation: 'listFundingRepayments',
    description:
      "One store's manual Crossly Funding repayments (card / bank, or from its payout balance), newest first. Automatic repayments withheld from payouts show on statements." +
      " Per store: storefrontId picks which of the seller's stores (omit for the default store).",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/funding/repayments', args as Record<string, unknown>),
  },
  {
    name: 'get_funding_invoice_advance',
    operation: 'getFundingInvoiceAdvanceEligibility',
    description:
      'What your Crossly Funding line could advance against your OPEN wholesale invoices: per invoice its balance due, ' +
      'the advance at the rate (rateBps, 80%), what the line can cover now within its headroom (earliest due first) and ' +
      'why not (overdue, no_line, line_unavailable, over_headroom). Eligibility only: an advance cannot be drawn against ' +
      'an invoice yet (drawsAvailable false). Amounts in CENTS.' +
      " Per store: storefrontId picks which of the seller's stores (omit for the default store).",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/funding/invoice-advance-eligibility', args as Record<string, unknown>),
  },
  {
    name: 'join_funding_waitlist',
    description:
      'Ask to be told when Crossly Funding opens, for a seller who cannot apply yet because the funding pool holds no ' +
      'capital (get_hub_capabilities funding.live false). Idempotent: one entry per seller and the first ask keeps its ' +
      'place; requestedAmountCents (optional, CENTS) is the amount they have in mind, never a limit. They are notified ' +
      'once, the first time the pool can lend. funding:write.' +
      " Per store: storefrontId stamps the store they asked from (omit for the default store).",
    inputSchema: {
      type: 'object',
      properties: {
        requestedAmountCents: { type: 'integer', minimum: 1, maximum: 1000000000, description: 'Amount in mind, in cents.' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/funding/waitlist', args as Record<string, unknown>),
  },
];
