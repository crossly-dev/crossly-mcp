#!/usr/bin/env node
/**
 * @crossly/buyer-mcp — Model Context Protocol server for the Crossly BUYER API.
 *
 * Lets an AI agent act on a person's own shopping: what they bought, what is
 * in their cart, what they have saved, what cashback they are owed, and what
 * price they want to offer.
 *
 * ── THIS IS NOT THE SELLER SERVER ────────────────────────────────────
 * `@crossly/mcp` drives a seller's store — listings, crossposting, fulfilment.
 * This one drives a shopper's account. Different API, different principal,
 * different token. Run both in one host if you like; they read different env
 * vars precisely so that works.
 *
 * Transport: stdio. The host launches us, talks JSON-RPC over stdin/stdout,
 * tears us down at session end. The same server (server.ts) is hosted over
 * Streamable HTTP at https://crossly.net/shop/mcp by the Crossly api (hosted.ts)
 * for clients that take a URL.
 *
 * Auth: a buyer OAuth token in CROSSLY_BUYER_TOKEN, carrying `buyer:*` scopes.
 * Scopes are enforced server-side — a token without `buyer:cashback:read`
 * simply cannot call `get_my_cashback`, and the tool says so.
 *
 * NOTHING HERE SPENDS MONEY. No tool completes a purchase and no endpoint sits
 * behind one. An agent must never tell a user it has bought something.
 */
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';

import { requireToken } from './api.js';
import { ALL_TOOLS } from './registry.js';
import { createToolServer } from './server.js';

async function main(): Promise<void> {
  // Fail fast with a useful message if the token is missing or the wrong kind.
  // This is what the host process's error popup shows, so be explicit.
  await requireToken();

  // The same server the hosted endpoint runs (server.ts), over every tool.
  const server = createToolServer(ALL_TOOLS);

  const transport = new StdioServerTransport();
  await server.connect(transport);
}

main().catch((err) => {
  // Anything before the transport connects (e.g. a missing token) lands here.
  // eslint-disable-next-line no-console
  console.error(`[crossly-buyer-mcp] fatal: ${err instanceof Error ? err.message : err}`);
  process.exit(1);
});
