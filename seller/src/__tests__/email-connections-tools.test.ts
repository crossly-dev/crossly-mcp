/**
 * Spec CN6: the email-connection tools hit the documented /v1 routes and send the store as X-Storefront-Id
 * (storeGet / storeSend), never as a body or query field.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; args?: unknown; store?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async () => ({})),
  apiPost: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
  STOREFRONT_ID_PROP: { storefrontId: { type: 'string' } },
  storeGet: vi.fn(async (path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ verb: 'GET', path, args: rest, store: storefrontId });
    return {};
  }),
  storeSend: vi.fn(async (verb: string, path: string, args?: Record<string, unknown>) => {
    const { storefrontId, ...rest } = args ?? {};
    calls.push({ verb, path, args: rest, store: storefrontId });
    return {};
  }),
}));

const { emailConnectionsTools } = await import('../tools/email_connections.js');
const tool = (name: string) => emailConnectionsTools.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('email connection tools', () => {
  it('hit the documented /v1 routes', async () => {
    await tool('list_email_connections').handler({ storefrontId: 'sf-1' });
    await tool('get_email_connection').handler({ id: 'm-1' });
    await tool('list_email_connection_emails').handler({ id: 'm-1', type: 'sale', match: 'unmatched' });
    await tool('update_email_connection').handler({ id: 'm-1', isActive: false });
    await tool('check_email_connection').handler({ id: 'm-1' });
    await tool('add_imap_email_connection').handler({ host: 'imap.mail.me.com', username: 'a@icloud.com', password: 'x' });
    await tool('disconnect_email_connection').handler({ id: 'm-1' });
    await tool('get_email_event').handler({ id: 'e-1' });
    await tool('get_email_event').handler({ id: 'e-1', preview: true });
    await tool('reprocess_email_event').handler({ id: 'e-1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/connections/email',
      'GET /v1/connections/email/m-1',
      'GET /v1/connections/email/m-1/emails',
      'PATCH /v1/connections/email/m-1',
      'POST /v1/connections/email/m-1/check',
      'POST /v1/connections/email/imap',
      'DELETE /v1/connections/email/m-1',
      'GET /v1/email-events/e-1',
      'GET /v1/email-events/e-1/preview',
      'POST /v1/email-events/e-1/reprocess',
    ]);
  });

  it('sends the store as the store, and the filters as the query', async () => {
    await tool('list_email_connection_emails').handler({ id: 'm-1', storefrontId: 'sf-2', q: 'jacket', platform: 'ebay' });
    expect(calls[0]).toMatchObject({ store: 'sf-2', args: { q: 'jacket', platform: 'ebay' } });
    expect(calls[0]!.args).not.toHaveProperty('id');
  });

  it('every tool name is unique and snake_case', () => {
    const names = emailConnectionsTools.map((t) => t.name);
    expect(new Set(names).size).toBe(names.length);
    for (const n of names) expect(n).toMatch(/^[a-z][a-z0-9_]*$/);
  });
});
