import { apiGet } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Group buy sharing (E4): the tier share link a buyer posts to pull friends toward the next price. Reads only;
 * nothing here joins a pool or spends money.
 */
const enc = (v: unknown) => encodeURIComponent(String(v));

export const groupBuyTools: ToolDef[] = [
  {
    name: 'get_group_buy_share_link',
    description:
      "The link to share a group buy: the pool page with the person's refer-a-friend code (a friend who buys through it " +
      'earns them credit), the words to post (how many more units unlock the next price), the share card image and the ' +
      'next tier. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: { id: { type: 'string', description: 'The group buy id (uuid).' } },
      required: ['id'],
      additionalProperties: false,
    },
    handler: (args) => apiGet(`/v1/buyer/group-buys/${enc(args.id)}/share-link`),
  },
];
