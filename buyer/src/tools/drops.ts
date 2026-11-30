import { apiDelete, apiGet, apiPost } from '../api.js';
import { ToolDef } from './types.js';

/**
 * Drops and lines in Crossly World -- a limited release with a line outside
 * the shop door and a provably fair draw instead of a click race. The line
 * opens with a published sha256 commitment to a secret seed; at release the
 * seed and the draw order are revealed so anybody can recompute them; the
 * winners get a 15-minute checkout hold on crossly.net, and a lapsed hold
 * passes to the next entry in draw order.
 *
 * The buyer side: join or leave a line and read your entry. Creating and
 * running drops stays in the seller MCP server.
 */
const ID = { type: 'string', description: 'Drop id.' } as const;

export const dropTools: ToolDef[] = [
  {
    name: 'join_drop',
    description: 'Join a drop\'s line while it is open, as a buyer: one entry per account, the same odds as joining in the world. Repeating it returns the same entry.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiPost(`/v1/buyer/drops/${encodeURIComponent(id)}/join`, {});
    },
  },
  {
    name: 'leave_drop',
    description: 'Leave a drop\'s line before the draw.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiDelete(`/v1/buyer/drops/${encodeURIComponent(id)}/join`);
    },
  },
  {
    name: 'get_my_drop_entry',
    description: 'Your entry in a drop: in line or not, draw rank and outcome (won / waitlist / expired / claimed), and the crossly.net checkout path while your 15-minute hold is live.',
    inputSchema: { type: 'object', properties: { id: ID }, required: ['id'], additionalProperties: false },
    handler: (args) => {
      const { id } = args as { id: string };
      return apiGet(`/v1/buyer/drops/${encodeURIComponent(id)}/me`, {});
    },
  },
];
