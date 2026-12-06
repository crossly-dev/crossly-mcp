/**
 * Worlds data tools: every argument described (registration: registry.test.ts), and each one
 * hitting its v1 path with the right verb (and URL-encoding keys).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, arg: body }); return {}; }),
  apiPatch: vi.fn(async () => ({})),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async (path: string, _k?: unknown, query?: unknown) => { calls.push({ verb: 'DELETE', path, arg: query }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldsDataTools } = await import('../tools/worlds-data.js');
const tool = (n: string) => worldsDataTools.find((t) => t.name === n)!;
const X = 'e1';
const B = '/v1/worlds/experiences/e1';

describe('worlds data tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('are the 27 tools, every argument described', () => {
    for (const t of worldsDataTools) {
      for (const [prop, spec] of Object.entries(t.inputSchema.properties)) expect((spec as { description?: string }).description, `${t.name}.${prop}`).toBeTruthy();
    }
    expect(worldsDataTools).toHaveLength(27);
  });

  it('DataStore tools hit their v1 paths', async () => {
    await tool('get_worlds_data_usage').handler({ experienceId: X });
    await tool('worlds_data_stores').handler({ experienceId: X });
    await tool('list_worlds_data').handler({ experienceId: X, store: 'S', prefix: 'Player_' });
    await tool('get_worlds_data').handler({ experienceId: X, store: 'S', key: 'a/b' });
    await tool('set_worlds_data').handler({ experienceId: X, store: 'S', key: 'k', value: { coins: 1 }, ifVersion: 3 });
    await tool('increment_worlds_data').handler({ experienceId: X, store: 'S', key: 'k', by: 2 });
    await tool('delete_worlds_data').handler({ experienceId: X, store: 'S', key: 'k', ifVersion: 4 });
    await tool('worlds_data_versions').handler({ experienceId: X, store: 'S', key: 'k' });
    await tool('get_worlds_data_version').handler({ experienceId: X, store: 'S', key: 'k', version: 2 });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      `GET ${B}/data/usage`,
      `GET ${B}/datastores`,
      `GET ${B}/datastores/S/entries`,
      `GET ${B}/datastores/S/entries/a%2Fb`,
      `PUT ${B}/datastores/S/entries/k`,
      `POST ${B}/datastores/S/entries/k/increment`,
      `DELETE ${B}/datastores/S/entries/k`,
      `GET ${B}/datastores/S/entries/k/versions`,
      `GET ${B}/datastores/S/entries/k/versions/2`,
    ]);
    expect(calls[2]!.arg).toEqual({ prefix: 'Player_' });
    expect(calls[4]!.arg).toEqual({ value: { coins: 1 }, ifVersion: 3 });
    expect(calls[6]!.arg).toEqual({ ifVersion: 4 });
  });

  it('ordered, memory and messaging tools hit their v1 paths', async () => {
    await tool('worlds_data_ordered_top').handler({ experienceId: X, store: 'Wins', order: 'desc', limit: 10 });
    await tool('set_worlds_data_ordered_entry').handler({ experienceId: X, store: 'Wins', key: 'k', value: 5 });
    await tool('worlds_data_memory_peek').handler({ experienceId: X, queue: 'mm' });
    await tool('add_worlds_data_queue_item').handler({ experienceId: X, queue: 'mm', value: 1, ttlSeconds: 60 });
    await tool('read_worlds_data_queue').handler({ experienceId: X, queue: 'mm', count: 2 });
    await tool('remove_worlds_data_queue_read').handler({ experienceId: X, queue: 'mm', readId: 'r1' });
    await tool('set_worlds_data_map_item').handler({ experienceId: X, map: 'parties', key: 'p1', value: {}, ttlSeconds: 30 });
    await tool('list_worlds_data_sorted_map').handler({ experienceId: X, map: 'ladder', order: 'asc' });
    await tool('publish_worlds_data_message').handler({ experienceId: X, topic: 'boss', message: { hp: 1 } });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      `GET ${B}/ordered/Wins`,
      `PUT ${B}/ordered/Wins/entries/k`,
      `GET ${B}/memory/queues/mm`,
      `POST ${B}/memory/queues/mm/items`,
      `POST ${B}/memory/queues/mm/read`,
      `DELETE ${B}/memory/queues/mm/reads/r1`,
      `PUT ${B}/memory/maps/parties/p1`,
      `GET ${B}/memory/sorted/ladder`,
      `POST ${B}/messaging/boss`,
    ]);
    expect(calls[8]!.arg).toEqual({ message: { hp: 1 } });
  });
});
