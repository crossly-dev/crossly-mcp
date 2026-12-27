import { apiGet, apiPost } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const magicTools: ToolDef[] = [
  {
    name: 'magic_scan',
    operation: 'createMagicScan',
    description:
      'Run a Magic List image scan — uses eBay image-search on the primary photo to bootstrap candidate matches, ' +
      'then text-searches other connected platforms with the top eBay title/brand. Pass extra photos in imageUrls ' +
      "(a size tag, a material label, a wear closeup) and the seller's vision model reads Size / Brand / Material " +
      'off them. Legacy `imageUrl` (single) still accepted. Returns a runId + match keys. Costs against the ' +
      "seller's AI/scan budget. Or pass retailUrl (a store's product link) instead of photos: the store's photos and " +
      'title stand in for yours, the reply carries retailProduct, and magic_synthesize drafts from the product even ' +
      'when no comps match (the store price becomes the MSRP, never the price). The reply also carries kind, ' +
      'photoSlots, condition and readText (text read off the photos; no model call). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        imageUrls: {
          type: 'array',
          items: { type: 'string', format: 'uri' },
          minItems: 1,
          maxItems: 6,
          description:
            'Public HTTPS URLs. imageUrls[0] is the primary product shot (drives the eBay search + fanout). ' +
            'Additional photos feed vision-LLM aspect extraction — most valuable use is a size-tag closeup.',
        },
        photos: {
          type: 'array',
          maxItems: 6,
          items: {
            type: 'object',
            properties: {
              url: { type: 'string', format: 'uri', description: 'One of imageUrls.' },
              role: {
                type: 'string',
                enum: ['front', 'back', 'tag', 'label', 'sole', 'side', 'top', 'box', 'detail', 'flaw'],
              },
            },
            required: ['url', 'role'],
            additionalProperties: false,
          },
          description:
            'What each uploaded photo shows. Tag, label and back shots are read for printed text first (brand, size, ' +
            'style code) and that text steers the match like a hint. The reply lists photoSlots: which shots to add ' +
            'next for this kind of item (cards: back; clothing: tag, label; shoes: sole, size tag, box).',
        },
        condition: {
          type: 'string',
          enum: ['new', 'like_new', 'good', 'fair', 'poor'],
          description:
            "The item's condition. Comps in the same condition are marked (conditionMatch) and listed first, and the " +
            'draft is priced off them. When omitted the reply says condition.ask = true: ask the seller, then re-scan.',
        },
        imageUrl: {
          type: 'string',
          format: 'uri',
          description: 'Legacy single-photo form. Prefer imageUrls[]. Ignored when imageUrls is provided.',
        },
        retailUrl: {
          type: 'string',
          minLength: 1,
          maxLength: 2048,
          description:
            "A retail product page's link (Amazon, Walmart, Target, any Shopify store, …) INSTEAD of photos: up to 4 " +
            "of the store's photos are rehosted and scanned, and the product's title is the hint unless you pass one. " +
            'An unreadable link fails with error.code invalid_link, not_a_product_page, unsupported_store, ' +
            'product_not_found or store_unavailable. Do not combine with imageUrls / imageUrl.',
        },
        hint: {
          type: 'string',
          maxLength: 120,
          description:
            'Optional seller context, e.g. "1968 patch". Part of the scan cache key and reorders the eBay hits, ' +
            'so it genuinely changes what comes back — re-scanning the same photo with a different hint is a ' +
            'different scan, not a cached repeat.',
        },
        matchMode: {
          type: 'string',
          enum: ['off', 'auto', 'review_all'],
          description:
            "This scan's automated matching: review_all = Crossly pre-marks its picks and the seller confirms; auto = a " +
            'confident match becomes a draft (never published, undoable); off = no scoring. Omitted = the remembered ' +
            'default. magic_auto_match_run without a mode then scores the run under this one.',
        },
        ...IDEMPOTENCY_PROP,
      },
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/magic/scan', body, idempotencyKey);
    },
  },
  {
    name: 'magic_synthesize',
    operation: 'createMagicScanSynthesize',
    description:
      'Synthesize a draft listing from confirmed matches on a prior scan run. confirmedMatchKeys are the seller-approved ' +
      'matches from the magic_scan response; chosenPriceCents is the suggested asking price. Returns a draftId + the ' +
      'merged payload that can be passed to crosspost_listing. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        runId: { type: 'string', description: 'magic_scan response.runId.' },
        confirmedMatchKeys: {
          type: 'array',
          items: { type: 'string' },
          description:
            'The match keys the seller ticked, taken from the magic_scan response for this runId. Each is ' +
            '"<platform>:<externalId>" (e.g. "ebay:123456789"); the "<platform>:<listingUrl>" form the web/mobile ' +
            'UIs emit is accepted too. Omit it and EVERY match found by the run is used; [] means the seller rejected ' +
            'every match and is refused (400) rather than writing a draft from the rejected comps — pass the subset ' +
            'only when the seller actually chose, because a wrong key set silently narrows what the draft is ' +
            'written from.',
        },
        chosenPriceCents: {
          type: 'integer',
          minimum: 0,
          description:
            'The price you picked in CENTS as an integer, so 4599 means $45.99. NOT dollars — sending 45.99 here is off by a factor of 100.',
        },
        note: {
          type: 'string',
          maxLength: 300,
          description:
            'Correction from the seller after seeing the scan results, e.g. "it is the 1968 version, not the 1964". ' +
            'Treated as authoritative over the matched listings and over the scan hint.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['runId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { runId, idempotencyKey, ...body } = args as Record<string, unknown> & {
        runId: string;
        idempotencyKey?: string;
      };
      return apiPost(`/v1/magic/scan/${encodeURIComponent(runId)}/synthesize`, body, idempotencyKey);
    },
  },
  {
    name: 'list_recent_magic_scans',
    operation: 'listMagicRecent',
    description:
      "List the seller's recent Magic List scans (up to 8). Each row has { id, imageUrl, createdAt, topMatchTitle, " +
      'matchCount } — useful for a "scan history" UI or to resume a half-finished synthesis.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/magic/recent'),
  },
  {
    name: 'magic_get_draft',
    operation: 'getMagicDraft',
    description:
      'Get a synthesized Magic List draft by id. Returns the full draft payload — title, description, suggested price, ' +
      'images, category, etc. — ready to be passed to crosspost_listing.',
    inputSchema: {
      type: 'object',
      properties: {
        draftId: {
          type: 'string',
          description:
            'Draft UUID — the `draftId` returned by magic_synthesize (magic_search_drafts.id). Scoped to the calling ' +
            "seller; another seller's draft id 404s rather than resolving.",
        },
      },
      required: ['draftId'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/magic/drafts/${encodeURIComponent(args.draftId as string)}`),
  },
];
