import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * The storefront builder: design (banner, logo, theme, SEO, social links,
 * publish switch) and its ordered sections. Backed by /v1/storefront and
 * /v1/storefront/sections.
 */
const SECTION_KINDS = ['hero', 'listings', 'collections', 'about', 'policies', 'social', 'announcement', 'faq', 'creations'];

const CONFIG_DOC =
  'Per-kind settings: hero { headline?, subheadline?, imageUrl?, ctaLabel?, ctaHref?, align?: "left"|"center" }; ' +
  'listings { layout?: "grid"|"carousel" }; collections { sectionIds?: uuid[] (listings shelves to tile; empty = all) }; ' +
  'about { body?, imageUrl? } (body defaults to the storefront bio); policies { show?: ("returns"|"shipping"|"payment")[] }; ' +
  'social {} (uses the storefront socialLinks); announcement { text (≤160), href? }; faq { items: { q, a }[] (≤20) }; creations { show?: ("items"|"card_games"|"games"|"runs")[] } (empty = all).';

export const storefrontTools: ToolDef[] = [
  {
    name: 'get_storefront',
    operation: 'getStorefront',
    description:
      "Read the seller's Crossly storefront design: bannerImageUrl, logoImageUrl, tagline, bio, theme (primaryColor, " +
      'accentColor, backgroundColor, textColor as #rrggbb; font system|serif|mono|rounded|display; density compact|' +
      'comfortable|spacious; buttonStyle rounded|pill|square), seoTitle, seoDescription, socialLinks, published, and the ' +
      'custom domain if one is claimed.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/storefront'),
  },
  {
    name: 'update_storefront',
    operation: 'updateStorefront',
    description:
      "Update the seller's storefront design. Send only what changes: omitted fields are unchanged and null clears. " +
      'seoTitle ≤ 70 chars, seoDescription ≤ 160, tagline ≤ 120, bio ≤ 1000. Image fields are https urls. ' +
      'published=false keeps the design as a draft — buyers then see the standard storefront of the listings.',
    inputSchema: {
      type: 'object',
      properties: {
        bannerImageUrl: { type: ['string', 'null'], description: 'Wide banner image url (https), e.g. from the storefront image upload; null removes it.' },
        logoImageUrl: { type: ['string', 'null'], description: 'Square logo image url (https) drawn in the storefront header; null removes it.' },
        tagline: { type: ['string', 'null'], description: 'One line under the shop name, up to 120 characters; null clears it.' },
        bio: { type: ['string', 'null'], description: 'About the shop, up to 1000 characters; also the default body of an about section. null clears it.' },
        theme: {
          type: ['object', 'null'],
          description: '{ primaryColor?, accentColor?, backgroundColor?, textColor? (#rrggbb), font?, density?, buttonStyle? } — replaces the stored theme.',
        },
        seoTitle: { type: ['string', 'null'], description: 'Search/social title for the public storefront, up to 70 characters; null falls back to the shop name.' },
        seoDescription: { type: ['string', 'null'], description: 'Search/social description, up to 160 characters; null falls back to the tagline.' },
        socialLinks: {
          type: ['object', 'null'],
          description: '{ instagram?, tiktok?, x?, youtube?, facebook?, pinterest?, website? } as urls — replaces the stored set.',
        },
        published: { type: 'boolean', description: 'true shows the design to buyers; false keeps it as a draft and buyers see the standard storefront.' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPut('/v1/storefront', body, idempotencyKey);
    },
  },
  {
    name: 'list_storefront_sections',
    operation: 'listStorefrontSections',
    description: "The seller's storefront sections in display order (kind, title, visible, config, listingIds for listings shelves).",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/storefront/sections'),
  },
  {
    name: 'create_storefront_section',
    operation: 'createStorefrontSection',
    description: `Add a storefront section at the bottom (max 30). kind: ${SECTION_KINDS.join(' | ')} (default listings, which needs a title). ${CONFIG_DOC}`,
    inputSchema: {
      type: 'object',
      properties: {
        kind: { type: 'string', enum: SECTION_KINDS, description: 'hero = big banner with headline and button; listings = a named shelf of listings; collections = tiles linking to your shelves; about = your story; policies = returns/shipping/payment summary; social = your social links; announcement = a bar pinned to the top; faq = questions and answers; creations = "Made by this shop", your live Creator Studio items, card games and worlds (filled automatically).' },
        title: { type: 'string', description: '1-80 chars. Defaults per kind (e.g. "FAQ").' },
        listingIds: { type: 'array', items: { type: 'string' }, description: 'listings shelves only: platform_listing ids in display order (≤200).' },
        config: { type: 'object', description: 'Settings for the kind (see the tool description); omitted = the defaults for that kind.' },
        visible: { type: 'boolean', description: 'false builds it hidden from buyers (default true).' },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/storefront/sections', body, idempotencyKey);
    },
  },
  {
    name: 'update_storefront_section',
    operation: 'updateStorefrontSection',
    description: `Rename, show/hide, refill (listings shelves) or reconfigure one section. config replaces the stored config and is validated for the section's kind. ${CONFIG_DOC}`,
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Section uuid from list_storefront_sections.' },
        title: { type: 'string', description: 'New title, 1-80 characters.' },
        listingIds: { type: 'array', items: { type: 'string' }, description: 'listings shelves only: the full ordered list of platform_listing ids (replaces the shelf).' },
        visible: { type: 'boolean', description: 'Show (true) or hide (false) the section from buyers.' },
        config: { type: 'object', description: 'Replacement settings for the section kind (see the tool description).' },
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, ...body } = args as Record<string, unknown> & { id: string };
      return apiPatch(`/v1/storefront/sections/${encodeURIComponent(id)}`, body);
    },
  },
  {
    name: 'delete_storefront_section',
    operation: 'deleteStorefrontSection',
    description: 'Remove a storefront section. Listings on a removed shelf stay live.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'Section uuid from list_storefront_sections.' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const id = encodeURIComponent((args as { id: string }).id);
      return apiDelete(`/v1/storefront/sections/${id}`);
    },
  },
  {
    name: 'reorder_storefront_sections',
    operation: 'updateStorefrontSectionReorder',
    description: 'Set the storefront section order in one atomic call: every section id, top to bottom.',
    inputSchema: {
      type: 'object',
      properties: { ids: { type: 'array', items: { type: 'string' }, description: 'Every section uuid, in the new top-to-bottom order.' } },
      required: ['ids'],
      additionalProperties: false,
    },
    handler: (args) => apiPut('/v1/storefront/sections/reorder', { ids: (args as { ids: string[] }).ids }),
  },
];
