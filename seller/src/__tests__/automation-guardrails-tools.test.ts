/** The automation guardrail tools map onto /v1/automation/guardrails(/usage), /v1/automation/pause and /resume. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ m: 'GET', path });
    return { path };
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPut: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'PUT', path, arg: body, key });
    return {};
  }),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { automationGuardrails } = await import('../tools/automation/guardrails.js');
const { automationTools } = await import('../tools/automation.js');
const tool = (name: string) => automationGuardrails.find((t) => t.name === name)!;

describe('automation guardrail tools', () => {
  it('are registered with the automation tools', () => {
    const names = automationTools.map((t) => t.name);
    expect(names).toEqual(expect.arrayContaining(['automation_guardrails_get', 'automation_guardrails_set', 'automation_pause', 'automation_resume']));
  });

  it('get reads the guardrails, and the usage only when asked', async () => {
    calls.length = 0;
    await tool('automation_guardrails_get').handler({});
    const both = await tool('automation_guardrails_get').handler({ includeUsage: true });
    expect(calls.map((c) => c.path)).toEqual(['/v1/automation/guardrails', '/v1/automation/guardrails', '/v1/automation/guardrails/usage']);
    expect(both).toEqual({ guardrails: { path: '/v1/automation/guardrails' }, usage: { path: '/v1/automation/guardrails/usage' } });
  });

  it('set puts the fields sent, the idempotency key out of the body', async () => {
    calls.length = 0;
    await tool('automation_guardrails_set').handler({ platformCaps: { poshmark: { shares: 6000 } }, idempotencyKey: 'k1' });
    expect(calls).toEqual([{ m: 'PUT', path: '/v1/automation/guardrails', arg: { platformCaps: { poshmark: { shares: 6000 } } }, key: 'k1' }]);
  });

  it('pause and resume post to their routes', async () => {
    calls.length = 0;
    await tool('automation_pause').handler({ until: '2026-12-01T00:00:00Z' });
    await tool('automation_pause').handler({});
    await tool('automation_resume').handler({});
    expect(calls).toEqual([
      { m: 'POST', path: '/v1/automation/pause', arg: { until: '2026-12-01T00:00:00Z' }, key: undefined },
      { m: 'POST', path: '/v1/automation/pause', arg: {}, key: undefined },
      { m: 'POST', path: '/v1/automation/resume', arg: {}, key: undefined },
    ]);
  });
});
