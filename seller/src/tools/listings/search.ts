import { apiPost } from '../../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from '../types.js';

/**
 * Ask search (POST /v1/listings/search/parse): a request in words becomes the listings filters the dashboard and the
 * seller app show as chips. The agent can pass `filters` back to list_listings' params or save it as a view.
 */
export const listingsSearch: ToolDef[] = [
  {
    name: 'parse_listings_query',
    description:
      "Turn a request about the seller's listings in words (\"sold Nike shoes over $50 this month\", \"drafts not on " +
      'Depop") into listings filters, on the seller\'s AI key (scope listings-search in Settings > Integrations > AI). ' +
      'Returns { filters, summary, suggestedViewName, dropped }: `filters` is the listings saved-view shape (search, ' +
      'statusTab, platformFilter, platformMode, tagFilter, scheduled, publishState, sort, advanced{date ranges ' +
      'YYYY-MM-DD, brand, category, minPrice, maxPrice, importOrigin, flags}); `dropped` names keys the AI got wrong ' +
      'and were left out. Nothing is saved. A scope switched off is a 422; no key serving it is a 400.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', description: 'The request in words (1-500 chars).' },
        ...IDEMPOTENCY_PROP,
      },
      required: ['q'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { idempotencyKey, ...body } = args as Record<string, unknown> & { idempotencyKey?: string };
      return apiPost('/v1/listings/search/parse', body, idempotencyKey);
    },
  },
];
