/** The store-settings copy tools map onto GET /v1/store-settings/copy/preview and POST /v1/store-settings/copy. */
import { describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ m: string; path: string; arg?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => {
    calls.push({ m: 'GET', path, arg: query });
    return {};
  }),
  apiPost: vi.fn(async (path: string, body: unknown, key?: string) => {
    calls.push({ m: 'POST', path, arg: body, key });
    return {};
  }),
  apiPut: vi.fn(async () => ({})),
  apiPatch: vi.fn(async () => ({})),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { storeSettingsCopyTools } = await import('../tools/store-settings-copy.js');
const tool = (name: string) => storeSettingsCopyTools.find((t) => t.name === name)!;

describe('store settings copy tools', () => {
  it('preview_store_settings_copy sends the lists comma-separated, merge and all by default', async () => {
    calls.length = 0;
    await tool('preview_store_settings_copy').handler({ fromStorefrontId: 'a', toStorefrontIds: ['b', 'c'] });
    expect(calls).toEqual([
      {
        m: 'GET',
        path: '/v1/store-settings/copy/preview',
        arg: { fromStorefrontId: 'a', toStorefrontIds: 'b,c', families: 'all', mode: 'merge' },
      },
    ]);
  });

  it('copy_store_settings posts the body without the idempotency key', async () => {
    calls.length = 0;
    await tool('copy_store_settings').handler({
      fromStorefrontId: 'a',
      toStorefrontIds: ['b'],
      families: ['policies', 'shipping'],
      mode: 'replace',
      idempotencyKey: 'k1',
    });
    expect(calls).toEqual([
      {
        m: 'POST',
        path: '/v1/store-settings/copy',
        arg: { fromStorefrontId: 'a', toStorefrontIds: ['b'], families: ['policies', 'shipping'], mode: 'replace' },
        key: 'k1',
      },
    ]);
  });

  it('export_store_settings asks for every group unless some are named', async () => {
    calls.length = 0;
    await tool('export_store_settings').handler({ storefrontId: 'a' });
    await tool('export_store_settings').handler({ storefrontId: 'a', families: ['shipping', 'policies'] });
    expect(calls).toEqual([
      { m: 'GET', path: '/v1/store-settings/export', arg: { storefrontId: 'a', families: 'all' } },
      { m: 'GET', path: '/v1/store-settings/export', arg: { storefrontId: 'a', families: 'shipping,policies' } },
    ]);
  });

  it('the import tools post the file, merge and all by default, the key kept out of the body', async () => {
    calls.length = 0;
    const document = { format: 'crossly.store-settings', version: 1, families: {} };
    await tool('preview_store_settings_import').handler({ storefrontId: 'b', document });
    await tool('import_store_settings').handler({ storefrontId: 'b', document, mode: 'replace', idempotencyKey: 'k2' });
    expect(calls).toEqual([
      {
        m: 'POST',
        path: '/v1/store-settings/import/preview',
        arg: { storefrontId: 'b', document, families: 'all', mode: 'merge' },
        key: undefined,
      },
      { m: 'POST', path: '/v1/store-settings/import', arg: { storefrontId: 'b', document, families: 'all', mode: 'replace' }, key: 'k2' },
    ]);
  });
});
