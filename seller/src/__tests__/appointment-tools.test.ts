/** The appointment tools call /v1/appointments/*, store-scoped; cancel is a POST with the id in the path. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ method: string; path: string; args?: Record<string, unknown> }>);

vi.mock('../api.js', () => ({
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    calls.push({ method: 'GET', path, args });
    return {};
  }),
  storeSend: vi.fn(async (method: string, path: string, args?: Record<string, unknown>) => {
    calls.push({ method, path, args });
    return {};
  }),
}));

const { appointmentManageTools, appointmentTools } = await import('../tools/appointments.js');
const tool = (name: string) => appointmentTools.find((t) => t.name === name)!;

describe('appointment tools', () => {
  it('has the four tools, each closed to unknown arguments', () => {
    expect(appointmentTools.map((t) => t.name)).toEqual([
      'appointments_list_types',
      'appointments_list_bookings',
      'appointments_book',
      'appointments_cancel',
    ]);
    for (const t of appointmentTools) expect(t.inputSchema.additionalProperties).toBe(false);
    expect(tool('appointments_book').inputSchema.required).toEqual(['typeId', 'startAt', 'timeZone', 'name', 'email']);
  });

  it('reads types and bookings', async () => {
    calls.length = 0;
    await tool('appointments_list_types').handler({ storefrontId: 'sf-1' });
    await tool('appointments_list_bookings').handler({ when: 'past' });
    expect(calls).toEqual([
      { method: 'GET', path: '/v1/appointments/types', args: { storefrontId: 'sf-1' } },
      { method: 'GET', path: '/v1/appointments/bookings', args: { when: 'past' } },
    ]);
  });

  it('books and cancels', async () => {
    calls.length = 0;
    const book = { typeId: 'evt_1', startAt: '2026-12-02T15:00:00Z', timeZone: 'UTC', name: 'Ada', email: 'ada@example.com' };
    await tool('appointments_book').handler(book);
    await tool('appointments_cancel').handler({ id: 'bkg/1', reason: 'Closed', storefrontId: 'sf-1' });
    expect(calls).toEqual([
      { method: 'POST', path: '/v1/appointments/bookings', args: book },
      { method: 'POST', path: '/v1/appointments/bookings/bkg%2F1/cancel', args: { reason: 'Closed', storefrontId: 'sf-1' } },
    ]);
  });

  it('manages types, open times, hours, moves and no-shows', async () => {
    calls.length = 0;
    const by = (n: string) => appointmentManageTools.find((t) => t.name === n)!;
    await by('appointments_update_type').handler({ id: 'evt_1', active: false });
    await by('appointments_open_times').handler({ id: 'evt_1', start: '2026-12-01', end: '2026-12-07', timeZone: 'UTC' });
    await by('appointments_reschedule').handler({ id: 'bkg_1', startAt: '2026-12-03T15:00:00Z' });
    await by('appointments_mark_no_show').handler({ id: 'bkg_1' });
    expect(calls).toEqual([
      { method: 'PATCH', path: '/v1/appointments/types/evt_1', args: { active: false } },
      { method: 'GET', path: '/v1/appointments/types/evt_1/slots', args: { start: '2026-12-01', end: '2026-12-07', timeZone: 'UTC' } },
      { method: 'POST', path: '/v1/appointments/bookings/bkg_1/reschedule', args: { startAt: '2026-12-03T15:00:00Z' } },
      { method: 'POST', path: '/v1/appointments/bookings/bkg_1/no-show', args: {} },
    ]);
  });
});
