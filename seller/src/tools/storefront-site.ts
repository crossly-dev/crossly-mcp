import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The store WEBSITE (crossly.net/site/:slug and the custom domain) and the SHOP PROFILE (/shop/s/:slug).
 * Backed by /v1/storefront/site*, /v1/storefront/profile and /v1/storefront/merch (docs/STOREFRONT-SITES.md).
 */
const SOURCE_DOC =
  'ListingSource: { mode: "manual"|"tags"|"category"|"smart"|"all", listingIds?: string[] (manual, in order), tags?: string[], ' +
  'tagMatch?: "any"|"all", category?: { main, sub?, sub2? }, smart?: "newest"|"price_drops"|"best_sellers"|"most_viewed"|' +
  '"most_saved"|"on_sale"|"under_price"|"back_in_stock"|"ending_soon", priceMinCents?, priceMaxCents?, conditions?: string[], ' +
  'excludeTags?: string[], sort: "manual"|"newest"|"price_asc"|"price_desc"|"popular"|"title", limit: 1..48 }. Every filter narrows.';

const noArgs = { type: 'object', properties: {}, additionalProperties: false } as const;
const idem = (args: unknown) => (args as { idempotencyKey?: string }).idempotencyKey;

export const storefrontSiteTools: ToolDef[] = [
  {
    name: 'get_store_website',
    description:
      "Read the seller's store website: the draft design (theme, header, announcement, footer, popup, seo, pages of sections, " +
      'templates), the published design, publishedAt, draftUpdatedAt, hasUnpublishedChanges, siteEnabled and the custom domain.',
    inputSchema: noArgs,
    handler: () => apiGet('/v1/storefront/site'),
  },
  {
    name: 'save_store_website_draft',
    description:
      'Save the website draft. Send the COMPLETE design (read it with get_store_website, change it, send it back). Validated ' +
      'strictly: a bad field is an error naming its path. HTML/CSS/embeds are sanitized. Buyers see nothing until publish_store_website. ' +
      'Section kinds: hero, slideshow, product_rail, product_grid, featured_product, collection_tiles, category_tiles, image_with_text, ' +
      'rich_text, blocks, image_gallery, video, testimonials, reviews, features, stats, logo_marquee, trust_badges, faq, newsletter, countdown, cta_banner, ' +
      'about, policies, social, events, lookbooks, highlights, contact, map, embed, custom_html, divider, spacer. ' +
      'The trade-only kinds (trade_catalog_grid, trade_catalog_spotlight, trade_apply_banner, trade_terms_strip, trade_brands, trade_categories) belong on the trade site (save_trade_site_draft). ' + SOURCE_DOC,
    inputSchema: {
      type: 'object',
      properties: { design: { type: 'object', description: 'The complete SiteDesign (version: 1).' }, ...IDEMPOTENCY_PROP },
      required: ['design'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/storefront/site/draft', { design: (args as { design: unknown }).design }, idem(args)),
  },
  {
    name: 'publish_store_website',
    description: 'Publish the website draft: it becomes the live site and a version is kept (the last 30 are kept).',
    inputSchema: {
      type: 'object',
      properties: { label: { type: 'string', description: 'Optional version label, up to 80 characters.' }, ...IDEMPOTENCY_PROP },
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/storefront/site/publish', { label: (args as { label?: string }).label ?? null }, idem(args)),
  },
  {
    name: 'list_store_website_versions',
    description: 'Saved website versions, newest first: id, createdAt, reason (publish|autosave|restore|template), label, byName.',
    inputSchema: noArgs,
    handler: () => apiGet('/v1/storefront/site/versions'),
  },
  {
    name: 'restore_store_website_version',
    description: 'Copy a saved version into the draft (the current draft is kept as a version first). Publish afterwards to make it live.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Version id from list_store_website_versions.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const versionId = encodeURIComponent((args as { id: string }).id);
      return apiPost(`/v1/storefront/site/versions/${versionId}/restore`, {});
    },
  },
  {
    name: 'set_store_website_enabled',
    description: 'Switch the website on or off. On needs at least one publish. Off: /site/:slug is not found and the custom domain shows the shop profile.',
    inputSchema: {
      type: 'object',
      properties: { enabled: { type: 'boolean', description: 'true switches the website on (needs a publish), false switches it off.' } },
      required: ['enabled'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/storefront/site/enabled', { enabled: (args as { enabled: boolean }).enabled }),
  },
  {
    name: 'apply_store_website_starter',
    description: 'Replace the website draft with a starter site (the current draft is kept as a version first).',
    inputSchema: {
      type: 'object',
      properties: {
        starterId: {
          type: 'string',
          enum: ['vintage', 'sneakers', 'streetwear', 'collectibles', 'boutique', 'home', 'minimal', 'drop', 'general'],
          description: 'Which starter site to apply.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['starterId'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/storefront/site/starter', { starterId: (args as { starterId: string }).starterId }, idem(args)),
  },
  {
    name: 'preview_store_website',
    description: 'Resolve an unsaved design page like the live site would: the page, each section\'s listings and extras. pageSlug "" is the home page.',
    inputSchema: {
      type: 'object',
      properties: {
        design: { type: 'object', description: 'A SiteDesign (version: 1); unknown or bad fields fall back to defaults for the preview.' },
        pageSlug: { type: 'string', description: 'The page to resolve: "" (home) or a page slug from design.pages.' },
      },
      required: ['design'],
      additionalProperties: false,
    },
    handler: (args) => {
      const a = args as { design: unknown; pageSlug?: string };
      return apiPost('/v1/storefront/site/preview', { design: a.design, pageSlug: a.pageSlug ?? '' });
    },
  },
  {
    name: 'resolve_listing_source',
    description: 'The live listings a ListingSource selects from the store, and how many match (items, total). ' + SOURCE_DOC,
    inputSchema: {
      type: 'object',
      properties: { source: { type: 'object', description: 'The ListingSource to resolve.' } },
      required: ['source'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/storefront/site/resolve', { source: (args as { source: unknown }).source }),
  },
  {
    name: 'suggest_store_website_sections',
    description: 'Auto-build: website sections proposed from the store\'s top tags and categories (not saved; add them to the draft).',
    inputSchema: noArgs,
    handler: () => apiPost('/v1/storefront/site/suggest', {}),
  },
  {
    name: 'get_store_merch',
    description: "The store's live listings by tag, category, condition and brand (with counts) plus the price range: what a ListingSource can select.",
    inputSchema: noArgs,
    handler: () => apiGet('/v1/storefront/merch'),
  },
  {
    name: 'get_shop_profile',
    description:
      'Read the shop profile (the Crossly Shop page): bannerImageUrl, logoImageUrl, tagline, bio, accent, announcement, ' +
      'shelves (≤ 6, each a ListingSource), blocks order/visibility, allItems options, linkWebsite.',
    inputSchema: noArgs,
    handler: () => apiGet('/v1/storefront/profile'),
  },
  {
    name: 'update_shop_profile',
    description: 'Replace the shop profile. Send the COMPLETE profile (read it with get_shop_profile first). Saved straight away. ' + SOURCE_DOC,
    inputSchema: {
      type: 'object',
      properties: { profile: { type: 'object', description: 'The complete ShopProfile (version: 1).' }, ...IDEMPOTENCY_PROP },
      required: ['profile'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/storefront/profile', { profile: (args as { profile: unknown }).profile }, idem(args)),
  },
  {
    name: 'suggest_shop_profile_shelves',
    description: 'Profile shelves proposed from the store\'s top tags and categories (not saved).',
    inputSchema: noArgs,
    handler: () => apiPost('/v1/storefront/profile/suggest-shelves', {}),
  },
];
