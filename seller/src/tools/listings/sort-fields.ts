/**
 * Every `sortBy` of `GET /v1/listings`: the same list as the SDK's LISTINGS_SORT_FIELDS
 * (packages/sdk/src/resources/listing-list.ts). Kept here rather than imported from `@crossly/sdk` because the
 * hosted MCP endpoint (hosted.ts) runs these tools inside the api from TypeScript source, where the SDK's dist/
 * does not exist: nothing on that path may import `@crossly/sdk` (see the docblock of api.ts).
 */
export const LISTINGS_SORT_FIELDS = [
  'created_at',
  'updated_at',
  'price',
  'health',
  'days_listed',
  'last_price_change',
  'likes',
  'watchers',
  'views',
] as const;
