import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Loyalty NFT airdrops (api routes/v1/write/loyalty-airdrops.ts; scopes customers:read / customers:write): the tokens
 * the seller's loyalty tiers earned members. Crossly prepares the mint from the seller's own launch contract and
 * reads the receipt; the seller's wallet signs and pays the gas. An agent can prepare and track, never sign.
 */
const ID = { type: 'string', format: 'uuid', description: 'The airdrop id (list_loyalty_airdrops).' } as const;

export const loyaltyAirdropTools: ToolDef[] = [
  {
    name: 'list_loyalty_airdrops',
    operation: 'listLoyaltyAirdrops',
    description: "NFT airdrops the seller's loyalty tiers earned members, newest first, with member, collection, recipient wallet, tx hash and status.",
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['queued', 'submitted', 'sent', 'failed', 'cancelled'],
          description:
            'Only this state: queued = waiting for the seller to send; submitted = broadcast, waiting on the receipt; ' +
            'sent = minted to the member; failed = reverted or never mined (error says why); cancelled = tier lost first.',
        },
        limit: { type: 'integer', minimum: 1, maximum: 500, description: 'At most this many (default 100).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/loyalty/airdrops', args),
  },
  {
    name: 'get_loyalty_airdrop',
    operation: 'getLoyaltyAirdrop',
    description:
      'One loyalty NFT airdrop: the member, the collection, the recipient wallet, the transaction hash or signatures, ' +
      'and its state (queued, submitted, sent, failed with the error, cancelled).',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiGet(`/v1/loyalty/airdrops/${encodeURIComponent(String(id))}`),
  },
  {
    name: 'prepare_loyalty_airdrop',
    operation: 'createLoyaltyAirdropPrepare',
    description:
      "The mint transaction (chain, from = the launch owner wallet, to = the launch contract, calldata) for the seller's " +
      "wallet to send to the member's verified wallet; on a Solana launch, one Crossly-co-signed mint transaction per " +
      'token (base64) to sign and send. Refused airdrop_not_sendable with a reason (no verified wallet, not a Crossly ' +
      'launch, not live, sold out).',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiPost(`/v1/loyalty/airdrops/${encodeURIComponent(String(id))}/prepare`, {}),
  },
  {
    name: 'submit_loyalty_airdrop',
    operation: 'createLoyaltyAirdropSubmit',
    description:
      "Record what the seller's wallet broadcast: the transaction hash on an EVM launch, or every mint signature on a Solana launch. Crossly reads the receipt (or signature status) now and on a schedule.",
    inputSchema: {
      type: 'object',
      properties: {
        id: ID,
        txHash: { type: 'string', pattern: '^0x[0-9a-fA-F]{64}$', description: 'EVM launch: the broadcast transaction hash.' },
        signatures: {
          type: 'array',
          items: { type: 'string', description: 'A base58 mint transaction signature.' },
          minItems: 1,
          maxItems: 50,
          description: 'Solana launch: the signature of every mint transaction sent, one per token.',
        },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: ({ id, txHash, signatures }) =>
      apiPost(`/v1/loyalty/airdrops/${encodeURIComponent(String(id))}/submit`, Array.isArray(signatures) ? { signatures } : { txHash }),
  },
  {
    name: 'check_loyalty_airdrop',
    operation: 'createLoyaltyAirdropCheck',
    description: "Read a submitted airdrop's receipt again now.",
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiPost(`/v1/loyalty/airdrops/${encodeURIComponent(String(id))}/check`, {}),
  },
  {
    name: 'cancel_loyalty_airdrop',
    operation: 'createLoyaltyAirdropCancel',
    description: "Cancel a queued or failed airdrop (a sent token is the member's).",
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiPost(`/v1/loyalty/airdrops/${encodeURIComponent(String(id))}/cancel`, {}),
  },
];
