/**
 * Discount codes, automatic discounts, store promo rules and the typed loyalty program over /v1 (docs/TRADE-PLATFORM.md §D).
 *
 *   list_discount_codes            GET   /v1/discount-codes                         listings:read
 *   get_discount_code              GET   /v1/discount-codes/{id}                    listings:read
 *   create_discount_code           POST  /v1/discount-codes                         listings:write
 *   update_discount_code           PATCH /v1/discount-codes/{id}                    listings:write
 *   set_discount_code_status       POST  /v1/discount-codes/{id}/status             listings:write
 *   generate_discount_codes        POST  /v1/discount-codes/{id}/generate           listings:write
 *   list_discount_code_redemptions GET   /v1/discount-codes/{id}/redemptions        listings:read
 *   list_automatic_discounts       GET   /v1/automatic-discounts                    listings:read
 *   save_automatic_discount        POST  /v1/automatic-discounts | PUT …/{id}       listings:write
 *   delete_automatic_discount      DELETE /v1/automatic-discounts/{id}              listings:write
 *   preview_automatic_discounts    POST  /v1/automatic-discounts/preview            listings:read
 *   list_promo_rules               GET   /v1/promo-rules                            listings:read
 *   get_promo_rule                 GET   /v1/promo-rules/{id}                       listings:read
 *   save_promo_rule                POST  /v1/promo-rules | PUT …/{id}               listings:write
 *   set_promo_rule_status          POST  /v1/promo-rules/{id}/status                listings:write
 *   delete_promo_rule              DELETE /v1/promo-rules/{id}                      listings:write
 *   preview_promo_rules            POST  /v1/promo-rules/preview                    listings:read
 *   get_loyalty_program            GET   /v1/loyalty/program                        customers:read
 *   save_loyalty_program           PUT   /v1/loyalty/program                        customers:write
 *   save_loyalty_tier              POST  /v1/loyalty/tiers | PUT /v1/loyalty/tiers/{id}  customers:write
 *   delete_loyalty_tier            DELETE /v1/loyalty/tiers/{id}                     customers:write
 *   list_loyalty_members           GET   /v1/loyalty/program/members                customers:read
 *   get_loyalty_member             GET   /v1/loyalty/program/members/{id}           customers:read
 *   override_loyalty_member_tier   POST  /v1/loyalty/program/members/{id}/override  customers:write
 *   list_loyalty_invite_candidates GET   /v1/loyalty/program/invite-candidates      customers:read
 *   invite_loyalty_members         POST  /v1/loyalty/program/invite                 customers:write
 */
import { apiDelete, apiGet, apiPatch, apiPost, apiPut } from '../api.js';
import type { ToolDef } from './types.js';

const enc = encodeURIComponent;
const ID = { id: { type: 'string', description: 'The id.' } };
const obj = (description: string) => ({ type: 'object', description, additionalProperties: true });
const str = (description: string) => ({ type: 'string', description });
const int = (description: string) => ({ type: 'integer', description });
const bool = (description: string) => ({ type: 'boolean', description });
const CODE = str('The code buyers type at checkout (letters and digits, case-insensitive).');
const NAME = str('An internal name only you see.');
const KIND_PROSE = 'percent = a % off (rules.value.percentBps), fixed = an amount off in CENTS (rules.value.amountCents), free_shipping, bxgy = buy X get Y, spend_tiers = more off as the subtotal grows, fixed_price_set = a set of items for one price';
const PAGE = { limit: int('Most rows to return.'), offset: int('Rows to skip, for paging.') };

type Args = Record<string, unknown>;
/** Create (no id) or replace (id). Outside the tool list so each verb sits beside its own path (api v1-parity scan). */
function saveAutomaticDiscount({ id, ...body }: Args) {
  return id ? apiPut(`/v1/automatic-discounts/${enc(String(id))}`, body) : apiPost('/v1/automatic-discounts', body);
}
function savePromoRule({ id, ...body }: Args) {
  return id ? apiPut(`/v1/promo-rules/${enc(String(id))}`, body) : apiPost('/v1/promo-rules', body);
}
function saveLoyaltyTier({ id, ...body }: Args) {
  return id ? apiPut(`/v1/loyalty/tiers/${enc(String(id))}`, body) : apiPost('/v1/loyalty/tiers', body);
}

export const discountProgramTools: ToolDef[] = [
  {
    name: 'list_discount_codes',
    operation: 'listDiscountCodes',
    description: 'Your discount codes: kind, status (active, scheduled, paused, expired, exhausted, archived), every rule and usage (uses, buyers, $ given). listings:read.',
    inputSchema: { type: 'object', properties: { archived: { type: 'boolean', description: 'Include archived codes.' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/discount-codes', args.archived ? { archived: 'true' } : undefined),
  },
  {
    name: 'get_discount_code',
    operation: 'getDiscountCode',
    description: 'One discount code with its rules and usage. listings:read.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/discount-codes/${enc(String(args.id))}`),
  },
  {
    name: 'create_discount_code',
    operation: 'createDiscountCode',
    description:
      'Create a discount code. kind: percent | fixed | free_shipping | bxgy | spend_tiers | fixed_price_set. rules (all optional): value {percentBps, amountCents, maxDiscountCents, rounding}, ' +
      'requirements {minSubtotalCents, minItemCount, firstOrderOnly, returningOnly, mustFollowStore, loyaltyTierMinId, verifiedTradeBuyer, channel, segmentId (a Marketing segment id: only its members, signed in)}, appliesTo, exclusions, ' +
      'limits {totalUses, usesPerBuyer, usesPerDay, budgetCents, regions {allowCountries, blockCountries, allowStates, blockStates, caps [{region, maxUses}]}}, schedule {startsAt, endsAt, windows}, ' +
      'stacking, channels, delivery (code | auto_apply | unique_bulk). Every rule is enforced at checkout. listings:write.',
    inputSchema: {
      type: 'object',
      properties: { code: CODE, name: NAME, kind: { type: 'string', enum: ['percent', 'fixed', 'free_shipping', 'bxgy', 'spend_tiers', 'fixed_price_set'], description: KIND_PROSE }, rules: obj('The rules (see description).') },
      required: ['code', 'kind'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/discount-codes', args),
  },
  {
    name: 'update_discount_code',
    operation: 'updateDiscountCode',
    description: 'Update a discount code (code, name, kind, rules). The code itself can be renamed only until it is first used. listings:write.',
    inputSchema: { type: 'object', properties: { ...ID, code: CODE, name: NAME, kind: str(`The discount kind: ${KIND_PROSE}.`), rules: obj('The full rules object.') }, required: ['id'], additionalProperties: false },
    handler: ({ id, ...patch }) => apiPatch(`/v1/discount-codes/${enc(String(id))}`, patch),
  },
  {
    name: 'set_discount_code_status',
    operation: 'createDiscountCodeStatus',
    description: 'Pause, resume (active) or archive a discount code. listings:write.',
    inputSchema: { type: 'object', properties: { ...ID, status: { type: 'string', enum: ['active', 'paused', 'archived'], description: 'active = usable at checkout (resume), paused = refused until resumed, archived = retired and hidden from the list.' } }, required: ['id', 'status'], additionalProperties: false },
    handler: (args) => apiPost(`/v1/discount-codes/${enc(String(args.id))}/status`, { status: args.status }),
  },
  {
    name: 'pause_all_discount_codes',
    operation: 'createDiscountCodePauseAll',
    description: 'Pause every active discount code of the store at once (paused: true), or resume every paused one (paused: false). Archived codes and generated children are left alone; returns how many changed. listings:write.',
    inputSchema: { type: 'object', properties: { paused: { type: 'boolean', description: 'true = pause every active code, false = resume every paused code.' } }, required: ['paused'], additionalProperties: false },
    handler: (args) => apiPost('/v1/discount-codes/pause-all', { paused: args.paused === true }),
  },
  {
    name: 'generate_discount_codes',
    operation: 'createDiscountCodeGenerate',
    description: 'Generate up to 5,000 unique single-use codes that inherit a code’s rules; their uses count toward its limits. listings:write.',
    inputSchema: {
      type: 'object',
      properties: { ...ID, count: { type: 'integer', minimum: 1, maximum: 5000, description: 'How many codes to generate (1-5,000).' }, prefix: str('Text every generated code starts with.'), length: { type: 'integer', minimum: 6, maximum: 16, description: 'Total characters per code, prefix included (6-16).' } },
      required: ['id', 'count', 'prefix', 'length'],
      additionalProperties: false,
    },
    handler: ({ id, ...body }) => apiPost(`/v1/discount-codes/${enc(String(id))}/generate`, body),
  },
  {
    name: 'get_discount_code_share_link',
    operation: 'getDiscountCodeShare',
    description: 'The share link that pre-applies a discount code at checkout (the store page with ?code=), plus a QR code of it as a PNG data URL. listings:read.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/discount-codes/${enc(String(args.id))}/share`),
  },
  {
    name: 'list_discount_code_redemptions',
    operation: 'listDiscountCodeRedemptions',
    description: 'A code’s usage history: order, masked buyer, region, channel and the amount given, newest first. listings:read.',
    inputSchema: { type: 'object', properties: { ...ID, ...PAGE }, required: ['id'], additionalProperties: false },
    handler: ({ id, ...query }) => apiGet(`/v1/discount-codes/${enc(String(id))}/redemptions`, query),
  },
  {
    name: 'list_automatic_discounts',
    operation: 'listAutomaticDiscounts',
    description: 'Your automatic discounts (buy more, save more): quantity tiers on one item or mixed-item tiers, scope, channels, schedule. listings:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/automatic-discounts'),
  },
  {
    name: 'save_automatic_discount',
    description: 'Create (no id) or replace (id) an automatic discount: name, kind (quantity | mix), tiers [{minQty, percentBps}], appliesTo, exclusions, channels, schedule, stacking, active. listings:write.',
    inputSchema: {
      type: 'object',
      properties: { ...ID, name: NAME, kind: { type: 'string', enum: ['quantity', 'mix'], description: 'quantity = more of the same item, mix = any items in scope count together.' }, tiers: { type: 'array', items: obj('{minQty, percentBps}'), description: 'Tiers: from minQty items, percentBps off (basis points: 1000 = 10 percent).' }, appliesTo: obj('Item scope.'), exclusions: obj('Exclusions.'), channels: { type: 'array', items: { type: 'string' }, description: 'Where it applies (e.g. storefront, live, wholesale); empty = everywhere.' }, schedule: obj('Schedule.'), stacking: obj('Stacking.'), active: bool('Whether it applies now.') },
      required: ['name', 'kind', 'tiers'],
      additionalProperties: false,
    },
    handler: saveAutomaticDiscount,
  },
  {
    name: 'delete_automatic_discount',
    operation: 'deleteAutomaticDiscount',
    description: 'Delete an automatic discount; carts stop getting it at once. listings:write.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/automatic-discounts/${enc(String(args.id))}`),
  },
  {
    name: 'preview_automatic_discounts',
    operation: 'createAutomaticDiscountPreview',
    description: 'Preview a hypothetical cart of your listings ([{platformListingId, quantity}]) against your automatic discounts, or an unsaved draft rule: what each line gets. listings:read.',
    inputSchema: { type: 'object', properties: { cart: { type: 'array', items: obj('{platformListingId, quantity, unitPriceCents?}'), description: 'The cart lines: listing, quantity and an optional unit price in CENTS (default: the listing price).' }, draft: obj('An unsaved rule to preview alone.') }, required: ['cart'], additionalProperties: false },
    handler: (args) => apiPost('/v1/automatic-discounts/preview', args),
  },
  {
    name: 'list_promo_rules',
    description: 'Your store promo rules: tiered bundles, buy one get one, free gifts, spend thresholds and free shipping over a threshold, with conditions, reward, schedule, priority and stacking. listings:read.',
    inputSchema: { type: 'object', properties: { archived: bool('Include archived rules.') }, additionalProperties: false },
    handler: (args) => apiGet('/v1/promo-rules', args.archived ? { archived: 'true' } : undefined),
  },
  {
    name: 'get_promo_rule',
    description: 'One store promo rule. listings:read.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/promo-rules/${enc(String(args.id))}`),
  },
  {
    name: 'save_promo_rule',
    description:
      'Create (no id) or replace (id) a store promo rule. kind: tiered_bundle = % or amount off once the bundle has conditions.minItems items (or reward.tiers [{minItems, pctBps}]), bogo = for every conditions.minItems items the cheapest reward.cheapestFreeQty are free (or reward.pctBps off), free_gift = reward.freeListingId free once the minimums are met, spend_threshold = % or amount off from conditions.minSubtotalCents, free_shipping_threshold = postage free from the minimums. Money in CENTS, percents in basis points (1000 = 10 percent). Non-stackable rules compete (the best one applies) and do not combine with discount codes; stackable ones apply together in priority order. listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        ...ID,
        name: NAME,
        kind: { type: 'string', enum: ['tiered_bundle', 'bogo', 'free_gift', 'spend_threshold', 'free_shipping_threshold'], description: 'What the rule does (see the tool description).' },
        conditions: obj('{minItems, minSubtotalCents (cents), eligible: item scope {mode: all | selection, listingIds, tags, categories, collectionIds, ...}}.'),
        reward: obj('{pctBps | amountCents | freeListingId | cheapestFreeQty | shippingFree | tiers [{minItems, pctBps}]}.'),
        startsAt: str('When it starts (ISO 8601), or omit for now.'),
        endsAt: str('When it ends (ISO 8601), or omit for never.'),
        stackable: bool('Combines with your other stackable rules and with discount codes.'),
        priority: int('0..100, lower runs first among stackable rules and wins a tie.'),
        status: { type: 'string', enum: ['active', 'paused', 'archived'], description: 'active = applies now (within its schedule), paused = kept but off, archived = hidden.' },
      },
      required: ['name', 'kind', 'reward'],
      additionalProperties: false,
    },
    handler: savePromoRule,
  },
  {
    name: 'set_promo_rule_status',
    description: 'Pause, resume (active) or archive a store promo rule. listings:write.',
    inputSchema: { type: 'object', properties: { ...ID, status: { type: 'string', enum: ['active', 'paused', 'archived'], description: 'The new status.' } }, required: ['id', 'status'], additionalProperties: false },
    handler: ({ id, ...body }) => apiPost(`/v1/promo-rules/${enc(String(id))}/status`, body),
  },
  {
    name: 'delete_promo_rule',
    description: 'Delete a store promo rule; carts stop getting it at once. listings:write.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/promo-rules/${enc(String(args.id))}`),
  },
  {
    name: 'preview_promo_rules',
    description: 'Preview a hypothetical cart of your listings ([{platformListingId, quantity}]) against your promo rules, or one unsaved draft: what each line gets, free shipping, and why each rule did or did not apply. listings:read.',
    inputSchema: { type: 'object', properties: { cart: { type: 'array', items: obj('{platformListingId, quantity, unitPriceCents?}'), description: 'The cart lines: listing, quantity and an optional unit price in CENTS (default: the listing price).' }, draft: obj('An unsaved rule (the save_promo_rule fields) to preview alone.') }, required: ['cart'], additionalProperties: false },
    handler: (args) => apiPost('/v1/promo-rules/preview', args),
  },
  {
    name: 'get_loyalty_program',
    operation: 'getLoyaltyProgram',
    description: 'Your loyalty program: qualification (spend, orders, points), window, joining mode, downgrade and grace, and its tiers with their typed perks. customers:read.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/loyalty/program'),
  },
  {
    name: 'save_loyalty_program',
    operation: 'updateLoyaltyProgram',
    description: 'Create or update the loyalty program settings: name, description, active, qualification, window, pointsPerDollar, joinMode (automatic | opt_in | invite), downgrade (grace | immediate | never), graceDays, and earnRules (points for event check-ins, photo reviews, group buys, hunt prizes). customers:write.',
    inputSchema: { type: 'object', properties: { name: str('The program name buyers see.'), description: str('What buyers read about the program.'), active: bool('Whether members earn and hold tiers now.'), qualification: { type: 'string', enum: ['spend', 'orders', 'points'], description: 'What moves a member up: spend = money spent, orders = order count, points = points earned.' }, window: { type: 'string', enum: ['lifetime', 'rolling_12_months'], description: 'lifetime = everything ever counts, rolling_12_months = only the last 12 months count.' }, pointsPerDollar: int('Points earned per dollar spent (points qualification).'), joinMode: { type: 'string', enum: ['automatic', 'opt_in', 'invite'], description: 'automatic = every buyer is a member, opt_in = buyers join themselves, invite = only buyers you invite.' }, downgrade: { type: 'string', enum: ['grace', 'immediate', 'never'], description: 'When a member falls below their tier: grace = keep it graceDays first, immediate = drop at once, never = tiers are kept.' }, graceDays: int('Days a member keeps their tier after falling below it (downgrade grace).'), earnRules: { type: 'object', additionalProperties: false, description: 'Points outside checkout (0 = off; omit to keep what is saved).', properties: { checkIn: int('Points for checking in at one of your events (once per ticket).'), photoReview: int('Points for a verified review with a photo (once per purchase).'), groupBuyCapture: int('Points for each captured group-buy commitment.'), huntEnabled: bool('Your scavenger hunts may pay prizes in these points.') } } }, additionalProperties: false },
    handler: (args) => apiPut('/v1/loyalty/program', args),
  },
  {
    name: 'save_loyalty_tier',
    description:
      'Create (no id) or replace (id) a tier: name, description, color, badge, minSpendCents / minOrders / minPoints, and perks — typed objects {id, type, …}: percent_off {percentBps}, amount_off {amountCents, minSubtotalCents}, ' +
      'free_shipping {minSubtotalCents}, early_access_drops {hours}, exclusive_listings {listingIds}, wholesale_access {catalogId | groupId}, nft_gate {collectionId, listingIds}, nft_airdrop {collectionId, quantity}, ' +
      'cbx_multiplier {multiplierBps}, bucks_bonus {cents, cadence}, birthday_reward {percentBps | amountCents, validDays}, free_returns {windowDays}, layaway_eligible {depositBps, weeks}, group_buy_priority {hours}, ' +
      'live_early_entry {minutes}, world_item {itemId}, vault_storage_discount {percentBps}, priority_support {}, event_ticket {eventId, quantity}, referral_bonus {bonusBps}, rental_discount {percentBps}, deposit_waiver {}, rental_free_extension {days: free extension days per rental, 1-14}, store_credit {cents: store credit in CENTS, issued once}. customers:write.',
    inputSchema: {
      type: 'object',
      properties: { ...ID, name: str('The tier name buyers see.'), description: str('What buyers read about the tier.'), color: str('The tier colour, as a hex code.'), badge: str('The badge shown beside members of this tier.'), minSpendCents: int('Spend qualification: the spend in CENTS that reaches this tier.'), minOrders: int('Orders qualification: the order count that reaches this tier.'), minPoints: int('Points qualification: the points that reach this tier.'), perks: { type: 'array', items: obj('A typed perk.'), description: 'The tier perks, typed objects (see description).' } },
      required: ['name'],
      additionalProperties: false,
    },
    handler: saveLoyaltyTier,
  },
  {
    name: 'delete_loyalty_tier',
    operation: 'deleteLoyaltyTier',
    description: 'Delete a loyalty tier; its members are re-evaluated against the tiers left. customers:write.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiDelete(`/v1/loyalty/tiers/${enc(String(args.id))}`),
  },
  {
    name: 'list_loyalty_members',
    operation: 'listLoyaltyProgramMembers',
    description: 'Your loyalty members with tier, spend, orders, points, grace and overrides. Filters: q (name), tierId, status (all | in_grace | overridden | no_tier), sort (spend | orders | points | joined). customers:read.',
    inputSchema: { type: 'object', properties: { q: str('Search by member name.'), tierId: str('Only members in this tier.'), status: str('all | in_grace | overridden | no_tier.'), sort: str('spend | orders | points | joined.'), ...PAGE }, additionalProperties: false },
    handler: (args) => apiGet('/v1/loyalty/program/members', args),
  },
  {
    name: 'get_loyalty_member',
    operation: 'getLoyaltyProgramMember',
    description: 'One loyalty member: standing, tier, progress to the next, perks held (active, pending, failed), history and any override. customers:read.',
    inputSchema: { type: 'object', properties: ID, required: ['id'], additionalProperties: false },
    handler: (args) => apiGet(`/v1/loyalty/program/members/${enc(String(args.id))}`),
  },
  {
    name: 'override_loyalty_member_tier',
    operation: 'createLoyaltyProgramMemberOverride',
    description: 'Pin a loyalty member to a tier whatever they spend (tierId null clears the pin), with a reason. customers:write.',
    inputSchema: { type: 'object', properties: { ...ID, tierId: { type: ['string', 'null'], description: 'The tier to pin them to, or null to clear the pin.' }, reason: str('Why (kept on the member history).') }, required: ['id', 'tierId'], additionalProperties: false },
    handler: ({ id, ...body }) => apiPost(`/v1/loyalty/program/members/${enc(String(id))}/override`, body),
  },
  {
    name: 'list_loyalty_invite_candidates',
    operation: 'listLoyaltyProgramInviteCandidates',
    description: 'Crossly buyers who bought from you and are not loyalty members yet, most recent first, with orders and spend; q searches by name. Their buyerUserId is what invite_loyalty_members takes. customers:read.',
    inputSchema: { type: 'object', properties: { q: str('Part of a buyer name to search for; omit to list everyone eligible.'), limit: { type: 'integer', minimum: 1, maximum: 100, description: 'How many buyers to return, 1-100 (default 50).' } }, additionalProperties: false },
    handler: (args) => apiGet('/v1/loyalty/program/invite-candidates', args),
  },
  {
    name: 'invite_loyalty_members',
    operation: 'createLoyaltyProgramInvite',
    description: 'Invite Crossly buyers to your loyalty program by user id (1-500). An invite-only program admits only invited buyers; each invitee is placed in a tier at once. Returns how many were newly invited. customers:write.',
    inputSchema: { type: 'object', properties: { buyerUserIds: { type: 'array', items: { type: 'string' }, description: 'Buyer user ids (from list_loyalty_invite_candidates).' } }, required: ['buyerUserIds'], additionalProperties: false },
    handler: (args) => apiPost('/v1/loyalty/program/invite', { buyerUserIds: args.buyerUserIds }),
  },
];
