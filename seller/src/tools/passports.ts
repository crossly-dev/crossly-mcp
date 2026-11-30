import { apiGet, apiPatch, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Product passports (spec PP, docs/PASSPORTS.md): NFC / QR tags on physical items that open their provenance on
 * Crossly. Seller tools `passports` (one passport: list, get, register, update, bind a tag, revoke, print) and
 * `passport_drafts` (the create flow: draft → capture link → activate), SELLER token, listings scopes; buyer tool
 * `product_passport` reads (verdict) and claims.
 *
 * Tools dispatch through functions declared above the array, with literal /v1 paths, so the v1-parity scanner
 * cannot cross GET and POST actions.
 */

const enc = encodeURIComponent;
const need = (v: unknown, what: string): string => {
  if (typeof v !== 'string' || !v) throw new Error(`${what} is required for this action`);
  return enc(v);
};
const strings = (v: unknown): string[] | undefined => (Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : undefined);

function sellerPassports(args: Record<string, unknown>): Promise<unknown> {
  const a = args as {
    action: string;
    id?: string;
    platformListingId?: string;
    inventoryItemId?: string;
    tagUid?: string;
    locked?: boolean;
    q?: string;
    status?: string;
    cursor?: string;
    details?: Record<string, string | null>;
    photos?: unknown;
    passportIds?: unknown;
    template?: string;
    pdfOnly?: boolean;
    jobId?: string;
  };
  if (a.action === 'register') {
    return apiPost('/v1/passports', {
      ...(a.platformListingId ? { platformListingId: a.platformListingId } : {}),
      ...(a.inventoryItemId ? { inventoryItemId: a.inventoryItemId } : {}),
      ...(a.tagUid ? { tagUid: a.tagUid } : {}),
    });
  }
  if (a.action === 'get') return apiGet(`/v1/passports/${need(a.id, 'id')}`);
  if (a.action === 'events') return apiGet(`/v1/passports/${need(a.id, 'id')}/events`);
  if (a.action === 'update') {
    return apiPatch(`/v1/passports/${need(a.id, 'id')}`, {
      ...(a.details ? { details: a.details } : {}),
      ...(strings(a.photos) ? { photos: strings(a.photos) } : {}),
    });
  }
  if (a.action === 'revoke') return apiPost(`/v1/passports/${need(a.id, 'id')}/revoke`, {});
  if (a.action === 'bind_tag') {
    return apiPost(`/v1/passports/${need(a.id, 'id')}/tag`, {
      tagUid: need(a.tagUid, 'tagUid'),
      ...(a.locked !== undefined ? { locked: a.locked } : {}),
      written: true,
    });
  }
  if (a.action === 'print') {
    const ids = strings(a.passportIds) ?? (a.id ? [a.id] : []);
    if (ids.length === 0) throw new Error('passportIds (or id) is required for print');
    return apiPost('/v1/passports/print', { passportIds: ids, template: a.template ?? 'sticker-2in', ...(a.pdfOnly ? { pdfOnly: true } : {}) });
  }
  if (a.action === 'print_targets') return apiGet('/v1/passports/print-targets');
  if (a.action === 'print_status') return apiGet(`/v1/passports/print/${need(a.jobId, 'jobId')}`);
  return apiGet('/v1/passports', {
    ...(a.q ? { q: a.q } : {}),
    ...(a.status ? { status: a.status } : {}),
    ...(a.platformListingId ? { platformListingId: a.platformListingId } : {}),
    ...(a.inventoryItemId ? { itemId: a.inventoryItemId } : {}),
    ...(a.cursor ? { cursor: a.cursor } : {}),
  });
}

function passportDrafts(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; id?: string; inventoryItemIds?: unknown; step?: string; template?: string; addItemIds?: unknown; removePassportIds?: unknown };
  if (a.action === 'create') return apiPost('/v1/passports/drafts', { inventoryItemIds: strings(a.inventoryItemIds) ?? [] });
  if (a.action === 'update') {
    return apiPatch(`/v1/passports/drafts/${need(a.id, 'id')}`, {
      ...(a.step ? { step: a.step } : {}),
      ...(a.template ? { template: a.template } : {}),
      ...(strings(a.addItemIds) ? { addItemIds: strings(a.addItemIds) } : {}),
      ...(strings(a.removePassportIds) ? { removePassportIds: strings(a.removePassportIds) } : {}),
    });
  }
  if (a.action === 'activate') return apiPost(`/v1/passports/drafts/${need(a.id, 'id')}/activate`, {});
  if (a.action === 'capture_link') return apiPost(`/v1/passports/drafts/${need(a.id, 'id')}/capture-link`, {});
  return apiGet(`/v1/passports/drafts/${need(a.id, 'id')}`);
}

function buyerPassport(args: Record<string, unknown>): Promise<unknown> {
  const a = args as { action: string; code?: string; tagUid?: string; transferCode?: string };
  if (a.action === 'claim') {
    return apiPost(`/v1/buyer/passports/${need(a.code, 'code')}/claim`, {
      ...(a.tagUid ? { tagUid: a.tagUid } : {}),
      ...(a.transferCode ? { transferCode: a.transferCode } : {}),
    });
  }
  return apiGet(`/v1/buyer/passports/${need(a.code, 'code')}`, a.tagUid ? { uid: a.tagUid } : {});
}

const TEMPLATES = ['sticker-2in', 'sticker-1in', 'label-4x6', 'hang-tag', 'sheet-letter', 'sheet-a4', 'transfer-card'];

export const passportTools: ToolDef[] = [
  {
    name: 'passports',
    description:
      "Seller: product passports for items you sell, one per item (it covers every listing of it). list searches them; get shows one with its history; register issues one at once for an inventory item or a Crossly listing and returns the URL to write to an NFC tag (NDEF URI) or print as a QR, optionally binding the tag's UID; update changes its details or adds photo URLs; bind_tag binds the tag you wrote; revoke cancels a lost or misprinted tag before the item sells; print sends labels to your printer agent (else returns a PDF link); print_targets lists your agents and what they print; print_status says where a print job sent to your agent is. After a sale the passport follows the item: it cannot be transferred on its own. Needs listings:read / listings:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'get', 'events', 'register', 'update', 'bind_tag', 'revoke', 'print', 'print_targets', 'print_status'],
          description:
            'list: search your passports. get: one passport (needs id). events: its history of scans, sales and edits (needs id). register: issue a passport for an inventory item or Crossly listing. update: change its details or add photo URLs (needs id). bind_tag: bind the NFC tag you wrote (needs id). revoke: cancel a lost or misprinted tag before the item sells (needs id). print: send its labels to your printer agent, else a PDF link (needs id). print_targets: your printer agents and what they print. print_status: where a print job is (needs jobId): queued, sent, done, failed, expired or duplicate.',
        },
        id: { type: 'string', description: 'get / events / update / bind_tag / revoke / print: the passport id (from list).' },
        inventoryItemId: { type: 'string', description: 'register / list: the inventory item.' },
        platformListingId: { type: 'string', description: 'register / list: a Crossly platform listing id.' },
        tagUid: { type: 'string', description: "register / bind_tag: the NFC tag's UID as hex (4, 7 or 10 bytes, colons optional)." },
        locked: { type: 'boolean', description: 'bind_tag: the tag was made read-only after writing.' },
        q: { type: 'string', description: 'list: search code, title or serial.' },
        status: { type: 'string', enum: ['draft', 'active', 'revoked'], description: 'list: filter by status.' },
        cursor: { type: 'string', description: 'list: meta.nextCursor from the previous page.' },
        details: {
          type: 'object',
          description: 'update: title, condition, maker, year, materials, notes (null clears one).',
          additionalProperties: { type: ['string', 'null'] },
        },
        photos: { type: 'array', items: { type: 'string' }, description: 'update: photo URLs to add.' },
        passportIds: { type: 'array', items: { type: 'string' }, description: 'print: the passports to print (up to 200).' },
        template: { type: 'string', enum: TEMPLATES, description: 'print: the label template (default sticker-2in).' },
        pdfOnly: { type: 'boolean', description: 'print: skip the agent and return the PDF link.' },
        jobId: { type: 'string', description: 'print_status: the print job id that print returned.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => sellerPassports(args),
  },
  {
    name: 'passport_drafts',
    operation: 'createPassportDraft',
    description:
      'Seller: the passport create flow for several items. create starts a draft (up to 100 inventory items, one draft passport each with its code reserved); get reads it; update moves its step, sets its label template, adds items or removes passports; capture_link returns a no-sign-in link + QR any phone opens to add photos, serials and NFC tags; activate makes every passport of the draft live. Needs listings:write.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['create', 'get', 'update', 'capture_link', 'activate'],
          description:
            'create: start a draft for up to 100 inventory items (one draft passport each, code reserved). get: read the draft (needs id). update: move its step, set the label template, add items or remove passports (needs id). capture_link: a no-sign-in link + QR a phone opens to add photos, serials and NFC tags (needs id). activate: make every passport of the draft live (needs id).',
        },
        id: { type: 'string', description: 'The draft id (all actions but create).' },
        inventoryItemIds: { type: 'array', items: { type: 'string' }, description: 'create: the items.' },
        step: { type: 'string', enum: ['items', 'capture', 'details', 'attach', 'review'], description: 'update: the step to show.' },
        template: { type: 'string', enum: TEMPLATES, description: 'update: the label template.' },
        addItemIds: { type: 'array', items: { type: 'string' }, description: 'update: items to add.' },
        removePassportIds: { type: 'array', items: { type: 'string' }, description: 'update: draft passports to drop.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => passportDrafts(args),
  },
  {
    name: 'product_passport',
    description:
      "Buyer: what a product passport tag opens — the item, the verify verdict (registered, tag bound, tag matches when you pass its UID, authenticated, graded), owners and since when (never who or for how much), and whether it is in its current owner's hands. claim marks it so: as the buyer of its latest Crossly sale, or with the transfer card's code after a sale elsewhere. get needs buyer:catalog:read, claim buyer:activity:write.",
    inputSchema: {
      type: 'object',
      properties: {
        action: { type: 'string', enum: ['get', 'claim'], description: 'get: read the passport. claim: as the current owner, mark it in your hands.' },
        code: { type: 'string', description: 'The passport code — the last part of the tag URL /shop/passport/<code>.' },
        tagUid: { type: 'string', description: "The tag's UID if your reader reports it; checked against the tag the passport was bound to." },
        transferCode: { type: 'string', description: 'claim: the code on the transfer card that came with the item (a sale off Crossly).' },
      },
      required: ['action', 'code'],
      additionalProperties: false,
    },
    handler: (args) => buyerPassport(args),
  },
];
