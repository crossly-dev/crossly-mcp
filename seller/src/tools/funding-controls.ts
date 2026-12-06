import { apiDelete, apiGet, apiPost, apiPut, STOREFRONT_ID_PROP, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Funding — spend controls, approvals, approved-use draws, the pool and pool staking
 * (api routes/v1/write/funding-controls.ts; scopes funding:read / funding:write / funding:approve).
 *
 * A draw is a DEBT with interest and pool staking locks the seller's CBX: an agent shows the disclosure and has the
 * person agree before either. The pool reports honestly when it is not live (no token yet, no capacity) — say so,
 * never imply funding is available.
 */
const USES = ['wholesale_on_crossly', 'verified_wholesaler', 'shipping_labels', 'crossly_fees', 'ads', 'vault_fees'];
const ID = { type: 'string', format: 'uuid' } as const;
const uuid = (description: string) => ({ ...ID, description });
const IDEMPOTENCY = { type: 'string', minLength: 8, maxLength: 100, description: 'A unique key per attempt (8-100 chars): a retry with the same key never repeats it.' } as const;
const NOTE = { type: 'string', maxLength: 500, description: 'Optional note kept on the draw’s timeline (up to 500 characters).' } as const;
const USES_PROSE = 'wholesale_on_crossly = trade orders from Crossly sellers, verified_wholesaler = a verified outside supplier, shipping_labels, crossly_fees, ads = Crossly ads, vault_fees = Vault storage and grading';
const BASE_UNITS = { type: 'string', pattern: '^[1-9][0-9]{0,30}$', description: 'Whole base units as a string.' } as const;

export const fundingControlsTools: ToolDef[] = [
  {
    name: 'get_funding_pool',
    operation: 'getFundingPool',
    description:
      'The Crossly Funding pool: whether it is live and, if not, why (no_mint = no CBX token yet, no_pool, no_price, ' +
      'no_capacity), capacity and per-line cap in CENTS, utilisation and reserve in basis points, and the uses and ' +
      'suppliers it allows. Approvals while it is not live are waitlisted.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/funding/pool'),
  },
  {
    name: 'get_funding_controls',
    operation: 'getFundingControl',
    description:
      "The seller's funding spend controls: approved uses, supplier allow/block lists, the approval threshold (cents), " +
      'the two-person rule, each team member’s funding limit, and the uses actually spendable today.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/funding/controls'),
  },
  {
    name: 'update_funding_controls',
    operation: 'updateFundingControl',
    description:
      'Change the funding spend controls (only the fields given). Enforced at every spend: wholesale checkout, labels, ' +
      'ads, Crossly and Vault fees. allowedUses null = every use the pool allows.',
    inputSchema: {
      type: 'object',
      properties: {
        allowedUses: { type: ['array', 'null'], items: { type: 'string', enum: USES }, minItems: 1, description: `The uses draws may be spent on (null = every use the pool allows): ${USES_PROSE}.` },
        allowedCounterpartyIds: { type: 'array', items: ID, maxItems: 500, description: 'Supplier user ids a wholesale draw may pay (empty = any supplier the pool allows).' },
        blockedCounterpartyIds: { type: 'array', items: ID, maxItems: 500, description: 'Supplier user ids a draw may never pay.' },
        approvalThresholdCents: { type: ['integer', 'null'], minimum: 0, description: 'In CENTS: draws at or above this need approval (null = none do).' },
        twoPersonRule: { type: 'boolean', description: 'Two distinct approvers, never the requester.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/funding/controls', args),
  },
  {
    name: 'set_funding_member_limit',
    operation: 'updateFundingMember',
    description: "Set a team member's funding limit in CENTS, per draw or per calendar month. A member with no limit cannot draw.",
    inputSchema: {
      type: 'object',
      properties: {
        memberUserId: uuid('The team member’s user id.'),
        limitCents: { type: 'integer', minimum: 0, description: 'The limit in CENTS (0 = may not draw).' },
        period: { type: 'string', enum: ['draw', 'month'], description: 'draw = the most one draw may be; month = the most all their draws in a calendar month may add up to.' },
      },
      required: ['memberUserId', 'limitCents'],
      additionalProperties: false,
    },
    handler: ({ memberUserId, ...rest }) =>
      apiPut(`/v1/funding/members/${encodeURIComponent(String(memberUserId))}`, rest),
  },
  {
    name: 'remove_funding_member_limit',
    operation: 'deleteFundingMember',
    description: "Remove a team member's funding limit: they can no longer draw.",
    inputSchema: { type: 'object', properties: { memberUserId: uuid('The team member’s user id.') }, required: ['memberUserId'], additionalProperties: false },
    handler: ({ memberUserId }) => apiDelete(`/v1/funding/members/${encodeURIComponent(String(memberUserId))}`),
  },
  {
    name: 'request_funding_draw',
    operation: 'createFundingDrawUse',
    description:
      'Request a draw for an approved use. A DEBT with interest: quote it first (draw_funding with quoteOnly) and get ' +
      "the seller's yes. The spend controls refuse it, hold it for approval (stage requested — nothing owed until " +
      'disbursed), or disburse it at once as restricted funding CBX spendable only on that use.',
    inputSchema: {
      type: 'object',
      properties: {
        cents: { type: 'integer', minimum: 1, description: 'The draw in CENTS.' },
        use: { type: 'string', enum: USES, description: `What it is spent on: ${USES_PROSE}.` },
        counterpartyUserId: { ...ID, description: 'The supplier, for a wholesale use.' },
        forMemberUserId: uuid('Draw on behalf of this team member (their funding limit applies).'),
        note: NOTE,
        acceptedAprBps: { type: 'integer', minimum: 0, maximum: 10000, description: 'The APR from the quote.' },
        idempotencyKey: IDEMPOTENCY,
        ...STOREFRONT_ID_PROP,
      },
      required: ['cents', 'use', 'acceptedAprBps', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/funding/draws/use', args),
  },
  {
    name: 'get_funding_draw',
    operation: 'getFundingDraw',
    description: 'One draw: amount, use, supplier, stage and its timeline (requested → approved → disbursed → spent → repaid).',
    inputSchema: { type: 'object', properties: { id: uuid('The id, from the matching get or list tool.') }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiGet(`/v1/funding/draws/${encodeURIComponent(String(id))}`),
  },
  {
    name: 'list_funding_approvals',
    operation: 'listFundingApprovals',
    description: 'Draws the spend controls hold for approval, with the approvals so far and how many are needed.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/funding/approvals'),
  },
  {
    name: 'approve_funding_draw',
    operation: 'createFundingDrawApprove',
    description: 'Approve a held draw (needs funding:approve). Never one the caller requested. Confirm with the person first.',
    inputSchema: { type: 'object', properties: { id: uuid('The draw id.'), note: NOTE }, required: ['id'], additionalProperties: false },
    handler: ({ id, note }) => apiPost(`/v1/funding/draws/${encodeURIComponent(String(id))}/approve`, note ? { note } : {}),
  },
  {
    name: 'reject_funding_draw',
    operation: 'createFundingDrawReject',
    description: 'Reject a held draw (needs funding:approve). Nothing was drawn, so nothing is owed.',
    inputSchema: { type: 'object', properties: { id: uuid('The draw id.'), note: NOTE }, required: ['id'], additionalProperties: false },
    handler: ({ id, note }) => apiPost(`/v1/funding/draws/${encodeURIComponent(String(id))}/reject`, note ? { note } : {}),
  },
  {
    name: 'get_funding_pool_stake',
    operation: 'getFundingPoolStake',
    description:
      "The person's position in the funding pool, the trailing APY READING (what the pool realised, never a promise), " +
      'lockup, unstake queue, history, waitlist place and the risk disclosure to show before staking.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/funding/pool/stake'),
  },
  {
    name: 'stake_to_funding_pool',
    operation: 'createFundingPoolStake',
    description:
      'Stake earned CBX into the funding pool (locked for the lockup; not withdrawable meanwhile). Show the risk ' +
      'disclosure and get agreement first. Refused, with the reason, until the pool is live and staking is open.',
    inputSchema: {
      type: 'object',
      properties: {
        baseUnits: BASE_UNITS,
        lockupDays: { type: 'integer', enum: [30, 90, 180], description: 'How long the stake is locked: 30, 90 or 180 days (a longer lockup earns a higher share of the pool’s yield).' },
        acceptedDisclosure: { type: 'boolean', const: true, description: 'true: the person read the risk disclosure and agreed (required).' },
        idempotencyKey: IDEMPOTENCY,
      },
      required: ['baseUnits', 'acceptedDisclosure', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/funding/pool/stake', args),
  },
  {
    name: 'unstake_from_funding_pool',
    operation: 'createFundingPoolUnstake',
    description: 'Queue an unstake from the funding pool. Paid first-in first-out once the lockup has passed.',
    inputSchema: {
      type: 'object',
      properties: { shares: BASE_UNITS, idempotencyKey: IDEMPOTENCY },
      required: ['shares', 'idempotencyKey'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/funding/pool/unstake', args),
  },
  {
    name: 'cancel_funding_pool_unstake',
    operation: 'createFundingPoolUnstakeCancel',
    description: 'Cancel a queued unstake from the funding pool that has not been paid yet (the CBX stays staked).',
    inputSchema: { type: 'object', properties: { id: uuid('The id, from the matching get or list tool.') }, required: ['id'], additionalProperties: false },
    handler: ({ id }) => apiPost(`/v1/funding/pool/unstake/${encodeURIComponent(String(id))}/cancel`, {}),
  },
  {
    name: 'join_funding_pool_staking_waitlist',
    operation: 'createFundingPoolWaitlist',
    description:
      'While staking into the funding pool is not open: take a place in the staker waitlist, to be told when it opens. ' +
      'Moves no CBX.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/funding/pool/waitlist', {}),
  },
];
