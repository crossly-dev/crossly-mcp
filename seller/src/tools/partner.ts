/**
 * The white-label partner API, /v1/partner/* (docs/PARTNER-PLATFORM.md; SDK `createPartnerClient().partner`). These
 * tools work when CROSSLY_PAT is a partner key (`cpk_live_…`); a seller token gets 401 from every one of them.
 *
 * Left out on purpose: POST /v1/partner/connect-sessions/:id/cookies and /relay (upload-token auth, called by the
 * Connect SDKs inside the partner's app with a live marketplace session; a model never holds one).
 *
 * No `operation` yet: the routes are new and the generated operation table (src/generated, from the API's OpenAPI
 * emit) picks them up on the next `generate` run; then each tool names its operationId.
 */
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { ToolDef } from './types.js';

/** A path segment from a tool argument. */
const id = (v: unknown) => encodeURIComponent(String(v ?? ''));
const sellerId = { type: 'string', description: 'The managed seller id (from create/list).' } as const;

export const partnerTools: ToolDef[] = [
  {
    name: 'create_partner_seller',
    description:
      'Create a managed seller for this partner, or return the existing one: idempotent on externalId (the seller id in ' +
      "the partner's own system). country (ISO alpha-2) picks the region of the seller's proxy. Needs a partner key.",
    inputSchema: {
      type: 'object',
      properties: {
        externalId: {
          type: 'string',
          description:
            "The seller's id in the partner's own system. Idempotent key: the same value returns the same managed seller.",
        },
        email: { type: 'string', description: "The seller's email address (optional)." },
        name: { type: 'string', description: "The seller's display name (optional)." },
        country: {
          type: 'string',
          minLength: 2,
          maxLength: 2,
          description: "ISO 3166-1 alpha-2 country code, e.g. US. Picks the region of the seller's proxy.",
        },
      },
      required: ['externalId'],
      additionalProperties: false,
    },
    handler: (a) =>
      apiPost('/v1/partner/sellers', { externalId: a.externalId, email: a.email, name: a.name, country: a.country }),
  },
  {
    name: 'list_partner_sellers',
    description:
      "List the partner's managed sellers, newest first. Cursor pagination: pass pagination.nextCursor back.",
    inputSchema: {
      type: 'object',
      properties: {
        cursor: {
          type: 'string',
          description: 'pagination.nextCursor from the previous page; omit for the first page.',
        },
        limit: { type: 'number', minimum: 1, maximum: 100, description: 'Sellers per page, 1 to 100.' },
      },
      additionalProperties: false,
    },
    handler: (a) => apiGet('/v1/partner/sellers', { cursor: a.cursor, limit: a.limit }),
  },
  {
    name: 'get_partner_seller',
    description: 'One managed seller with its marketplace connections (platform, status) summary.',
    inputSchema: { type: 'object', properties: { sellerId }, required: ['sellerId'], additionalProperties: false },
    handler: (a) => apiGet(`/v1/partner/sellers/${id(a.sellerId)}`),
  },
  {
    name: 'set_partner_seller_suspended',
    description:
      'Suspend (true) or reactivate (false) a managed seller. While suspended its seller tokens answer 401 ' +
      'seller_suspended and its marketplace work stops; its proxy is kept.',
    inputSchema: {
      type: 'object',
      properties: {
        sellerId,
        suspended: { type: 'boolean', description: 'true suspends the seller, false reactivates it.' },
      },
      required: ['sellerId', 'suspended'],
      additionalProperties: false,
    },
    handler: (a) => apiPatch(`/v1/partner/sellers/${id(a.sellerId)}`, { suspended: a.suspended }),
  },
  {
    name: 'delete_partner_seller',
    description:
      'PERMANENTLY erase a managed seller and all its data (GDPR) and release its proxies; sends seller.deleted. ' +
      'Cannot be undone: confirm with the user first.',
    inputSchema: { type: 'object', properties: { sellerId }, required: ['sellerId'], additionalProperties: false },
    handler: (a) => apiDelete(`/v1/partner/sellers/${id(a.sellerId)}`),
  },
  {
    name: 'mint_partner_seller_token',
    description:
      'Mint a 15-minute seller token (cst_live_…) to call the seller API as this managed seller. scopes narrows it ' +
      '(omit for every scope a seller token may hold). The token is a secret: do not echo it back to the user.',
    inputSchema: {
      type: 'object',
      properties: {
        sellerId,
        scopes: {
          type: 'array',
          items: { type: 'string' },
          description: 'Scopes to narrow the token to; omit for every scope a seller token may hold.',
        },
      },
      required: ['sellerId'],
      additionalProperties: false,
    },
    handler: (a) =>
      apiPost(`/v1/partner/sellers/${id(a.sellerId)}/tokens`, Array.isArray(a.scopes) ? { scopes: a.scopes } : {}),
  },
  {
    name: 'create_partner_connect_session',
    description:
      "Open a connect session for a managed seller on one marketplace (leases the seller's proxy within the partner's " +
      "caps). The answer is handed to the partner's app (Connect SDK); it holds an upload token and a relay token, so " +
      'never show it to the user. accountId reconnects an account; newAccount adds another slot.',
    inputSchema: {
      type: 'object',
      properties: {
        sellerId,
        platform: { type: 'string', description: 'A Crossly platform id, e.g. poshmark, mercari, ebay.' },
        accountId: {
          type: 'string',
          description: 'An existing marketplace account id of this seller, to reconnect it.',
        },
        newAccount: {
          type: 'boolean',
          description: 'true adds another account slot for this platform instead of reusing one.',
        },
      },
      required: ['sellerId', 'platform'],
      additionalProperties: false,
    },
    handler: (a) =>
      apiPost(`/v1/partner/sellers/${id(a.sellerId)}/connect-sessions`, {
        platform: a.platform,
        accountId: a.accountId,
        newAccount: a.newAccount,
      }),
  },
  {
    name: 'get_partner_connect_session',
    description: "A connect session's status: open, uploaded, active (final), failed (final, with failure) or expired.",
    inputSchema: {
      type: 'object',
      properties: {
        sessionId: { type: 'string', description: 'The connect session id (from create_partner_connect_session).' },
      },
      required: ['sessionId'],
      additionalProperties: false,
    },
    handler: (a) => apiGet(`/v1/partner/connect-sessions/${id(a.sessionId)}`),
  },
  {
    name: 'get_partner_usage',
    description:
      "The partner's daily usage rows (mas, leased_proxy, extra_slots, server_exec_calls, ai_calls_crossly, " +
      'relay_bytes, connect_sessions) and month-to-date monthly active sellers. from/to: YYYY-MM-DD, UTC.',
    inputSchema: {
      type: 'object',
      properties: {
        from: { type: 'string', description: 'First day, YYYY-MM-DD (UTC).' },
        to: { type: 'string', description: 'Last day, YYYY-MM-DD (UTC).' },
      },
      additionalProperties: false,
    },
    handler: (a) => apiGet('/v1/partner/usage', { from: a.from, to: a.to }),
  },
  {
    name: 'get_partner_webhook',
    description: "The partner's webhook URL and whether a signing secret is set (the secret itself is never returned).",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/partner/webhook'),
  },
  {
    name: 'set_partner_webhook',
    description:
      'Set (public https) or clear (null) the partner webhook URL. The first URL also returns the signing secret, once.',
    inputSchema: {
      type: 'object',
      properties: {
        url: { type: ['string', 'null'], description: 'The public https webhook URL, or null to clear the webhook.' },
      },
      required: ['url'],
      additionalProperties: false,
    },
    handler: (a) => apiPut('/v1/partner/webhook', { url: a.url }),
  },
  {
    name: 'rotate_partner_webhook_secret',
    description:
      'Replace the webhook signing secret. The old one stops at once, so the partner must deploy the new one right ' +
      'away: confirm with the user first. The new secret is returned once.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/partner/webhook/rotate-secret', {}),
  },
  // PUT /v1/partner/ai-key is not a tool: its body is a live AI provider key, and tool arguments are logged and
  // replayed (KNOWN_NO_MCP in packages/api/src/__tests__/v1-parity.test.ts).
];
