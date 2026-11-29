import { apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Product passports, buyer side (docs/PASSPORTS.md §6.4): what a passport's QR or NFC tag opens, and claiming one as
 * the item's new owner. Never who owned it before or for how much: the API does not carry either.
 */
export const passportTools: ToolDef[] = [
  {
    name: 'get_product_passport',
    description:
      'Verify an item by its Crossly passport code (the code on its QR sticker or NFC tag, or the last part of a ' +
      'crossly.net/shop/passport/<code> link): the item, the verdict (verified, unbound, tag_mismatch or revoked) ' +
      'with each check (registered, tag bound, tag matches, authenticated, graded, in its owner’s hands), and its ' +
      'history. Pass uid (the NFC tag UID, hex) to check the tag in hand is the one bound. Requires buyer:catalog:read.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The passport code, e.g. from crossly.net/shop/passport/<code>.' },
        uid: { type: 'string', description: 'Optional NFC tag UID (hex) read from the tag in hand; fills the tag_matches check.' },
      },
      required: ['code'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiGet(`/v1/buyer/passports/${encodeURIComponent(args.code as string)}`, { uid: args.uid as string | undefined }),
  },
  {
    name: 'claim_product_passport',
    description:
      'Claim a passport as the item’s current owner: the buyer of its latest Crossly sale needs nothing else; after a ' +
      'sale on another marketplace pass the transferCode from the transfer card in the box (or the tagUid of its NFC ' +
      'tag). The passport then shows as in its owner’s hands until it sells again. Requires buyer:activity:write.',
    inputSchema: {
      type: 'object',
      properties: {
        code: { type: 'string', description: 'The passport code.' },
        transferCode: { type: 'string', description: 'The 8-character code printed on the transfer card that came with the item.' },
        tagUid: { type: 'string', description: 'The NFC tag UID (hex), when claiming by tapping the tag.' },
      },
      required: ['code'],
      additionalProperties: false,
    },
    handler: (args) =>
      apiPost(`/v1/buyer/passports/${encodeURIComponent(args.code as string)}/claim`, {
        ...(args.transferCode ? { transferCode: args.transferCode } : {}),
        ...(args.tagUid ? { tagUid: args.tagUid } : {}),
      }),
  },
];
