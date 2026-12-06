import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Location rules: where a shipping policy ships, below country level (states,
 * US groups, metro areas, ZIP ranges, PO boxes), and the eBay / Etsy
 * management opt-in.
 */

const ADDRESS_SCHEMA = {
  type: 'object',
  properties: {
    country: { type: 'string', description: 'ISO 3166-1 alpha-2, e.g. US, GB. Territories may be given as PR or as US + state PR.' },
    state: { type: 'string', description: 'State / province code (US: two letters). Optional: a US ZIP decides it.' },
    zip: { type: 'string', description: 'Postal code. Needed for metro and ZIP rules; without it the answer may be partial.' },
    street1: { type: 'string', description: 'Street line 1. Only used to recognise a PO box.' },
    street2: { type: 'string', description: 'Street line 2. Only used to recognise a PO box.' },
  },
  required: ['country'],
  additionalProperties: false,
} as const;

export const geoTools: ToolDef[] = [
  {
    name: 'search_metro_areas',
    operation: 'listReferenceMetros',
    description:
      'Search US metro areas for a metro location rule: Combined Statistical Areas (3-digit CSA codes, the whole ' +
      'commuting region) first, then Core-Based Statistical Areas (5-digit CBSA codes). At most 20. Use the result ' +
      "as `{ kind: 'metro', level, code, label: title }` in a shipping policy's locationRules. A ZIP with no metro " +
      'mapping (about 1 in 5: PO-box-only and single-business ZIPs) matches no metro rule, so pair metro rules with ' +
      'state or ZIP rules. Response: `{ data: [{ level, code, title, states, zipCount }], meta: { datasetAvailable } }`.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', minLength: 2, description: 'Part of the area name ("New York", "Bay Area") or an exact code. 2+ characters.' },
        limit: { type: 'integer', minimum: 1, maximum: 20, default: 20, description: 'Rows to return, 1-20.' },
      },
      required: ['q'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/reference/metros', { q: args.q, limit: args.limit }),
  },
  {
    name: 'lookup_postal_code',
    operation: 'getReferencePostal',
    description:
      "A postal code's canonical shape (GB sw1a1aa → SW1A 1AA) and whether it is valid there; for a US ZIP also " +
      'the state, county FIPS and metro areas (cbsa/csa with titles). Territories come back as country US with ' +
      '`territory` (PR/00901 → state PR). `metroStatus`: known (mapped), unmapped (a ZIP with no metro mapping: ' +
      'it matches no metro rule), no_zip (nothing to look up).',
    inputSchema: {
      type: 'object',
      properties: {
        country: { type: 'string', description: 'ISO 3166-1 alpha-2, e.g. US, GB, PR.' },
        code: { type: 'string', description: 'The postal code as typed; spacing and case do not matter.' },
      },
      required: ['country', 'code'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        `/v1/reference/postal/${encodeURIComponent(String(args.country))}/${encodeURIComponent(String(args.code))}`,
      ),
  },
  {
    name: 'check_ship_to_location',
    operation: 'createGeoLocationCheck',
    description:
      'Would a shipping policy ship to an address? Exactly the verdict checkout reaches. Pass `policy` (an unsaved ' +
      'draft shipping body, e.g. with `locationRules`) or `presetId` (one of your shipping presets); with neither, ' +
      'your default shipping policy is checked. `consolidateVia` is a ship-together hub: include rules are checked ' +
      'at the hub, exclude rules at the hub and the buyer. Returns `ships`; a refusal adds `reason` (excluded, ' +
      'not_in_ship_to, excluded_location, outside_ship_area, not_offered, postal_required, embargoed), `stage` ' +
      '(buyer | hub), `message` and the deciding `rule`. `partial: true` means a fuller address (state, ZIP) could ' +
      'change the answer. An invalid draft is a 422; a presetId that is not yours is a 404.',
    inputSchema: {
      type: 'object',
      properties: {
        presetId: { type: 'string', description: 'A shipping preset id from list_policy_presets. Omit when sending `policy`.' },
        policy: {
          type: 'object',
          description:
            'A draft shipping policy body (same shape as create_policy_preset with kind=shipping), validated as a save ' +
            'would be. Omit when sending presetId.',
        },
        address: { ...ADDRESS_SCHEMA, description: "The buyer's address." },
        consolidateVia: { ...ADDRESS_SCHEMA, description: 'Optional ship-together hub address the seller ships to first.' },
      },
      required: ['address'],
      additionalProperties: false,
    },
    handler: (args) => apiPost('/v1/geo/location-check', args),
  },
  {
    name: 'list_marketplace_policy_management',
    operation: 'listConnectionPolicyManagement',
    description:
      'Every connected eBay and Etsy account with whether Crossly manages its policies. Unmanaged (the default), ' +
      "Crossly never overwrites the account's own eBay Seller Hub policies or Etsy shipping profiles; your default " +
      'presets reach eBay only when the account has no policy of that kind, and Etsy only when a listing picks a ' +
      'preset. `eligible` is false for non-US eBay accounts (EBAY_US only) and disconnected accounts. Response: ' +
      '`{ data: [{ connectionId, platform, label, marketplaceId?, eligible, managed, notes }] }`.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/connections/policy-management'),
  },
  {
    name: 'set_marketplace_policy_management',
    operation: 'updateConnectionPolicyManagement',
    description:
      'Turn "Manage my policies from Crossly" on or off for one eBay or Etsy account. On: Crossly keeps that ' +
      "account's policies (eBay) or shipping profiles (Etsy) in step with your default presets, overwriting edits " +
      'made on the marketplace, and queues a sync now. 409 for an ineligible account. Off: Crossly stops touching ' +
      'them. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        connectionId: { type: 'string', description: 'connectionId from list_marketplace_policy_management.' },
        managed: { type: 'boolean', description: 'true = Crossly manages the policies; false = leave them to the seller.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['connectionId', 'managed'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPut(
        `/v1/connections/policy-management/${encodeURIComponent(String(args.connectionId))}`,
        { managed: args.managed },
        args.idempotencyKey as string | undefined,
      ),
  },
  {
    name: 'list_marketplace_policy_options',
    operation: 'getConnectionPolicyManagementOption',
    description:
      'The live choices a marketplace policy field offers for one managed connection, for a preset’s ' +
      '`policy.platformFields.<platform>` (e.g. Allegro delivery methods: source "delivery-methods"; Trade Me carrier ' +
      'products: source "carrier-products"). Use an option’s `id` as a delivery-method row’s `deliveryMethodId`. ' +
      'Response: `{ data: [{ id, name, detail? }] }`; an unknown connection or source is a 404.',
    inputSchema: {
      type: 'object',
      properties: {
        connectionId: { type: 'string', description: 'connectionId from list_marketplace_policy_management.' },
        source: { type: 'string', description: 'The field’s optionsSource, e.g. "delivery-methods".' },
      },
      required: ['connectionId', 'source'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(
        `/v1/connections/policy-management/${encodeURIComponent(String(args.connectionId))}/options/${encodeURIComponent(String(args.source))}`,
      ),
  },
];
