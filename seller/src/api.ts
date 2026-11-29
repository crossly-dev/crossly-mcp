/**
 * Thin facade over @crossly/sdk for the tool handlers.
 *
 * Every tool calls one of `apiGet` / `apiPost` / `apiPatch` / `apiDelete`
 * with a raw path; we delegate to the SDK's escape-hatch `raw.request` so
 * the SDK owns auth, timeouts, fetch impl, error envelope, and the
 * `Idempotency-Key` header. Tool files don't need to know.
 *
 * Re-exporting these wrapper functions instead of asking each tool to talk
 * directly to the SDK keeps the diff minimal — adding/removing endpoints
 * doesn't ripple through.
 */
import { createClient, type CrosslyClient, CrosslyConfigError } from '@crossly/sdk';

import { isAcceptedSellerToken, SELLER_TOKEN_REQUIRED } from './token.js';

const PAT = process.env.CROSSLY_PAT;
const BASE_URL = process.env.CROSSLY_API_BASE_URL;
/** Optional: the store store-scoped tools act on when a call names none (`X-Storefront-Id`); unset = the default store. */
const STOREFRONT_ID = process.env.CROSSLY_STOREFRONT_ID;

let _client: CrosslyClient | null = null;

/**
 * Supply the client instead of building one from the environment.
 *
 * ── WHY THIS EXISTS ──────────────────────────────────────────────────
 * The tool registry in `tools/` is the only complete, machine-readable
 * description of this API — name, description, JSON Schema and handler for
 * every endpoint. `@crossly/cli` drives the SAME registry so that a command
 * exists for every tool without anyone maintaining a second list.
 *
 * It cannot use the env-built client: a CLI authenticates with a token from
 * `crossly login` held in its own config, against whichever base URL that
 * session was for. Before this, the only way in was to mutate
 * `process.env.CROSSLY_PAT` at startup and hope nothing else read it.
 *
 * Call before the first tool runs. The MCP server itself never calls this and
 * keeps the env path unchanged.
 */
export function configureClient(client: CrosslyClient): void {
  _client = client;
}

function getClient(): CrosslyClient {
  if (_client) return _client;
  // PAT / Atlas API key, legacy OAuth token, or an Atlas access token (token.ts).
  if (!isAcceptedSellerToken(PAT)) {
    throw new CrosslyConfigError(SELLER_TOKEN_REQUIRED);
  }
  _client = createClient({
    pat: PAT,
    baseUrl: BASE_URL,
    userAgent: '@crossly/mcp/0.2.0',
    storefrontId: STOREFRONT_ID || undefined,
  });
  return _client;
}

export function requirePat(): string {
  // Forces a config check at startup so the host's error popup is useful
  // before any tool call runs.
  getClient();
  return PAT!;
}

export function apiGet<T = unknown>(path: string, query?: Record<string, unknown>): Promise<T> {
  return getClient().raw.request<T>({ method: 'GET', path, query });
}

export function apiPost<T = unknown>(path: string, body: unknown, idempotencyKey?: string): Promise<T> {
  return getClient().raw.request<T>({ method: 'POST', path, body, idempotencyKey });
}

export function apiPatch<T = unknown>(
  path: string,
  body: unknown,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
): Promise<T> {
  return getClient().raw.request<T>({ method: 'PATCH', path, body, idempotencyKey, query });
}

export function apiPut<T = unknown>(
  path: string,
  body: unknown,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
): Promise<T> {
  return getClient().raw.request<T>({ method: 'PUT', path, body, idempotencyKey, query });
}

/**
 * `body` is last and optional because a DELETE with a payload is
 * unusual — but the DAO's withdraw-your-draft endpoint needs one: the
 * subject withdrawing has to be named, and naming it in the query string
 * would put an identity in access logs and proxy caches.
 */
export function apiDelete<T = unknown>(
  path: string,
  idempotencyKey?: string,
  query?: Record<string, unknown>,
  body?: unknown,
): Promise<T> {
  return getClient().raw.request<T>({ method: 'DELETE', path, query, idempotencyKey, body });
}

/**
 * Store-scoped tools (Vault, Funding, Payouts, World, selling wallets, and the
 * other per-store tools): the optional `storefrontId` argument names the store
 * and travels as `X-Storefront-Id`, never in the query or body. Omitted: the
 * client's store (CROSSLY_STOREFRONT_ID), else the account's default store.
 */
export const STOREFRONT_ID_PROP = {
  storefrontId: {
    type: 'string',
    description:
      "Which of the seller's storefronts this acts on (a store id from list_stores). " +
      'Omit for the default store. A store that is not theirs is a 404.',
  },
} as const;

/** Split `storefrontId` off a tool's args. */
export function storeArgs(args: Record<string, unknown> | undefined): {
  storefrontId?: string;
  rest: Record<string, unknown>;
} {
  const { storefrontId, ...rest } = args ?? {};
  return { storefrontId: typeof storefrontId === 'string' && storefrontId ? storefrontId : undefined, rest };
}

export function storeGet<T = unknown>(path: string, args?: Record<string, unknown>): Promise<T> {
  const { storefrontId, rest } = storeArgs(args);
  return getClient().raw.request<T>({ method: 'GET', path, query: rest, storefrontId });
}

export function storeSend<T = unknown>(
  method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
  path: string,
  args?: Record<string, unknown>,
  idempotencyKey?: string,
): Promise<T> {
  const { storefrontId, rest } = storeArgs(args);
  const body = method === 'DELETE' && Object.keys(rest).length === 0 ? undefined : rest;
  return getClient().raw.request<T>({ method, path, body, idempotencyKey, storefrontId });
}
