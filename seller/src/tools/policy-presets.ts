import { STOREFRONT_ID_PROP, storeGet, storeSend } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const policyPresetsTools: ToolDef[] = [
  {
    name: 'list_policies',
    operation: 'getPolicy',
    description:
      "The seller's shipping / return / payment policy presets grouped by kind, each with its defaultPresetId. Use the " +
      'ids as `policies.shippingPresetId` / `returnPresetId` / `paymentPresetId` on crosspost_listing, update_listing ' +
      'or bulk_create_listings; a kind you leave out uses defaultPresetId.',
    inputSchema: { type: 'object', properties: { ...STOREFRONT_ID_PROP }, additionalProperties: false },
    handler: (args) => storeGet('/v1/policies', { storefrontId: args.storefrontId }),
  },
  {
    name: 'list_policy_presets',
    operation: 'listPolicyPresets',
    description:
      "List the seller's reusable policy presets (return / shipping / payment policy blobs applied when publishing " +
      'listings, and pricing policies — what price rules became — that price each marketplace from the main price). ' +
      'Optional `kind` filter narrows to one of return / shipping / payment / pricing (omitted = the three listing kinds). Each row has summary, incomplete ' +
      'and listingCount. meta.migrationNotices lists { kind, presetId, presetName } defaults the policy migration demoted ' +
      'whose kind still has no default: offer to set one as default again (update_policy_preset isDefault: true).',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['return', 'shipping', 'payment', 'pricing'],
          description:
            'Filter to one policy family. "return" = returns accepted, return window, who pays return shipping, ' +
            'refund method, restocking fee. "shipping" = handling time, domestic/international cost type, carriers, ' +
            'local pickup, package dimensions. "payment" = immediate-pay requirement, accepted payment methods, ' +
            'payment instructions. "pricing" = markup/markdown, price ending, floor/ceiling and currency conversion per ' +
            'marketplace (placed with set_policy_applications). Omit to get the three listing families; results come back sorted by kind then name.',
        },
        ...STOREFRONT_ID_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/policy-presets', { kind: args.kind, storefrontId: args.storefrontId }),
  },
  {
    name: 'create_policy_preset',
    operation: 'createPolicyPreset',
    description:
      'Create a policy preset. kind picks which policy family it belongs to (return / shipping / payment / pricing). policy is the ' +
      "opaque policy blob the platform layer already understands; omitted, the preset starts as a copy of the kind's current " +
      'default (else its starter body). Setting isDefault=true clears any other default for the ' +
      "same (user, kind) tuple — there's at most one default per kind (not allowed for pricing). Then choose where it applies " +
      'with set_policy_applications. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        kind: {
          type: 'string',
          enum: ['return', 'shipping', 'payment', 'pricing'],
          description:
            'Which policy family this preset belongs to, and therefore which blob shape `policy` must carry. ' +
            '"pricing" = a Pricing policy (markup, ending, floor/ceiling, currency per marketplace; what price rules became). ' +
            '"return" = returns accepted / window / who pays return shipping / refund method / restocking fee. ' +
            '"shipping" = handling time / domestic + international cost type / carriers / local pickup / package size. ' +
            '"payment" = immediate-pay requirement / accepted methods / instructions. Required, and effectively ' +
            'immutable: update_policy_preset cannot move a preset to another family — delete and recreate instead.',
        },
        name: {
          type: 'string',
          maxLength: 100,
          description:
            "Seller-facing label for this preset, 1-100 chars (e.g. '30-day returns, buyer pays'). It is what the " +
            'listing form shows in the policy picker, and the publish adapters reuse it as the NAME of the native ' +
            'policy template they create-or-reuse on eBay/Etsy — so make it distinctive per (kind, settings).',
        },
        policy: {
          type: 'object',
          description:
            'The policy body itself. The shape must match `kind` (an invalid body is stored for now but answered with ' +
            'a Warning header, and will be rejected later): return → { returnsAccepted, returnPeriodDays 14|30|60|180, returnShippingCostPayer ' +
            "'BUYER'|'SELLER', refundMethod 'MONEY_BACK'|'MERCHANDISE_CREDIT', restockingFeePercent 0|10|15|20, " +
            'description, internationalOverride }; shipping → { handlingTimeDays, domestic/international { costType ' +
            "'flat'|'calculated'|'free'|'not_offered', flatRateCents, additionalItemCents, carriers[] }, localPickup, " +
            'packageInfo { weightOz, lengthIn, widthIn, heightIn }, locationRules? }; payment → { immediatePayRequired, ' +
            'acceptedMethods[], paymentInstructions }; ' +
            "pricing → { enabled?, baseApplies? (false = only categories price), adjustPercent (PERCENT, +10 = 10% markup, -5 = 5% off), adjustFixed (added after the percent, major units of the output currency, not cents), rounding 'none'|'99'|'95'|'whole' (always up), minPrice / maxPrice (major units of the output currency; the floor wins), targetCurrency (ISO 4217, converted at the daily rate; null = the listing currency), fxBufferPercent (PERCENT on top of the rate), categories [{ categoryPrefix ('Women > Shoes'), ...the same fields }] }. " +
            'Every *Cents key inside a shipping policy is integer CENTS ' +
            "(495 = $4.95), and restockingFeePercent is a percent, not a fraction. Omitted = a copy of the kind's default. " +
            'Checkout terms (all optional): shipping → domestic.freeOverCents (free shipping once the cart subtotal with this seller reaches it, CENTS, null = off), ' +
            "pickupInstructions, courier { enabled, radiusMiles, feeCents, cutoffLocal 'HH:MM' } (same-day courier), freight { enabled, palletThresholdLbs, quoteOnly }; " +
            'return → protections[] (authenticity_guarantee, as_described, safe_packaging, fast_dispatch, insured_shipping, smoke_free, pet_free, or a seller-protection id), ' +
            'arrivalCondition { required, windowHours 1-168 (default 48) } (ask buyers to photograph the parcel), tradeTerms { defectiveOnly, restockFeeBps, claimWindowDays }; ' +
            'payment → acceptedMethods[] (card, wallet, cbx, bucks, ach, on_account, cash_pickup), layaway { allowed, depositBps, weeks 2-12 } ' +
            '(not with immediatePayRequired=true), deposit { requiredBps }, invoice { netDays 0|7|15|30|45|60|90, earlyPayDiscountBps, earlyPayDays, lateFeeBps } ' +
            '(required when acceptedMethods has on_account). ' +
            "Buyer pays calculated at checkout (the buyer pays the live rate of the Crossly-bought label + a handling fee; the label is prepaid from their shipping payment): domestic { costType: 'calculated', carriers: ['USPS'], calculated: { enabled: true, services: ['usps_ground_advantage','ups_ground'] (carrier service tokens: usps_ground_advantage, usps_priority, usps_priority_express, ups_ground, ups_3_day_select, ups_second_day_air, ups_next_day_air, fedex_ground, fedex_home_delivery, fedex_2_day; default the cheaper of USPS Ground Advantage and UPS Ground), handlingFeeCents (0-10000, once per order), autoPurchaseLabel (buy the label when the order is placed) } }; listings on it need package weight + dimensions (or packageInfo) to publish. " +
            "Shipping locationRules example (US except Alaska, Hawaii and PO boxes): { version: 1, include: [{ kind: 'country', " +
            "country: 'US' }], exclude: [{ kind: 'group', group: 'US_AK_HI' }, { kind: 'address_class', class: 'po_box' }], " +
            "onUnsupported: 'closest' }. Rules: country, state, group (US_AK_HI|US_TERRITORIES|US_MILITARY|US_CONTIGUOUS), " +
            'metro (search_metro_areas), postal (exact|prefix|range), address_class po_box; the most specific match ' +
            'wins. Test with check_ship_to_location before saving.',
        },
        isDefault: {
          type: 'boolean',
          default: false,
          description:
            'true makes this the preset auto-selected on new listings of its kind, and clears the flag on every other ' +
            'preset of the same kind for this user — there is at most one default per (user, kind). Presets are ' +
            'apply-and-fill: selecting one copies its values onto the listing at publish time, it does not become a ' +
            'storefront setting, so flipping the default never changes an already-published listing. Default false.',
        },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['kind', 'name'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return storeSend('POST', '/v1/policy-presets', body, idempotencyKey);
    },
  },
  {
    name: 'update_policy_preset',
    operation: 'updatePolicyPreset',
    description:
      'Update a policy preset (PATCH). Any subset of name / policy / isDefault may be supplied. Setting isDefault=true ' +
      'clears any other default for the same kind. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            'UUID of the preset to update, as returned by list_policy_presets. This is a CROSSLY preset id, not a ' +
            'platform-native policy id — a `native:<platform>:<id>` sentinel from an imported eBay/Etsy policy is not ' +
            "a preset and is rejected here. Must belong to the calling user; 404 otherwise. The preset's `kind` is " +
            'fixed at creation and cannot be changed through this call.',
        },
        name: {
          type: 'string',
          maxLength: 100,
          description:
            'New seller-facing label, 1-100 chars. Omit to leave it unchanged. Renaming changes the name the publish ' +
            'adapters use when creating-or-reusing the matching native policy template on eBay/Etsy, so a rename can ' +
            'cause the next publish to create a new native template rather than reuse the old one.',
        },
        policy: {
          type: 'object',
          description:
            "Replacement policy body for this preset's kind — the whole blob is REPLACED, not deep-merged, so send " +
            'every key you want to keep. Same shapes as create_policy_preset: return → { returnsAccepted, ' +
            'returnPeriodDays, returnShippingCostPayer, refundMethod, restockingFeePercent, internationalOverride }; ' +
            'shipping → { handlingTimeDays, domestic/international { costType, flatRateCents, additionalItemCents, ' +
            'carriers[], calculated? }, localPickup, packageInfo, locationRules? }; payment → { immediatePayRequired, acceptedMethods[], ' +
            'paymentInstructions }; ' +
            "pricing → { enabled?, baseApplies? (false = only categories price), adjustPercent (PERCENT, +10 = 10% markup, -5 = 5% off), adjustFixed (added after the percent, major units of the output currency, not cents), rounding 'none'|'99'|'95'|'whole' (always up), minPrice / maxPrice (major units of the output currency; the floor wins), targetCurrency (ISO 4217, converted at the daily rate; null = the listing currency), fxBufferPercent (PERCENT on top of the rate), categories [{ categoryPrefix ('Women > Shoes'), ...the same fields }] }. " +
            'Shipping *Cents values are integer CENTS (495 = $4.95). Omit to leave unchanged. ' +
            "Buyer pays calculated at checkout (the buyer pays the live rate of the Crossly-bought label + a handling fee; the label is prepaid from their shipping payment): domestic { costType: 'calculated', carriers: ['USPS'], calculated: { enabled: true, services: ['usps_ground_advantage','ups_ground'] (carrier service tokens: usps_ground_advantage, usps_priority, usps_priority_express, ups_ground, ups_3_day_select, ups_second_day_air, ups_next_day_air, fedex_ground, fedex_home_delivery, fedex_2_day; default the cheaper of USPS Ground Advantage and UPS Ground), handlingFeeCents (0-10000, once per order), autoPurchaseLabel (buy the label when the order is placed) } }; listings on it need package weight + dimensions (or packageInfo) to publish. " +
            "locationRules example (only the New York metro, never PO boxes): { version: 1, include: [{ kind: 'metro', " +
            "level: 'csa', code: '408', label: 'New York-Newark' }], exclude: [{ kind: 'address_class', class: 'po_box' }], " +
            "onUnsupported: 'closest' } — find codes with search_metro_areas, test with check_ship_to_location.",
        },
        isDefault: {
          type: 'boolean',
          description:
            'true makes this the auto-selected preset for its kind and clears the flag on every other preset of the ' +
            'same kind (at most one default per (user, kind)); false just clears it on this one. Because presets are ' +
            'apply-and-fill, this only affects which values get copied onto FUTURE listings — listings already ' +
            'published keep the policy they were given. Omit to leave unchanged.',
        },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, idempotencyKey, ...body } = args as Record<string, unknown> & {
        id: string;
        idempotencyKey?: string;
      };
      return storeSend('PATCH', `/v1/policy-presets/${encodeURIComponent(id)}`, body, idempotencyKey);
    },
  },
  {
    name: 'delete_policy_preset',
    operation: 'deletePolicyPreset',
    description: 'Delete a policy preset by id. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        id: {
          type: 'string',
          description:
            'UUID of the preset to delete, from list_policy_presets; must belong to the calling user. The delete is ' +
            'silent and idempotent — an id that is already gone (or was never yours) still returns ok:true rather ' +
            'than 404. Deleting only removes the reusable Crossly preset: because presets are apply-and-fill, ' +
            'listings already published with it keep the policy values they were given, and any native eBay/Etsy ' +
            'policy template created from it stays on that platform.',
        },
        ...STOREFRONT_ID_PROP,
        ...IDEMPOTENCY_PROP,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) =>
      storeSend(
        'DELETE',
        `/v1/policy-presets/${encodeURIComponent(args.id as string)}`,
        { storefrontId: args.storefrontId },
        args.idempotencyKey as string | undefined,
      ),
  },
];
