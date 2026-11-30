import { storeGet, storeSend } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Consign with me (api routes/v1/write/storefront-consignment.ts; Hub → Storefront → Consignment): a store selling
 * other people's items. Consignors and their agreements, the intake queue fed by the store's public Consign with us
 * page, items unsold past their term, payouts and monthly statements. splitBps is the CONSIGNOR's share in basis
 * points (6000 = 60% to them); their share of each sale is booked as cost of goods, never as the store's revenue.
 */
const storefrontId = { type: 'string', description: 'Store id; omitted = your default store.' };
const consignorId = { type: 'string', description: 'Consignor id (uuid), from consignment_list_consignors.' };
const terms = {
  type: 'object',
  description: 'Agreement terms.',
  properties: {
    splitBps: { type: 'integer', minimum: 0, maximum: 10000, description: "The consignor's share of the sale price in basis points (6000 = 60%)." },
    minPriceCents: { type: ['integer', 'null'], minimum: 0, description: 'Lowest price you may sell for, in cents (also the buyout base); null = no floor.' },
    durationDays: { type: 'integer', minimum: 1, maximum: 3650, description: 'Days you keep an item before it is due.' },
    unsoldAction: { type: 'string', enum: ['return', 'donate', 'buyout', 'reduce'], description: 'What happens to an item unsold at the end.' },
  },
  required: ['splitBps', 'minPriceCents', 'durationDays', 'unsoldAction'],
  additionalProperties: false,
};

const consignorPath = (id: string, suffix = '') => `/v1/storefront/consignment/consignors/${encodeURIComponent(id)}${suffix}`;
/** The path id out of the arguments; the rest go as the query or body. */
const split = (args: unknown, key: string): { id: string; rest: Record<string, unknown> } => {
  const rest = { ...(args as Record<string, unknown>) };
  const id = String(rest[key] ?? '');
  delete rest[key];
  return { id, rest };
};

export const consignmentTools: ToolDef[] = [
  {
    name: 'consignment_settings',
    description: "The store's consignment settings: whether the public Consign with us page takes lots, the profile block, the intro, and the default terms.",
    inputSchema: { type: 'object', properties: { storefrontId }, additionalProperties: false },
    handler: (args) => storeGet('/v1/storefront/consignment/settings', args as Record<string, unknown>),
  },
  {
    name: 'consignment_update_settings',
    description: 'Turn the public intake page on or off, show or hide the profile block, change the intro or the default terms.',
    inputSchema: {
      type: 'object',
      properties: {
        accepting: { type: 'boolean', description: 'The public Consign with us page takes lots.' },
        showOnProfile: { type: 'boolean', description: 'Show the Consign with us block on the shop profile (while accepting).' },
        intro: { type: ['string', 'null'], maxLength: 1000, description: 'Words at the top of the public page; null clears them.' },
        terms,
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeSend('PATCH', '/v1/storefront/consignment/settings', args as Record<string, unknown>),
  },
  {
    name: 'consignment_needs_you',
    description: 'What waits on you: how many intakes to review, and consigned items unsold past their term (with the action the agreement names).',
    inputSchema: {
      type: 'object',
      properties: { limit: { type: 'integer', minimum: 1, maximum: 200, description: 'Due items to return (default 50).' }, storefrontId },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/storefront/consignment/needs-you', args as Record<string, unknown>),
  },
  {
    name: 'consignment_list_consignors',
    description: 'Your consignors with item counts, what sold (cents) and what you owe them (cents). meta.total is the full count.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'Name, email or phone contains.' },
        status: { type: 'string', enum: ['active', 'archived', 'all'], description: 'active (default), archived or all.' },
        owed: { type: 'string', enum: ['owed', 'all'], description: 'owed = only consignors you owe money to.' },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Per page (default 25, at most 100).' },
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/storefront/consignment/consignors', args as Record<string, unknown>),
  },
  {
    name: 'consignment_get_consignor',
    description: 'One consignor: agreements (newest = current), items (active, sold, ended, with their share and due date) and payouts.',
    inputSchema: { type: 'object', properties: { id: consignorId, storefrontId }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeGet(consignorPath(id), rest);
    },
  },
  {
    name: 'consignment_add_consignor',
    description: "Add a consignor and their first agreement (the store's default terms unless agreement is sent).",
    inputSchema: {
      type: 'object',
      properties: {
        name: { type: 'string', minLength: 1, maxLength: 120, description: "The consignor's name." },
        email: { type: 'string', description: 'Their email, for statements.' },
        phone: { type: 'string', description: 'Their phone.' },
        payoutMethod: { type: 'string', enum: ['manual', 'stripe_connect_transfer'], description: 'How you pay them (default manual).' },
        stripeAccountId: { type: 'string', description: 'Their Stripe connected account (acct_…), needed for stripe_connect_transfer.' },
        notes: { type: 'string', maxLength: 2000, description: 'Private notes.' },
        agreement: {
          type: 'object',
          description: 'Their first agreement.',
          properties: {
            terms,
            signatureName: { type: 'string', description: 'Their typed name; with signed it is their signature.' },
            signed: { type: 'boolean', description: 'They signed it now.' },
          },
          required: ['terms'],
          additionalProperties: false,
        },
        storefrontId,
      },
      required: ['name'],
      additionalProperties: false,
    },
    handler: (args) => storeSend('POST', '/v1/storefront/consignment/consignors', args as Record<string, unknown>),
  },
  {
    name: 'consignment_update_consignor',
    description: "Change a consignor's contact, payout method, notes or default split, or archive them.",
    inputSchema: {
      type: 'object',
      properties: {
        id: consignorId,
        name: { type: 'string', description: 'New name.' },
        email: { type: ['string', 'null'], description: 'New email; null clears it.' },
        phone: { type: ['string', 'null'], description: 'New phone; null clears it.' },
        payoutMethod: { type: 'string', enum: ['manual', 'stripe_connect_transfer'], description: 'How you pay them.' },
        stripeAccountId: { type: ['string', 'null'], description: 'Their Stripe connected account (acct_…).' },
        notes: { type: ['string', 'null'], description: 'Private notes.' },
        defaultSplitBps: { type: 'integer', minimum: 0, maximum: 10000, description: 'Their default share in basis points.' },
        archived: { type: 'boolean', description: 'true archives them; false brings them back.' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeSend('PATCH', consignorPath(id), rest);
    },
  },
  {
    name: 'consignment_add_agreement',
    description: 'A new agreement for a consignor (new terms, or their signature). New items use it; items already in keep their split.',
    inputSchema: {
      type: 'object',
      properties: {
        id: consignorId,
        terms,
        signatureName: { type: 'string', description: 'Their typed name.' },
        signed: { type: 'boolean', description: 'They signed it now.' },
        storefrontId,
      },
      required: ['id', 'terms'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeSend('POST', consignorPath(id, '/agreements'), rest);
    },
  },
  {
    name: 'consignment_assign_item',
    description: "Make one of your inventory items this consignor's, on their current agreement.",
    inputSchema: {
      type: 'object',
      properties: { id: consignorId, inventoryItemId: { type: 'string', description: 'The inventory item id (uuid).' }, storefrontId },
      required: ['id', 'inventoryItemId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeSend('POST', consignorPath(id, '/items'), rest);
    },
  },
  {
    name: 'consignment_record_payout',
    description: 'Mark money paid to a consignor (at most what you owe). manual by default; stripe_connect_transfer needs the transfer id (tr_…) you made.',
    inputSchema: {
      type: 'object',
      properties: {
        id: consignorId,
        amountCents: { type: 'integer', minimum: 1, description: 'Amount paid, in cents.' },
        method: { type: 'string', enum: ['manual', 'stripe_connect_transfer'], description: 'How it was paid.' },
        stripeTransferId: { type: 'string', description: 'The Stripe transfer id (tr_…), for stripe_connect_transfer.' },
        note: { type: 'string', maxLength: 500, description: 'A note shown on the statement.' },
        paidAt: { type: 'string', description: 'When it was paid (ISO date-time); omitted = now.' },
        storefrontId,
      },
      required: ['id', 'amountCents'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeSend('POST', consignorPath(id, '/payouts'), rest);
    },
  },
  {
    name: 'consignment_statement',
    description: "A consignor's statement for one month: opening owed, the month's sales (gross and their share), buyouts, payouts, closing owed.",
    inputSchema: {
      type: 'object',
      properties: { id: consignorId, month: { type: 'string', pattern: '^\\d{4}-\\d{2}$', description: 'The month, YYYY-MM.' }, storefrontId },
      required: ['id', 'month'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeGet(consignorPath(id, '/statement'), rest);
    },
  },
  {
    name: 'consignment_resolve_item',
    description: 'Settle a consigned item: returned or donated (archives it), bought_out (you buy it at the floor; their share is owed), reduced or extended (due again in 30 days).',
    inputSchema: {
      type: 'object',
      properties: {
        inventoryItemId: { type: 'string', description: 'The consigned inventory item id (uuid).' },
        resolution: { type: 'string', enum: ['returned', 'donated', 'bought_out', 'reduced', 'extended'], description: 'How it was settled.' },
        storefrontId,
      },
      required: ['inventoryItemId', 'resolution'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'inventoryItemId');
      return storeSend('POST', `/v1/storefront/consignment/items/${encodeURIComponent(id)}/resolve`, rest);
    },
  },
  {
    name: 'consignment_list_intakes',
    description: 'Lots sent through your public Consign with us page: name, contact, description, photos, item count.',
    inputSchema: {
      type: 'object',
      properties: {
        status: { type: 'string', enum: ['pending', 'accepted', 'declined', 'all'], description: 'pending (default), accepted, declined or all.' },
        page: { type: 'integer', minimum: 1, description: 'Page number, from 1.' },
        pageSize: { type: 'integer', minimum: 1, maximum: 100, description: 'Per page (default 25).' },
        storefrontId,
      },
      additionalProperties: false,
    },
    handler: (args) => storeGet('/v1/storefront/consignment/intakes', args as Record<string, unknown>),
  },
  {
    name: 'consignment_accept_intake',
    description: 'Accept a lot into inventory: one item per items entry (else one per item counted, titled from the description), for consignorId or a new consignor from the sender. Items with photos get a Magic List AI draft; nothing is published.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Intake id (uuid), from consignment_list_intakes.' },
        consignorId: { type: 'string', description: 'An existing consignor; omitted = a new one from the sender.' },
        items: {
          type: 'array',
          description: 'The items the lot becomes.',
          items: {
            type: 'object',
            properties: {
              title: { type: 'string', description: 'The item name.' },
              photos: { type: 'array', items: { type: 'string' }, description: 'Its photos (URLs); omitted = the lot’s photos.' },
            },
            required: ['title'],
            additionalProperties: false,
          },
        },
        magicDraft: { type: 'boolean', description: 'Start a Magic List draft per item with photos (default true).' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeSend('POST', `/v1/storefront/consignment/intakes/${encodeURIComponent(id)}/accept`, rest);
    },
  },
  {
    name: 'consignment_decline_intake',
    description: 'Decline a lot, with an optional reason.',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'Intake id (uuid).' },
        reason: { type: 'string', maxLength: 500, description: 'Why (kept with the intake).' },
        storefrontId,
      },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { id, rest } = split(args, 'id');
      return storeSend('POST', `/v1/storefront/consignment/intakes/${encodeURIComponent(id)}/decline`, rest);
    },
  },
];
