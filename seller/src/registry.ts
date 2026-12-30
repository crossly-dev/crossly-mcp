/**
 * The tool registry — every endpoint this API exposes, in one array.
 *
 * ── WHY IT IS ITS OWN MODULE ─────────────────────────────────────────
 * `index.ts` is the MCP server's ENTRY POINT: it calls `main()` at the bottom,
 * so importing anything from it starts a server on stdio. `@crossly/cli`
 * generates its whole command tree from this list, and a CLI that spawned an
 * MCP server merely by asking "what commands exist?" would be a genuinely
 * confusing bug.
 *
 * So the data lives here and both frontends import it: the MCP server wraps
 * each entry as a tool, the CLI wraps each as a command. One definition,
 * two surfaces, no second list to keep in step.
 */
import { markMovedToBuyerMcp } from './deprecations.js';
import { VAULT_MARKETS_TOOL_DOMAINS } from './registry-vault-markets.js';
import { accountTools } from './tools/account.js';
import { accountsTools } from './tools/accounts.js';
import { actionLogTools } from './tools/action_log.js';
import { adsTools } from './tools/ads.js';
import { adsBillingTools } from './tools/ads-billing.js';
import { aiTools } from './tools/ai.js';
import { analyticsTools } from './tools/analytics.js';
import { appManagedTools } from './tools/app-managed.js';
import { appProfileTools } from './tools/app-profiles.js';
import { appointmentManageTools, appointmentTools } from './tools/appointments.js';
import { appsTools } from './tools/apps.js';
import { automationTools } from './tools/automation.js';
import { booksTools } from './tools/books.js';
import { booksIntakeTools } from './tools/books-intake.js';
import { brandDropsTools } from './tools/brand-drops.js';
import { brandingTools } from './tools/branding.js';
import { bulkBatchTools } from './tools/bulk-batches.js';
import { buyerTools } from './tools/buyer.js';
import { buyerCommerceTools } from './tools/buyer-commerce.js';
import { buyerCreationReviewTools } from './tools/buyer-creation-reviews.js';
import { buyerGiftCardTools } from './tools/buyer-gift-cards.js';
import { buyerListTools } from './tools/buyer-lists.js';
import { buyerLiveTools } from './tools/buyer-live.js';
import { buyerOrderTools } from './tools/buyer-orders.js';
import { buyerPackTools } from './tools/buyer-packs.js';
import { buyerW7Tools } from './tools/buyer-w7.js';
import { buyerWave3Tools } from './tools/buyer-wave3.js';
import { buyerXmarketTools } from './tools/buyer-xmarket.js';
import { buyerXmarketExtraTools } from './tools/buyer-xmarket-extras.js';
import { calendarTools } from './tools/calendar.js';
import { campaignTools } from './tools/campaigns.js';
import { canonicalCategoryTools } from './tools/canonical-categories.js';
import { catalogLookupTools } from './tools/catalog-lookup.js';
import { catalogMatchesTools } from './tools/catalog-matches.js';
import { cbxTools } from './tools/cbx.js';
import { cbxOpsTools } from './tools/cbx-ops.js';
import { cbxRewardTools } from './tools/cbx-rewards.js';
import { cbxWalletPaymentTools } from './tools/cbx-wallet-payments.js';
import { channelInventoryTools } from './tools/channel-inventory.js';
import { compWatchlistsTools } from './tools/comp_watchlists.js';
import { connectedAppsTools } from './tools/connected_apps.js';
import { connectionHealthTools } from './tools/connection-health.js';
import { connectionPanelsTools } from './tools/connection-panels.js';
import { connectionStoresTools } from './tools/connection-stores.js';
import { consignmentTools } from './tools/consignment.js';
import { conversationsTools } from './tools/conversations.js';
import { cosmTools } from './tools/cosm.js';
import { creatorCardsTools } from './tools/creator-cards.js';
import { creatorCreationsTools } from './tools/creator-creations.js';
import { creatorItemsTools } from './tools/creator-items.js';
import { creatorPlatformTools } from './tools/creator-platform.js';
import { creatorStudioTools } from './tools/creator-studio.js';
import { crmTools } from './tools/crm.js';
import { crosslyWalletTools } from './tools/crossly-wallet.js';
import { customDataTools } from './tools/custom-data.js';
import { customersTools } from './tools/customers.js';
import { daoTools } from './tools/dao.js';
import { delistOutcomesTools } from './tools/delist-outcomes.js';
import { detectedEventsTools } from './tools/detected_events.js';
import { developerAppsTools } from './tools/developer-apps.js';
import { deviceTools } from './tools/devices.js';
import { discordTools } from './tools/discord.js';
import { discountProgramTools } from './tools/discount-programs.js';
import { discountPromoTools } from './tools/discount-promos.js';
import { dropsTools } from './tools/drops.js';
import { ebayBusinessPoliciesTools } from './tools/ebay-business-policies.js';
import { emailConnectionsTools } from './tools/email_connections.js';
import { emailEventsTools } from './tools/email_events.js';
import { embedsTools } from './tools/embeds.js';
import { eventPoliciesTools } from './tools/event_policies.js';
import { evidenceTools } from './tools/evidence.js';
import { fieldRulesTools } from './tools/field-rules.js';
import { friendsBoardsClubsTools } from './tools/friends-boards-clubs.js';
import { fulfillmentTools } from './tools/fulfillment.js';
import { fundingTools } from './tools/funding.js';
import { fundingControlsTools } from './tools/funding-controls.js';
import { fundingPayTools } from './tools/funding-pay.js';
import { gamesTools } from './tools/games.js';
import { geoTools } from './tools/geo.js';
import { glanceTools } from './tools/glance.js';
import { gradingTools } from './tools/grading.js';
import { groupBuyTools } from './tools/group-buys.js';
import { homesTools } from './tools/homes.js';
import { houseGameTools } from './tools/house-games.js';
import { hubAgentTools } from './tools/hub-agent.js';
import { hubProgramsTools } from './tools/hub-programs.js';
import { importsTools } from './tools/imports.js';
import { inboxTools } from './tools/inbox.js';
import { inboxTriageTools } from './tools/inbox-triage.js';
import { integrationTools } from './tools/integrations.js';
import { inventoryTools } from './tools/inventory.js';
import { inventoryHoldsTools } from './tools/inventory-holds.js';
import { inventoryKitsTools } from './tools/inventory-kits.js';
import { inventoryLabelsTools } from './tools/inventory-labels.js';
import { inventoryLocationTools } from './tools/inventory-locations.js';
import { asanaTools } from './tools/asana.js';
import { linearTools } from './tools/linear.js';
import { listingAdsTools } from './tools/listing-ads.js';
import { listingDefaultsTools } from './tools/listing-defaults.js';
import { listingIssuesTools } from './tools/listing-issues.js';
import { listingProposalsTools } from './tools/listing-proposals.js';
import { listingRevisionsTools } from './tools/listing-revisions.js';
import { listingScheduleTools } from './tools/listing-schedule.js';
import { listingWordRulesTools } from './tools/listing-word-rules.js';
import { listingsTools } from './tools/listings.js';
import { liveDestinationsTools } from './tools/live-destinations.js';
import { liveShowTools } from './tools/live-shows.js';
import { lookbookTools } from './tools/lookbooks.js';
import { loyaltyAirdropTools } from './tools/loyalty-airdrops.js';
import { loyaltyPointsRewardsTools } from './tools/loyalty-points-rewards.js';
import { magicTools } from './tools/magic.js';
import { magicAutoTools } from './tools/magic-auto.js';
import { marketTools } from './tools/market.js';
import { marketingTools } from './tools/marketing.js';
import { marketplaceAdsTools } from './tools/marketplace-ads.js';
import { marketplaceCatalogTools } from './tools/marketplace-catalog.js';
import { mobileTools } from './tools/mobile.js';
import { neighbourhoodsTools } from './tools/neighbourhoods.js';
import { nftMarketTools } from './tools/nft-market.js';
import { notificationRoutingTools } from './tools/notification-routing.js';
import { notionTools } from './tools/notion.js';
import { offerRulesTools } from './tools/offer-rules.js';
import { offersTools } from './tools/offers.js';
import { offersReceivedTools } from './tools/offers-received.js';
import { openPlatformTools } from './tools/open-platform.js';
import { orderRelayTools } from './tools/order-relay.js';
import { ordersTools } from './tools/orders.js';
import { partnerTools } from './tools/partner.js';
import { passportTools } from './tools/passports.js';
import { patTools } from './tools/pat.js';
import { payoutTools } from './tools/payout.js';
import { policyDetailTools } from './tools/policy-detail.js';
import { policyPresetsTools } from './tools/policy-presets.js';
import { priceHistoryTools } from './tools/price-history.js';
import { priceRulesTools } from './tools/price-rules.js';
import { productFeedTools } from './tools/product-feeds.js';
import { productSetTools } from './tools/product-sets.js';
import { productionTools } from './tools/production.js';
import { quickbooksTools } from './tools/quickbooks.js';
import { referenceTools } from './tools/reference.js';
import { reorderPointsTools } from './tools/reorder-points.js';
import { repriceTools } from './tools/reprice.js';
import { reputationTools } from './tools/reputation.js';
import { restockTools } from './tools/restock.js';
import { restockOrdersTools } from './tools/restock-orders.js';
import { returnsTools } from './tools/returns.js';
import { salesTools } from './tools/sales.js';
import { sandboxTools } from './tools/sandbox.js';
import { savedViewsTools } from './tools/saved_views.js';
import { scanTools } from './tools/scan.js';
import { searchTools } from './tools/search.js';
import { sellerEventTools } from './tools/seller-events.js';
import { sellerOpsTools } from './tools/seller-ops.js';
import { sellerProfileTools } from './tools/seller-profile.js';
import { sellerProfileShareTools } from './tools/seller-profile-share.js';
import { sellerXmarketTools } from './tools/seller-xmarket.js';
import { sentryTools } from './tools/sentry.js';
import { showroomTools } from './tools/showroom.js';
import { showroomsTools } from './tools/showrooms.js';
import { skuPresetTools } from './tools/sku-presets.js';
import { slackAppTools } from './tools/slack-app.js';
import { sourceSyncTools } from './tools/source-sync.js';
import { sourcingTools } from './tools/sourcing.js';
import { spatialTools } from './tools/spatial.js';
import { spatialAuctionTools } from './tools/spatial-auction.js';
import { spatialEmotesTools } from './tools/spatial-emotes.js';
import { spatialEmployeeTools } from './tools/spatial-employee.js';
import { spatialPartyTools } from './tools/spatial-party.js';
import { spatialRoomTools } from './tools/spatial-rooms.js';
import { sponsoredAdsTools } from './tools/sponsored-ads.js';
import { stallsTools } from './tools/stalls.js';
import { stockAdjustmentsTools } from './tools/stock-adjustments.js';
import { stockCountsTools } from './tools/stock-counts.js';
import { storeCreditTools } from './tools/store-credit.js';
import { storeGiftCardTools } from './tools/store-gift-cards.js';
import { storeReviewTools } from './tools/store-reviews.js';
import { storeSettingsCopyTools } from './tools/store-settings-copy.js';
import { storeSetupTools } from './tools/store-setup.js';
import { storefrontTools } from './tools/storefront.js';
import { storefrontShippingTools } from './tools/storefront-shipping.js';
import { storefrontSiteTools } from './tools/storefront-site.js';
import { storefrontsTools } from './tools/storefronts.js';
import { storiesLiveStudioTools } from './tools/stories-live-studio.js';
import { studioTools } from './tools/studio.js';
import { supabaseTools } from './tools/supabase.js';
import { takeOverTools } from './tools/take-over.js';
import { taxTools } from './tools/tax.js';
import { taxonomyTools } from './tools/taxonomy.js';
import { tcgTools } from './tools/tcg.js';
import { tcgCompetitiveTools } from './tools/tcg-competitive.js';
import { tcgCreatorTools } from './tools/tcg-creator.js';
import { teamTools } from './tools/team.js';
import { teamGovernanceTools } from './tools/team-governance.js';
import { teamRoleTools } from './tools/team-roles.js';
import { teamStoreTools } from './tools/team-stores.js';
import { templatesTools } from './tools/templates.js';
import { toolboxTools } from './tools/toolbox.js';
import { tradeBlockTools } from './tools/trade-block.js';
import type { ToolDef } from './tools/types.js';
import { unitsTools } from './tools/units.js';
import { variationGroupTools } from './tools/variation_groups.js';
import { vaultMarketsOptionsProTools } from './tools/vault-markets-options-pro.js';
import { vaultMarketsSharesPlusTools } from './tools/vault-markets-shares-plus.js';
import { videoStudioTools } from './tools/video-studio.js';
import { walletContextTools } from './tools/wallet-contexts.js';
import { web3Tools } from './tools/web3.js';
import { web3BookTools } from './tools/web3-book.js';
import { web3CrossListTools } from './tools/web3-crosslist.js';
import { web3HubTools } from './tools/web3-hub.js';
import { web3LaunchToolsTools } from './tools/web3-launch-tools.js';
import { web3LaunchpadTools } from './tools/web3-launchpad.js';
import { web3StoreWalletTools } from './tools/web3-store-wallets.js';
import { web3WorldLiveTools } from './tools/web3-world-live.js';
import { webhooksTools } from './tools/webhooks.js';
import { wholesaleTools } from './tools/wholesale.js';
import { wholesaleDropTools } from './tools/wholesale-drops.js';
import { wholesaleQuoteTools } from './tools/wholesale-quotes.js';
import { wholesaleStoreTools } from './tools/wholesale-store.js';
import { wholesaleTermsTools } from './tools/wholesale-terms.js';
import { wholesaleW5W6Tools } from './tools/wholesale-w5-w6.js';
import { workAssignmentTools } from './tools/work-assignment.js';
import { workflowTools } from './tools/workflows/index.js';
import { worldTools } from './tools/world.js';
import { worldAccountTools } from './tools/world-account.js';
import { worldArcadeTools } from './tools/world-arcade.js';
import { worldAuroraTools } from './tools/world-aurora.js';
import { worldBoothTools } from './tools/world-booths.js';
import { worldCapabilityTools } from './tools/world-capabilities.js';
import { worldChestsTools } from './tools/world-chests.js';
import { worldContestTools } from './tools/world-contests.js';
import { worldConventionTools } from './tools/world-conventions.js';
import { worldCreatorTools } from './tools/world-creator.js';
import { worldFirefliesTools } from './tools/world-fireflies.js';
import { worldGameTools } from './tools/world-games.js';
import { worldGrailsTools } from './tools/world-grails.js';
import { worldHallTools } from './tools/world-hall.js';
import { worldHomeTools } from './tools/world-homes.js';
import { worldHuntTools } from './tools/world-hunt.js';
import { worldKitesTools } from './tools/world-kites.js';
import { worldLanternsTools } from './tools/world-lanterns.js';
import { worldLiveTools } from './tools/world-live.js';
import { worldManageTools } from './tools/world-manage.js';
import { worldMarketTools } from './tools/world-market.js';
import { worldPartyTools } from './tools/world-parties.js';
import { worldPlaceTools } from './tools/world-places.js';
import { worldProvenanceTools } from './tools/world-provenance.js';
import { worldSpaceTools } from './tools/world-spaces.js';
import { worldStaffTools } from './tools/world-staff.js';
import { worldStreetTools } from './tools/world-streets.js';
import { worldTrialsTools } from './tools/world-trials.js';
import { worldWishesTools } from './tools/world-wishes.js';
import { worldsTools } from './tools/worlds.js';
import { worldsAdsTools } from './tools/worlds-ads.js';
import { worldsAnalyticsTools } from './tools/worlds-analytics.js';
import { worldsAssetsTools } from './tools/worlds-assets.js';
import { worldsAssistantTools } from './tools/worlds-assistant.js';
import { worldsBadgesTools } from './tools/worlds-badges.js';
import { worldsDataTools } from './tools/worlds-data.js';
import { worldsDiscoveryTools } from './tools/worlds-discovery.js';
import { worldsEngageTools } from './tools/worlds-engage.js';
import { worldsGalleryTools } from './tools/worlds-gallery.js';
import { worldsGamesTools } from './tools/worlds-games.js';
import { worldsGuardiansTools } from './tools/worlds-guardians.js';
import { worldsMoneyTools } from './tools/worlds-money.js';
import { worldsPackagesTools } from './tools/worlds-packages.js';
import { worldsSafetyTools } from './tools/worlds-safety.js';
import { worldsServicesTools } from './tools/worlds-services.js';
import { worldsStudioTools } from './tools/worlds-studio.js';
import { worldsTeamTools } from './tools/worlds-team.js';

const TOOL_DOMAINS: ToolDef[][] = [
  inventoryTools,
  listingsTools,
  ordersTools,
  returnsTools,
  workAssignmentTools,
  customersTools,
  salesTools,
  inboxTools,
  inboxTriageTools,
  conversationsTools,
  analyticsTools,
  booksTools,
  booksIntakeTools,
  hubProgramsTools,
  storeSetupTools,
  discountProgramTools,
  discountPromoTools,
  loyaltyPointsRewardsTools,
  storeCreditTools,
  groupBuyTools,
  accountsTools,
  connectionStoresTools,
  connectionPanelsTools,
  ebayBusinessPoliciesTools,
  connectionHealthTools,
  partnerTools,
  marketplaceCatalogTools,
  accountTools,
  automationTools,
  workflowTools,
  webhooksTools,
  referenceTools,
  aiTools,
  integrationTools,
  linearTools,
  asanaTools,
  importsTools,
  catalogMatchesTools,
  priceHistoryTools,
  templatesTools,
  taxTools,
  taxonomyTools,
  canonicalCategoryTools,
  catalogLookupTools,
  marketTools,
  embedsTools,
  videoStudioTools,
  buyerTools,
  buyerLiveTools,
  buyerGiftCardTools,
  buyerXmarketTools,
  buyerXmarketExtraTools,
  buyerPackTools,
  buyerW7Tools,
  passportTools,
  liveShowTools,
  storiesLiveStudioTools,
  liveDestinationsTools,
  friendsBoardsClubsTools,
  buyerWave3Tools,
  sellerXmarketTools,
  sellerOpsTools,
  repriceTools,
  fulfillmentTools,
  buyerCommerceTools,
  buyerOrderTools,
  buyerCreationReviewTools,
  buyerListTools,
  scanTools,
  patTools,
  connectedAppsTools,
  appsTools,
  developerAppsTools,
  appProfileTools,
  magicTools,
  magicAutoTools,
  compWatchlistsTools,
  restockTools,
  savedViewsTools,
  mobileTools,
  teamTools,
  teamStoreTools,
  teamRoleTools,
  teamGovernanceTools,
  notificationRoutingTools,
  discordTools,
  sourcingTools,
  actionLogTools,
  emailConnectionsTools,
  emailEventsTools,
  eventPoliciesTools,
  detectedEventsTools,
  offersTools,
  offersReceivedTools,
  glanceTools,
  tradeBlockTools,
  productionTools,
  gradingTools,
  stallsTools,
  neighbourhoodsTools,
  homesTools,
  reputationTools,
  worldLiveTools,
  dropsTools,
  spatialEmotesTools,
  spatialPartyTools,
  gamesTools,
  worldTools,
  worldPlaceTools,
  worldConventionTools,
  worldBoothTools,
  spatialRoomTools,
  showroomTools,
  showroomsTools,
  worldCreatorTools,
  creatorStudioTools,
  creatorCreationsTools,
  worldCapabilityTools,
  worldContestTools,
  worldGameTools,
  creatorPlatformTools,
  worldsDiscoveryTools,
  worldsTools,
  worldsDataTools,
  worldsMoneyTools,
  worldsStudioTools,
  worldsAssetsTools,
  worldsAssistantTools,
  studioTools,
  worldsAdsTools,
  worldsGalleryTools,
  worldsBadgesTools,
  worldsSafetyTools,
  openPlatformTools,
  worldsGuardiansTools,
  worldsAnalyticsTools,
  worldsTeamTools,
  worldsGamesTools,
  worldsEngageTools,
  worldsPackagesTools,
  worldsServicesTools,
  toolboxTools,
  worldAccountTools,
  worldStreetTools,
  worldMarketTools,
  worldManageTools,
  worldSpaceTools,
  worldPartyTools,
  worldHomeTools,
  tcgTools,
  houseGameTools,
  crosslyWalletTools,
  walletContextTools,
  storeGiftCardTools,
  marketingTools,
  campaignTools,
  storeReviewTools,
  hubAgentTools,
  consignmentTools,
  tcgCreatorTools,
  creatorItemsTools,
  creatorCardsTools,
  tcgCompetitiveTools,
  worldHuntTools,
  worldWishesTools,
  worldStaffTools,
  worldFirefliesTools,
  worldLanternsTools,
  worldKitesTools,
  worldHallTools,
  worldAuroraTools,
  worldGrailsTools,
  worldProvenanceTools,
  worldChestsTools,
  sellerProfileShareTools,
  worldTrialsTools,
  worldArcadeTools,
  nftMarketTools,
  web3Tools,
  web3LaunchpadTools,
  web3HubTools,
  web3StoreWalletTools,
  web3LaunchToolsTools,
  web3WorldLiveTools,
  web3BookTools,
  web3CrossListTools,
  ...VAULT_MARKETS_TOOL_DOMAINS,
  policyPresetsTools,
  policyDetailTools,
  geoTools,
  channelInventoryTools,
  sandboxTools,
  productSetTools,
  priceRulesTools,
  storeSettingsCopyTools,
  skuPresetTools,
  customDataTools,
  fieldRulesTools,
  bulkBatchTools,
  appManagedTools,
  takeOverTools,
  orderRelayTools,
  sourceSyncTools,
  storefrontShippingTools,
  storefrontTools,
  storefrontSiteTools,
  sellerProfileTools,
  productFeedTools,
  storefrontsTools,
  lookbookTools,
  crmTools,
  supabaseTools,
  notionTools,
  quickbooksTools,
  sponsoredAdsTools,
  adsBillingTools,
  listingAdsTools,
  marketplaceAdsTools,
  sellerEventTools,
  calendarTools,
  appointmentTools,
  appointmentManageTools,
  brandDropsTools,
  brandingTools,
  deviceTools,
  searchTools,
  unitsTools,
  inventoryHoldsTools,
  inventoryLocationTools,
  stockCountsTools,
  restockOrdersTools,
  stockAdjustmentsTools,
  reorderPointsTools,
  inventoryKitsTools,
  inventoryLabelsTools,
  listingRevisionsTools,
  listingProposalsTools,
  delistOutcomesTools,
  listingIssuesTools,
  listingScheduleTools,
  listingDefaultsTools,
  listingWordRulesTools,
  offerRulesTools,
  evidenceTools,
  spatialTools,
  spatialAuctionTools,
  spatialEmployeeTools,
  wholesaleTools,
  wholesaleStoreTools,
  wholesaleW5W6Tools,
  wholesaleQuoteTools,
  wholesaleDropTools,
  wholesaleTermsTools,
  payoutTools,
  fundingTools,
  fundingControlsTools,
  fundingPayTools,
  loyaltyAirdropTools,
  cbxTools,
  cbxRewardTools,
  adsTools,
  cbxOpsTools,
  cosmTools,
  daoTools,
  cbxWalletPaymentTools,
  variationGroupTools,
  vaultMarketsOptionsProTools,
  vaultMarketsSharesPlusTools,
  slackAppTools,
  sentryTools,
];

/**
 * Every tool, flattened.
 *
 * Not only an MCP concern: `@crossly/cli` generates its entire command tree
 * from exactly this array, so one definition serves both surfaces and neither
 * can drift from the other.
 *
 * The buyer tools that moved to @crossly/buyer-mcp are marked deprecated here
 * for their last release (deprecations.ts).
 */
export const ALL_TOOLS: ToolDef[] = markMovedToBuyerMcp(TOOL_DOMAINS.flat());

export type { ToolDef } from './tools/types.js';
