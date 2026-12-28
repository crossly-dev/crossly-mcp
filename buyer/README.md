<p align="center">
  <a href="https://crossly.net"><img src="https://crossly.net/logo.png" alt="Crossly" height="64"></a>
</p>
<h1 align="center">@crossly/buyer-mcp</h1>
<p align="center">The Crossly buyer MCP server: lets an AI agent act on a person's own shopping (cart, orders, wishlists, offers, cashback).</p>
<p align="center">
  <a href="https://crossly.net"><img src="https://raw.githubusercontent.com/crossly-dev/.github/main/badges/mcp-server.svg" alt="Crossly MCP server" height="28"></a><br>
  <a href="https://www.npmjs.com/package/@crossly/buyer-mcp"><img src="https://img.shields.io/npm/v/@crossly/buyer-mcp" alt="npm version"></a>
  <a href="https://www.npmjs.com/package/@crossly/buyer-mcp"><img src="https://img.shields.io/npm/dm/@crossly/buyer-mcp" alt="npm downloads"></a>
  <a href="https://github.com/crossly-dev/crossly-mcp/blob/main/LICENSE"><img src="https://img.shields.io/github/license/crossly-dev/crossly-mcp" alt="License"></a>
</p>
<p align="center">
  <a href="https://crossly.net/docs">Docs</a> ·
  <a href="https://crossly.net/shop/docs">Guide</a> ·
  <a href="https://crossly.net/register">Free account</a> ·
  <a href="https://github.com/crossly-dev">All Crossly repos</a>
</p>

## Quick start

```bash
npx -y @crossly/buyer-mcp
```

Claude Desktop (`claude_desktop_config.json`), Cursor, Cline - same shape everywhere:

```json
{
  "mcpServers": {
    "crossly-buyer": {
      "command": "npx",
      "args": ["-y", "@crossly/buyer-mcp"],
      "env": {
        "CROSSLY_BUYER_TOKEN": "eyJ... (an Atlas access token)"
      }
    }
  }
}
```

`CROSSLY_BUYER_TOKEN` is a **buyer OAuth token** carrying `buyer:*` scopes, obtained by sending the shopper through the Crossly consent screen. There is no buyer equivalent of a personal access token, because these scopes are granted by a person agreeing to them.

Hand it a seller `crossly_pat_…` and it refuses at startup with a message saying which token it wanted - rather than a 403 on the agent's first tool call, which reads as a broken tool.

## Hosted server (no install)

Clients that take a URL can use the copy Crossly hosts, over Streamable HTTP, with the same buyer token as a header:

```json
{
  "mcpServers": {
    "crossly-buyer": {
      "url": "https://crossly.net/shop/mcp",
      "headers": { "Authorization": "Bearer eyJ... (an Atlas access token)" }
    }
  }
}
```

By default it serves the `directory` toolset: reads of the cart, purchases, wishlists, offers and the catalog, plus adding to the cart or a wishlist. Nothing that makes an offer, redeems, cancels or deletes. Add `?toolsets=core` (shopping in full) or `?toolsets=all` for more. It keeps no session, and a seller token is refused. Details: https://crossly.net/shop/docs/mcp

## This is not the seller server

[`@crossly/mcp`](https://github.com/crossly-dev/crossly-mcp) drives a seller's **store** - listings, crossposting, fulfilment. This drives a shopper's **account** - cart, orders, wishlists, offers, cashback.

Different API, different principal, different token. Run both in one host if you like; they read different env vars precisely so that works.

## Nothing here spends money

No tool completes a purchase and no endpoint sits behind one. `quote_my_cart` prices a basket; `offer_on_listing` proposes a number a seller may accept, after which **the person still completes checkout themselves**.

An agent must never tell a user it has bought something.

## Tools

| | |
|---|---|
| `get_my_shopping_profile` | name, email, saved address, Bucks balance |
| `list_my_purchases` | what they **bought** - not what they sold |
| `get_my_cashback` | Scout cashback, with status meanings |
| `get_my_cart` / `add_to_my_cart` / `remove_from_my_cart` | the basket |
| `quote_my_cart` | price it delivered, **without charging** |
| `list_my_wishlists` / `get_my_wishlist_items` | saved lists |
| `create_my_wishlist` / `add_to_my_wishlist` | build them |
| `report_shopping_activity` | contribute a comparison signal, get the answer back |
| `list_my_shopping_activity` / `get_my_shopping_preferences` | what they compared, and what we derived |
| `offer_on_listing` | propose a price below asking |
| `get_my_vault_worth` | what the vault is worth: at the marks (with quality) **and**, separately, a sell-now estimate from the book |
| `list_my_vault_holdings` / `get_my_vault_history` | each unit at its mark; value by day |
| `list_my_vault_watchlist` | watched vault items with mark and change |
| `list_my_instant_exit_quotes` / `get_my_instant_exit_quote` | Instant Exit **quotes** - sells nothing |
| `list_vault_indexes` / `get_vault_index` | Crossly indexes over vault items |
| `list_vault_prediction_markets` / `get_vault_prediction_market` | "Will it hit?" prediction markets and their odds (read only) |
| `list_my_prediction_positions` / `get_vault_predictions_board` | Your prediction positions; the busiest markets |

The vault tools are read only. A C mark is indicative - say so - and the sell-now figure is an estimate from resting bids, never cash in hand.

## Scopes are enforced server-side

A token without `buyer:cashback:read` simply cannot call `get_my_cashback` - the tool returns the API's refusal rather than pretending. Cashback is deliberately a separate grant from orders: an app that reads what you bought has no automatic business knowing what you earned.

## Two notes for agents

**Money is always cents.** `amountCents`, `totalCents`, `bucksBalanceCents`. Never present the raw integer as dollars.

**A cart quote is a floor.** `taxComplete: false` means no delivery address is known, so shipping and tax are incomplete. Say so rather than quoting the total as final.

## Also available

- [`@crossly/buyer-sdk`](https://github.com/crossly-dev/crossly-sdk/tree/main/buyer) - TypeScript client
- [`@crossly/buyer-cli`](https://github.com/crossly-dev/crossly-cli/tree/main/buyer) - `crossly-buyer` on the command line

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
