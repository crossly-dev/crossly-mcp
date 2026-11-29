import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * W5 invoice payment + W7 buyer company tools (docs/TRADE-PLATFORM.md W5/W7): the company (teammates, roles,
 * approval limits, shared addresses), spend approvals, and paying an on-account invoice.
 *
 * NOTHING HERE SPENDS MONEY. get_invoice_pay_link returns a hosted page the PERSON completes; an approval only lets
 * a teammate's order through checkout. Money is integer CENTS.
 */
const enc = (v: unknown) => encodeURIComponent(String(v));
const none = { type: 'object', properties: {}, additionalProperties: false } as const;
const role = {
  type: 'string',
  enum: ['owner', 'buyer', 'accounts_payable', 'viewer'],
  description:
    'owner: everything (members, roles, limits, approvals, invoices, addresses). buyer: places orders; above their ' +
    'approval limit an order waits for an approval. accounts_payable: invoices and statements, pays them, approves ' +
    'orders. viewer: reads catalogs, orders and invoices; cannot order or pay.',
} as const;
const INVOICE = { type: 'string', description: 'The on-account wholesale invoice id.' } as const;
const memberId = { type: 'string', description: 'The member id (from get_my_company members); also an invite not yet accepted.' } as const;

export const companyTools: ToolDef[] = [
  {
    name: 'get_my_company',
    description: "The person's buyer company: members (role, approval limit, invited or joined), shared addresses and their own role. null when they are in none. Requires buyer:profile:read.",
    inputSchema: none,
    handler: () => apiGet('/v1/buyer/company'),
  },
  {
    name: 'create_company',
    description: 'Create a buyer company the person owns (a user is in at most one): name, optional taxId and website. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 160, description: 'The business name, up to 160 characters.' },
        taxId: { type: 'string', maxLength: 40, description: 'Optional tax id (EIN, VAT number), up to 40 characters.' },
        website: { type: 'string', maxLength: 300, description: 'Optional company website URL.' },
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/company', args),
  },
  {
    name: 'update_company',
    description: "Rename the person's buyer company or change its tax id / website (owners only). Only the fields given change. Requires buyer:cart:write.",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', maxLength: 160, description: 'The new business name, up to 160 characters.' },
        taxId: { type: ['string', 'null'], maxLength: 40, description: 'The tax id (EIN, VAT number), up to 40 characters; null clears it.' },
        website: { type: ['string', 'null'], maxLength: 300, description: 'The company website URL; null clears it.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPatch('/v1/buyer/company', args),
  },
  {
    name: 'invite_company_member',
    description: "Invite a teammate by email (owners only): role owner | buyer | accounts_payable | viewer; approvalLimitCents for a buyer (their trade orders above it need an approval). Requires buyer:cart:write.",
    inputSchema: {
      type: 'object',
      properties: {
        email: { type: 'string', description: "The teammate's email; the invite is sent there." },
        role,
        approvalLimitCents: { type: 'integer', minimum: 0, description: 'For a buyer: the largest trade order in CENTS they may place without an approval.' },
      },
      required: ['email', 'role'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/company/members', args),
  },
  {
    name: 'update_company_member',
    description: "Change a teammate's role or approval limit (owners only). The last owner stays an owner. Requires buyer:cart:write.",
    inputSchema: {
      type: 'object',
      properties: {
        memberId,
        role,
        approvalLimitCents: { type: ['integer', 'null'], minimum: 0, description: 'New approval limit in CENTS; null removes the limit.' },
      },
      required: ['memberId'],
      additionalProperties: false,
    },
    handler: ({ memberId, ...body }) => apiPatch(`/v1/buyer/company/members/${enc(memberId)}`, body),
  },
  {
    name: 'remove_company_member',
    description: 'Remove a teammate or cancel an invite (owners), or leave the company (the person\'s own member id). Requires buyer:cart:write.',
    inputSchema: { type: 'object', properties: { memberId }, required: ['memberId'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/buyer/company/members/${enc(args.memberId)}`),
  },
  {
    name: 'set_company_addresses',
    description: 'Replace the company\'s shared address book (owners only), at most 20: [{ id, label, name, line1, line2?, city, region, postalCode, country (2 letters), phone?, isDefault? }]. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        addresses: {
          type: 'array',
          maxItems: 20,
          items: { type: 'object' },
          description:
            'The whole address book, replacing the current one: each { id, label, name, line1, line2?, city, region, ' +
            'postalCode, country (2-letter code), phone?, isDefault? }.',
        },
      },
      required: ['addresses'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/buyer/company/addresses', args),
  },
  {
    name: 'list_spend_approvals',
    description: 'Spend approval requests (owners and accounts payable see all, others their own). status: pending | approved | declined | used | expired. Requires buyer:cart:read.',
    inputSchema: { type: 'object', properties: {
        status: {
          type: 'string',
          description:
            'Only requests in this state: pending (waiting for a decision), approved (not used yet), declined, used ' +
            '(spent at checkout) or expired (7 days passed). Omit for all.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/buyer/company/approvals', { status: args.status }),
  },
  {
    name: 'request_spend_approval',
    description: 'Ask the company to approve a trade order above the person\'s limit: sellerUserId, amountCents, optional note and poReference. Good for 7 days, used once at checkout. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        sellerUserId: { type: 'string', description: 'The user id of the trade seller the order is with.' },
        amountCents: { type: 'integer', minimum: 1, description: 'The order total to approve, in CENTS.' },
        note: { type: 'string', description: 'Optional note for whoever approves it.' },
        poReference: { type: 'string', description: 'Optional purchase order number to record with the approval.' },
      },
      required: ['sellerUserId', 'amountCents'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/buyer/company/approvals', args),
  },
  {
    name: 'decide_spend_approval',
    description: 'Approve or decline a pending spend request (owners, accounts payable). Confirm with the person first. Requires buyer:cart:write.',
    inputSchema: {
      type: 'object',
      properties: {
        approvalId: { type: 'string', description: 'The approval request id (from list_spend_approvals).' },
        decision: { type: 'string', enum: ['approved', 'declined'], description: 'approved: the order may go through checkout once. declined: it may not.' },
        note: { type: 'string', description: 'Optional note back to the requester.' },
      },
      required: ['approvalId', 'decision'],
      additionalProperties: false,
    },
    handler: ({ approvalId, ...body }) => apiPost(`/v1/buyer/company/approvals/${enc(approvalId)}/decide`, body),
  },
  {
    name: 'get_invoice_pay_quote',
    description: 'What paying one on-account invoice costs now: balance due, an early-pay discount if its window is open, the minimum part payment and the methods (card, ach). Requires buyer:orders:read.',
    inputSchema: { type: 'object', properties: { invoiceId: INVOICE }, required: ['invoiceId'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/buyer/wholesale/invoices/${enc(args.invoiceId)}/pay-quote`),
  },
  {
    name: 'get_invoice_pay_link',
    description: 'A hosted payment page for an on-account invoice, all or part of it (amountCents, at least 100), by card or ach. Give the link to the PERSON: nothing is charged until they complete it. Requires buyer:orders:read.',
    inputSchema: {
      type: 'object',
      properties: {
        invoiceId: INVOICE,
        amountCents: { type: 'integer', minimum: 100, description: 'Part of the balance to pay, in CENTS (at least 100 = $1.00); omit to pay it all.' },
        method: { type: 'string', enum: ['card', 'ach'], description: 'card: a debit or credit card. ach: a US bank transfer. Omit to offer both.' },
      },
      required: ['invoiceId'],
      additionalProperties: false,
    },
    handler: ({ invoiceId, ...body }) => apiPost(`/v1/buyer/wholesale/invoices/${enc(invoiceId)}/pay-link`, body),
  },
];
