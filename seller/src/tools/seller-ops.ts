import { apiDelete, apiGet, apiPatch, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Seller ops: building and publishing variation / purchase-rule groups, and
 * the forward-looking inventory reads (aging, cohort sell-through, portfolio
 * value over time).
 *
 * Tools whose actions use DIFFERENT HTTP methods dispatch through functions
 * declared above the array, so the v1-parity scanner cannot cross them.
 */

const enc = encodeURIComponent;

function manageGroup(args: Record<string, unknown>): Promise<unknown> {
  const a = args as {
    action: 'create' | 'generate' | 'generate_matrix' | 'update' | 'publish' | 'dissolve';
    axes?: Array<{ name: string; values: string[] }>;
    sourceOptions?: Record<string, string>;
    cells?: Array<{
      options: Record<string, string>;
      listingId?: string;
      price?: number;
      quantity?: number;
      sku?: string;
    }>;
    groupId?: string;
    kind?: string;
    title?: string;
    axisName?: string;
    rule?: Record<string, unknown>;
    members?: Array<{ listingId: string; axisValue?: string }>;
    sourceListingId?: string;
    sourceValue?: string;
    options?: Array<{ value: string; price?: number; quantity?: number; sku?: string }>;
    platforms?: string[];
    idempotencyKey?: string;
  };
  if (a.action === 'create')
    return apiPost(
      '/v1/variation-groups',
      { kind: a.kind, title: a.title, axisName: a.axisName, axes: a.axes, rule: a.rule, members: a.members },
      a.idempotencyKey,
    );
  if (a.action === 'generate_matrix')
    return apiPost(
      '/v1/variation-groups/generate-matrix',
      { sourceListingId: a.sourceListingId, axes: a.axes, sourceOptions: a.sourceOptions, cells: a.cells },
      a.idempotencyKey,
    );
  if (a.action === 'generate')
    return apiPost(
      '/v1/variation-groups/generate',
      { sourceListingId: a.sourceListingId, axisName: a.axisName, sourceValue: a.sourceValue, options: a.options },
      a.idempotencyKey,
    );
  if (!a.groupId) return Promise.reject(new Error('groupId is required for this action'));
  const id = enc(a.groupId);
  if (a.action === 'update')
    return apiPatch(`/v1/variation-groups/${id}`, { title: a.title, axisName: a.axisName, rule: a.rule });
  if (a.action === 'publish')
    return apiPost(`/v1/variation-groups/${id}/publish`, { platforms: a.platforms ?? [] }, a.idempotencyKey);
  return apiDelete(`/v1/variation-groups/${id}`);
}

function insights(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { what: 'aging' | 'sell_through' | 'value_history' | 'stale'; start?: string; end?: string; days?: number; page?: number };
  if (a.what === 'aging') return apiGet('/v1/inventory/aging');
  if (a.what === 'stale') return apiGet('/v1/inventory/stale', { days: a.days, page: a.page });
  if (a.what === 'sell_through') return apiGet('/v1/inventory/sell-through', { start: a.start, end: a.end });
  return apiGet('/v1/inventory/value-history', { days: a.days });
}

export const sellerOpsTools: ToolDef[] = [
  {
    name: 'manage_variation_group',
    description:
      'Build and publish grouped listings. create: group existing listings (kind variation with axisName + members[].axisValue, ' +
      "or kind group with a purchase rule {minQty|minSpendCents|note|allowPairWithAnyItem} written into every member's description and enforced " +
      'at Crossly checkout). generate: turn ONE listing into a variation group — sourceListingId, axisName ("Size"), sourceValue (its own value), ' +
      'options[{value, price?, quantity?, sku?}] each become a new listing with its own stock. generate_matrix: the same over up to 3 axes ' +
      '(Size x Color) — axes[{name, values}], sourceOptions (its own cell), cells[{options, listingId? (adopt an existing listing), price?, quantity?, sku?}]; ' +
      'create also takes axes with members[].options. update: title / axisName / rule. publish: per ' +
      'platform (one listing with a picker on eBay, Shopify and Etsy; one per option elsewhere) — call get_variation_publish_plan first. ' +
      'dissolve: members stay listings. listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'generate', 'generate_matrix', 'update', 'publish', 'dissolve'],
          description:
            'create = group existing listings; generate = split one listing into a variation per option; generate_matrix = the same over up to 3 axes, each cell an existing listing or a new copy; update = retitle / rename axis / change rule (groupId); publish = push to platforms (groupId, platforms); dissolve = break up the group, members stay listings (groupId).',
        },
        groupId: { type: 'string', description: 'update / publish / dissolve: the group id.' },
        kind: {
          type: 'string',
          enum: ['variation', 'group'],
          description:
            'create: variation = one product across an axis such as Size (needs axisName + members[].axisValue); group = a purchase-rule bundle ("buy any 3", needs rule). Default variation.',
        },
        title: { type: 'string', description: 'create / update: the group title, 1-200 characters.' },
        axisName: {
          type: 'string',
          description:
            'create / generate / update: the variation axis ("Size", "Condition", "Pressing"), 1-40 characters.',
        },
        rule: {
          type: 'object',
          description:
            "create / update, kind group: { minQty (2-100), minSpendCents (integer CENTS, e.g. 5000 = $50.00), note (up to 280 chars), allowPairWithAnyItem }; written into every member's description and enforced at checkout.",
        },
        members: {
          type: 'array',
          items: { type: 'object' },
          description:
            'create: 2-250 existing listings as [{ listingId, axisValue?, options? }]; axisValue is the value of that listing on the axis (e.g. "M"); with axes, options is its cell (e.g. { "Size": "M", "Color": "Black" }).',
        },
        axes: {
          type: 'array',
          items: { type: 'object' },
          description:
            'create / generate_matrix: 1-3 axes as [{ name, values[] }], e.g. [{ name: "Size", values: ["S","M"] }, { name: "Color", values: ["Black"] }]. Replaces axisName; members / cells then carry options.',
        },
        sourceOptions: {
          type: 'object',
          description: 'generate_matrix: the cell of the source listing, e.g. { "Size": "S", "Color": "Black" }.',
        },
        cells: {
          type: 'array',
          items: { type: 'object' },
          description:
            'generate_matrix: the other cells as [{ options, listingId?, price?, quantity?, sku? }]; listingId adopts a listing you already have, otherwise a copy is made (price in DOLLARS, blank = source price). Combinations left out are not offered.',
        },
        sourceListingId: {
          type: 'string',
          description: 'generate / generate_matrix: the listing to turn into a variation group.',
        },
        sourceValue: {
          type: 'string',
          description: 'generate: the own value of the source listing on the axis (e.g. "M"), 1-60 characters.',
        },
        options: {
          type: 'array',
          items: { type: 'object' },
          description:
            "generate: 1-249 new values as [{ value, price?, quantity?, sku? }]; price is DOLLARS (e.g. 19.99), blank = the source listing's price; each becomes its own listing.",
        },
        platforms: {
          type: 'array',
          items: { type: 'string' },
          description: 'publish: platform keys to publish to (e.g. ebay, shopify, etsy), 1-20.',
        },
        idempotencyKey: {
          type: 'string',
          description: 'Sent as the Idempotency-Key header on create/generate/publish.',
        },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => manageGroup(args),
  },
  {
    name: 'inventory_insights',
    description:
      'Forward-looking inventory, quick reads (get_inventory_analytics has the full page). aging: items with quantity available that are not '
      + 'archived, sold or deleted, by days since FIRST LISTED (unlisted = never listed and not live; 0-7, 7-30, 30-90, 90+), each bucket with '
      + 'items, units, known cost in CENTS (items without a cost are counted separately, never as $0) and listed value (lowest live price). '
      + 'sell_through: a cohort, of the items first listed in the window (default 30-60 days ago), the share with a completed sale within 30 days '
      + 'of listing; items too young are "immature" and left out of the rate; vs the previous window at the same maturity, as a percentage-point '
      + 'change (pp), never a relative %; check n before quoting it. value_history: nightly snapshots of known cost and listed value of unsold '
      + 'stock (days, default 90); a missing day is a gap, not zero. stale: active listings live at least days (60, 90 default, 180) since they '
      + 'FIRST went live, oldest first, 25 a page (page), each with daysListed, likes and known shelf cost in CENTS (null = unknown), plus '
      + 'costTiedUpCents for the whole set and costUnknownCount; the playbook steps (relist, offers, price to comps, timed sale) run from '
      + 'Listings > Stale or as workflows. analytics:read.',
    inputSchema: {
      type: 'object',
      properties: {
        what: { type: 'string', enum: ['aging', 'sell_through', 'value_history', 'stale'], description: 'aging = unsold stock by days since first listed; sell_through = the 30-day cohort sell-through of items first listed in a window, vs the previous window (start, end); value_history = unsold stock cost and listed value over time (days); stale = listings live at least days (60, 90 or 180), oldest first (days, page).' },
        start: { type: 'string', description: 'sell_through: first day items were first listed, YYYY-MM-DD. Default 60 days ago.' },
        end: { type: 'string', description: 'sell_through: last day items were first listed, YYYY-MM-DD. Default 30 days ago.' },
        days: { type: 'number', description: 'value_history span, 1-730. stale: 60, 90 (default) or 180 days live.' },
        page: { type: 'number', description: 'stale: page, from 1 (25 listings a page).' },
      },
      required: ['what'],
      additionalProperties: false,
    },
    handler: (args) => insights(args),
  },
];
