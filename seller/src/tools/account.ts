import { apiDelete, apiGet, apiPatch, apiPost, apiPut, STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const accountTools: ToolDef[] = [
  // ── Identity ──────────────────────────────────────────────────────
  {
    name: 'get_me',
    operation: 'getMe',
    description:
      'Identity check — returns { userId, email, displayName, subscriptionTier, subscriptionStatus, patPrefix, ' +
      'scopes }. Use this to confirm the PAT works and see which scopes it carries before calling scoped tools.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/me'),
  },
  {
    name: 'get_identity_verification',
    operation: 'getAccountIdentityVerification',
    description:
      "The account's ONE identity verification (photo ID + selfie, Stripe Identity) — the same status payouts, " +
      'precious metals, rentals, Vault Markets and age-restricted checkout read. Returns { status (unverified | ' +
      'requires_input | processing | verified | canceled), verified, verifiedAt, verifiedName, ageVerified, message, ' +
      'lastError, attempts }. requires_input with a lastError { code, reason } means the last try failed and the person ' +
      'can try again on the same link (start_identity_verification returns it); processing means it is being reviewed. ' +
      'Neither is a decline: only canceled is. Read message to the user when present.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/account/identity-verification'),
  },
  {
    name: 'start_identity_verification',
    operation: 'createAccountIdentityVerificationStart',
    description:
      'Start the account identity check and get a Stripe-hosted URL. Nothing is verified until the PERSON opens the ' +
      'link and completes it with their own ID — hand them the URL, never open or fill it yourself. Returns ' +
      'alreadyVerified:true when there is nothing to do.',
    inputSchema: {
      type: 'object',
      properties: {
        returnPath: { type: 'string', description: 'Crossly path to come back to, e.g. /hub/payouts. Optional.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/account/identity-verification/start', args as Record<string, unknown>),
  },
  {
    name: 'get_membership',
    operation: 'getMembership',
    description:
      "The caller's Crossly One membership — returns { tier: 'classic'|'pro'|null, active, startedAt, endsAt, " +
      'benefits }. `benefits` carries the concrete per-tier perks (drop-fee discount, CBX withdrawal-fee discount, ' +
      'native-label-at-cost shipping, early-access window, auto-bump). Null tier means not a member.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/membership'),
  },
  {
    name: 'update_profile',
    operation: 'updateMe',
    description:
      "Update the authenticated user's profile (currently just displayName). Pass an idempotencyKey on retries.",
    inputSchema: {
      type: 'object',
      properties: {
        displayName: {
          type: 'string',
          maxLength: 120,
          description:
            'New display name for the account, max 120 characters. This is the ONLY profile field the endpoint ' +
            'accepts — email, password and subscription are changed elsewhere. It is also the only field, so ' +
            'calling with nothing but an idempotencyKey returns 400 no_changes.',
        },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPatch('/v1/me', body, idempotencyKey);
    },
  },

  // ── Notifications and sign-in ────────────────────────────────────
  {
    name: 'get_notification_preferences',
    operation: 'getAccountNotificationPreference',
    description:
      'Which notifications reach the person, per event and channel. Returns { channels: [email, push, inApp], ' +
      'groups: [{ id, label, description, events: [{ id, label, description, defaultOn, channels: { email, push, ' +
      'inApp } }] }] }. push covers the phone, the browser and Telegram; inApp is the bell in the dashboard.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/account/notification-preferences'),
  },
  {
    name: 'update_notification_preferences',
    operation: 'updateAccountNotificationPreference',
    description:
      'Turn notifications on or off per event and channel. Pass one change, or every event x channel of a group to ' +
      'turn the whole group on or off. Event ids come from get_notification_preferences. Returns the new view. ' +
      'Only change what the person asked for. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        changes: {
          type: 'array',
          minItems: 1,
          description: 'The switches to set: one { eventId, channel (email, push or inApp), on } per event x channel.',
          items: {
            type: 'object',
            properties: {
              eventId: { type: 'string', description: 'An event id, e.g. sale, offer, message.' },
              channel: { type: 'string', enum: ['email', 'push', 'inApp'] },
              on: { type: 'boolean' },
            },
            required: ['eventId', 'channel', 'on'],
            additionalProperties: false,
          },
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['changes'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut('/v1/account/notification-preferences', body, idempotencyKey);
    },
  },
  {
    name: 'get_sign_in_identity',
    operation: 'getAccountSignInIdentity',
    description:
      'How the person signs in, read at Atlas: { available, provider: "Atlas", linkedProviders (Google, Apple, …), ' +
      'hasPassword, passkeys, twoStep }. available:false means Atlas could not be asked; say so rather than guess.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/account/sign-in-identity'),
  },

  // ── Deletion lifecycle ───────────────────────────────────────────────────
  {
    name: 'get_account_deletion_status',
    operation: 'getAccountDeletionStatus',
    description:
      'Get the currently-pending account deletion request, if any. Returns { pending: { id, requestedAt, ' +
      'scheduledFor, pausedAt, pauseReason, listingCount, inventoryCount } | null }. pausedAt set means the deletion ' +
      'was paused because the account was used after the request: nothing is deleted until ' +
      'reconfirm_account_deletion. Use this before request_account_deletion to surface an existing pending request.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/account/deletion-status'),
  },
  {
    name: 'get_account_closure_checklist',
    operation: 'getAccountClosureChecklist',
    description:
      'What closing the account will and will not do — read it before request_account_deletion. Returns ' +
      '{ liveListings: { listings, copies, byPlatform, listingIds }, automations: { rules, workflows, ' +
      'scheduledPublishes }, subscriptions, blockers }. Closing does NOT delist marketplace listings: pass ' +
      'liveListings.listingIds to bulk_delist_listings first to take them down everywhere. Automations pause the ' +
      'moment deletion is requested; subscriptions end at their current period end. Any blocker refuses the request.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/account/closure-checklist'),
  },
  {
    name: 'request_account_deletion',
    operation: 'createAccountRequestDeletion',
    description:
      'Schedule account deletion after a grace period (default 30 days, configured by the deployment). Returns ' +
      '{ id, scheduledFor, graceDays, subscriptionsEnding }. From that moment every automation rule, workflow and ' +
      'scheduled publish is paused, and each paid subscription is set to end at its current period end (both undone ' +
      'by cancel_account_deletion). Marketplace listings are NOT delisted — see get_account_closure_checklist. ' +
      "Requires confirmEmail: the account's own email address, typed by the person (ask them; never infer it). " +
      'The seller is emailed at once, 7 days and 1 day before. If the account is used more than 24 h after the ' +
      'request the deletion pauses until reconfirm_account_deletion. ' +
      '409s if a deletion is already pending — cancel it first or just surface the existing schedule. Pass an ' +
      'idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        confirmEmail: {
          type: 'string',
          maxLength: 320,
          description: "The account's email address, as the person typed it.",
        },
        reason: { type: 'string', maxLength: 1000, description: 'Optional reason captured in audit log.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/account/request-deletion', body, idempotencyKey);
    },
  },
  {
    name: 'reconfirm_account_deletion',
    operation: 'createAccountReconfirmDeletion',
    description:
      'Confirm again a deletion that was paused because the account was used after the request (pausedAt in ' +
      'get_account_deletion_status). Requires confirmEmail, typed by the person. Reschedules it 7 days out, with ' +
      'both reminder emails. 409s when there is no paused deletion. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        confirmEmail: {
          type: 'string',
          maxLength: 320,
          description: "The account's email address, as the person typed it.",
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['confirmEmail'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/account/reconfirm-deletion', body, idempotencyKey);
    },
  },
  {
    name: 'cancel_account_deletion',
    operation: 'createAccountCancelDeletion',
    description:
      'Cancel the currently-pending account deletion. 404s if there is none. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { ...IDEMPOTENCY_PROP },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/account/cancel-deletion', {}, args.idempotencyKey as string | undefined),
  },
  {
    name: 'logout_all_sessions',
    operation: 'createAccountLogoutAll',
    description:
      'Revoke every active browser auth session for this user. The PAT itself is NOT revoked — only cookie-backed ' +
      'browser sessions. Returns { ok, revokedCount }. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { ...IDEMPOTENCY_PROP },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/account/logout-all', {}, args.idempotencyKey as string | undefined),
  },

  // ── Auth sessions ────────────────────────────────────────────────────────
  {
    name: 'list_auth_sessions',
    operation: 'listAuthSessions',
    description:
      "List, search and filter this user's sign-in sessions (the same list as Settings > Security > All sessions). " +
      'Each row carries { id, device, deviceType, ipAddress, location, createdAt, lastActiveAt, expiresAt, status, ' +
      'signedInWith, twoStep, source, isCurrent }. Paged: { data, pagination: { page, limit, total, totalPages }, ' +
      'meta: { counts } }. `isCurrent` is always false on PAT calls (a token is not a browser session).',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Matches device, browser, IP address, place and sign-in method.' },
        status: { type: 'string', enum: ['active', 'expired', 'all'], description: 'Default active.' },
        deviceType: {
          type: 'string',
          enum: ['all', 'desktop', 'mobile', 'tablet', 'app', 'unknown'],
          description: 'Only sessions on this kind of device (app = the Crossly apps; unknown = not recognised). Default all.',
        },
        from: { type: 'string', description: 'Last active on or after this day, YYYY-MM-DD.' },
        to: { type: 'string', description: 'Last active on or before this day, YYYY-MM-DD.' },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Sessions per page, 1-100.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/auth/sessions', args as Record<string, unknown>),
  },
  {
    name: 'sign_out_auth_sessions',
    operation: 'createAuthSessionSignOut',
    description:
      'Sign out several sessions at once: 1-100 ids from list_auth_sessions. Returns { signedOut, notFound, failed }; ' +
      'retry the failed ones. The PAT itself is not revoked. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionIds: {
          type: 'array',
          minItems: 1,
          maxItems: 100,
          items: { type: 'string' },
          description: 'The session ids to sign out (from list_auth_sessions), 1-100.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['sessionIds'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        '/v1/auth/sessions/sign-out',
        { sessionIds: args.sessionIds },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'revoke_all_auth_sessions',
    operation: 'deleteAuthSession',
    description:
      'Mass-revoke every active browser auth session for this user (mirrors logout_all_sessions but expressed as a ' +
      'DELETE on the collection). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: { ...IDEMPOTENCY_PROP },
      additionalProperties: false,
    },
    handler: (args) => apiDelete('/v1/auth/sessions', args.idempotencyKey as string | undefined),
  },
  {
    name: 'revoke_auth_session',
    operation: 'deleteAuthSessionBySessionId',
    description:
      'Revoke a single browser auth session by id. Use list_auth_sessions to find the id. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: {
          type: 'string',
          description:
            'Id of the session to revoke (an Atlas `sess_…` id, or an old session uuid), taken from the `id` field of list_auth_sessions. This is ' +
            'a cookie-backed browser session, not a PAT — revoking it cannot lock this token out, and delete_pat is ' +
            'what revokes a token. `isCurrent` is always false on PAT calls, so you cannot tell "this session" apart ' +
            'here; revoke_all_auth_sessions is the all-at-once form.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['sessionId'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiDelete(
        `/v1/auth/sessions/${encodeURIComponent(args.sessionId as string)}`,
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'list_plans',
    operation: 'listBillingPlans',
    description:
      'List the Crossly plans (free, starter, pro, business, scale) with their prices, limits and features. Prices are ' +
      'whole USD and are the Stripe Prices checkout charges (monthlyUsd, yearlyUsd). A null limit means no cap; ' +
      'limits.teamMode says which plan includes team (VA) mode. Read this before start_plan_upgrade to tell the user ' +
      'what an upgrade costs. Needs no scope.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/billing/plans'),
  },
  {
    name: 'list_app_listing_allowances',
    operation: 'listBillingAppAllowances',
    description:
      'List the listing allowances the user has through OAuth apps: for each app staff granted one, how many listings they ' +
      "hold through it (used of limit, counted separately from the plan's monthly items) and the platforms it is scoped to " +
      '(e.g. "N of 10,000 managed by Infinity", only on Crossly Shop; limitPeriod monthly resets each month). Apps with limitMode ' +
      'shared count toward the plan instead. Listings an app creates inside a separate allowance and scope do not use the plan quota. Requires inventory:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/billing/app-allowances'),
  },
  {
    name: 'get_billing_usage',
    operation: 'getBillingUsage',
    description:
      "A store's Crossly plan and its usage against the plan's limits: for each metered limit (items this month, " +
      'crossposts this month, automation rules, AI enhancements, photo scans, marketplace accounts) the used count, ' +
      'the limit (null = no cap), atLimit/overLimit, the cheapest plan that raises it (upgradeTier) and when a monthly ' +
      'count resets. Every store has its own plan; pooled=true means one plan covers several stores (coveredStoreCount) ' +
      'and its limits are shared, so used is the sum across them. Read this before start_plan_upgrade to say what an ' +
      "upgrade would unlock. Requires inventory:read; a teammate's token needs a billing grant on that store.",
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/billing/usage', args),
  },
  {
    name: 'get_billing_usage_policy',
    operation: 'getBillingUsagePolicy',
    description:
      "What a store does when a monthly plan limit (items, crossposts, AI enhancements, photo scans) reaches 100%: " +
      'atLimit=notify (the seller is told at 75%, 90% and 100%; nothing else changes) or pause_low_priority ' +
      '(workflows tagged low-priority wait until the count resets or the limit goes up). pausedUntil is set while they ' +
      'are held, with the limit that caused it in pausedBy. Requires inventory:read.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/billing/usage-policy', args),
  },
  {
    name: 'set_billing_usage_policy',
    operation: 'updateBillingUsagePolicy',
    description:
      "Set what a store does at 100% of a monthly plan limit, only when the user asked for it: notify (tell them " +
      'only) or pause_low_priority (hold workflows tagged low-priority until the count resets or the plan raises the ' +
      'limit). Moves no money. Switching to notify releases a hold at once. Requires billing:write.',
    inputSchema: {
      type: 'object',
      properties: {
        atLimit: {
          type: 'string',
          enum: ['notify', 'pause_low_priority'],
          description: 'notify = tell me only; pause_low_priority = also hold workflows tagged low-priority.',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['atLimit'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend('PUT', '/v1/billing/usage-policy', {
        atLimit: args.atLimit as string,
        ...(typeof args.storefrontId === 'string' ? { storefrontId: args.storefrontId } : {}),
      }),
  },
  {
    name: 'list_invoices',
    operation: 'listBillingInvoices',
    description:
      "List a store's plan invoices, newest first: number, status, amount (integer cents in currency), date and the " +
      "hosted and PDF links. Only that store's plan, never the account's other subscriptions. Filter by status, date " +
      'range (from/to, YYYY-MM-DD inclusive), amount range in cents (min/max) or part of the invoice number (q). Paged: ' +
      'pass meta.nextCursor as cursor for the next page; null means the last page. Requires billing:write (seller ' +
      'tokens only).',
    inputSchema: {
      type: 'object',
      properties: {
        status: {
          type: 'string',
          enum: ['draft', 'open', 'paid', 'uncollectible', 'void'],
          description:
            "Stripe's invoice status: draft (not finalised yet), open (finalised and awaiting payment), paid, " +
            'uncollectible (payment given up on) or void (cancelled, never owed).',
        },
        from: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Earliest invoice date, YYYY-MM-DD.' },
        to: { type: 'string', pattern: '^\\d{4}-\\d{2}-\\d{2}$', description: 'Latest invoice date, YYYY-MM-DD.' },
        min: { type: 'integer', minimum: 0, description: 'Smallest amount, in cents.' },
        max: { type: 'integer', minimum: 0, description: 'Largest amount, in cents.' },
        q: { type: 'string', maxLength: 80, description: 'Part of the invoice number.' },
        cursor: { type: 'string', maxLength: 200, description: 'meta.nextCursor of the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Page size (default 25).' },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/billing/invoices', args),
  },
  {
    name: 'get_shop_selling_limit',
    operation: 'getShopLimit',
    description:
      "The user's Crossly Shop selling limit: how many live + scheduled Crossly Shop listings they may hold and their " +
      'total listed value (US cents), used of limit, remaining, per store, the level (new, building, established, ' +
      'trusted), where each number comes from, and the next step to raise it. Shared by all their stores; selling frees ' +
      'space at once. A Crossly Shop publish that does not fit fails with 409 shop_selling_limit_reached. Read this ' +
      'before publishing many listings to Crossly Shop. Requires listings:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/shop-limits'),
  },
  {
    name: 'request_shop_limit_increase',
    operation: 'createShopLimitRequest',
    description:
      'Ask Crossly for a higher Crossly Shop selling limit, on their behalf and only when they asked for it. One ' +
      'pending request at a time. Approved instantly when their last 90 days are clean and each number is at most ' +
      'twice the current limit; otherwise staff review it. Requires listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        listings: { type: 'integer', minimum: 0, description: 'Live listings they need (total, not extra).' },
        valueCents: { type: 'integer', minimum: 0, description: 'Total listed value they need, in US cents.' },
        reason: { type: 'string', minLength: 10, description: 'What they plan to list, in their words.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['reason'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(
        '/v1/shop-limits/requests',
        {
          reason: args.reason as string,
          ...(args.listings != null ? { listings: args.listings as number } : {}),
          ...(args.valueCents != null ? { valueCents: args.valueCents as number } : {}),
        },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'start_plan_upgrade',
    operation: 'createBillingUpgrade',
    description:
      "Start an upgrade of a store's Crossly plan to a HIGHER tier. Returns a Stripe Checkout link — this " +
      'charges nothing and the person must complete the payment themselves. Downgrades ' +
      'and cancellation are not available here; they stay with the account owner. ' +
      'Every store has its own plan (storefrontId; omitted = the default store). A store already on a plan is ' +
      'refused with 409 (they change it in Settings > Billing); a store sharing a grandfathered plan can set ' +
      'separate=true to take its own. Requires billing:write. Give the user the link rather than implying it is done.',
    inputSchema: {
      type: 'object',
      properties: {
        tier: {
          type: 'string',
          enum: ['starter', 'pro', 'business', 'scale'],
          description:
            'Plan to upgrade TO. "starter" is the cheapest paid plan, "pro" sits above it, then "business" (10,000 listings) and "scale" (100,000 listings), the top ' +
            "self-serve plan. The target must rank strictly above the account's current tier (ranking: free < " +
            'starter < pro < business < scale/enterprise) — a sideways or downward move is refused, as is any ' +
            'move off an unrecognised current tier. "enterprise" is not selectable here.',
        },
        interval: {
          type: 'string',
          enum: ['monthly', 'yearly'],
          description:
            'Billing period of the Stripe subscription: "monthly" (the default when omitted) bills every month, ' +
            '"yearly" bills once a year and maps to the tier\'s separate annual price. If that annual price is not ' +
            'configured for the deployment the call fails with a validation error rather than falling back to monthly.',
        },
        separate: {
          type: 'boolean',
          description: 'The store shares a grandfathered plan with other stores and should get its own plan instead.',
        },
        ...STOREFRONT_ID_PROP,
      },
      required: ['tier'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend('POST', '/v1/billing/upgrade', {
        tier: args.tier as string,
        ...(args.interval ? { interval: args.interval as string } : {}),
        ...(args.separate === true ? { separate: true } : {}),
        ...(typeof args.storefrontId === 'string' ? { storefrontId: args.storefrontId } : {}),
      }),
  },
];
