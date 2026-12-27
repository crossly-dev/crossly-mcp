/**
 * Which `CROSSLY_PAT` values the seller MCP server will start with.
 *
 * The same set `/api/v1` accepts for a seller (packages/api/src/middleware/pat-auth.ts):
 *
 *   `crossly_pat_…`  a personal access token. Atlas-held API keys keep this exact
 *                    shape (lib/atlas/keys.ts), so an Atlas API key is one of these.
 *   `crossly_oat_…`  a legacy OAuth access token.
 *   `eyJ….….…`       an Atlas-issued access token (a JWT from
 *                    https://crossly.net/atlas/oauth2/token, `aud` https://crossly.net/api/v1).
 *
 *   `cst_live_…`     a white-label partner's 15-minute seller token for one managed seller.
 *   `cpk_live_…`     a white-label partner key: only the partner tools (tools/partner.ts) answer to it.
 *
 * This used to demand `crossly_pat_` alone, so a token from Atlas, the only OAuth
 * server Crossly runs now, was refused before a request was made. Dependency-free
 * on purpose: it is the one piece of api.ts a test can load without the SDK build.
 */
export const SELLER_TOKEN_PREFIXES = ['crossly_pat_', 'crossly_oat_', 'cst_live_', 'cpk_live_'] as const;

/** A compact JWS (three base64url parts, header first): the shape of an Atlas access token. */
export function looksLikeAtlasAccessToken(token: string): boolean {
  return /^eyJ[A-Za-z0-9_-]*\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/.test(token);
}

export function isAcceptedSellerToken(token: string | undefined): token is string {
  if (!token) return false;
  return SELLER_TOKEN_PREFIXES.some((p) => token.startsWith(p)) || looksLikeAtlasAccessToken(token);
}

export const SELLER_TOKEN_REQUIRED =
  'CROSSLY_PAT env var is required: a personal access token ("crossly_pat_…", minted in the Crossly ' +
  'web app at Settings → API & developers → Personal access tokens) or an Atlas access token (a JWT from ' +
  'https://crossly.net/atlas/oauth2/token). Pass it via the `env` block of your MCP client config.';
