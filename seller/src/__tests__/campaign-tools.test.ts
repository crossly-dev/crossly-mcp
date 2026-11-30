/** The campaign + flow tools map onto /v1/marketing/campaigns… and /v1/marketing/flows…; sending is staged only. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async () => ({})),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string' } },
  storeGet: vi.fn(async (path: string, args?: unknown) => {
    calls.push({ m: 'GET', path, arg: args });
    return {};
  }),
  storeSend: vi.fn(async (m: string, path: string, args?: unknown) => {
    calls.push({ m, path, arg: args });
    return {};
  }),
}));

const { campaignTools } = await import('../tools/campaigns.js');
const { hubAgentTools } = await import('../tools/hub-agent.js');
const tool = (name: string) => campaignTools.find((t) => t.name === name)!;

describe('campaign tools', () => {
  it('have unique names, and none of them sends or creates a campaign directly', () => {
    const names = campaignTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    expect(names).not.toContain('campaigns_send');
    expect(names).not.toContain('campaigns_create');
  });

  it('reads, previews, cancel and flows hit their v1 routes', async () => {
    calls.length = 0;
    await tool('list_campaigns').handler({ status: 'draft', storefrontId: 's1' });
    await tool('get_campaign').handler({ id: 'c 1' });
    await tool('preview_campaign').handler({ id: 'c1', edits: { subject: 'Hi' } });
    await tool('preview_campaign_content').handler({ edits: { name: 'X' } });
    await tool('cancel_campaign').handler({ id: 'c1' });
    await tool('list_campaign_sends').handler({ id: 'c1', status: 'sent' });
    await tool('list_flows').handler({});
    await tool('update_flow').handler({ kind: 'abandoned_cart', enabled: true, delay: 4 });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/marketing/campaigns', arg: { status: 'draft', storefrontId: 's1' } },
      { m: 'GET', path: '/v1/marketing/campaigns/c%201', arg: {} },
      { m: 'POST', path: '/v1/marketing/campaigns/c1/preview', arg: { edits: { subject: 'Hi' } } },
      { m: 'POST', path: '/v1/marketing/campaigns/preview', arg: { edits: { name: 'X' } } },
      { m: 'POST', path: '/v1/marketing/campaigns/c1/cancel', arg: {} },
      { m: 'GET', path: '/v1/marketing/campaigns/c1/sends', arg: { status: 'sent' } },
      { m: 'GET', path: '/v1/marketing/flows', arg: {} },
      { m: 'PUT', path: '/v1/marketing/flows/abandoned_cart', arg: { enabled: true, delay: 4 } },
    ]);
  });

  it('campaigns_create and campaigns_send are staged agent changes (approval-gated)', async () => {
    const send = hubAgentTools.find((t) => t.name === 'campaigns_send')!;
    const create = hubAgentTools.find((t) => t.name === 'campaigns_create')!;
    expect(send.inputSchema.required).toEqual(['id', 'summary']);
    expect(create.inputSchema.required).toEqual(['summary', 'fields']);
    calls.length = 0;
    await create.handler({ fields: { name: 'Winter' }, summary: 'Draft the winter campaign' });
    await send.handler({ id: 'c1', fields: {}, summary: 'Email the winter campaign to all subscribers' });
    expect(calls.map((c) => [c.m, c.path, (c.arg as { tool: string }).tool])).toEqual([
      ['POST', '/v1/hub/agent-changes', 'campaigns_create'],
      ['POST', '/v1/hub/agent-changes', 'campaigns_send'],
    ]);
    expect((calls[1]!.arg as { params: Record<string, string> }).params).toEqual({ id: 'c1' });
  });
});
