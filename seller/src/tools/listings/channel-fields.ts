/**
 * The structured listing fields a channel app sends on create / update
 * (api services/channel-listing/fields.ts). Spread into crosspost_listing,
 * update_listing and bulk_create_listings.
 */
export const CHANNEL_LISTING_PROPS = {
  clientReferenceId: {
    type: 'string',
    maxLength: 100,
    description:
      'Create only: your own id for the listing (SKU / product id). A repeat create with the same id returns the listing already made (existing: true) instead of a second one.',
  },
  categoryId: {
    type: 'string',
    description:
      'A Crossly canonical category id from search_crossly_categories. Sets the master category and the mapped ' +
      'category on every marketplace that has one (an explicit overrides.<platform> category still wins). 422 ' +
      'category_not_found for an unknown id.',
  },
  itemSpecifics: {
    type: 'object',
    additionalProperties: { anyOf: [{ type: 'string' }, { type: 'array', items: { type: 'string' } }] },
    description:
      'Item specifics, aspect name -> value or values, e.g. { "Brand": "Levi\'s", "Size": "M", "Features": ["Pockets"] }. ' +
      'Validated against get_crossly_category_aspects when categoryId is set: several values on a SINGLE aspect is a ' +
      '422 item_specifics_invalid; a missing required aspect or an unknown name comes back in `warnings`.',
  },
  strictItemSpecifics: {
    type: 'boolean',
    description: 'true = refuse (422) instead of warn when a required aspect is missing.',
  },
  condition: {
    type: 'string',
    enum: ['new', 'like_new', 'good', 'fair', 'poor', 'refurbished'],
    description:
      "Master condition; mapped to each marketplace's own condition value unless overrides.<platform> sets one.",
  },
  brand: { type: 'string', maxLength: 120, description: 'Master brand name.' },
  overrides: {
    type: 'object',
    additionalProperties: { type: 'object' },
    description:
      'Per-marketplace overrides, { <platform>: { <key>: value } }, e.g. { "ebay": { "conditionId": "3000" }, ' +
      '"poshmark": { "brand": "Levi\'s" } }. A key here replaces the master value on that marketplace only; blank ' +
      "keys inherit. Same keys as the web form's per-platform tabs. `photos`: { ids: [<image url>, …] } picks which " +
      'of the listing photos that marketplace gets and in what order (ids are the listing image URLs; the ' +
      "marketplace's photo cap keeps the first N), e.g. { \"depop\": { \"photos\": { \"ids\": [\"https://…/2.jpg\"] } } }.",
  },
  policies: {
    type: 'object',
    properties: {
      shippingPresetId: {
        type: ['string', 'null'],
        description: 'A shipping preset id from list_policies; null = each marketplace uses its own default.',
      },
      returnPresetId: {
        type: ['string', 'null'],
        description: 'A return preset id from list_policies; null = each marketplace uses its own default.',
      },
      paymentPresetId: {
        type: ['string', 'null'],
        description: 'A payment preset id from list_policies; null = each marketplace uses its own default.',
      },
    },
    additionalProperties: false,
    description:
      'Policy presets to apply, as the web listing form applies them: the pick is stored for eBay / Etsy / Crossly and ' +
      'the return + shipping terms (handling time, shipping cost, returns window) fill the listing for every other ' +
      'marketplace. A kind you leave out uses the seller default preset. 422 policy_preset_not_found for an id ' +
      'that is not one of the seller presets of that kind. ' +
      'Package weight (data.weightLb / weightOz) is required only where the listing’s shipping policy prices a label ' +
      'from the package: Crossly and eBay on a calculated policy; Whatnot and Vinted always (or a shippingProfileId / ' +
      'packageSizeId override); Mercari and Depop for their prepaid label (not Mercari shippingClass "soyo" or Depop ' +
      'own shippingMethods). Flat-rate and free-shipping listings need none. A refusal is validation_error with ' +
      'details.code "weight_required" (platform, policyId, shippingMode, field), reported in `skipped`.',
  },
  // eBay-shaped shipping (api services/channel-listing/ebay-shipping.ts): accepted so a tool built for eBay can send
  // what it sends eBay. Also accepted inside data / changes, and PascalCase. Crossly's own fields win.
  ShippingDetails: {
    type: 'object',
    description:
      'eBay Trading ShippingDetails: { ShippingType: "Flat" | "Calculated" | "Free", ShippingServiceOptions: [{ ' +
      'ShippingService, ShippingServiceCost, ShippingServiceAdditionalCost, FreeShipping, ShippingServicePriority }] }. ' +
      'Becomes a shipping policy with those terms ("From API (eBay-style): …", reused across listings) unless ' +
      'policies.shippingPresetId is sent. Flat and free need no weight; Calculated needs packageWeightAndSize, as on eBay.',
  },
  DispatchTimeMax: {
    type: 'integer',
    minimum: 1,
    maximum: 30,
    description: 'eBay handling time in business days; becomes the shipping policy handling time.',
  },
  packageWeightAndSize: {
    type: 'object',
    description:
      'eBay Inventory packageWeightAndSize: { weight: { value, unit: POUND|OUNCE|KILOGRAM|GRAM }, dimensions: { length, ' +
      'width, height, unit: INCH|CENTIMETER } }. Fills weightLb/weightOz and the dimensions when the listing has none.',
  },
  listingPolicies: {
    type: 'object',
    description:
      'eBay offer listingPolicies { fulfillmentPolicyId, paymentPolicyId, returnPolicyId }: used for eBay as its own ' +
      'business policies; ignored for Crossly and every other marketplace, with a warning (send ShippingDetails or ' +
      'policies.shippingPresetId for those). Every eBay field mapped or ignored is listed in `warnings`.',
  },
} as const;
