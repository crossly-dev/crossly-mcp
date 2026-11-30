import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Market makers and quote requests on fractional options (api routes/v1/
 * write/vault-markets-options-mm.ts). Crossly venue only. A maker posts a
 * two-sided quote on an option contract (post-only GTC orders, market-maker
 * protection, cancel-on-disconnect after 30 s without a heartbeat; a quote
 * inside 20% of its mid earns CBX liquidity rewards). A request for quote
 * reaches makers, the underlying's DMM / LPs and approved dealers
 * anonymously; answers are firm for 60 s and an accepted one trades through
 * the options book with margin and self-trade prevention. Prices are integer
 * cents per contract; quantity is in contracts (three decimals).
 */
const enc = encodeURIComponent;
const CONTRACT_ID = {
  type: 'string',
  description: 'The option contract id (uuid), from get_vault_option_chain.',
} as const;
const SIDE_QUOTE = {
  type: 'object',
  description:
    'One side of the quote: { priceCents, quantity } (cents per contract; contracts, up to three decimals). Omit or null for none.',
  properties: {
    priceCents: { type: 'integer', minimum: 1, description: 'Price per contract in cents.' },
    quantity: { type: 'number', exclusiveMinimum: 0, maximum: 1000, description: 'Contracts, up to three decimals.' },
  },
  required: ['priceCents', 'quantity'],
  additionalProperties: false,
} as const;
const RFQ_ID: ToolDef['inputSchema'] = {
  type: 'object',
  properties: { rfqId: { type: 'string', description: 'The option quote request id (uuid).' } },
  required: ['rfqId'],
  additionalProperties: false,
};

export const vaultMarketsOptionsMmTools: ToolDef[] = [
  {
    name: 'list_vault_option_maker_quotes',
    operation: 'listVaultMarketOptionMmQuotes',
    description:
      'Your two-sided option quotes: the contract, the bid and ask orders behind them, cancel-on-disconnect and the last heartbeat.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/mm/quotes'),
  },
  {
    name: 'set_vault_option_maker_quote',
    operation: 'createVaultMarketOptionMmQuote',
    description:
      'Set (replace) a two-sided quote on an option contract: bid and / or ask, posted as post-only GTC orders on the Crossly venue. Market-maker protection counts their fills; a quote inside 20% of its mid earns CBX liquidity rewards.',
    inputSchema: {
      type: 'object',
      properties: {
        contractId: CONTRACT_ID,
        bid: SIDE_QUOTE,
        ask: SIDE_QUOTE,
        cancelOnDisconnect: { type: 'boolean', description: 'Pull the quote if no heartbeat arrives for 30 s.' },
      },
      required: ['contractId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/options/mm/quotes', args),
  },
  {
    name: 'pull_vault_option_maker_quotes',
    operation: 'createVaultMarketOptionMmQuotePull',
    description: 'Pull your option quotes on one contract, or all of them when contractId is omitted.',
    inputSchema: {
      type: 'object',
      properties: { contractId: { type: 'string', description: 'Only this contract (uuid); omit for all.' } },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/options/mm/quotes/pull', args),
  },
  {
    name: 'heartbeat_vault_option_maker_quotes',
    operation: 'createVaultMarketOptionMmHeartbeat',
    description: 'Keep your option quotes alive: cancel-on-disconnect pulls them after 30 s without a heartbeat.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/vault-markets/options/mm/heartbeat', {}),
  },
  {
    name: 'open_vault_option_rfq',
    operation: 'createVaultMarketOptionRfq',
    description:
      'Ask for a quote on an option contract. Makers quoting the series, the underlying DMM, LPs and approved dealers are told anonymously; answers are firm for 60 s.',
    inputSchema: {
      type: 'object',
      properties: {
        contractId: CONTRACT_ID,
        side: { type: 'string', enum: ['buy', 'sell'], description: 'Whether you want to buy or sell.' },
        quantity: {
          type: 'number',
          exclusiveMinimum: 0,
          maximum: 1000,
          description: 'Contracts, up to three decimals.',
        },
        limitCents: {
          type: 'integer',
          minimum: 1,
          description: 'Your limit per contract in cents (never shown to makers).',
        },
        ttlSec: { type: 'integer', minimum: 1, description: 'How long the request stays open, seconds.' },
      },
      required: ['contractId', 'side', 'quantity'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/vault-markets/options/rfq', args),
  },
  {
    name: 'list_vault_option_rfqs',
    operation: 'listVaultMarketOptionRfq',
    description: 'Your option quote requests, newest first.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/rfq'),
  },
  {
    name: 'list_vault_option_rfq_inbox',
    operation: 'listVaultMarketOptionRfqInbox',
    description: 'Open option quote requests you can answer.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/vault-markets/options/rfq/inbox'),
  },
  {
    name: 'get_vault_option_rfq',
    operation: 'getVaultMarketOptionRfq',
    description: 'One option quote request: yours with every answer, or one you were sent with your own answer.',
    inputSchema: RFQ_ID,
    handler: (args) => {
      const { rfqId } = args as { rfqId: string };
      return apiGet(`/v1/vault-markets/options/rfq/${enc(rfqId)}`);
    },
  },
  {
    name: 'respond_vault_option_rfq',
    operation: 'createVaultMarketOptionRfqRespond',
    description:
      'Answer an option quote request with a firm price per contract for its full size (good for 60 s; a new answer replaces your last).',
    inputSchema: {
      type: 'object',
      properties: {
        rfqId: { type: 'string', description: 'The option quote request id (uuid).' },
        priceCents: { type: 'integer', minimum: 1, description: 'Your firm price per contract in cents.' },
      },
      required: ['rfqId', 'priceCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { rfqId, ...body } = args as { rfqId: string };
      return apiPost(`/v1/vault-markets/options/rfq/${enc(rfqId)}/respond`, body);
    },
  },
  {
    name: 'accept_vault_option_rfq',
    operation: 'createVaultMarketOptionRfqAccept',
    description:
      'Take a live answer to your option quote request: it trades through the options book at that price or better, with margin and self-trade prevention.',
    inputSchema: {
      type: 'object',
      properties: {
        rfqId: { type: 'string', description: 'Your option quote request id (uuid).' },
        responseId: { type: 'string', description: 'The answer to take (uuid), from get_vault_option_rfq.' },
      },
      required: ['rfqId', 'responseId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { rfqId, ...body } = args as { rfqId: string };
      return apiPost(`/v1/vault-markets/options/rfq/${enc(rfqId)}/accept`, body);
    },
  },
  {
    name: 'cancel_vault_option_rfq',
    operation: 'createVaultMarketOptionRfqCancel',
    description: 'Cancel your open option quote request.',
    inputSchema: RFQ_ID,
    handler: (args) => {
      const { rfqId } = args as { rfqId: string };
      return apiPost(`/v1/vault-markets/options/rfq/${enc(rfqId)}/cancel`, {});
    },
  },
  {
    name: 'withdraw_vault_option_rfq_response',
    operation: 'createVaultMarketOptionRfqResponseWithdraw',
    description: 'Withdraw your live answer to an option quote request.',
    inputSchema: {
      type: 'object',
      properties: { responseId: { type: 'string', description: 'Your answer id (uuid).' } },
      required: ['responseId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { responseId } = args as { responseId: string };
      return apiPost(`/v1/vault-markets/options/rfq/responses/${enc(responseId)}/withdraw`, {});
    },
  },
];
