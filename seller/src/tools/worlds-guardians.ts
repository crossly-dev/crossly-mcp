import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Crossly Carnival Mature (18+; 17+ in the US and Canada), parental controls, the content-rating
 * questionnaire and the monthly transparency report (docs/creator/00-DECISIONS
 * §6, 07-SAFETY §2, §5.4, §7). Mature needs a birth month of 17+, an
 * ID-verified age, the opt-in, a region that allows it and no parental
 * controls. Parental changes need the parent's PIN: ask the user for it,
 * never guess or store it.
 */
const CHILD = { type: 'string', format: 'uuid', description: 'The linked account (from list_worlds_parental_children).' } as const;
const PIN = { type: 'string', pattern: '^\\d{4,8}$', description: 'The parent PIN (4-8 digits) — ask the user; never guess it.' } as const;

export const worldsGuardiansTools: ToolDef[] = [
  {
    name: 'get_worlds_mature_status',
    operation: 'getWorldMature',
    description: 'Mature (18+; 17+ in the US and Canada) for this account: eligible or not, the steps still to take in order (birth month, ID check, opt-in; too young, region, parental controls and safety holds cannot be fixed by the user), and the ID age check status.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/mature', {}),
  },
  {
    name: 'set_worlds_show_mature',
    operation: 'updateWorldMature',
    description: 'Switch "Show Mature experiences" on or off for this account. Turning it on is refused while a final step blocks; it never skips the ID check. Confirm with the user first.',
    inputSchema: { type: 'object', properties: { showMature: { type: 'boolean', description: 'true to show Mature experiences, false to hide them.' } }, required: ['showMature'], additionalProperties: false },
    handler: (args) => apiPut('/v1/worlds/mature', args),
  },
  {
    name: 'start_worlds_mature_verification',
    operation: 'createWorldMatureVerify',
    description: 'Start the ID check Mature needs (Stripe Identity: photo ID + selfie; the date of birth is read off the ID). Returns a URL the user opens, or alreadyVerified.',
    inputSchema: { type: 'object', properties: { returnPath: { type: 'string', pattern: '^/', description: 'Crossly path to come back to afterwards (default the Mature settings page).' } }, additionalProperties: false },
    handler: (args) => apiPost('/v1/worlds/mature/verify', args),
  },
  {
    name: 'get_worlds_parental_link',
    operation: 'getWorldParentalMe',
    description: 'This account\'s parent link: none, pending (an invite is out) or active (the parent\'s name and the limits they set).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/parental/me', {}),
  },
  {
    name: 'create_worlds_parent_invite',
    operation: 'createWorldParentalInvite',
    description: 'An under-18 account asks for a parent: returns a one-time code (72 hours) the parent enters while signed in to their own account. Replaces any pending code.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/worlds/parental/invite', {}),
  },
  {
    name: 'withdraw_worlds_parent_invite',
    operation: 'deleteWorldParentalInvite',
    description: 'Withdraw this account\'s pending parent invite.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiDelete('/v1/worlds/parental/invite'),
  },
  {
    name: 'accept_worlds_parent_invite',
    operation: 'createWorldParentalAccept',
    description: 'Accept a child\'s invite as the parent and set the PIN that protects every later change. The parent must be an ID-verified adult (18+ by the date of birth on the ID).',
    inputSchema: {
      type: 'object',
      properties: { code: { type: 'string', maxLength: 40, description: 'The code from the child\'s account (ABCD-EFGH-JKLM).' }, pin: PIN },
      required: ['code', 'pin'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/worlds/parental/accept', args),
  },
  {
    name: 'list_worlds_parental_children',
    operation: 'listWorldParentalChildren',
    description: 'Accounts this user is the linked parent of: limits (max rating, chat, monthly spend), spend this month and the last 7 days of playtime per experience.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/parental/children', {}),
  },
  {
    name: 'get_worlds_parental_child',
    operation: 'getWorldParentalChildren',
    description: 'One linked account with its limits, spend this month and playtime per experience over the last N days.',
    inputSchema: { type: 'object', properties: { childId: CHILD, days: { type: 'integer', minimum: 1, maximum: 90, description: 'Days of playtime (default 7).' } }, required: ['childId'], additionalProperties: false },
    handler: (args) => {
      const { childId, ...q } = args as { childId: string; days?: number };
      return apiGet(`/v1/worlds/parental/children/${childId}`, q);
    },
  },
  {
    name: 'set_worlds_parental_controls',
    operation: 'updateWorldParentalChildren',
    description: 'Change a linked account\'s limits with the parent PIN. Enforced server-side at join, in chat, at the purchase prompt and at checkout. Mature is never allowed on a linked account.',
    inputSchema: {
      type: 'object',
      properties: {
        childId: CHILD,
        pin: PIN,
        maxRating: { type: 'string', enum: ['everyone', 'teen'], description: 'Highest rating the account may see and join.' },
        chat: { type: 'string', enum: ['on', 'friends', 'off'], description: 'Chat in experiences: on, friends only, or off.' },
        monthlySpendLimitCents: { type: ['integer', 'null'], minimum: 0, maximum: 100000, description: 'Crossly Carnival purchases per calendar month in cents; 0 = no purchases, null = no limit.' },
      },
      required: ['childId', 'pin'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { childId, pin, ...settings } = args as { childId: string; pin: string } & Record<string, unknown>;
      return apiPatch(`/v1/worlds/parental/children/${childId}`, { pin, settings });
    },
  },
  {
    name: 'change_worlds_parent_pin',
    operation: 'createWorldParentalChildrenPin',
    description: 'Change the parent PIN for a linked account. Five wrong PINs lock changes for 15 minutes.',
    inputSchema: { type: 'object', properties: { childId: CHILD, pin: PIN, newPin: { ...PIN, description: 'The new PIN (4-8 digits, not a run like 1234 or one digit repeated).' } }, required: ['childId', 'pin', 'newPin'], additionalProperties: false },
    handler: (args) => {
      const { childId, ...body } = args as { childId: string; pin: string; newPin: string };
      return apiPost(`/v1/worlds/parental/children/${childId}/pin`, body);
    },
  },
  {
    name: 'unlink_worlds_parental_child',
    operation: 'createWorldParentalChildrenUnlink',
    description: 'Remove the parent link (and all its limits) with the parent PIN. Confirm with the user first.',
    inputSchema: { type: 'object', properties: { childId: CHILD, pin: PIN }, required: ['childId', 'pin'], additionalProperties: false },
    handler: (args) => {
      const { childId, ...body } = args as { childId: string; pin: string };
      return apiPost(`/v1/worlds/parental/children/${childId}/unlink`, body);
    },
  },
  {
    name: 'get_worlds_rating_questionnaire',
    operation: 'getWorldRatingQuestionnaire',
    description: 'The content-rating questionnaire (IARC-aligned): every question and choice, the three ratings (Everyone, Teen 13+, Mature 17+), what is never allowed on Crossly, and the regions where Mature is restricted.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/rating/questionnaire', {}),
  },
  {
    name: 'compute_worlds_rating',
    operation: 'createWorldRatingCompute',
    description: 'Rate questionnaire answers exactly as publishing does: returns the rating (null when refused), the reasons, content descriptors, interactive notices and refusals. Writes nothing.',
    inputSchema: {
      type: 'object',
      properties: { answers: { type: 'object', description: 'Answers keyed by question (see get_worlds_rating_questionnaire); include version: 2.' } },
      required: ['answers'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/worlds/rating/compute', args),
  },
  {
    name: 'list_worlds_transparency_reports',
    operation: 'listWorldTransparency',
    description: 'Published monthly Crossly Carnival transparency reports, newest first (totals of reports, actions, appeals).',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/worlds/transparency', {}),
  },
  {
    name: 'get_worlds_transparency_report',
    operation: 'getWorldTransparency',
    description: 'One month\'s transparency report: reports by reason and source, decisions and median time to decide, actions by kind and issuer, appeals and overturn rate, publish reviews, second reviews of creator bans. Counts only.',
    inputSchema: { type: 'object', properties: { month: { type: 'string', pattern: '^\\d{4}-(0[1-9]|1[0-2])$', description: 'The month, YYYY-MM.' } }, required: ['month'], additionalProperties: false },
    handler: (args) => {
      const { month } = args as { month: string };
      return apiGet(`/v1/worlds/transparency/${month}`, {});
    },
  },
];
