/**
 * Policies rebuild (spec PO) tools beside the preset CRUD in policy-presets.ts: one policy's full detail, the
 * accounts a policy can apply to, setting where it applies, duplicating it, and Policies › General (vacation).
 */
import { apiGet, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const PRESET_ID = {
  type: 'string',
  description:
    'UUID of the policy preset, from list_policy_presets (any kind: shipping, return, payment or pricing). 404 when it is not yours.',
};

const MODE_PROSE =
  '"push" = Crossly sends this policy to the account, mapped field by field to the closest thing the marketplace has; ' +
  '"marketplace" = leave the marketplace\'s own setting alone (on eBay, optionally name one of the account\'s own ' +
  'business policies with marketplacePolicyId); "off" = do not apply (pricing policies only; a listing kind rejects it).';

export const policyDetailTools: ToolDef[] = [
  {
    name: 'get_policy_preset',
    operation: 'getPolicyPreset',
    description:
      'One policy preset in full: the row (summary, incomplete, listingCount), how many listings use it, and for every ' +
      'connected account where it applies — the stored row if any, what happens now (`resolved` mode and its source), ' +
      "whether it is that account's default, and `translation`: what that marketplace receives for each policy field " +
      '(sent / its own setting / enforced at Crossly checkout / not sent). Plus its history (created, updated, renamed, ' +
      'default, applications, duplicated, imported) with revisions. Read this before set_policy_applications.',
    inputSchema: {
      type: 'object',
      properties: { id: PRESET_ID, ...STOREFRONT_ID_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeGet(`/v1/policy-presets/${encodeURIComponent(args.id as string)}`, { storefrontId: args.storefrontId }),
  },
  {
    name: 'list_policy_accounts',
    operation: 'listPolicyPresetAccounts',
    description:
      'Every connected marketplace account a policy can apply to: { platform, platformName, accountSlot (cookie-track ' +
      'slot, null for an API account), connectionId (API account id, null for cookie-track), label, managedPlatform, ' +
      'listsMarketplacePolicies (true = you may pick one of its own policies, i.e. eBay) }. Use these to build ' +
      'set_policy_applications rows.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/policy-presets/accounts'),
  },
  {
    name: 'set_policy_applications',
    operation: 'updatePolicyPresetApplication',
    description:
      'Set where a policy applies, account by account (PUT, up to 200 rows; returns the updated detail like ' +
      'get_policy_preset). ' +
      MODE_PROSE +
      ' isDefault=true makes it the default of its kind for that account ' +
      '(listings there that pick no policy get it; replaces another default) — not allowed for pricing. A pricing row ' +
      'is per platform + accountSlot (connectionId is ignored) and a second pricing policy on the same platform / ' +
      'account / category scope is refused with 409 (details.conflictPresetId). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: PRESET_ID,
        applications: {
          type: 'array',
          maxItems: 200,
          description:
            'One row per account to set. Each: { platform (e.g. "ebay"), accountSlot? (cookie-track account slot, 1 = ' +
            'first; null with no connectionId = every account on the platform), connectionId? (API account uuid from ' +
            'list_policy_accounts), mode ("push" | "marketplace" | "off"), isDefault? (boolean), marketplacePolicyId? ' +
            'and marketplacePolicyName? (eBay with mode "marketplace" only: one of the account\'s business policies) }.',
          items: {
            type: 'object',
            properties: {
              platform: { type: 'string', description: 'Platform id, e.g. "ebay", "poshmark".' },
              accountSlot: {
                type: ['integer', 'null'],
                description: 'Cookie-track account slot (1 = first); null = every account.',
              },
              connectionId: {
                type: ['string', 'null'],
                description: 'API-track account id (uuid) from list_policy_accounts.',
              },
              mode: { type: 'string', enum: ['push', 'marketplace', 'off'], description: MODE_PROSE },
              isDefault: { type: 'boolean', description: 'Default of this kind for the account. Not for pricing.' },
              marketplacePolicyId: {
                type: ['string', 'null'],
                description: 'eBay business policy id (mode "marketplace" only).',
              },
              marketplacePolicyName: {
                type: ['string', 'null'],
                description: 'Its readable name, shown back in the detail.',
              },
            },
            required: ['platform', 'mode'],
            additionalProperties: false,
          },
        },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'applications'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, applications } = args as {
        id: string;
        idempotencyKey?: string;
        applications: unknown[];
      };
      return storeSend(
        'PUT',
        `/v1/policy-presets/${encodeURIComponent(id)}/applications`,
        { applications, storefrontId: (args as Record<string, unknown>).storefrontId },
        idempotencyKey,
      );
    },
  },
  {
    name: 'duplicate_policy_preset',
    operation: 'createPolicyPresetDuplicate',
    description:
      'Copy a policy preset (same kind and body, a "(copy)" name, never the default, no account rows). Returns the new ' +
      'preset (201); edit it with update_policy_preset and place it with set_policy_applications. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { id: PRESET_ID, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend(
        'POST',
        `/v1/policy-presets/${encodeURIComponent(args.id as string)}/duplicate`,
        { storefrontId: args.storefrontId },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'get_general_policies',
    operation: 'getPolicyGeneral',
    description:
      'Policies › General: vacation mode — { enabled, message, startsAt, endsAt, startedAt, scope ("all" = every ' +
      'account, "accounts" = only `accounts`), accounts [{ platform, accountSlot }], actions { closeShop, ' +
      'pauseAutomations, autoReply, pushToMarketplaces }, scheduled (on with a future start) }.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/policies/general'),
  },
  {
    name: 'set_general_policies',
    operation: 'updatePolicyGeneral',
    description:
      'Save vacation mode (Policies › General): on now or scheduled (startsAt in the future), everywhere or on chosen ' +
      'accounts, the message buyers see, and what it does while on. Returns { vacation, platforms } where platforms is ' +
      "what each marketplace's own vacation mode answered. Poshmark, Depop and Grailed need an end; left blank it ends " +
      '30 days after it starts. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        enabled: { type: 'boolean', description: 'Vacation on (now, or from startsAt) or off.' },
        message: {
          type: ['string', 'null'],
          maxLength: 2000,
          description: 'Shown on the closed shop and sent as the auto-reply. null clears it.',
        },
        startsAt: { type: ['string', 'null'], description: 'ISO 8601 datetime to start; null = from now.' },
        endsAt: { type: ['string', 'null'], description: 'ISO 8601 datetime to end; must be after startsAt.' },
        scope: {
          type: 'string',
          enum: ['all', 'accounts'],
          description: '"all" = every connected account; "accounts" = only the ones in `accounts` (at least one).',
        },
        accounts: {
          type: 'array',
          description: 'With scope "accounts": [{ platform, accountSlot (1 = first account) }].',
          items: {
            type: 'object',
            properties: {
              platform: { type: 'string', description: 'Platform id, e.g. "poshmark".' },
              accountSlot: {
                type: 'integer',
                minimum: 1,
                description: 'The account slot on that platform (1 = first).',
              },
            },
            required: ['platform', 'accountSlot'],
            additionalProperties: false,
          },
        },
        actions: {
          type: 'object',
          description:
            'What vacation does (a key left out stays on): closeShop (Crossly checkout refuses orders, the store shows ' +
            'the message), pauseAutomations (scheduled rules wait), autoReply (new buyer messages get the message), ' +
            "pushToMarketplaces (turn on each marketplace's own vacation / away mode).",
          properties: {
            closeShop: { type: 'boolean', description: 'Close your Crossly shop.' },
            pauseAutomations: { type: 'boolean', description: 'Pause automations.' },
            autoReply: { type: 'boolean', description: 'Auto-reply to buyers.' },
            pushToMarketplaces: { type: 'boolean', description: 'Turn on marketplace vacation modes.' },
          },
          additionalProperties: false,
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['enabled'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...vacation } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut('/v1/policies/general', { vacation }, idempotencyKey);
    },
  },
];
