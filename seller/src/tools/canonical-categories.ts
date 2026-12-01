import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/** Crossly's canonical categories: the `categoryId` create_listing takes. Registered in registry.ts. */
export const canonicalCategoryTools: ToolDef[] = [
  {
    name: 'search_crossly_categories',
    operation: 'listCategorySearch',
    description:
      "Search or browse Crossly's canonical category tree — the marketplace-neutral categories a listing takes as " +
      '`categoryId` on create_listing, each already mapped to a category on every marketplace. Pass `q` to search by ' +
      'name, or `path` to browse one branch; without `q` the reply\'s meta.branches is the next level under `path` ' +
      '(the root when omitted), so walk branches down until you reach a leaf. Then get_crossly_category_aspects.' +
      ' Calls GET /api/v1/categories/search; reference: https://crossly.net/docs/ref-taxonomy.',
    inputSchema: {
      type: 'object',
      properties: {
        q: { type: 'string', maxLength: 120, description: 'Text matched against the category name and its full path, e.g. "denim jacket".' },
        path: {
          type: 'string',
          maxLength: 400,
          description: 'A branch path, root first and joined by " > " exactly as returned in meta.branches[].path, e.g. "Clothing & Shoes > Men".',
        },
        limit: { type: 'integer', minimum: 1, maximum: 100, default: 25, description: 'Most categories to return (1-100, default 25).' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/categories/search', { q: args.q, path: args.path, limit: args.limit }),
  },
  {
    name: 'get_crossly_category',
    operation: 'getCategoryById',
    description:
      'One canonical category and the category it maps to on each marketplace (marketplaces.<platform> = ' +
      '{ categoryId, path, method, confidence }). A listing created with this categoryId is published into those ' +
      'categories unless you override one in `overrides.<platform>`.',
    inputSchema: {
      type: 'object',
      properties: {
        categoryId: { type: 'string', description: 'The `id` from search_crossly_categories (numeric, or "<platform>:<id>").' },
      },
      required: ['categoryId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { categoryId } = args as { categoryId: string };
      return apiGet(`/v1/categories/${encodeURIComponent(categoryId)}`);
    },
  },
  {
    name: 'get_crossly_category_aspects',
    operation: 'listCategoryAspects',
    description:
      'Item specifics for a canonical category: name, required, cardinality (SINGLE = one value), freeText (any text ' +
      'accepted) or the known `values`, and marketplaces.<platform>.attribute (the name each marketplace uses). Send ' +
      'them to create_listing as `itemSpecifics` keyed by `name`; a missing required aspect is a warning unless ' +
      'strictItemSpecifics is true.',
    inputSchema: {
      type: 'object',
      properties: {
        categoryId: { type: 'string', description: 'The `id` from search_crossly_categories.' },
        valuesLimit: { type: 'integer', minimum: 0, maximum: 500, default: 50, description: 'Most known values per aspect (0-500, default 50); valuesTruncated says when there are more.' },
      },
      required: ['categoryId'],
      additionalProperties: false,
    },
    handler: (args) => {
      const { categoryId, valuesLimit } = args as { categoryId: string; valuesLimit?: number };
      return apiGet(`/v1/categories/${encodeURIComponent(categoryId)}/aspects`, { valuesLimit });
    },
  },
];
