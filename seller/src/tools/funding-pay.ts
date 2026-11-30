import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Funding — paying Crossly with restricted funding CBX (api routes/v1/write/funding-pay.ts; scopes
 * funding:read / funding:write): shipping labels (a shipping-wallet top-up), Crossly plan invoices, Vault fees.
 *
 * Funding CBX is spendable only on approved uses and never withdrawable. A pay over the approval threshold with no
 * approved draw is refused `funding_approval_required` (details.approvalsNeeded): tell the person to request a draw
 * for that use (request_funding_draw) and pay once it is approved. Confirm the amount with the person before paying.
 */
export const fundingPayTools: ToolDef[] = [
  {
    name: 'get_funding_spendable',
    operation: 'getFundingSpendable',
    description:
      'What restricted funding CBX can pay right now, in CENTS, for each Crossly use (shipping_labels, crossly_fees, ' +
      'ads, vault_fees). 0 means no funding line or balance, or the spend controls refuse that use.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/funding/spendable'),
  },
  {
    name: 'list_funding_receipts',
    operation: 'listFundingReceipts',
    description:
      'Funding payments to Crossly, newest first: the use, what was paid for (shipping wallet top-up, Crossly invoice, ' +
      'Vault fee), cents, status (pending, paid, failed) and the draw stamped.',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'At most this many receipts (default 50).' } },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/funding/receipts', args),
  },
  {
    name: 'pay_shipping_labels_with_funding',
    operation: 'createFundingPayShippingLabel',
    description:
      'Top up the shipping wallet with restricted funding CBX; labels bought through Crossly are debited from it. ' +
      'Idempotent on idempotencyKey (reuse it on a retry).',
    inputSchema: {
      type: 'object',
      properties: {
        amountCents: { type: 'integer', minimum: 100, description: 'Cents to add to the shipping wallet ($1 minimum).' },
        idempotencyKey: {
          type: 'string',
          minLength: 8,
          maxLength: 100,
          description: 'A key unique to this top-up; a retry with it never pays twice.',
        },
      },
      required: ['amountCents', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/funding/pay/shipping-labels', args),
  },
  {
    name: 'pay_crossly_invoice_with_funding',
    operation: 'createFundingPayCrosslyFee',
    description: "Pay an open invoice of the seller's Crossly plan with restricted funding CBX (no card is charged). Idempotent per invoice.",
    inputSchema: {
      type: 'object',
      properties: {
        invoiceId: { type: 'string', pattern: '^in_[A-Za-z0-9]+$', description: 'The open Stripe invoice id (in_...) of the Crossly plan.' },
      },
      required: ['invoiceId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/funding/pay/crossly-fees', args),
  },
  {
    name: 'pay_vault_fees_with_funding',
    operation: 'createFundingPayVaultFee',
    description:
      'Ship a stored Vault unit home and pay its fee (shipping, storage owed, early-withdrawal fee) with restricted ' +
      'funding CBX instead of the saved card. Quote it first and confirm the total with the person.',
    inputSchema: {
      type: 'object',
      properties: {
        vaultItemId: { type: 'string', format: 'uuid', description: 'The stored Vault unit to ship home.' },
        speed: {
          type: 'string',
          enum: ['standard', 'expedited'],
          description: 'standard = ground shipping (default); expedited = faster and costs more.',
        },
      },
      required: ['vaultItemId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/funding/pay/vault-fees', args),
  },
];
