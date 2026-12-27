import { apiDelete, apiGet, apiPut } from '../api.js';
import { IDEMPOTENCY_PROP, ToolDef } from './types.js';

/**
 * Marketplaces as the Platforms page shows them (spec CN2): one availability state each, "Connect with your own
 * app", and the StockX catalog a StockX listing is picked from. Wraps /v1/platforms, /v1/connections/own-apps and
 * /v1/stockx/catalog.
 */
export const marketplaceCatalogTools: ToolDef[] = [
  {
    name: 'list_marketplaces',
    operation: 'listPlatforms',
    description:
      'List every marketplace the seller can connect, each in exactly one state: "connect" (connect normally, through ' +
      'Crossly\'s app or the browser extension), "own_app" (connect with the seller\'s own developer app or seller keys; ' +
      'ownApp says which) or "coming_soon" (cannot connect yet). chips are small capability notes ("Beta", ' +
      '"Listing soon"); multiAccount says whether more than one account can be added.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/platforms'),
  },
  {
    name: 'own_marketplace_app',
    description:
      'Manage the seller\'s own developer app for an own_app marketplace (Etsy, StockX, TikTok Shop, Instagram ' +
      'Shop, Amazon, Wix). action "list": what each marketplace needs (client id, secret, params, secretParams, the ' +
      'redirect URI to register) and what is saved (never secrets). action "save": store clientId (+ clientSecret ' +
      'the first time; omit to keep the saved one) and any params / secretParams (StockX needs secretParams.api_key); ' +
      'then oauth_init_url authorizes on that app. action "remove": delete it; connections it authorized end. ' +
      'Walmart and TCGplayer connect with seller keys instead (their own connect flows). Pass an idempotencyKey on retries.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['list', 'save', 'remove'],
          description: 'list = what each marketplace needs and what is saved; save = store the app; remove = delete it.',
        },
        platform: { type: 'string', description: 'save / remove: the marketplace id, e.g. "stockx".' },
        clientId: { type: 'string', description: 'save: the app\'s client id (Etsy keystring, StockX Client ID, …).' },
        clientSecret: { type: 'string', description: 'save: the app secret; omit on an edit to keep the saved one.' },
        params: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'save: public app parameters, e.g. { "service_id": "…" } for TikTok Shop.',
        },
        secretParams: {
          type: 'object',
          additionalProperties: { type: 'string' },
          description: 'save: secret app parameters, e.g. { "api_key": "…" } for StockX. Never echoed back.',
        },
        ...IDEMPOTENCY_PROP,
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => {
      const action = args.action as string;
      if (action === 'list') return apiGet('/v1/connections/own-apps');
      const platform = encodeURIComponent(String(args.platform ?? ''));
      if (!platform) throw new Error('platform is required for save and remove');
      const key = args.idempotencyKey as string | undefined;
      if (action === 'remove') return apiDelete(`/v1/connections/own-apps/${platform}`, key);
      return apiPut(
        `/v1/connections/own-apps/${platform}`,
        {
          clientId: args.clientId,
          ...(args.clientSecret ? { clientSecret: args.clientSecret } : {}),
          ...(args.params ? { params: args.params } : {}),
          ...(args.secretParams ? { secretParams: args.secretParams } : {}),
        },
        key,
      );
    },
  },
  {
    name: 'stockx_catalog',
    description:
      'Find the StockX catalog product and size a StockX listing is an ask on. action "search" (q: style code, SKU ' +
      'or words) → products; "variants" (productId) → sizes; "market_data" (productId, variantId, optional ' +
      'currency) → lowest ask, highest bid, sell-faster / earn-more prices. Put the picked productId and variantId ' +
      'in the listing\'s platformOverrides.stockx before crossposting to StockX.',
    inputSchema: {
      type: 'object',
      properties: {
        action: {
          type: 'string',
          enum: ['search', 'variants', 'market_data'],
          description: 'search = find products; variants = a product\'s sizes; market_data = one size\'s asks and bids.',
        },
        q: { type: 'string', description: 'search: at least 2 characters.' },
        page: { type: 'integer', minimum: 1, description: 'search: results page, from 1.' },
        productId: { type: 'string', description: 'variants / market_data: the StockX product id from search.' },
        variantId: { type: 'string', description: 'market_data: the StockX variant (size) id from variants.' },
        currency: { type: 'string', description: 'market_data: ISO 4217, default USD.' },
      },
      required: ['action'],
      additionalProperties: false,
    },
    handler: (args) => {
      const action = args.action as string;
      if (action === 'search') return apiGet('/v1/stockx/catalog', { q: args.q, page: args.page });
      const productId = encodeURIComponent(String(args.productId ?? ''));
      if (!productId) throw new Error('productId is required');
      if (action === 'variants') return apiGet(`/v1/stockx/catalog/${productId}/variants`);
      const variantId = encodeURIComponent(String(args.variantId ?? ''));
      if (!variantId) throw new Error('variantId is required');
      return apiGet(`/v1/stockx/catalog/${productId}/variants/${variantId}/market-data`, {
        ...(args.currency ? { currency: args.currency } : {}),
      });
    },
  },
];
