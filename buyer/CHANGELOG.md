# @crossly/buyer-mcp

## 0.2.9

_2027-01-01_

- Maintenance release: internal changes and dependency updates, with no change recorded for users of the package.

## 0.2.8

_2026-12-31_

- Maintenance release: internal changes and dependency updates, with no change recorded for users of the package.

## 0.2.7

_2026-12-31_

- The buyer glance for watches is on the Buyer API: `GET /v1/buyer/glance` returns, in one small flat response (about 3 KB), the orders on the way (stage, carrier, estimated day, the carrier's latest line), the offers waiting on you (a seller's offer to answer, an accepted offer to pay), saved items that got cheaper (was and now, each with its `currency`), the unread message count and one headline. SDK: `client.glance.get({ orders, limit })`. MCP: `get_my_glance` (in the `shopping` toolset, not in the hosted default list). CLI: `crossly-buyer widget glance`. Each section needs its own scope (`buyer:orders:read`, `buyer:offers:read`, `buyer:wishlist:read`, `buyer:profile:read`) and is `null` without it; a token with none of the four is refused. Read only.
- The glance the Crossly Shop phone widgets show is on the Buyer API: `GET /v1/buyer/widget/summary` returns up to three orders worth watching (stage, carrier, estimated delivery day), up to three saved items (watchlist and wishlists, `source` says which) that cost less than when you saved them, up to three of today's deals and the next drop. SDK: `client.phoneWidget.summary()`. MCP: `get_my_phone_widget_summary` (in the `shopping` toolset, not in the hosted default list). CLI: `crossly-buyer widget summary`. Needs `buyer:orders:read`; the price drops are filled only for a token that also holds `buyer:wishlist:read`. Read only.

  Wishlist items now remember what they cost when they were saved: `GET /v1/buyer/wishlists/{id}/items` returns `priceAtAddCents` on each item (null for items saved before this release, until their price is next read).

## 0.2.6

_2026-12-29_

Covers every version published after 0.1.0: those releases had no entry here.

- The buyer server is hosted at https://crossly.net/shop/mcp: add the URL to a client that takes one and send the buyer access token as an `Authorization: Bearer` header, no install. It serves a read-first default (`?toolsets=core` or `all` for more). Tools now carry a `title`, and a failed call's text names the API's HTTP status and error code.
- MCP Registry: the packages carry `mcpName` (`net.crossly/crossly`, `net.crossly/crossly-buyer`) and ship a `server.json`, so both servers can be listed on registry.modelcontextprotocol.io. Each folder has an `llms-install.md` for agents that install MCP servers (Cline).
- MCP tool annotations follow OpenAI's ChatGPT app directory rules: every write is destructiveHint true unless it only adds a record, and openWorldHint is true for any tool that reaches a connected marketplace or a third-party system (email, CRM, AI provider, print / mail, design tools, carriers). Renamed: list_bulk_relist → bulk_relist_listings, list_bulk_crosspost → bulk_crosspost_listings, list_bulk_crosspost_preflight → preflight_bulk_crosspost, list_bulk_delist → bulk_delist_listings, list_bulk_delete → bulk_delete_listings, list_bulk_hard_delete → bulk_hard_delete_listings, list_bulk_update → bulk_update_listings, list_bulk_update_rows → bulk_update_listing_rows, list_bulk_update_preview → preview_bulk_update, list_bulk_check_status → bulk_check_listing_status, list_bulk_delist_preview → preview_bulk_delist, customers_bulk_delete → bulk_delete_customers. Split: reprice_events (list) + approve_reprice_event + skip_reprice_event; policy_returns (list) + mark_policy_return_received; place_detection_rule → insert_detection_rule + replace_detection_rule_at_position; confirm_detected_event (preselected actions) + confirm_detected_event_with_actions. Removed create_trade_block_post (its route is retired and always refused).
- Sandbox: `_test_` tokens default to https://sandbox.crossly.net/api (production and the sandbox each refuse the other's tokens with `credential_environment_mismatch`). CLI: 29 commands for tools that had no command (seller events, storefront sections, group buys, world controls…); the buyer-side events are `seller-events browse|show`. MCP: package descriptions state the real tool counts.
- Fractional options on Crossly prices (wsOpts). SDK: `vaultMarkets.options` (overview, series, chain, implied vol, contract, book, daily prices, settlement, quote, place / list / cancel orders, positions, payoff, margin, hedges, covered calls, practice). MCP: 36 `*_vault_option*` tools; CLI: the `vault-markets-options` command group. Buyer SDK / MCP / CLI: read-only `optionSeries`, `optionChain`, `optionImpliedVol`, `optionPositions`.
- Fractional options to industry standard (round 14, r14Opts). SDK: `vaultMarkets.optionsPro` (strategy kinds and preview, place / list / cancel strategies at one net price, the combo book, strategy RFQ, analytics, portfolio risk, roll, auto-close, notices, practice strategies). MCP / CLI: 22 strategy, analytics, risk and order-handling tools. Buyer SDK / MCP / CLI: read-only `optionStrategies`, `optionAnalytics`, `optionRisk`, `optionStrategyOrders`, `optionNotices`.
- Vault Shares: fractional shares of vaulted items (series, offerings, share book, buyouts, practice)

## 0.1.0

_Baseline: the version published before changesets (2026-10-12). Earlier history is in the monorepo's git log; every release from here is recorded by `node scripts/changeset.mjs version`._
