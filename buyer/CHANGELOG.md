# @crossly/buyer-mcp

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
