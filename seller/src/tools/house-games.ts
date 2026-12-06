import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * House games that pay in market value (Pack Break, fee-back coupons) and the
 * neighbourhood economy (who may claim a neighbourhood plot, a street's fund).
 * Free to play: nothing here spends or moves money.
 */
export const houseGameTools: ToolDef[] = [
  {
    name: 'open_pack_break',
    operation: 'createGamePackBreak',
    description: 'Pack Break: your open pack of five real Crossly market pieces, or a fresh one. Prices stay hidden until you pick.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiPost('/v1/games/pack-break', {}),
  },
  {
    name: 'pick_pack_break',
    operation: 'createGamePackBreakPick',
    description: 'Pick the Pack Break pull you think is worth the most (index 0-4): every lowest open ask is revealed, and a win earns a fee-back coupon.',
    inputSchema: { type: 'object', properties: { id: { type: 'string', format: 'uuid', description: 'The pack.' }, index: { type: 'integer', minimum: 0, maximum: 4, description: 'The pull, 0-4.' } }, required: ['id', 'index'], additionalProperties: false },
    handler: (args) => { const { id, index } = args as { id: string; index: number }; return apiPost(`/v1/games/pack-break/${encodeURIComponent(id)}/pick`, { index }); },
  },
  {
    name: 'list_game_coupons',
    operation: 'listGameCoupons',
    description: 'Your fee-back coupons from house-game wins: Bucks paid out of the fee Crossly takes on your next market purchase.',
    inputSchema: { type: 'object', properties: {}, additionalProperties: false },
    handler: () => apiGet('/v1/games/coupons', {}),
  },
  {
    name: 'get_neighbourhood_claim',
    operation: 'getWorldNeighbourhoodClaim',
    description: 'Whether you may claim a plot on a neighbourhood street (sneaker-row, card-district, vintage-alley, vinyl-lane): its top sellers by recent Crossly sales may.',
    inputSchema: { type: 'object', properties: { slug: { type: 'string', maxLength: 64, description: 'The neighbourhood street.' } }, required: ['slug'], additionalProperties: false },
    handler: (args) => { const { slug } = args as { slug: string }; return apiGet(`/v1/world/neighbourhoods/${encodeURIComponent(slug)}/claim`, {}); },
  },
  {
    name: 'get_street_fund',
    operation: 'getWorldStreetFund',
    description: "A street's fund: the CBX property payments on its plots over the last four weeks, and the street events it unlocked.",
    inputSchema: { type: 'object', properties: { slug: { type: 'string', maxLength: 64, description: 'The street.' } }, required: ['slug'], additionalProperties: false },
    handler: (args) => { const { slug } = args as { slug: string }; return apiGet(`/v1/world/streets/${encodeURIComponent(slug)}/fund`, {}); },
  },
];
