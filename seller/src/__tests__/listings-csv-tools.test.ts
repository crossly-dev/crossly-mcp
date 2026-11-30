import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown; key?: string }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => {
    calls.push({ verb: 'GET', path });
    return {};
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
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { listingsCsv } = await import('../tools/listings/csv.js');
const { listingsTools } = await import('../tools/listings.js');
const tool = (name: string) => listingsCsv.find((t) => t.name === name)!;

beforeEach(() => {
  calls.length = 0;
});

describe('listings CSV tools', () => {
  it('are part of the listings tools', () => {
    const names = listingsTools.map((t) => t.name);
    for (const n of ['listings_csv_columns', 'export_listings_csv', 'import_listings_csv', 'save_listings_csv_presets']) {
      expect(names).toContain(n);
    }
  });

  it('exports with only the arguments given', async () => {
    await tool('export_listings_csv').handler({ filter: { status: 'active' }, listingIds: [] });
    expect(calls[0]).toEqual({ verb: 'POST', path: '/v1/listings/csv/export', body: { filter: { status: 'active' } }, key: undefined });
  });

  it('a dry run validates; a commit carries the idempotency key', async () => {
    await tool('import_listings_csv').handler({ csv: 'Id\n', dryRun: true });
    await tool('import_listings_csv').handler({ csv: 'Id\n', mapping: { Name: 'title' }, idempotencyKey: 'k' });
    expect(calls[0]).toMatchObject({ path: '/v1/listings/csv/import/validate', body: { csv: 'Id\n' } });
    expect(calls[1]).toMatchObject({
      path: '/v1/listings/csv/import/commit',
      body: { csv: 'Id\n', mapping: { Name: 'title' } },
      key: 'k',
    });
  });

  it('saves presets with PUT', async () => {
    await tool('save_listings_csv_presets').handler({ presets: [], idempotencyKey: 'p' });
    expect(calls[0]).toMatchObject({ verb: 'PUT', path: '/v1/listings/csv/presets', body: { presets: [] }, key: 'p' });
  });
});
