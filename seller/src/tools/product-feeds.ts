import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

const CHANNELS = ['google', 'meta', 'tiktok', 'pinterest', 'bing', 'snapchat', 'rss', 'json', 'csv'] as const;
const FORMATS = ['xml', 'tsv', 'csv', 'atom', 'json'] as const;

const CHANNEL_DESC =
  'Which catalogue or reader pulls the feed. Marketplace catalogues: "google" = Google Merchant Center (XML or TSV); ' +
  '"meta" = ONE Meta Commerce catalogue serving Facebook Shops AND Instagram Shopping (not Facebook Marketplace; CSV, ' +
  'TSV or XML); "tiktok" = TikTok catalog (CSV or TSV); "pinterest" = Pinterest catalog (XML, TSV or CSV); "bing" = ' +
  'Microsoft Merchant Center (XML or TSV); "snapchat" = Snapchat catalog (CSV or TSV). Generic feeds any tool can read: ' +
  '"rss" (RSS 2.0 or Atom), "json" (JSON Feed 1.1), "csv" (CSV or TSV).';

const FORMAT_DESC =
  'Default wire format of the feed URL: xml (RSS 2.0, with the g: namespace for shopping channels), tsv, csv, atom ' +
  '(rss channel), json (json channel). A format the channel does not accept is rejected. Omit for the channel default. ' +
  'Every accepted format stays reachable under urls.*.';

const FILTERS_DESC =
  'Which listings go in. Only listings LIVE ON THIS STORE’S CROSSLY STOREFRONT are eligible (an item needs a page to ' +
  'land on); within those: includeCategories / excludeCategories (category names at ANY level, case-insensitive), ' +
  'includeBrands / excludeBrands, includeTags / excludeTags, includeListingIds / excludeListingIds (listing UUIDs), ' +
  'minPrice / maxPrice in the FEED’S currency (settings.currency, default USD), includeOutOfStock (default true), ' +
  'minQuantity, statuses (any of in_stock, out_of_stock, on_sale), conditions (any of new, used, refurbished), ' +
  'onPlatforms / notOnPlatforms (marketplace ids, e.g. ["ebay"]: also live there / not live there), listedWithinDays. ' +
  'The whole object is REPLACED on update, not merged. Omit for every listing.';

const SETTINGS_DESC =
  'Output choices (REPLACED, not merged, on update): fallbackBrand; idPrefix (≤10 of A-Z a-z 0-9 - _); ' +
  'fieldMap {column: {kind:"field",field} | {kind:"constant",value} | {kind:"template",template:"{title} – {brand}"} | ' +
  '{kind:"empty"}} overriding the built-in mapping; defaultGoogleCategory; columns (generic feeds: which, in order); ' +
  'currency (ISO 4217, converted at the daily rate); targetCountry (ISO 3166); language; shipping [{country, region?, ' +
  'service?, price}]; images {primaryIndex, maxAdditional, skipVideos}; utm {enabled, source, medium, campaign, ' +
  'content, term} added to every item link; refresh {mode:"live"} or {mode:"scheduled", everyHours: 1|3|6|12|24}; ' +
  'rotationGraceHours (≤168: how long a rotated-out URL keeps answering).';

const ID_DESC =
  'UUID of the feed, from list_product_feeds. Must be a feed of this store; 404 otherwise. This is the feed id, ' +
  'NOT its secret URL token.';

const LISTING_DESC = 'UUID of the listing (an item id from get_product_feed_report or list_product_feed_issues).';

// Not `as const` as a whole: a readonly `required` tuple is not the tool type's string[].
const idOnly = {
  type: 'object' as const,
  properties: { id: { type: 'string', description: ID_DESC }, ...STOREFRONT_ID_PROP },
  required: ['id'],
  additionalProperties: false,
};

const idWrite = {
  type: 'object' as const,
  properties: { id: { type: 'string', description: ID_DESC }, ...STOREFRONT_ID_PROP, ...IDEMPOTENCY_PROP },
  required: ['id'],
  additionalProperties: false,
};

type A = Record<string, unknown> & { id: string; idempotencyKey?: string };

export const productFeedTools: ToolDef[] = [
  {
    name: 'list_product_feeds',
    operation: 'listProductFeeds',
    description:
      "List the store's hosted product feeds — one secret URL per feed that Google Merchant Center, Meta Commerce " +
      'Manager (Facebook Shops + Instagram), TikTok, Pinterest, Microsoft, Snapchat or any RSS / JSON / CSV reader ' +
      'fetches on its own schedule. Each feed carries url (paste this into the channel), urls per format, destination, ' +
      'recommendedSchedule, filters, settings, enabled, previousUrlExpiresAt (a rotation’s grace window), lastFetchedAt / ' +
      'lastFetchedBy (which crawler), fetchCount, lastItemCount and lastStats. meta.store is the store and its verified ' +
      'domain (item links use it); meta.channels the feed types on offer.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/product-feeds', args),
  },
  {
    name: 'get_product_feed',
    operation: 'getProductFeed',
    description: 'One feed with its store (name, domain, url) and when each scheduled copy was last built.',
    inputSchema: idOnly,
    handler: (args) => {
      const { id, ...rest } = args as A;
      return storeGet(`/v1/product-feeds/${encodeURIComponent(id)}`, rest);
    },
  },
  {
    name: 'get_product_feed_report',
    operation: 'getProductFeedReport',
    description:
      'Validate a feed item by item without waiting for the channel: stats (items sent, itemsWithErrors held back, ' +
      'counts per issue code), up to 200 flagged items (errors first), a sample of rendered items, the store domain and ' +
      'the currency (fallbackFrom set when no rate existed and USD was used). Errors (missing_image, missing_title, ' +
      'missing_price, missing_link, invalid_link) keep the item OUT; warnings send it with reduced reach. Scans up to ' +
      '5,000 listings (truncated=true beyond) — use list_product_feed_issues to page through all of them.',
    inputSchema: idOnly,
    handler: (args) => {
      const { id, ...rest } = args as A;
      return storeGet(`/v1/product-feeds/${encodeURIComponent(id)}/report`, rest);
    },
  },
  {
    name: 'list_product_feed_issues',
    operation: 'getProductFeedIssue',
    description:
      'The feed’s flagged items one page at a time, optionally only one issue code or severity. Returns { items, ' +
      'nextCursor, scanned }; pass nextCursor back as after for the next page (null = the end).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        code: { type: 'string', description: 'Only this issue code, e.g. missing_gtin.' },
        severity: {
          type: 'string',
          enum: ['error', 'warning'],
          description: 'error = the item is left out of the feed; warning = it is included, but worth fixing.',
        },
        after: { type: 'string', description: 'nextCursor of the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Items per page, 1-100.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as A;
      return storeGet(`/v1/product-feeds/${encodeURIComponent(id)}/issues`, rest);
    },
  },
  {
    name: 'preview_product_feed',
    operation: 'getProductFeedPreview',
    description:
      'A page of the feed exactly as the channel reads it: columns, one row per item with every column value, whether ' +
      'it is included, its issues, and raw (the document text of the included rows in the chosen format).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        format: { type: 'string', enum: [...FORMATS], description: 'Default: the feed’s format.' },
        after: { type: 'string', description: 'nextCursor of the previous page.' },
        limit: { type: 'integer', minimum: 1, maximum: 50, description: 'Rows per page, 1-50.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as A;
      return storeGet(`/v1/product-feeds/${encodeURIComponent(id)}/preview`, rest);
    },
  },
  {
    name: 'list_product_feed_fetches',
    operation: 'getProductFeedFetch',
    description:
      'Who fetched the feed and when (kept 90 days): fetcher (google, meta, tiktok, pinterest, bing, snapchat, ' +
      'feed_reader, browser, other), status (200 / 304), servedFrom (live, snapshot, not_modified), tokenKind (current, ' +
      'or previous = the old URL inside a grace window), item count, bytes, duration. byFetcher sums the last 30 days.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        before: { type: 'string', description: 'nextCursor of the previous page (an ISO time).' },
        limit: { type: 'integer', minimum: 1, maximum: 100, description: 'Fetches per page, 1-100.' },
        ...STOREFRONT_ID_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...rest } = args as A;
      return storeGet(`/v1/product-feeds/${encodeURIComponent(id)}/fetches`, rest);
    },
  },
  {
    name: 'create_product_feed',
    operation: 'createProductFeed',
    description:
      'Create a hosted product feed in the store and get its secret URL. Facebook Shops / Instagram Shopping = channel ' +
      '"meta", then paste url into Commerce Manager → Catalogue → Data sources → Data feed → Use a URL. Up to 10 feeds ' +
      'per store (409 beyond). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        channel: { type: 'string', enum: [...CHANNELS], description: CHANNEL_DESC },
        name: { type: 'string', maxLength: 80, description: 'Seller-facing label (≤80 chars); defaults to the channel name. Also the feed title.' },
        format: { type: 'string', enum: [...FORMATS], description: FORMAT_DESC },
        enabled: { type: 'boolean', description: 'Default true.' },
        filters: { type: 'object', description: FILTERS_DESC },
        settings: { type: 'object', description: SETTINGS_DESC },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['channel'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return storeSend('POST', '/v1/product-feeds', body, idempotencyKey);
    },
  },
  {
    name: 'update_product_feed',
    operation: 'updateProductFeed',
    description:
      'Edit a feed (PATCH): any of name, format, enabled, filters, settings. enabled=false makes the URL answer 404 ' +
      'until switched back on, without changing it. A scheduled feed’s stored copy is rebuilt on the next fetch.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        name: { type: 'string', maxLength: 80, description: 'New label (≤80 chars). Omit to keep.' },
        format: { type: 'string', enum: [...FORMATS], description: FORMAT_DESC },
        enabled: { type: 'boolean', description: 'false pauses the feed (URL answers 404); true resumes it at the same URL.' },
        filters: { type: 'object', description: FILTERS_DESC },
        settings: { type: 'object', description: SETTINGS_DESC },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as A;
      return storeSend('PATCH', `/v1/product-feeds/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'rotate_product_feed_token',
    operation: 'createProductFeedRotate',
    description:
      "Give a feed a new secret URL. The old URL keeps answering for graceHours (default: the feed's " +
      'rotationGraceHours setting; 0 = it stops at once) so the seller can paste the new url into the channel. Use ' +
      'graceHours 0 when a URL leaked.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        graceHours: { type: 'integer', minimum: 0, maximum: 168, description: 'Hours the old URL keeps answering.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as A;
      return storeSend('POST', `/v1/product-feeds/${encodeURIComponent(id)}/rotate`, body, idempotencyKey);
    },
  },
  {
    name: 'revoke_product_feed_previous_url',
    operation: 'createProductFeedRevokePrevious',
    description: 'End a rotation’s grace window now: the previous URL stops answering.',
    inputSchema: idWrite,
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as A;
      return storeSend('POST', `/v1/product-feeds/${encodeURIComponent(id)}/revoke-previous`, rest, idempotencyKey);
    },
  },
  {
    name: 'refresh_product_feed',
    operation: 'createProductFeedRefresh',
    description: 'Drop a scheduled feed’s stored copy so the next fetch builds it fresh (no effect on a live feed).',
    inputSchema: idWrite,
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as A;
      return storeSend('POST', `/v1/product-feeds/${encodeURIComponent(id)}/refresh`, rest, idempotencyKey);
    },
  },
  {
    name: 'copy_product_feed_to_stores',
    operation: 'createProductFeedCopy',
    description:
      'Copy the feed’s channel, format, filters and settings to other stores of the seller as NEW feeds, each with its ' +
      'own secret URL (listing-id filters and per-item overrides stay with the source). Returns { created, skipped }.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        storefrontIds: { type: 'array', items: { type: 'string' }, minItems: 1, maxItems: 50, description: 'Target store ids (list_stores).' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'storefrontIds'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as A;
      return storeSend('POST', `/v1/product-feeds/${encodeURIComponent(id)}/copy`, body, idempotencyKey);
    },
  },
  {
    name: 'list_product_feed_overrides',
    operation: 'getProductFeedItem',
    description: 'The feed’s per-item overrides: values one listing sends to THIS feed only (the listing is unchanged).',
    inputSchema: idOnly,
    handler: (args) => {
      const { id, ...rest } = args as A;
      return storeGet(`/v1/product-feeds/${encodeURIComponent(id)}/items`, rest);
    },
  },
  {
    name: 'set_product_feed_item_override',
    operation: 'updateProductFeedItem',
    description:
      'Fix one listing for this feed only — e.g. a GTIN, a shorter title for Google, a Google category, a custom label ' +
      'for an ad campaign. Wins over the field mapping and the listing. All fields empty removes the override.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        listingId: { type: 'string', description: LISTING_DESC },
        title: { type: 'string', maxLength: 500, description: 'The title this feed sends instead of the listing’s.' },
        description: { type: 'string', maxLength: 10000, description: 'The description this feed sends instead of the listing’s.' },
        brand: { type: 'string', maxLength: 70, description: 'The brand this feed sends.' },
        gtin: { type: 'string', maxLength: 20, description: 'The GTIN (UPC, EAN or ISBN barcode number) this feed sends.' },
        mpn: { type: 'string', maxLength: 70, description: 'The manufacturer part number this feed sends.' },
        googleProductCategory: {
          type: 'string',
          maxLength: 250,
          description: 'A Google product category, its id or full path (e.g. "Apparel & Accessories > Shoes").',
        },
        condition: { type: 'string', enum: ['new', 'used', 'refurbished'], description: 'The condition this feed sends: new, used or refurbished.' },
        customLabel0: { type: 'string', maxLength: 100, description: 'custom_label_0, for grouping items in ad campaigns.' },
        customLabel1: { type: 'string', maxLength: 100, description: 'custom_label_1, for grouping items in ad campaigns.' },
        customLabel2: { type: 'string', maxLength: 100, description: 'custom_label_2, for grouping items in ad campaigns.' },
        customLabel3: { type: 'string', maxLength: 100, description: 'custom_label_3, for grouping items in ad campaigns.' },
        customLabel4: { type: 'string', maxLength: 100, description: 'custom_label_4, for grouping items in ad campaigns.' },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'listingId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, listingId, idempotencyKey, ...body } = args as A & { listingId: string };
      return storeSend('PUT', `/v1/product-feeds/${encodeURIComponent(id)}/items/${encodeURIComponent(listingId)}`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_product_feed_item_override',
    operation: 'deleteProductFeedItem',
    description: 'Remove one listing’s override from this feed (it goes back to the mapping and the listing).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: ID_DESC },
        listingId: { type: 'string', description: LISTING_DESC },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id', 'listingId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, listingId, idempotencyKey, ...rest } = args as A & { listingId: string };
      return storeSend('DELETE', `/v1/product-feeds/${encodeURIComponent(id)}/items/${encodeURIComponent(listingId)}`, rest, idempotencyKey);
    },
  },
  {
    name: 'delete_product_feed',
    operation: 'deleteProductFeed',
    description:
      'Delete a feed; its URL stops answering at once. The channel keeps the items it already ingested until its own ' +
      'expiry (Google ~30 days, Meta until the data source is removed) — remove the data source there too.',
    inputSchema: idWrite,
    handler: (args) => {
      const { id, idempotencyKey, ...rest } = args as A;
      return storeSend('DELETE', `/v1/product-feeds/${encodeURIComponent(id)}`, rest, idempotencyKey);
    },
  },
];
