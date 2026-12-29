/**
 * The short text the hosted default (`directory`) list serves for a tool or one of its arguments, written by hand
 * where the full text was long. compact.ts applies it; a named toolset (`?toolsets=core`, `all`, ...) and the stdio
 * server keep the full text from the tool's own file.
 *
 * Why: Anthropic's Connectors Directory reads at most 120 KB of tool list (rejection of 2026-12-28, the list was
 * 197 KB). Cutting a long description at a sentence end kept the first sentences, not the ones that matter, so the
 * long ones are rewritten here instead. `__tests__/directory-size.test.ts` holds the size.
 *
 * Rules for every text in this file (two directories review it):
 *   - say what the tool does, when to use it, what it changes, and whether it acts on a marketplace or reaches a
 *     buyer (anything outside the seller's Crossly account);
 *   - no return-shape dumps, HTTP routes or internal notes;
 *   - never say HOW a marketplace is connected, and claim no marketplace partnership;
 *   - a tool text fits MAX_TOOL_DESCRIPTION and an argument text MAX_PROPERTY_DESCRIPTION (compact.ts) uncut;
 *   - the sentence naming an AI model is not written here: ai-disclosure.ts adds it.
 * A key that is not a default tool (or not one of its arguments) fails the size test: delete it when a tool leaves.
 */

const PREVIEW_FIRST =
  'call with `preview: true` first and tell the seller how many are eligible and why the rest are skipped.';

/** Tool name → the description the default list serves. */
export const DIRECTORY_TOOL_TEXT: Readonly<Record<string, string>> = {
  // listings
  list_listings:
    "List the seller's listings across their marketplaces: see what is live, find a listing to edit or delist, or check coverage per marketplace. Filter by platform, status and kind (physical or web3). Read-only, paginated.",
  crosspost_listing:
    'Publish an item to one or more of the seller\'s marketplaces: the main "list it for me" action. Pass an existing inventoryItemId (preferred: a sale on one marketplace then ends the others), or `data` with createInventoryItem: true. Creates live public listings on those marketplaces, one background job each.',
  update_listing:
    'Edit a listing (price, title, photos, any field) and push the change to the marketplaces it is live on. `changes` holds only the fields to change. Omit `platforms` for every marketplace the listing is on. Changes live public listings, one background job per marketplace.',
  delist:
    'End a listing on one or more marketplaces. Without `platforms` it is taken down from EVERY marketplace it is live on, one background job each. For manual takedowns: when an item sells, its other listings are ended automatically.',
  import_listing_by_url:
    'Link a listing that is already live on a marketplace to an existing Crossly listing, from its URL: Crossly reads the title, price, photos and condition from that marketplace and tracks the listing from then on. Use when the seller listed an item outside Crossly. Nothing changes on the marketplace.',
  duplicate_listing:
    'Copy one of the seller\'s listings into 1-50 new DRAFT listings ("list similar"): title, description, price, specifics, photos and per-marketplace overrides are copied; marketplace state and sales are not. Nothing is published: edit each draft with update_listing, then crosspost_listing.',
  send_offers_to_likers: `Send a private offer to the buyers who liked or are watching each selected listing, on the marketplaces that have such offers. Each marketplace's offer rules apply and no offer goes below the seller's floor. Offers reach real buyers: ${PREVIEW_FIRST}`,
  share_listings: `Share each selected listing now on the marketplaces that have sharing. Acts on the marketplaces: ${PREVIEW_FIRST}`,
  relist_stale_listings: `End and relist the marketplace copies of each selected listing that have been live at least minAgeDays, so they show as new. Changes live listings: ${PREVIEW_FIRST}`,
  drop_listing_prices: `Lower the price of each selected listing by a percent or an amount, never below floorCents. Changes live prices, and some marketplaces notify buyers: ${PREVIEW_FIRST}`,
  check_listing_readiness:
    "Check whether a listing can publish to each marketplace and what is missing (shipping terms, handling time, ship-from ZIP, returns, payment). The seller's store and default policies are applied first. Each marketplace comes back ready or not, with a seller-readable reason and where to fix it. Read-only.",
  list_publish_tasks:
    "List the Publishing queue: one row per listing and marketplace for each crosspost, update, delist or relist job of the last 30 days, newest first. `state` picks active, failed or done. A failed task carries the marketplace's error in plain words and what was sent. Read-only.",
  retry_publish_tasks:
    'Retry failed publish tasks (ids from list_publish_tasks with state=failed): each is sent to its marketplace again with the listing as it is now, through the usual plan and marketplace limits. Fix the cause first when the failure names one. Returns what was retried and what was skipped, with reasons.',
  start_import:
    "Import the seller's existing listings from one of their marketplaces into Crossly: creates an inventory item and a listing record for each, deduplicated by SKU or marketplace listing id. Nothing changes on that marketplace. Returns a job id at once; follow it with get_import.",
  listing_magic_fill:
    "Fill the empty fields of ONE marketplace tab of an existing listing (category, attributes) from the listing's own data. Never overwrites a field the seller set, and changes only the listing stored in Crossly. Use when a marketplace was added after the listing was created, or its tab looks sparse.",
  magic_scan:
    "Start a Magic List scan: identify an item from its photos (or a retail product link) and find matching and comparable marketplace listings, to price and draft a listing. Add tag or label closeups for size, brand and material. Returns a runId and the matches: pass the ones the seller confirms to magic_synthesize. Counts against the seller's scan allowance.",
  magic_synthesize:
    'Turn the confirmed matches of a magic_scan run into a draft listing (title, description, suggested price, category), saved in Crossly. Nothing is published: pass the draft to crosspost_listing when the seller approves it.',
  list_recent_magic_scans:
    "List the seller's recent Magic List scans (up to 8) with their top match, to resume one. Read-only.",
  magic_get_draft:
    'Get a Magic List draft by id: title, description, suggested price, photos and category, ready to pass to crosspost_listing. Read-only.',
  search:
    "Search the seller's whole Crossly account with one query: inventory, listings, orders, sales, customers, conversations, offers, shipments and returns. Use it first when the user names something by an identifier: an order or tracking number, a SKU, a barcode, a buyer handle, a marketplace listing id or a listing URL. Read-only.",
  get_listing_issues:
    "List what needs attention across the seller's listings, most severe first: sold but still live, partly delisted, quantity or price out of line, missing SKU, failed publish, stale sync, hidden by the marketplace. Each issue names the listing, the marketplace, the reason and the fix fix_listing_issue can run. Read-only.",
  fix_listing_issue:
    'Run the fix of one issue from get_listing_issues (its `fix.verb`). Some fixes act on the marketplace: delist takes a live listing down and apply_price changes a live price, so run those only when the seller asked or the item is sold out. add_sku and resolve_variations cannot be run here: the seller does those in Crossly.',
  schedule_listings:
    'Book listings to publish, delist or relist later: all at one time (mode "at") or spread over days (mode "drip"). publish needs `platforms` unless the listing already has some booked; delist and relist without `platforms` act on every marketplace it is live on. Booking again moves it. The booked action runs on the marketplaces at that time.',
  list_delist_outcomes:
    'List recent sales (60 days by default), each with what happened to the same item on every other marketplace it was listed on: delisted, quantity lowered, not listed, failed or pending. Use it to find an item that sold but is still for sale elsewhere. Read-only.',
  // inventory
  list_inventory:
    "List the seller's inventory items (the catalog, separate from the per-marketplace listings). Use it to find an item, get its id for crossposting, or see what is in stock. Filter by status or free-text search. Read-only, paginated.",
  create_inventory_item:
    "Add an item to the seller's catalog in Crossly. It is NOT listed on any marketplace: call crosspost_listing with the returned id (price and description are set there). Required: defaultTitle.",
  adjust_stock:
    "Change one inventory item's available stock with a reason: `delta` (+3 received, -1 damaged) or `setTo` (the final count), never both. The reason must fit the direction. lost and written_off also record the cost as a write-off in Books. The new count is pushed to every marketplace the item is on (0 ends its listings) unless syncMarketplaces is false.",
  // orders
  list_orders:
    "List the seller's orders from every marketplace: what needs shipping, what shipped, or one buyer's order. Filter by status, platform, channel or order number. Each row has the buyer, the shipping address when known, tracking, and the sale amounts (price, fees, tax, shipping) in dollars with its line items. Read-only, paginated.",
  get_order:
    'Get one order by its Crossly id: buyer, shipping address, tracking, and the sale amounts in dollars with line items. Name the order to the user by orderNumber, else platformOrderId. Call it before acting on an order so the user sees what they are acting on. Read-only.',
  get_order_shipments:
    'List the parcels an order shipped in (an order can ship in more than one box; get_order shows only the first). Each parcel has carrier, service, tracking number, label cost and where the label came from. Use it for tracking and label-cost questions. Read-only.',
  check_cancel_eligibility:
    "Ask the order's marketplace whether the order can still be cancelled and which reason codes it accepts. Cancels nothing. Call it before cancel_order: accepted reasons differ per order and a wrong one is refused.",
  get_proof_of_delivery:
    "Get proof of delivery for an order, for a buyer who says it never arrived: the carrier's own delivery scan with date and place, the scan history and a signature when one was captured. `gaps` lists why the evidence is weak: read it before advising the seller to file a claim. Read-only.",
  cancel_order:
    'Cancel an order before it ships. Usually irreversible: confirm with the user first and take the reason from check_cancel_eligibility. On a Crossly marketplace order the buyer is refunded and the stock returned. On another marketplace the cancellation is sent there when Crossly can; when it cannot the call fails, the seller cancels on the marketplace, and you call again with recordOnly: true.',
  message_buyer:
    "Send a message to an order's buyer on the marketplace (eBay orders only; elsewhere reply in the buyer's conversation with the inbox tools). The message reaches a real buyer and is saved in the Crossly inbox. Fails with buyer_username_pending right after a sale, until the buyer's handle arrives.",
  submit_tracking:
    'Mark an order shipped: sends the tracking number and carrier to the marketplace the order came from, where the buyer sees it. Carrier is a slug such as usps, ups, fedex or dhl. Pass an idempotencyKey so a retry does not submit twice.',
  list_cancel_requests:
    "List buyer cancel requests waiting on the seller, newest first: the order, the marketplace, the buyer's reason, the deadline to answer (respondBy) and whether Crossly can cancel it on the marketplace. Use it to tell the seller what needs an answer, soonest deadline first. Read-only.",
  respond_cancel_request:
    "Approve or decline a buyer's cancel request. Confirm with the user first: approve cancels the order on its marketplace and returns the stock, and on a Crossly marketplace order refunds the buyer. Where Crossly cannot cancel on that marketplace the call fails: the seller approves it there, then you call again with recordOnly: true.",
  order_update:
    "Update one order: its fulfillment status, the private seller note, or the tracking number. A tracking number marks the order shipped and is sent to the order's marketplace, where the buyer sees it. Status changes also fire the seller's own webhooks and automations.",
  create_return:
    "Open a return record on one of the seller's orders (the inventory side of a return; refunding is a separate step). Refused with 409 open_return_exists while another return on the same order is still open.",
  get_return: 'Fetch one return record by UUID: its status, its reason and the order it belongs to. Read-only.',
  // sales and offers
  list_sales:
    'List sales from every marketplace, one row per item sold, with sale price, marketplace fee, platform, date and the inventory item. Use it to review revenue or find one sale. For totals use get_analytics_summary instead of adding pages up. Read-only.',
  get_offer_floor:
    "Get the lowest price an offer may be accepted or countered at for one listing on one marketplace: the listing's floor, else the item's, converted to that marketplace's price and raised to break-even when the seller turned that guard on. Offer automation uses the same number. Read-only.",
  list_crossly_offers:
    "List buyer offers on the seller's own Crossly marketplace listings, newest first. An offer can cover several listings (a bundle): amountCents is the price for the whole set and listedTotalCents what those items were asking. Filter by status, e.g. pending for what needs a decision. Read-only.",
  respond_to_crossly_offer:
    'Accept, decline or counter a pending offer on a Crossly marketplace listing. Accept lets the buyer buy the offered items at the agreed price (the buyer still checks out; no payment is taken here). Counter needs counterCents and opens a new offer over the same items. The buyer sees the answer.',
  // marketplaces
  list_platform_accounts:
    "List the seller's marketplace accounts (a seller can have more than one per marketplace), each with platform, label, username, status and last sync. Check it before crosspost_listing: publishing to a marketplace where the seller has no working account fails. Read-only.",
  list_marketplaces:
    'List every marketplace Crossly supports and whether the seller can add it now or it is coming soon, with short capability notes and whether more than one account is allowed. Read-only.',
  get_connections_health:
    "List every marketplace account with when Crossly last saw it work and a forecast of when it will next need the seller's attention (forecast.daysLeft, forecast.expiringSoon). Use it to warn the seller before an account stops working. Read-only.",
  search_crossly_categories:
    "Search or browse Crossly's category tree: the marketplace-neutral categories a listing takes as `categoryId`, each already mapped to a category on every marketplace. Pass `q` to search by name or `path` to browse a branch; walk down to a leaf, then call get_crossly_category_aspects. Read-only.",
  list_platform_categories:
    "List one marketplace's top-level categories, in its own category ids. First step when a listing needs a marketplace-specific category: pick one, walk down with list_platform_category_children, then call get_platform_category_aspects on the leaf. Read-only.",
  suggest_platform_categories:
    "Suggest one marketplace's categories for a search phrase (a listing title works). Each hit has its id, a root-first breadcrumb and whether it is a leaf. For eBay the phrase is sent to eBay's category suggestion service; the other marketplaces are matched in Crossly's own copy of their category lists. Etsy returns nothing: browse its tree instead. Read-only.",
  get_platform_required_fields:
    "Get everything a listing needs for one marketplace in one call: the common fields (title, description, price, condition, photos, brand, size, color) plus that marketplace's own fields. Pass categoryId to include the category's item specifics. Call it before building a listing payload. Read-only.",
  // messages
  reply_to_conversation:
    "Send a text reply in a buyer conversation: it is delivered to the buyer on that conversation's marketplace, under the seller's name. Confirm the text with the user first. Pass an idempotencyKey so a retry does not post twice.",
  inbox_ai_suggest:
    'Draft a suggested reply for a buyer conversation from its message history and the linked item. Returns the text only: show it to the seller, and send it with reply_to_conversation if they approve.',
  send_offer_in_conversation:
    'Make the buyer an offer from inside a conversation, e.g. after they ask "would you take less?". Works only where the conversation\'s canSendOffer is true. `amount` is in the listing\'s currency, above 0 and below the listing price. The buyer receives it on the marketplace and can accept: confirm the amount with the user first.',
  // analytics
  get_analytics_overview:
    'The analytics overview: start here for "how is my business doing". KPIs with their change against the comparison window (net sales, profit, units, average price, margin, sell-through, days to sell, active listings), the trend, the split by marketplace, top categories, brands and items, and up to 5 insights. Read-only.',
  list_item_performance:
    'Listing-level performance, one row per listing active or sold in the period: marketplaces and status, views and favorites where reported, offers, conversations, units sold, net sales, profit, margin, days to sell, a 0-100 health score and the estimated chance a live listing sells. Use it to find what to reprice, relist or end. Read-only.',
  compare_marketplaces:
    'Compare the seller\'s marketplaces side by side, for "where should I list" or "which channel earns most": per marketplace the active and stale listings, net sales, profit, units, average price, fee and margin rates, days to sell, sell-through, cancel and return rates and offer results, each with its change. Read-only.',
  get_analytics_summary:
    'Headline numbers for the last N calendar days (default 30, max 365): the sales count, revenue (net sales) and marketplace fees in DOLLARS, plus net sales, fees and net profit in CENTS. For change over time and insights use get_analytics_overview. Use this instead of adding up list_sales pages. Read-only.',
  get_analytics_by_platform:
    "Completed sales, revenue (net sales), fees and net profit per marketplace for the last N calendar days, in DOLLARS with *Cents twins and each marketplace's share. For fee rate, days to sell, sell-through and offers per marketplace use compare_marketplaces. Read-only.",
};

const ORDER_ID = "Crossly order UUID from list_orders (not the marketplace's order id).";
const CONVERSATION_ID = "Crossly conversation UUID from list_conversations (not the marketplace's thread id).";
const PLATFORM_SLUG =
  'Marketplace slug, e.g. ebay, etsy, poshmark, mercari, depop, grailed, vinted, whatnot, vestiaire, offerup, facebook.';
const RANGE = 'Window ending today (in tz): 7d, 30d (default), 90d, 1y, ytd, all, or custom (from..to).';
const COMPARE =
  'What deltas compare against: prev (the window before, default), yoy, none, or custom (cmpFrom..cmpTo).';
const UPDATED_SINCE =
  'ISO 8601 date-time: only rows created or changed at or after it, oldest change first (a sync cursor).';
const BULK_FILTERS = 'Optional filters that narrow `listingIds` further: they only ever shrink the selection.';
const SUPPLIER =
  'Supplier: kind "retailer" or "wholesale". Retail-sourced items skip marketplaces that ban dropshipping. null clears.';
const DAYS = 'Calendar days back, today included (default 30, max 365).';

/** What crosspost_listing and update_listing share. */
const LISTING_FIELDS: Readonly<Record<string, string>> = {
  clientReferenceId:
    'Create only: your own id for the listing. A repeat create with the same id returns the listing already made.',
  categoryId: 'A category id from search_crossly_categories: sets the category on every marketplace it is mapped to.',
  itemSpecifics:
    'Item specifics, name -> value or values, e.g. { "Brand": "Levi\'s", "Size": "M" }. See get_crossly_category_aspects.',
  overrides:
    'Per-marketplace overrides, { <platform>: { <key>: value } }: a key replaces the master value on that marketplace.',
  policies: "Shipping, return and payment policy presets to apply. A kind left out uses the seller's default preset.",
  ShippingDetails:
    "eBay-style ShippingDetails ({ ShippingType, ShippingServiceOptions }): becomes the listing's shipping policy.",
  packageWeightAndSize:
    'eBay-style packageWeightAndSize ({ weight: { value, unit }, dimensions }): fills the package weight and size.',
  listingPolicies:
    'eBay business policy ids { fulfillmentPolicyId, paymentPolicyId, returnPolicyId }: used for eBay only.',
};

const forTools = (tools: readonly string[], fields: Readonly<Record<string, string>>): Record<string, string> =>
  Object.fromEntries(tools.flatMap((tool) => Object.entries(fields).map(([name, text]) => [`${tool}.${name}`, text])));

/** `<tool>.<argument>` → the description the default list serves for that top-level argument. */
export const DIRECTORY_PROPERTY_TEXT: Readonly<Record<string, string>> = {
  ...forTools(['crosspost_listing', 'update_listing'], LISTING_FIELDS),
  ...forTools(['list_listings', 'list_inventory'], { updatedSince: UPDATED_SINCE }),
  ...forTools(['send_offers_to_likers', 'share_listings', 'relist_stale_listings', 'drop_listing_prices'], {
    filters: BULK_FILTERS,
  }),
  ...forTools(['create_inventory_item', 'update_inventory_item'], { supplier: SUPPLIER }),
  ...forTools(['get_proof_of_delivery', 'submit_tracking', 'order_update'], { id: ORDER_ID }),
  ...forTools(['get_conversation', 'reply_to_conversation', 'respond_to_offer', 'conversation_update'], {
    id: CONVERSATION_ID,
  }),
  ...forTools(
    [
      'list_platform_categories',
      'list_platform_category_children',
      'get_platform_category_aspects',
      'suggest_platform_categories',
      'get_platform_required_fields',
    ],
    { platform: PLATFORM_SLUG },
  ),
  ...forTools(['get_analytics_overview', 'list_item_performance', 'compare_marketplaces'], {
    range: RANGE,
    compare: COMPARE,
  }),
  ...forTools(['get_analytics_by_platform', 'get_analytics_timeseries'], { days: DAYS }),

  'list_listings.status':
    'Lifecycle filter: draft, active (live on at least one marketplace), sold, paused or archived.',
  'list_listings.stillLive':
    'Only listings still live on a marketplace. With status="sold": sold items still for sale somewhere (oversell risk).',
  'list_listings.sortBy':
    'Sort field (default created_at). likes, watchers and views are summed over marketplaces; health = quality score.',
  'crosspost_listing.platforms':
    'Marketplace slugs to publish to, e.g. ["poshmark","ebay"]. The seller needs a working account on each.',
  'crosspost_listing.data':
    'Listing fields, merged with the inventory item defaults. At least { title, description, price, images }.',
  'crosspost_listing.createInventoryItem':
    'Create the inventory item behind this listing from `data`. Set it whenever no inventoryItemId is passed.',
  'crosspost_listing.storefrontId':
    'Crossly only: the store (uuid) the Crossly copy publishes into. Omit for the default store.',
  'update_listing.storefrontId':
    'Crossly only: move the Crossly copy into this store (uuid). Omit to leave it where it is.',
  'update_listing.changes':
    'Only the fields to change, e.g. { price: 24.99 }. Title, description, images and price work on every marketplace.',
  'delist.platformListingIds': 'Optional: end only these marketplace copies (platformListings[].id from get_listing).',
  'listing_magic_fill.note':
    'The seller\'s own words about the item, e.g. "the 1968 reissue". Outranks anything inferred from the title.',
  'duplicate_listing.inventory':
    "none (default): no inventory item. same: sells the original's stock. new: a new inventory item per copy.",
  'start_import.platform': 'Marketplace slug to import from, e.g. poshmark, mercari, depop, ebay, etsy, shopify.',
  'start_import.marketplaces':
    'eBay only: the sites to import, e.g. ["EBAY_GB"] (see list_import_sites). Omit for every site.',
  'start_import.listOnCrossly': 'Also list everything the import brings in on the Crossly marketplace.',
  'magic_scan.imageUrls':
    'Public HTTPS photo URLs. The first is the main product shot; add a size tag or label closeup for better results.',
  'magic_scan.photos':
    'What each photo shows (tag, label, back...): printed text on tag and label shots is read first.',
  'magic_scan.condition':
    "The item's condition: comparable listings in the same condition come first and price the draft.",
  'magic_scan.retailUrl':
    "A retail product page link INSTEAD of photos: the store's photos and title are scanned. Not with imageUrls.",
  'magic_scan.hint': 'Optional seller context, e.g. "1968 patch". It changes which matches come back.',
  'magic_scan.matchMode':
    "review_all = the seller confirms Crossly's picks; auto = a confident match becomes a draft; off = no scoring.",
  'magic_synthesize.confirmedMatchKeys':
    'The match keys the seller chose from the magic_scan reply ("<platform>:<externalId>"). Omit to use every match.',
  'magic_synthesize.chosenPriceCents': 'The chosen price in CENTS as an integer: 4599 means $45.99.',
  'magic_synthesize.note':
    'A correction from the seller, e.g. "it is the 1968 version". Outranks the matched listings and the scan hint.',
  'magic_get_draft.draftId': 'The draftId returned by magic_synthesize.',
  'create_inventory_item.brand': 'Brand as free text, max 80 chars, e.g. "Patagonia".',
  'create_inventory_item.size': 'Size as the seller writes it, max 40 chars, e.g. "M", "10.5", "32x30".',
  'create_inventory_item.color':
    'Colors as free text, e.g. ["black","cream"]. A marketplace that takes one color uses the first.',
  'create_inventory_item.sku':
    "The seller's own stock-keeping code, max 80 chars. Not generated and not checked for uniqueness.",
  'create_inventory_item.quantity': 'Units on hand as a whole count. Minimum 0, default 1.',
  'update_inventory_item.id': 'Inventory item UUID from list_inventory or get_inventory_item.',
  'update_inventory_item.defaultTitle':
    'New item name, max 140 chars. Does not change the titles of live marketplace listings (use update_listing).',
  'update_inventory_item.originalPrice': 'In DOLLARS as a decimal, e.g. 45.99 (not cents).',
  'update_inventory_item.condition': 'New condition slug, e.g. "new_with_tags", "like_new", "good", "fair".',
  'update_inventory_item.labels': 'REPLACES the whole label array (not merged).',
  'update_inventory_item.sku': 'New stock-keeping code, max 80 chars.',
  'update_inventory_item.quantity':
    'New total units on hand (0 or more). Crossly only: not pushed to live marketplace listings (use adjust_stock).',
  'list_orders.status':
    'One exact status, e.g. needs_fulfillment (to ship), shipped, delivered, completed, refunded, cancelled, returned.',
  'list_orders.platform': 'Marketplace slug the order came from, e.g. "ebay". Omit for all.',
  'list_orders.channel': 'Only orders from this sales channel. "wholesale" = trade orders. Omit for every channel.',
  'list_orders.details': '"pending" = only orders recorded without their price and buyer yet. Omit for every order.',
  'list_orders.orderNumber':
    'Find one order by the number a buyer quotes: a Crossly order number or a marketplace order id.',
  'list_orders.unlinked': 'true = only orders whose sale is not linked to any listing.',
  'cancel_order.reason':
    'Marketplace reason code, e.g. OUT_OF_STOCK_OR_CANNOT_FULFILL. Take it from check_cancel_eligibility.',
  'submit_tracking.labelCost':
    'Optional: what the seller paid for postage bought outside Crossly, in dollars (e.g. 4.85).',
  'respond_cancel_request.reason':
    'decline: already_shipped, shipping_today, buyer_agreed, custom_made, other or your own words. approve: a note.',
  'order_update.status':
    'New status. shipped tells the marketplace when it can; refunded stops the sale counting as revenue.',
  'order_update.notes': 'Private seller note, max 2000 chars. REPLACES the existing note; never shown to the buyer.',
  'order_update.trackingNumber':
    "Tracking number, max 100 chars. Marks the order shipped and is sent to the order's marketplace.",
  'order_update.labelCost': 'What the seller paid for postage bought outside Crossly, in dollars.',
  'list_returns.status':
    "'open' (in progress), 'closed', or one exact status such as requested, in_transit, received, inspected, restocked.",
  'create_return.restockingFeeCents':
    "CENTS the seller keeps from the refund (750 = $7.50). Omit for the store policy's fee; null = no fee.",
  'create_return.refundOnReceipt':
    "Refund the buyer through the order's marketplace once the return is delivered or inspected. Confirm first.",
  'search_crossly_categories.path': 'A branch path as returned in meta.branches[].path, e.g. "Clothing & Shoes > Men".',
  'list_platform_category_children.categoryId':
    "A category id in that marketplace's own id space, as returned by the category tools for the same marketplace.",
  'get_platform_category_aspects.categoryId':
    "The LEAF category id in that marketplace's own id space (ids are not interchangeable between marketplaces).",
  'get_platform_required_fields.categoryId':
    'Optional leaf category id of that marketplace: its item specifics are returned as inlineAspects.',
  'suggest_platform_categories.q': 'Search phrase, e.g. "vintage levi denim jacket". Empty returns nothing.',
  'list_conversations.filter':
    'unread = not yet opened; needs_reply = the buyer wrote last (30 days) or an offer is pending.',
  'list_conversations.assignee': "Team triage: 'me', 'none' (unassigned) or a team member's userId.",
  'inbox_ai_suggest.conversationId': CONVERSATION_ID,
  'conversation_update.isRead': 'Mark read (true) or unread (false) in Crossly only; the marketplace is not told.',
  'conversation_update.status': "Triage state in Crossly: 'open', 'replied', 'closed' or 'spam'.",
  'conversation_update.assigneeUserId': 'Assign the thread to this team member (userId); null unassigns.',
  'conversation_update.snoozedUntil':
    'Snooze until this ISO 8601 time (at most 90 days ahead) or until the buyer writes again. null ends it.',
  'list_item_performance.status':
    'all (default), active = live now, sold = sold in the period, unsold = no sale after minDays, ended = delisted unsold.',
  'list_item_performance.sort':
    'Sort field (default lastActivity). margin = marginRate, health = healthScore, price = current ask.',
  'get_analytics_items.page': '1-indexed page (default 1). Walks ALL sold items ever, newest first by default.',
  'get_analytics_items.sortBy': 'Sort column (default detectedAt). margin = net profit as a percent of sale price.',
  'get_analytics_items.sortOrder': 'desc (default) = biggest or newest first; asc = smallest or oldest first.',
};
