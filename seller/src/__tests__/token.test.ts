/**
 * The seller MCP server starts with every token kind /api/v1 accepts for a
 * seller: a PAT (an Atlas API key has the same shape), a legacy OAuth token,
 * and an Atlas-issued access token (a JWT). It used to accept `crossly_pat_` only.
 */
import { readFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';

import { isAcceptedSellerToken, looksLikeAtlasAccessToken } from '../token.js';

const b64 = (o: object) => Buffer.from(JSON.stringify(o)).toString('base64url');
const ATLAS_JWT = `${b64({ alg: 'EdDSA', kid: 'k1' })}.${b64({ aud: 'https://crossly.net/api/v1', token_use: 'access_token' })}.c2lnbmF0dXJl`;

describe('isAcceptedSellerToken', () => {
  it.each([
    ['a personal access token / Atlas API key', 'crossly_pat_live_abcd1234_0123456789abcdef0123456789abcdef'],
    ['a legacy OAuth token', 'crossly_oat_live_abcd1234_0123456789abcdef0123456789abcdef'],
    ['an Atlas access token', ATLAS_JWT],
  ])('accepts %s', (_label, token) => {
    expect(isAcceptedSellerToken(token)).toBe(true);
  });

  it.each([
    ['nothing', undefined],
    ['an empty string', ''],
    ['a random string', 'hunter2'],
    ['a two-part token', 'eyJhbGciOiJIUzI1NiJ9.e30'],
    ['a buyer-mcp env var name pasted by mistake', 'CROSSLY_BUYER_TOKEN'],
  ])('refuses %s', (_label, token) => {
    expect(isAcceptedSellerToken(token)).toBe(false);
  });

  it('the JWT check is shape only (the api verifies signature, audience and grant)', () => {
    expect(looksLikeAtlasAccessToken(ATLAS_JWT)).toBe(true);
    expect(looksLikeAtlasAccessToken(`x${ATLAS_JWT}`)).toBe(false);
  });

  it('api.ts uses it rather than its own crossly_pat_-only check', () => {
    const src = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'api.ts'), 'utf8');
    expect(src).toMatch(/isAcceptedSellerToken\(PAT\)/);
    expect(src).not.toMatch(/startsWith\('crossly_pat_'\)/);
  });
});
