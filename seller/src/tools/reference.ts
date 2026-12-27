import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

export const referenceTools: ToolDef[] = [
  {
    name: 'list_countries',
    operation: 'listReferenceCountries',
    description:
      'Every country (ISO 3166-1 alpha-2) with its delivery-address rules: whether a postal code and a ' +
      'state/province are required, what they are called locally ("Postcode", "Eircode", "Prefecture"), ' +
      'and the fixed state list where carriers want one (US, CA, AU, MX, BR, IN, JP). Use before building a ' +
      'shipping address for a buyer abroad — a UK address needs a postcode but no state. `embargoed: true` ' +
      'marks destinations Crossly cannot deliver to. Response: `{ data: [{ code, name, currency, regions, ' +
      'postalRequired, postalLabel, stateRequired, stateLabel, subdivisions? }] }`.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/reference/countries'),
  },
  {
    name: 'list_categories',
    operation: 'getCategory',
    description:
      "Return Crossly's canonical two-level category tree (main → sub). Use this when crossposting an item " +
      'to make sure you pick a category value that is valid platform-wide. Response: `{ main: string[], sub: { Tops: ["T-Shirts", ...], ... } }`.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/categories'),
  },
  {
    name: 'search_brands',
    operation: 'getBrand',
    description:
      'Search the Crossly brand index. Returns up to 50 case-insensitive substring matches. Use when the ' +
      'user types a brand and you want to suggest a canonical spelling, or when categorizing.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search query. Empty returns the first 50 brands alphabetically.' },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/brands', { search: args.search }),
  },
  {
    name: 'search_styles',
    operation: 'getStyle',
    description:
      "Search the eBay-sourced \"Style\" item-specific values (Bohemian, Casual, etc.). Use when " +
      "filling out eBay item-specifics or any other platform that maps onto eBay's style aspect.",
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search query. Empty returns the first N styles.' },
        limit: { type: 'integer', description: 'Cap on results. Default 50, max 500.' },
        platform: { type: 'string', description: "Default 'ebay'. Currently only eBay is sourced." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/styles', { search: args.search, limit: args.limit, platform: args.platform }),
  },
  {
    name: 'search_patterns',
    operation: 'getPattern',
    description:
      "Search the eBay-sourced \"Pattern\" item-specific values (Solid, Striped, Plaid, etc.). Use when " +
      "filling out eBay item-specifics for clothing/accessories.",
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search query. Empty returns the first N patterns.' },
        limit: { type: 'integer', description: 'Cap on results. Default 50, max 500.' },
        platform: { type: 'string', description: "Default 'ebay'." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/patterns', { search: args.search, limit: args.limit, platform: args.platform }),
  },
  {
    name: 'search_departments',
    operation: 'getDepartment',
    description:
      "Search the eBay-sourced \"Department\" item-specific values (Women, Men, Unisex, etc.).",
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search query. Empty returns the first N departments.' },
        limit: { type: 'integer', description: 'Cap on results. Default 50, max 500.' },
        platform: { type: 'string', description: "Default 'ebay'." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/departments', { search: args.search, limit: args.limit, platform: args.platform }),
  },
  {
    name: 'search_genders',
    operation: 'getGender',
    description:
      "Search the eBay-sourced \"Gender\" item-specific values (Female, Male, Unisex, etc.).",
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search query. Empty returns the first N genders.' },
        limit: { type: 'integer', description: 'Cap on results. Default 50, max 500.' },
        platform: { type: 'string', description: "Default 'ebay'." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/genders', { search: args.search, limit: args.limit, platform: args.platform }),
  },
  {
    name: 'search_types',
    operation: 'getType',
    description:
      "Search the eBay-sourced \"Type\" item-specific values (T-Shirt, Sneakers, etc.) — the granular " +
      "item-type field below department/gender.",
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search query. Empty returns the first N types.' },
        limit: { type: 'integer', description: 'Cap on results. Default 50, max 500.' },
        platform: { type: 'string', description: "Default 'ebay'." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/types', { search: args.search, limit: args.limit, platform: args.platform }),
  },
  {
    name: 'search_size_systems',
    operation: 'getSizeSystem',
    description:
      'Search the Poshmark + Vestiaire size-system union (US, UK, EU, AU, FR, KR). Use when picking the ' +
      'size_system field on those platforms.',
    inputSchema: {
      type: 'object',
      properties: {
        search: { type: 'string', description: 'Search query. Empty returns the first N size systems.' },
        limit: { type: 'integer', description: 'Cap on results. Default 50, max 500.' },
        platform: { type: 'string', description: "Scope to 'poshmark' or 'vestiaire'. Default is the cross-platform union." },
      },
      additionalProperties: false,
    },
    handler: (args) => apiGet('/v1/size-systems', { search: args.search, limit: args.limit, platform: args.platform }),
  },
  {
    name: 'list_connections',
    operation: 'listConnections',
    description:
      'List the seller\'s OAuth-connected API platforms (eBay, Etsy, Shopify, Amazon, Walmart). Returns ' +
      "isActive + shopUrl + last-seen timestamp. For marketplaces connected through the browser extension (Poshmark, Mercari and others) use list_platform_accounts instead.",
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/connections'),
  },
  {
    name: 'get_automation_catalog',
    operation: 'getAutomationCatalog',
    description:
      'Discover which triggerType / actionType / conditionType values are valid before creating an automation ' +
      'rule. Each entry includes a description and `configSchema` (the keys you must supply in the rule\'s ' +
      'triggerConfig / actionConfig). Call this FIRST when the user asks you to set up automation.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/automation/catalog'),
  },
];
