/**
 * The route families annotations.ts reads to decide `openWorldHint` (its docblock, OPEN WORLD, has the rules). Route
 * templates are matched as toolRoutes() writes them: `{id}` (or `{p}`) for a path parameter.
 */
/**
 * Route families that call a system Crossly does not control even to READ (OPEN WORLD rule 2), any method; a tool
 * is open-world when ANY of its routes matches.
 */
export const OPEN_WORLD_ROUTES: readonly RegExp[] = [
  /^\/v1\/orders\/\{[^}]*\}\/(platform-label|whatnot)(\/|$)/, // the marketplace's live shipment and label
  /^\/v1\/oauth\//, // the platform's authorize URL
  /^\/v1\/taxonomy\/[^/]+\//, // a marketplace's own category tree, aspects and charities
  /^\/v1\/connections\/policy-management\/\{[^}]*\}\/options\//, // business policies read from the marketplace
  /^\/v1\/source-sync\/\{[^}]*\}\/locations$/, // the POS's locations
  /^\/v1\/integrations\/quickbooks\/(accounts|tax-codes)$/, // QuickBooks' chart of accounts and tax codes
  /^\/v1\/print-mail\/estimate$/, // the print / mail service's price
  /^\/v1\/sourcing\/link$/, // the retailer's product page, then every resale marketplace's comps
];

/**
 * Route families whose WRITES reach a marketplace, a third-party integration or a buyer (OPEN WORLD rule 3); a write
 * tool is open-world when ANY of its routes matches. A `/preview` or `/preflight` route never does.
 */
export const OPEN_WORLD_WRITE_ROUTES: readonly RegExp[] = [
  // Listings: publish / crosspost, live updates, delists, relists, the marketplace copies.
  /^\/v1\/listings$/,
  /^\/v1\/listings\/\{[^}]*\}$/,
  /^\/v1\/listings\/bulk(-(relist|crosspost|delist|delete|update|check-status))?$/,
  /^\/v1\/listings\/\{[^}]*\}\/(platform-listings|platforms|import-by-url|discrepancies|revisions)(\/|$)/,
  /^\/v1\/listings\/(publish-tasks|delist-outcomes|change-sets|issues|schedule)(\/|$)/,
  /^\/v1\/listings\/link(\/|$)/, // verifies the live listing on the marketplace
  /^\/v1\/(variation-groups|bulk-batches\/\{[^}]*\}\/publish|product-sets\/\{[^}]*\}\/bulk|restock-prompts\/\{[^}]*\}\/republish)/,
  // Stock that is mirrored to every marketplace the item is listed on.
  /^\/v1\/inventory\/(bulk-quantity|stock-counts\/\{[^}]*\}\/apply|\{[^}]*\}\/adjust)$/,
  /^\/v1\/restock-orders\/\{[^}]*\}\/receive$/,
  /^\/v1\/channel-inventory\//,
  // Prices and offers that change on the marketplaces.
  /^\/v1\/(reprice-events|repricing|price-rules|offer-rules|marketplace-ads|listing-ads)(\/|$)/,
  // Orders: fulfilment, labels, refunds and messages on the marketplace or with the carrier.
  /^\/v1\/orders\/\{[^}]*\}\/(label|rates|tracking|correct-tracking|refund|refunds|cancel|cancel-request|dispute|message|order-chat|pickup-label|pull-platform-label)(\/|$)/,
  /^\/v1\/orders\/(import|ship-groups\/\{[^}]*\}\/label)$/,
  /^\/v1\/returns\/\{[^}]*\}\/(label|accept|decline)(\/|$)/,
  /^\/v1\/customers\/\{[^}]*\}\/(refresh-profile|send-coupon)$/,
  // Inbox: replies, offers and blocks on the buyer's marketplace thread.
  /^\/v1\/inbox\/\{[^}]*\}\/(reply|offer|send-offer)$/,
  /^\/v1\/inbox\/conversations\/(bulk-ai-respond|\{[^}]*\}\/(offer-action|block|report))$/,
  /^\/v1\/conversations\/\{[^}]*\}\/messages$/,
  // Marketplace accounts and every third-party integration.
  /^\/v1\/(accounts|platform-accounts|connections|channel-accounts|source-sync|crm|email-providers|design-tools|print-mail|integrations|webhooks)(\/|$)/,
  /^\/v1\/ai\/keys(\/|$)/, // a key test calls the AI provider
  /^\/v1\/imports$/, // import from another site
  /^\/v1\/comp-watchlists\/\{[^}]*\}\/scrape$/,
  /^\/v1\/grading\/verify-cert/, // the grader's registry
];

/** A route that only previews or checks a change never reaches out, whatever family it sits in. */
export const PREVIEW_ROUTE = /\/(preview|preflight)$/;

/**
 * Route families that serve public, cross-account data (OPEN WORLD rule 4), matched against a read-only tool's
 * route templates (`{id}` for a path parameter). A read tool is open-world this way only when EVERY route matches.
 */
export const OPEN_WORLD_READ_ROUTES: readonly RegExp[] = [
  // Public Crossly market, catalogue and comps across all sellers; external catalogues and registries.
  /^\/v1\/pricing\/sold-comps/,
  /^\/v1\/market\//,
  /^\/v1\/catalog\/lookup/,
  /^\/v1\/stockx\/catalog/,
  /^\/v1\/comp-watchlists\/\{[^}]*\}\/recent$/, // external sold comps scraped from other marketplaces
  /^\/v1\/grading\/verify-cert/,
  /^\/v1\/sourcing\/demand$/, // what buyers looked for on other sites
  /^\/v1\/trade-block\/posts/,
  /^\/v1\/production\/runs$/,
  /^\/v1\/shop\/listings\//,
  /^\/v1\/apps(\/\{[^}]*\})?$/, // the public app directory
  /^\/v1\/public\//,
  // The buyer-facing catalogue (deprecated buyer tools still served here).
  /^\/v1\/buyer\/(catalog|listings|anywhere|identify|events)(\/|$)/,
  /^\/v1\/buyer\/scan$/,
  /^\/v1\/buyer\/(sellers|stores)\//,
  // Public profiles.
  /^\/v1\/sellers\/[^/]+\/(profile|share-targets)$/,
  /^\/v1\/reputation\/(?!mine)[^/]+$/,
  // Crossly World and Carnival public places, directories and boards.
  /^\/v1\/(streets|neighbourhoods|main-stage|festivals)(\/|$)/,
  /^\/v1\/homes\/(of-the-week|(?!mine)[^/]+)$/,
  /^\/v1\/world\/(pulse|items\/search|shelf|skus|best-dressed|promoted|hunt\/scoreboard|wishes|fireflies|lanterns|kites|arcade|jobs\/board|decor\/market)(\/|$)/,
  /^\/v1\/world\/market(\/(?!listings)|$)/,
  /^\/v1\/world\/places\/[^/]+\/(offers|seller|bundles|trades|items\/)/,
  /^\/v1\/world\/games(\/\{[^}]*\}\/leaderboard)?$/,
  /^\/v1\/world\/(trials\/[^/]+\/leaderboard|crew\/leaderboards|spaces(\/whats-on)?|hall)$/,
  /^\/v1\/games\/leaderboards$/,
  /^\/v1\/worlds\/(discover|charts|search|plaza|launcher|experience-events\/upcoming|players\/)/,
  /^\/v1\/worlds\/games\/[^/]+\/servers$/,
  /^\/v1\/spatial\/(public|address|auction\/public)(\/|$)/,
  /^\/v1\/spatial\/streets(\/\{[^}]*\}(\/leases)?)?$/,
  /^\/v1\/toolbox\/assets$/,
  /^\/v1\/tcg\/[^/]+\/ladder$/,
  // NFT directory, books and the chain.
  /^\/v1\/web3\/(browse|collections|rankings|featured|resolve|activity|profiles|search)(\/|$)/,
  /^\/v1\/web3\/(drops|listings|sales)$/,
  /^\/v1\/nft-market\/listings$/,
  // Vault Markets public market data: marks, books, tape, indexes, estimates, public series and markets.
  /^\/v1\/vault-markets\/(movers|market|rates|compare|grading-signal|report|press|correlations|estimates-accuracy|opening|pop-reports|rfq\/open|mm\/key|oracle)(\/|$)/,
  /^\/v1\/vault-markets\/(supply|worth|value|auctions(\/lots\/.+)?|dcm(\/(contracts|options-inputs)\/.+)?)$/,
  /^\/v1\/vault-markets\/pro\/(snapshot|depth|tape|stats|candles)$/,
  /^\/v1\/vault-markets\/(indexes|index-(methodology|calendar|events|judgments|committee|consultations|feed)|proof-of-reserves|profiles|widgets|marks|key-stats|estimates|liquidity|risk-stats|gem-rate|market-model|calls)(\/|$)/,
  /^\/v1\/vault-markets\/bullion\/(keys|for)(\/|$)/,
  /^\/v1\/vault-markets\/p2p\/(offers|auctions)$/,
  /^\/v1\/vault-markets\/shares\/series(\/\{[^}]*\}(\/(book|tape|history|appraisals|updates))?)?$/,
  /^\/v1\/vault-markets\/shares\/(drops|baskets)(\/|$)/,
  /^\/v1\/vault-markets\/options\/(series|chain|iv|contracts|analytics|combos\/book)(\/|$)/,
  /^\/v1\/vault-markets\/predictions\/(markets|board|will-it-hit|daily-prices|rulebook|leaderboard|forecasters|comments)(\/|$)/,
  /^\/v1\/vault-markets\/(paper\/leaderboard|follows\/(leaderboards|profiles\/)|hall\/lenders)/,
  /^\/v1\/vault-markets\/world\/(floor|market-open|creator-rooms|cohosts|lounge)(\/|$)/,
];
