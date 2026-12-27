import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(
  () => [] as Array<{ verb: string; path: string; body?: unknown; query?: unknown; storefrontId?: string }>,
);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ verb: 'GET', path, query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'POST', path, body });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body: unknown) => {
    calls.push({ verb: 'PUT', path, body });
    return {};
  }),
  apiDelete: vi.fn(async (path: string) => {
    calls.push({ verb: 'DELETE', path });
    return {};
  }),
  // Store-scoped tools (detected_events_store.ts): storefrontId is split off the args, as api.ts storeArgs does.
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string', description: 'Which store.' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...query } = args ?? {};
    calls.push({ verb: 'GET', path, query, storefrontId: storefrontId as string | undefined });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...body } = args ?? {};
    calls.push({ verb, path, body, storefrontId: storefrontId as string | undefined });
    return {};
  }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { detectedEventsTools } = await import('../tools/detected_events.js');
const tool = (name: string) => detectedEventsTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('detected-events tools', () => {
  it('hit the documented /v1 routes', async () => {
    const rule = { name: 'r', filter: { kinds: ['sale'] }, then: [{ type: 'record_sale' }] };
    await tool('list_detection_rules').handler({});
    await tool('create_detection_rule').handler(rule);
    await tool('update_detection_rule').handler({ id: 'default:catch_all', ...rule });
    await tool('delete_detection_rule').handler({ id: 'r1' });
    await tool('reorder_detection_rules').handler({ ids: ['a', 'b'] });
    await tool('reset_default_detection_rules').handler({});
    await tool('simulate_detected_event').handler({ event: { kind: 'sale' } });
    await tool('list_detected_events').handler({ statuses: 'asked', limit: 5 });
    await tool('get_detected_event').handler({ id: 'e1' });
    await tool('confirm_detected_event').handler({ id: 'e1', itemId: 'i1' });
    await tool('undo_detected_event').handler({ id: 'e1' });
    await tool('insert_detection_rule').handler({ id: 'tmp', ...rule, ids: ['tmp'] });
    await tool('simulate_detection_rules_impact').handler({ rules: [], days: 7 });
    await tool('replace_detection_rule_at_position').handler({ id: 'r1', ...rule, ids: ['r1'] });
    await tool('confirm_detected_event_with_actions').handler({ id: 'e1', actions: [{ type: 'record_sale' }] });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/detected-events/rules',
      'POST /v1/detected-events/rules',
      'PUT /v1/detected-events/rules/default%3Acatch_all',
      'DELETE /v1/detected-events/rules/r1',
      'POST /v1/detected-events/rules/reorder',
      'POST /v1/detected-events/rules/reset-defaults',
      'POST /v1/detected-events/simulate',
      'GET /v1/detected-events/events',
      'GET /v1/detected-events/events/e1',
      'POST /v1/detected-events/events/e1/confirm',
      'POST /v1/detected-events/events/e1/undo',
      'POST /v1/detected-events/rules/place',
      'POST /v1/detected-events/simulate/impact',
      'POST /v1/detected-events/rules/place',
      'POST /v1/detected-events/events/e1/confirm',
    ]);
    // The place tools send the flat arguments as { rule: { id, ...fields }, ids }.
    expect(calls[11]!.body).toEqual({ rule: { id: 'tmp', ...rule }, ids: ['tmp'] });
    expect(calls[13]!.body).toEqual({ rule: { id: 'r1', ...rule }, ids: ['r1'] });
    expect(calls[14]!.body).toEqual({ actions: [{ type: 'record_sale' }] });
    expect(calls[12]!.body).toEqual({ rules: [], days: 7 });
    // The id travels in the path, never in the rule body.
    expect(calls[2]!.body).toEqual(rule);
    expect(calls[7]!.query).toEqual({ statuses: 'asked', limit: 5 });
    expect(calls[9]!.body).toEqual({ itemId: 'i1' });
  });

  it('hit the per-store DE routes, the store in the header and never in the body', async () => {
    const store = { storefrontId: 's1' };
    await tool('get_detected_events_overview').handler(store);
    await tool('list_detection_situations').handler({});
    await tool('get_detection_rule').handler({ ref: 'default.sale.linked', ...store });
    await tool('get_detection_starting_point').handler(store);
    await tool('preview_detection_starting_point').handler({ startingPoint: 'hands_off', ...store });
    await tool('apply_detection_starting_point').handler({ startingPoint: 'hands_on', ...store });
    await tool('dismiss_detected_event').handler({ id: 'e1', reason: 'not mine', ...store });
    await tool('reject_detected_event_match').handler({ id: 'e1', itemId: 'i1', ...store });
    await tool('copy_detection_rule_to_stores').handler({ ref: 'r1', storefrontIds: ['s2'], overwrite: true, ...store });
    await tool('list_detected_events').handler({ statuses: 'dismissed', itemId: 'i1', ruleId: 'default:sale.linked', ...store });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/detected-events/overview',
      'GET /v1/detected-events/situations',
      'GET /v1/detected-events/rules/default.sale.linked',
      'GET /v1/detected-events/starting-point',
      'POST /v1/detected-events/starting-point/preview',
      'PUT /v1/detected-events/starting-point',
      'POST /v1/detected-events/events/e1/dismiss',
      'POST /v1/detected-events/events/e1/reject',
      'POST /v1/detected-events/rules/r1/copy',
      'GET /v1/detected-events/events',
    ]);
    expect(calls[0]!.storefrontId).toBe('s1');
    expect(calls[2]!.query).toEqual({});
    expect(calls[4]!.body).toEqual({ startingPoint: 'hands_off' });
    expect(calls[6]!.body).toEqual({ reason: 'not mine' });
    expect(calls[7]!.body).toEqual({ itemId: 'i1' });
    expect(calls[8]!.body).toEqual({ storefrontIds: ['s2'], overwrite: true });
    expect(calls[9]!.query).toEqual({ statuses: 'dismissed', itemId: 'i1', ruleId: 'default:sale.linked' });
    expect(calls[9]!.storefrontId).toBe('s1');
  });

  it('names every tool once', () => {
    const names = detectedEventsTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
  });

  it('describes every argument', () => {
    for (const t of detectedEventsTools) {
      for (const [k, spec] of Object.entries(t.inputSchema.properties)) {
        expect((spec as { description?: string }).description, `${t.name}.${k}`).toBeTruthy();
      }
    }
  });
});
