/** automation_activity maps its views onto /v1/automation/activity, /events and /outcomes. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ path: string; query?: Record<string, unknown> }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: Record<string, unknown>) => {
    calls.push({ path, query });
    return { path };
  }),
  apiPost: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { automationActivity } = await import('../tools/automation/activity.js');
const { automationTools } = await import('../tools/automation.js');
const tool = automationActivity.find((t) => t.name === 'automation_activity')!;

describe('automation_activity', () => {
  it('is registered with the automation tools', () => {
    expect(automationTools.map((t) => t.name)).toContain('automation_activity');
  });

  it('reads the summary by default, the range only when given', async () => {
    calls.length = 0;
    await tool.handler({});
    await tool.handler({ range: '7d' });
    expect(calls).toEqual([
      { path: '/v1/automation/activity', query: undefined },
      { path: '/v1/automation/activity', query: { range: '7d' } },
    ]);
  });

  it('reads the tracker with its filters (family is the view param) and the outcomes', async () => {
    calls.length = 0;
    await tool.handler({ view: 'events', family: 'shares', platform: 'poshmark', limit: 10 });
    await tool.handler({ view: 'outcomes', range: '30d' });
    expect(calls).toEqual([
      { path: '/v1/automation/activity/events', query: { view: 'shares', platform: 'poshmark', limit: 10 } },
      { path: '/v1/automation/activity/outcomes', query: { range: '30d' } },
    ]);
  });
});
