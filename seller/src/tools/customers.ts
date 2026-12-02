import { apiGet, apiPost, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

export const customersTools: ToolDef[] = [
  {
    name: 'list_customers',
    operation: 'listCustomers',
    description:
      "Aggregated customer view — groups the seller's orders by lower(buyer_username) so the same buyer " +
      'on multiple platforms shows as one row. Returns normalizedHandle, platforms[], totalOrders, totalSpent, ' +
      'lastOrderAt, firstOrderAt, plus avatarUrl, displayName and bestRating ({value 0-5, count, platform} or null) ' +
      'from their marketplace buyer profiles. Sorted by totalOrders DESC then totalSpent DESC — repeat buyers first.',
    inputSchema: {
      type: 'object',
      properties: {
        search: {
          type: 'string',
          description: 'Case-insensitive substring match on buyer username. Omit to list everyone.',
        },
        page: {
          type: 'integer',
          minimum: 1,
          default: 1,
          description:
            '1-indexed page of the aggregated customer list (offset = (page-1)*limit). Default 1. Rows are ' +
            'aggregated buyers, not orders.',
        },
        limit: {
          type: 'integer',
          minimum: 1,
          maximum: 100,
          default: 25,
          description:
            'Customers per page. Default 25; the server clamps anything above 100 down to 100 rather than ' +
            'erroring.',
        },
      },
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet('/v1/customers', {
        search: args.search,
        page: args.page,
        limit: args.limit,
      }),
  },
  {
    name: 'get_customer',
    operation: 'getCustomer',
    description:
      'Fetch one buyer (by normalized handle) plus their recent 50 orders across all platforms. ' +
      'Use this to look up a repeat buyer before sending a message or to investigate a dispute history. ' +
      'Also returns `contact` — email, name, phone and the most recent shipping address, each resolved ' +
      'from the latest order that carried it. Fields are null when the marketplace does not share them ' +
      'with sellers, which is most of them; eBay is the one that reliably does. ' +
      'Also returns `profiles` — one per platform the buyer ordered on: displayName, avatarUrl, profileUrl, ' +
      'rating/ratingCount (0-5 stars where the marketplace has them), feedbackScore, positivePercent, memberSince, ' +
      'location, verified, badges, plus source (order | profile_fetch | crossly) and fetchStatus (ok | unsupported | ' +
      'not_found | error); null fields mean the marketplace did not share them. And `stats` over ALL of their ' +
      'orders (not just the 50 shown): totalOrders, totalSpent, avgOrderValue, first/lastOrderAt, ' +
      'daysSinceLastOrder, platformsCount, cancelledCount, returnsCount, disputesCount, messagesCount, ' +
      'offersCount, repeatBuyer. And `notes` — your private notes on the buyer (set_customer_notes), empty when none.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: {
          type: 'string',
          description: 'Normalized (lowercase) buyer handle from list_customers.',
        },
      },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/customers/${encodeURIComponent((args.handle as string).toLowerCase())}`),
  },
  {
    name: 'refresh_customer_profile',
    operation: 'createCustomerRefreshProfile',
    description:
      "Re-read a buyer's marketplace profiles now (avatar, rating, feedback, member-since) on every platform they " +
      'ordered on, skipping the 7-day freshness window. Asynchronous: returns which platforms were queued; call ' +
      'get_customer a little later to see the refreshed `profiles`. Platforms with no readable profile still ' +
      'refresh what their orders carry. Rate-limited per seller (10/minute). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: {
          type: 'string',
          description: 'Normalized (lowercase) buyer handle from list_customers.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, handle } = args as { handle: string; idempotencyKey?: string };
      return apiPost(
        `/v1/customers/${encodeURIComponent(handle.toLowerCase())}/refresh-profile`,
        {},
        idempotencyKey,
      );
    },
  },
  {
    name: 'get_customer_notes',
    operation: 'getCustomerNote',
    description:
      "Read the seller's private notes on one buyer (empty when none). Unlike get_customer it works before the " +
      "buyer's first order, e.g. a wholesale trade buyer keyed by their email. Requires customers:read.",
    inputSchema: {
      type: 'object',
      properties: {
        handle: { type: 'string', description: 'Normalized (lowercase) buyer handle from list_customers, or a trade buyer email.' },
      },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/customers/${encodeURIComponent((args.handle as string).toLowerCase())}/notes`),
  },
  {
    name: 'set_customer_notes',
    operation: 'updateCustomerNote',
    description:
      "Save the seller's private notes on one buyer (shown on the customer's page, never to the buyer). Replaces " +
      'the existing note; an empty string clears it. One note covers the buyer on every marketplace. Requires ' +
      'customers:write. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: { type: 'string', description: 'Normalized (lowercase) buyer handle from list_customers.' },
        notes: { type: 'string', maxLength: 5000, description: 'The whole note, plain text, up to 5000 characters.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['handle', 'notes'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, handle, notes } = args as { handle: string; notes: string; idempotencyKey?: string };
      return apiPut(`/v1/customers/${encodeURIComponent(handle.toLowerCase())}/notes`, { notes }, idempotencyKey);
    },
  },
  {
    // No `operation` yet: the generated operation table gains these routes on the next `generate` lane run.
    name: 'resolve_customer_panel',
    description:
      'The buyer panel for one buyer handle, the view a seller wants beside a conversation or an order: ' +
      'known (any order yet), platforms[], totalOrders, totalSpent, first/lastOrderAt, returnsCount, disputesCount, ' +
      'lastOrder {id, platform, title, salePrice, status, createdAt}, avatarUrl, displayName, bestRating, ' +
      'loyalty {clubName, tierName, tierColor, points, spendCents, orders} (only for a Crossly buyer in your club), ' +
      'openOffers[] (their open / countered marketplace offers), notes and flags {vip, problem}. Answers for a ' +
      'buyer you have never sold to (known: false). Requires customers:read.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: { type: 'string', minLength: 1, maxLength: 200, description: 'The buyer handle (any case).' },
        platform: { type: 'string', maxLength: 40, description: 'The platform the buyer is on in this thread / order.' },
      },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/customers/resolve', { handle: args.handle, platform: args.platform }),
  },
  {
    name: 'set_customer_flags',
    description:
      "Flag a buyer VIP and/or Problem buyer. Either flag; the other keeps its value. One flag covers the buyer on " +
      'every marketplace, shows as a chip on their inbox threads, and rules can read it (Detected events ' +
      '`buyer.vip` / `buyer.problem`). Returns {vip, problem}. Requires customers:write. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: { type: 'string', description: 'Normalized (lowercase) buyer handle.' },
        vip: { type: 'boolean', description: 'Flag (true) or unflag (false) the buyer as a VIP.' },
        problem: { type: 'boolean', description: 'Flag (true) or unflag (false) the buyer as a problem buyer.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, handle, ...flags } = args as { handle: string; idempotencyKey?: string; vip?: boolean; problem?: boolean };
      return apiPut(`/v1/customers/${encodeURIComponent(handle.toLowerCase())}/flags`, flags, idempotencyKey);
    },
  },
  {
    name: 'send_customer_coupon',
    description:
      'Make a single-use coupon for one buyer and send it in their thread. Give exactly one of `quick` ({pct 1-90, ' +
      'expiresDays 1-365, default 30}: a fresh % off) or `discountCodeId` (a single-use copy of one of your codes, ' +
      'optionally ending sooner with `expiresDays`). With `conversationId` (the buyer\'s own thread) the code is sent ' +
      'as a reply; without it the code is only made, for you to share. `message` is your text with {code} and ' +
      '{expires} filled in (default: a thank-you with the code). Codes are typed at your Crossly shop checkout. ' +
      'Returns {coupon {code, codeId, percentOff, amountOffCents, expiresAt}, sent, messageId, body}. Requires ' +
      'customers:write. Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        handle: { type: 'string', description: 'Normalized (lowercase) buyer handle.' },
        conversationId: { type: 'string', format: 'uuid', description: "The buyer's own thread: the code is sent there as a reply." },
        discountCodeId: { type: 'string', format: 'uuid', description: 'One of your discount codes: the buyer gets a single-use copy of it.' },
        quick: {
          type: 'object',
          properties: {
            pct: { type: 'integer', minimum: 1, maximum: 90, description: 'Percent off, 1-90.' },
            expiresDays: { type: 'integer', minimum: 1, maximum: 365, description: 'Days it stays valid (default 30).' },
          },
          required: ['pct'],
          additionalProperties: false,
          description: 'A fresh percent-off code instead of a copy of one of yours.',
        },
        expiresDays: { type: 'integer', minimum: 1, maximum: 365, description: 'With discountCodeId: end the copy sooner, in days.' },
        message: { type: 'string', maxLength: 1000, description: 'Your text; {code} and {expires} are filled in. Default: a thank-you with the code.' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['handle'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, handle, ...body } = args as Record<string, unknown> & { handle: string; idempotencyKey?: string };
      return apiPost(`/v1/customers/${encodeURIComponent(handle.toLowerCase())}/send-coupon`, body, idempotencyKey);
    },
  },
  {
    name: 'bulk_delete_customers',
    operation: 'createCustomerBulkDelete',
    description:
      "Bulk-blocklist customer handles. Customers aren't a CRUD table — they aggregate from orders — so 'delete' means " +
      "'hide this handle from the customers view and stop future aggregation'. Existing orders rows are untouched. Pass " +
      'an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        handles: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 500,
          description:
            'Buyer handles to blocklist — the `normalizedHandle` values from list_customers. 1-500 per call, ' +
            'each 1-200 characters. Lowercased server-side, so casing does not matter, and the same handle is ' +
            'blocklisted across every platform it traded on (that is what "normalized" means here). Re-sending ' +
            'an already-blocklisted handle is a no-op, not an error. Existing orders rows are never touched.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['handles'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/customers/bulk-delete', body, idempotencyKey);
    },
  },
  {
    name: 'customers_bulk_export',
    operation: 'createCustomerBulkExport',
    description:
      'Export aggregated customer rows for a list of handles as CSV. Returns the CSV text body — caller should treat as a string. ' +
      'Pass an idempotencyKey for cache-replay safety.',
    inputSchema: {
      type: 'object',
      properties: {
        handles: {
          type: 'array',
          items: { type: 'string' },
          minItems: 1,
          maxItems: 2000,
          description:
            'Buyer handles to export — `normalizedHandle` values from list_customers. 1-2000 per call, each ' +
            '1-200 characters; lowercased server-side. Output columns are handle, platforms (pipe-separated), ' +
            'total_orders, total_spent, last_order, first_order. Handles with no matching order are simply ' +
            'absent from the CSV rather than an error, so a short file means unmatched handles, not a failure.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['handles'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/customers/bulk-export', body, idempotencyKey);
    },
  },
];
