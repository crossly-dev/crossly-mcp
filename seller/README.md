<p align="center">
  <a href="https://crossly.net"><img src="https://crossly.net/logo.png" alt="Crossly" height="64"></a>
</p>
<h1 align="center">@crossly/mcp</h1>
<p align="center">The Crossly MCP server: lets an AI agent run a reseller's store through the Crossly seller API.</p>
<p align="center">
  <a href="https://crossly.net"><img src="https://raw.githubusercontent.com/crossly-dev/.github/main/badges/mcp-server.svg" alt="Crossly MCP server" height="28"></a><br>
  <a href="https://www.npmjs.com/package/@crossly/mcp"><img src="https://img.shields.io/npm/v/@crossly/mcp" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@crossly/mcp"><img src="https://img.shields.io/npm/dm/@crossly/mcp" alt="npm downloads"></a>
  <a href="https://github.com/crossly-dev/crossly-mcp/blob/main/LICENSE"><img src="https://img.shields.io/github/license/crossly-dev/crossly-mcp" alt="License"></a>
</p>
<p align="center">
  <a href="https://crossly.net/docs">Docs</a> ·
  <a href="https://crossly.net/docs/mcp-agent">Guide</a> ·
  <a href="https://crossly.net/register">Free account</a> ·
  <a href="https://github.com/crossly-dev">All Crossly repos</a>
</p>

> Building your own integration in TypeScript instead of letting an AI drive? Use [`@crossly/sdk`](https://www.npmjs.com/package/@crossly/sdk) - same API, typed methods, no MCP host needed.

Exposes Crossly's public API as MCP tools so an AI agent (Claude Desktop, Cursor, Cline, Continue, etc.) can drive a seller's store end-to-end: list new items, crosspost across Poshmark / Mercari / eBay / Etsy / Depop / Grailed / Vinted / Whatnot / Vestiaire / Facebook / OfferUp / Shopify, edit prices, submit tracking, reply to buyer messages, accept/counter offers, run analytics, and configure automation rules.

## Quick start

Easiest: add the hosted server and sign in with your Crossly account. Claude Code:

```bash
claude mcp add --transport http crossly https://crossly.net/mcp
```

Or run it locally with a Personal Access Token:

```json
{
  "mcpServers": {
    "crossly": {
      "command": "npx",
      "args": ["-y", "@crossly/mcp"],
      "env": { "CROSSLY_PAT": "crossly_pat_live_..." }
    }
  }
}
```

Details for both are below.

## Hosted server (no install)

Crossly runs this same server at a URL, over Streamable HTTP (MCP 2025-06-18):

```
https://crossly.net/mcp
```

**Sign in with Crossly (OAuth).** Add the URL to your client and it does the rest: the first call answers `401` with `WWW-Authenticate: Bearer resource_metadata="https://crossly.net/.well-known/oauth-protected-resource/mcp"`, the client finds Crossly's authorization server there (`https://crossly.net/atlas`), registers itself, and opens your browser. You sign in with your Crossly account and approve the permissions it asks for; the client then holds a token for `https://crossly.net/mcp` and refreshes it on its own. No token to copy, nothing to install.

By default the client asks for the day-to-day seller permissions: inventory, listings, orders and shipping, buyer messages and offers, sales and analytics (read), connected marketplaces (read) and the catalogue. The MCP server never gets permissions that move money (payouts, funding, billing, Vault Markets trading, ad spend) or that manage your team, apps or webhooks; use a personal access token for those. Disconnect a client by removing the server in it.

The hosted server serves the `directory` toolset by default: about 90 tools for listings and crossposting, inventory, orders, offers, messages, sales and analytics, with no tool that moves money (refunds, label purchases), generates images or mixes reads and writes in one tool. Every tool is annotated read-only or destructive, so your client can run reads without asking and confirm the rest. Power users choose more with `?toolsets=` (see [Toolsets](#toolsets)): `https://crossly.net/mcp?toolsets=core` for the full day-to-day surface, `?toolsets=core,storefront`, or `?toolsets=all` for every tool. A tool that needs a permission you did not grant answers with a permission error.

**Cursor** (Settings → MCP → Add new MCP server, or `~/.cursor/mcp.json`):

```json
{
  "mcpServers": {
    "crossly": { "url": "https://crossly.net/mcp" }
  }
}
```

Cursor shows **Needs login**; click it and sign in.

**Claude Code:**

```bash
claude mcp add --transport http crossly https://crossly.net/mcp
```

Then run `/mcp` in Claude Code, pick `crossly` and choose **Authenticate**.

**Claude Desktop and claude.ai:** Settings → Connectors → **Add custom connector**, URL `https://crossly.net/mcp`, then **Connect** and sign in.

**VS Code:** `MCP: Add Server` → HTTP → `https://crossly.net/mcp`; VS Code asks to sign in when the server starts.

**With a token instead** (CI, scripts, clients without OAuth): send the same token the local server takes as a header, `Authorization: Bearer crossly_pat_…` (or an Atlas access token for the Crossly API). Every tool call runs as that token's account with its scopes.

```bash
claude mcp add --transport http crossly https://crossly.net/mcp --header "Authorization: Bearer crossly_pat_live_..."
```

```json
{
  "mcpServers": {
    "crossly": {
      "url": "https://crossly.net/mcp",
      "headers": { "Authorization": "Bearer crossly_pat_live_..." }
    }
  }
}
```

The hosted server is stateless: each POST stands alone, no `Mcp-Session-Id` is issued, and GET/DELETE answer `405`.

## Run locally

No install, invoke via `npx`:

```bash
npx -y @crossly/mcp
```

The server reads two environment variables:

| Var | Required | Default | Purpose |
|-----|---|---|---|
| `CROSSLY_PAT` | yes | - | Personal access token. Mint one in the Crossly web app at **Settings → API & developers → Personal access tokens**. Also accepted: an Atlas access token (a JWT from `https://crossly.net/atlas/oauth2/token`) or a legacy `crossly_oat_…`. Atlas-held API keys have the `crossly_pat_` shape. |
| `CROSSLY_API_BASE_URL` | no | `https://crossly.net/api` | Override for self-hosted or staging environments. No trailing slash. |
| `CROSSLY_STOREFRONT_ID` | no | the default store | The store store-scoped tools act on when a call names none. |
| `CROSSLY_TOOLSETS` | no | every tool | Comma-separated toolsets to serve (see below). Also `--toolsets=listings,orders`. |

## Toolsets

There is a tool for every seller endpoint, which is more than most clients handle well (each tool's schema is sent to the model). Serve a slice:

| Toolset | What |
|---|---|
| `directory` | the hosted default: a curated part of `core` (listings, crossposting, inventory, orders, offers, messages, sales, analytics) without money-moving, image-generating or mixed read/write tools |
| `core` | `listings`, `inventory`, `orders`, `marketplaces`, `messaging`, `analytics` |
| `all` | everything (the local default); on the hosted server, `?toolsets=all` |
| `listings` | listings, bulk edits, templates, variations, presets, Magic List, repricing, imports, scans |
| `inventory` | catalog items, holds, channel stock, restock, units, sourcing, grading |
| `orders` | orders, sales, fulfillment, returns, offers, detected events, tax, books |
| `marketplaces` | connected accounts, marketplace catalogs, categories, integrations, market comps |
| `messaging` | inbox, conversations, CRM, customers, reputation |
| `analytics` | analytics, the action log, seller ops, work assignment |
| `automation` | automation rules, workflows, webhooks, AI helpers |
| `account` | account, tokens, team, devices, developer apps, sandbox, embeds |
| `storefront` | storefronts, seller profile, branding, feeds, lookbooks, discounts, loyalty, drops, live |
| `ads` | ads, ad billing, listing and sponsored ads |
| `money` | payouts, funding, the Crossly wallet |
| `wholesale` | wholesale store, quotes, drops, terms |
| `buyer` | buying-side tools |
| `world` | Crossly World, Worlds, spatial, showrooms, creator tools |
| `tcg` | Crossly TCG |
| `vault-markets` | Vault Markets |
| `web3` | Web3, NFT market, CBX, COSM, DAO |

Names combine: `CROSSLY_TOOLSETS=core,storefront`. An unknown name is an error, not a smaller server.

The PAT's scopes determine what the agent can do. A read-only token can only call `list_*` / `get_*` tools; a token without `listings:write` can't crosspost. Grant the minimum scopes the agent needs.

## AI models used

Most tools read or change the seller's own Crossly data and call no AI model. A few tools of the default (`directory`) toolset hand part of the request to **another AI model, and that model's answer is what the tool returns or saves**. Crossly does not run that model. It is run by the AI provider set for the seller's account in Crossly: the one the seller chose (Settings › Integrations, with the seller's own key at that provider) or, for a seller whose account is managed by a partner and who has set none, the one that partner chose: **OpenAI, Anthropic, Google, Groq, OpenRouter, xAI or Together AI**, or an OpenAI-compatible endpoint of the seller's own. Crossly has no provider key of its own for these tools: when the seller has set none, no outside AI model is called.

| Tool | What the AI model does | What it receives | With no provider set |
|---|---|---|---|
| `magic_scan` | reads size, brand and material off the photos (and writes the draft in automatic mode, if the seller turned that on) | up to 6 of the item's photos | that step is skipped |
| `magic_synthesize` | writes the draft listing: title, description, category, item specifics | the matched listings' details, the main photo, the seller's note | the draft is a plain merge of the matched fields |
| `listing_magic_fill` | chooses categories and attributes the fixed lookups cannot resolve | the listing's fields and the seller's note | only the fixed lookups run |
| `inbox_ai_suggest` | writes the suggested reply (never sent to the buyer by this tool) | the conversation's messages and the linked item's title, price, brand, condition and description | the call fails |
| `import_listing_by_url`, `start_import` | decides whether an imported listing duplicates one the seller has, only when Crossly's own checks cannot tell | both listings' title, brand, size, condition and main photo | the seller reviews the pair |
| `crosspost_listing`, `update_listing` | for OfferUp only, picks the listing's attribute values; no title or description is written by AI | the item's details and the attribute options | the attributes stay blank |

`magic_get_draft` and `list_recent_magic_scans` only read what an earlier scan stored: they call no model, but a draft they return may have been written by one.

`magic_scan` also sends the main photo to an image search service Crossly uses to find matching listings on marketplaces. It is an image search, not a language model. Reading printed text off a photo and matching photos against each other run on Crossly's own servers.

Each of these tools says the same in its description, and the server says it once in its instructions.

## Claude Desktop config

Add to `claude_desktop_config.json` (macOS: `~/Library/Application Support/Claude/claude_desktop_config.json`; Windows: `%APPDATA%\Claude\claude_desktop_config.json`):

```json
{
  "mcpServers": {
    "crossly": {
      "command": "npx",
      "args": ["-y", "@crossly/mcp"],
      "env": { "CROSSLY_PAT": "crossly_pat_live_..." }
    }
  }
}
```

Restart Claude Desktop. The Crossly tools appear under the hammer/MCP icon.

## Cursor / Cline / Continue

Same shape - every MCP host accepts `command` + `args` + `env`. Point them at `npx -y @crossly/mcp` with `CROSSLY_PAT` in env.

## Tools

### Inventory

- **`list_inventory`** - List catalog items (filter by status / search).
- **`get_inventory_item`** - Get one item plus its per-platform listing rows.
- **`create_inventory_item`** - Add a new item to the catalog.
- **`update_inventory_item`** - Edit catalog defaults (does not push to live listings).
- **`archive_inventory_item`** - Soft-delete an item.

### Listings

- **`list_listings`** - List live listings across marketplaces.
- **`get_listing`** - Get one listing with all per-platform rows / URLs.
- **`crosspost_listing`** - Publish an item to one or more marketplaces.
- **`update_listing`** - Push a price/title/image edit to live platforms.
- **`delist`** - Remove a listing from one or all platforms.

### Orders

- **`list_orders`** - List orders (filter by status / platform).
- **`get_order`** - Get one order with buyer + shipping + tracking detail.
- **`submit_tracking`** - Mark shipped with a tracking number.
- **`issue_refund`** - Refund full or partial via the marketplace's API.

### Sales

- **`list_sales`** - List unique sale events across marketplaces.

### Inbox

- **`list_conversations`** - List buyer-message conversations.
- **`get_conversation`** - Get one conversation with its messages.
- **`reply_to_conversation`** - Send a text reply.
- **`respond_to_offer`** - Accept / counter / decline a buyer offer.

### Analytics

- **`get_analytics_summary`** - Sales count, revenue, fees for the last N days.

### Platform accounts

- **`list_platform_accounts`** - List connected marketplace accounts.
- **`add_platform_account`** - Add a new account slot (OAuth/extension login still required in the UI).
- **`remove_platform_account`** - Disconnect an account.

### Automation

- **`list_automation_rules`** - List automation rules.
- **`create_automation_rule`** - Create a trigger-condition-action rule.
- **`delete_automation_rule`** - Remove a rule.

### Webhooks

- **`list_webhooks`** - List registered webhook endpoints.
- **`register_webhook`** - Register a new endpoint (response includes the HMAC secret - shown once).
- **`delete_webhook`** - Remove an endpoint.

## Idempotency

Every mutation tool accepts an optional `idempotencyKey` argument. If the agent might retry a call (transient network error, client crash, ambiguous timeout), pass a stable unique key - the Crossly API stores the first response and replays it for any retry within 24 hours. Strongly recommended for `crosspost_listing`, `submit_tracking`, `issue_refund`, and `register_webhook`.

## Error handling

API errors are surfaced as MCP tool errors with the structured `{ error: { code, message } }` envelope returned by the server. The agent receives a single text content block of the form:

```
Crossly API 403 (insufficient_scope): missing scope listings:write
```

This is intentional - the agent can read it, decide whether to retry or escalate, and explain it back to the user.

## Help

Questions or bugs: [support@crossly.net](mailto:support@crossly.net), [crossly.net/contact](https://crossly.net/contact), or open an issue in this repo.

## License

MIT

---

<p align="center">
  <a href="https://crossly.net"><img src="https://raw.githubusercontent.com/crossly-dev/.github/main/badges/crossly.svg" alt="Crossly"></a>
</p>
<p align="center">
  <b>Crossly</b>: list once, sell everywhere.<br>
  <a href="https://crossly.net">Website</a> · <a href="https://crossly.net/docs">API docs</a> · <a href="https://github.com/crossly-dev/crossly-sdk">SDK</a> · <a href="https://github.com/crossly-dev/crossly-cli">CLI</a> · <a href="https://github.com/crossly-dev/crossly-mcp">MCP</a> · <a href="https://github.com/crossly-dev">All repos</a>
</p>
