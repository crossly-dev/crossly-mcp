import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown; key?: string }>);
const catalogResponse = vi.hoisted(() => ({ value: {} as unknown }));

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return path === '/v1/workflows/catalog' ? catalogResponse.value : {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'POST', path, body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ verb: 'PUT', path, body, key });
    return {};
  }),
  apiDelete: vi.fn(async (path: string, key?: string) => {
    calls.push({ verb: 'DELETE', path, key });
    return {};
  }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { workflowTools } = await import('../tools/workflows/index.js');
const tool = (name: string) => {
  const t = workflowTools.find((x) => x.name === name);
  if (!t) throw new Error(`no tool ${name}`);
  return t;
};

const WF = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';
const APPROVAL = '44444444-4444-4444-8444-444444444444';
const LISTING = '55555555-5555-4555-8555-555555555555';
const graph = {
  version: 1,
  nodes: [{ id: 'sold', type: 'on.listing.sold', name: 'Sold', params: {}, position: { x: 0, y: 0 } }],
  edges: [],
};

beforeEach(() => {
  calls.length = 0;
});

describe('workflow tools', () => {
  it('has every tool the contract (docs/WORKFLOWS.md §11) names', () => {
    const names = workflowTools.map((t) => t.name);
    for (const n of [
      'list_workflows',
      'get_workflow',
      'create_workflow',
      'update_workflow',
      'activate_workflow',
      'deactivate_workflow',
      'delete_workflow',
      'test_workflow',
      'run_workflow',
      'list_workflow_runs',
      'get_workflow_run',
      'cancel_workflow_run',
      'retry_workflow_run',
      'get_workflow_catalog',
      'list_workflow_templates',
      'use_workflow_template',
      'decide_workflow_approval',
      'list_active_sales',
      'end_workflow_sale',
      'workflow_draft_from_prompt',
    ]) {
      expect(names).toContain(n);
    }
    expect(new Set(names).size).toBe(names.length);
  });

  it('describes every argument', () => {
    for (const t of workflowTools) {
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
      }
      for (const req of t.inputSchema.required ?? []) expect(Object.keys(t.inputSchema.properties)).toContain(req);
    }
  });

  it('hit the documented /v1 routes', async () => {
    await tool('list_workflows').handler({ active: true });
    await tool('get_workflow').handler({ id: WF });
    await tool('create_workflow').handler({ name: 'Thank buyers', graph, idempotencyKey: 'k1' });
    await tool('update_workflow').handler({ id: WF, version: 3, name: 'n' });
    await tool('activate_workflow').handler({ id: WF });
    await tool('deactivate_workflow').handler({ id: WF });
    await tool('delete_workflow').handler({ id: WF, idempotencyKey: 'k2' });
    await tool('validate_workflow').handler({ graph });
    await tool('test_workflow').handler({ id: WF });
    await tool('run_workflow').handler({ id: WF, listingIds: [LISTING] });
    await tool('list_workflow_runs').handler({ status: ['failed', 'waiting'], limit: 5 });
    await tool('list_workflow_runs').handler({ workflowId: WF });
    await tool('get_workflow_run').handler({ runId: RUN });
    await tool('get_workflow_run').handler({ runId: RUN, nodeId: 'drop' });
    await tool('cancel_workflow_run').handler({ runId: RUN });
    await tool('retry_workflow_run').handler({ runId: RUN });
    await tool('list_workflow_templates').handler({ q: 'sale' });
    await tool('use_workflow_template').handler({ templateId: 'weekend-sale', setup: { 'sale.percent': 20 } });
    await tool('list_workflow_approvals').handler({});
    await tool('decide_workflow_approval').handler({ approvalId: APPROVAL, decision: 'rejected', note: 'too low' });
    await tool('list_active_sales').handler({});
    await tool('preview_workflow_expression').handler({ value: '{{ $json.priceCents }}', item: { priceCents: 100 } });

    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/workflows',
      `GET /v1/workflows/${WF}`,
      'POST /v1/workflows',
      `PUT /v1/workflows/${WF}`,
      `POST /v1/workflows/${WF}/activate`,
      `POST /v1/workflows/${WF}/deactivate`,
      `DELETE /v1/workflows/${WF}`,
      'POST /v1/workflows/validate',
      `POST /v1/workflows/${WF}/test`,
      `POST /v1/workflows/${WF}/run`,
      'GET /v1/workflow-runs',
      `GET /v1/workflows/${WF}/runs`,
      `GET /v1/workflow-runs/${RUN}`,
      `GET /v1/workflow-runs/${RUN}/nodes/drop`,
      `POST /v1/workflow-runs/${RUN}/cancel`,
      `POST /v1/workflow-runs/${RUN}/retry`,
      'GET /v1/workflows/templates',
      'POST /v1/workflows/templates/weekend-sale/use',
      'GET /v1/workflow-approvals',
      `POST /v1/workflow-approvals/${APPROVAL}/decide`,
      'GET /v1/workflows/sales/active',
      'POST /v1/workflows/expressions/preview',
    ]);
    expect(calls[0].query).toEqual({ active: 'true' });
    expect(calls[2]).toMatchObject({ body: { from: 'blank', name: 'Thank buyers' }, key: 'k1' });
    expect(calls[3].body).toEqual({ version: 3, name: 'n' });
    expect(calls[6].key).toBe('k2');
    // test_workflow defaults to the safe mode.
    expect(calls[8].body).toEqual({ mode: 'dry' });
    expect(calls[9].body).toEqual({ listingIds: [LISTING] });
    expect(calls[10].query).toEqual({ status: 'failed,waiting', limit: 5 });
    expect(calls[19].body).toEqual({ decision: 'rejected', note: 'too low' });
  });

  it('ends a sale, filters by legacy ref and passes the creator time zone', async () => {
    const SALE = '66666666-6666-4666-8666-666666666666';
    await tool('end_workflow_sale').handler({ saleEventId: SALE, idempotencyKey: 'k3' });
    await tool('list_workflows').handler({ legacyRef: 'chain:c1' });
    await tool('create_workflow').handler({ name: 'Nightly', timezone: 'America/Chicago' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      `POST /v1/workflows/sales/${SALE}/end`,
      'GET /v1/workflows',
      'POST /v1/workflows',
    ]);
    expect(calls[0]).toMatchObject({ body: {}, key: 'k3' });
    expect(calls[1].query).toEqual({ legacyRef: 'chain:c1' });
    expect(calls[2].body).toEqual({ from: 'blank', name: 'Nightly', timezone: 'America/Chicago' });
    await expect(tool('end_workflow_sale').handler({ saleEventId: 'nope' })).rejects.toThrow(/Invalid arguments/);
  });

  it('lists and decides the unified waiting queue over /v1/approvals', async () => {
    await tool('approvals_list').handler({ kinds: ['reprice', 'detected_event'], state: 'decided', limit: 5 });
    await tool('approvals_list').handler({});
    await tool('approvals_decide').handler({ kind: 'reprice', id: APPROVAL, decision: 'approved', idempotencyKey: 'k7' });
    await tool('approvals_decide').handler({ kind: 'detected_event', id: APPROVAL, decision: 'rejected', note: 'not mine' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/approvals',
      'GET /v1/approvals',
      `POST /v1/approvals/reprice/${APPROVAL}/decide`,
      `POST /v1/approvals/detected_event/${APPROVAL}/decide`,
    ]);
    expect(calls[0].query).toEqual({ kinds: 'reprice,detected_event', state: 'decided', limit: 5 });
    expect(calls[1].query).toEqual({});
    expect(calls[2]).toMatchObject({ body: { decision: 'approved' }, key: 'k7' });
    expect(calls[3].body).toEqual({ decision: 'rejected', note: 'not mine' });
    await expect(tool('approvals_decide').handler({ kind: 'offer', id: APPROVAL, decision: 'approved' })).rejects.toThrow();
  });

  it('refuses malformed calls before any request', async () => {
    await expect(tool('get_workflow').handler({ id: 'nope' })).rejects.toThrow(/Invalid arguments/);
    await expect(tool('update_workflow').handler({ id: WF })).rejects.toThrow(/version/);
    await expect(tool('run_workflow').handler({ id: WF })).rejects.toThrow(/exactly one/);
    await expect(
      tool('run_workflow').handler({ id: WF, listingIds: [LISTING], orderIds: [LISTING] }),
    ).rejects.toThrow(/exactly one/);
    await expect(tool('decide_workflow_approval').handler({ approvalId: APPROVAL, decision: 'maybe' })).rejects.toThrow();
    expect(calls).toEqual([]);
  });

  it('filters and summarises the catalog', async () => {
    catalogResponse.value = {
      data: {
        nodes: [
          { type: 'on.listing.sold', kind: 'trigger', group: 'triggers', label: 'Listing sold', description: 'x', risk: 'read', params: [] },
          { type: 'listing.price_drop', kind: 'action', group: 'pricing', label: 'Price drop', description: 'Lower a price', keywords: ['markdown'], risk: 'write', params: [{ key: 'percent' }] },
        ],
        capabilities: { publish: { platforms: ['ebay'], connected: [] } },
      },
    };
    const summary = (await tool('get_workflow_catalog').handler({ q: 'markdown', summary: true })) as {
      data: { nodes: unknown[]; nodeCount: number; capabilities: unknown };
    };
    expect(summary.data.nodes).toEqual([
      { type: 'listing.price_drop', kind: 'action', group: 'pricing', label: 'Price drop', description: 'Lower a price', risk: 'write' },
    ]);
    expect(summary.data.nodeCount).toBe(1);
    expect(summary.data.capabilities).toEqual({ publish: { platforms: ['ebay'], connected: [] } });

    const full = (await tool('get_workflow_catalog').handler({ types: ['listing.price_drop'] })) as {
      data: { nodes: Array<{ params: unknown }> };
    };
    expect(full.data.nodes[0].params).toEqual([{ key: 'percent' }]);
    const triggers = (await tool('get_workflow_catalog').handler({ kind: 'trigger' })) as { data: { nodes: Array<{ type: string }> } };
    expect(triggers.data.nodes.map((n) => n.type)).toEqual(['on.listing.sold']);
  });

  it('drafts from a prompt on /v1 and saves nothing', async () => {
    await tool('workflow_draft_from_prompt').handler({
      prompt: 'Every Monday drop 10% on Poshmark items listed 60+ days',
      timezone: 'America/New_York',
      idempotencyKey: 'k9',
    });
    expect(calls).toEqual([
      {
        verb: 'POST',
        path: '/v1/workflows/draft-from-prompt',
        body: { prompt: 'Every Monday drop 10% on Poshmark items listed 60+ days', timezone: 'America/New_York' },
        key: 'k9',
      },
    ]);
    await expect(tool('workflow_draft_from_prompt').handler({ prompt: 'hi' })).rejects.toThrow(/Invalid arguments/);
  });
});
