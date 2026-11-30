/** calendar_list reads /v1/calendar, sending only the options given (kinds as a comma list). */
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

const { calendarTools } = await import('../tools/calendar.js');
const tool = calendarTools.find((t) => t.name === 'calendar_list')!;

describe('calendar_list', () => {
  it('reads the default window with no query', async () => {
    calls.length = 0;
    await tool.handler({});
    expect(calls).toEqual([{ path: '/v1/calendar', query: undefined }]);
  });

  it('passes the window and the kinds', async () => {
    calls.length = 0;
    await tool.handler({ from: '2026-12-01', to: '2026-12-31', kinds: ['drop', 'live_show'] });
    expect(calls).toEqual([{ path: '/v1/calendar', query: { from: '2026-12-01', to: '2026-12-31', kinds: 'drop,live_show' } }]);
  });

  it('is read-only and closed to unknown arguments', () => {
    expect(tool.inputSchema.additionalProperties).toBe(false);
    expect(tool.inputSchema.required ?? []).toEqual([]);
  });
});
