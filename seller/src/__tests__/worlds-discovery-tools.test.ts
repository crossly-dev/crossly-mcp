/**
 * Worlds discovery tools (registration: registry.test.ts), every one hitting its v1 path with
 * the arguments the api reads (keys encoded in paths, bodies for writes).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; arg?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string, query?: unknown) => { calls.push({ verb: 'GET', path, arg: query }); return {}; }),
  apiPost: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'POST', path, arg: body }); return {}; }),
  apiPatch: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PATCH', path, arg: body }); return {}; }),
  apiPut: vi.fn(async (path: string, body?: unknown) => { calls.push({ verb: 'PUT', path, arg: body }); return {}; }),
  apiDelete: vi.fn(async () => ({})),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { worldsDiscoveryTools } = await import('../tools/worlds-discovery.js');
const tool = (n: string) => worldsDiscoveryTools.find((t) => t.name === n)!;

describe('worlds discovery tools', () => {
  beforeEach(() => { calls.length = 0; });

  it('are the named tools, every argument described', () => {
    expect(worldsDiscoveryTools.map((t) => t.name).sort()).toEqual([
      'worlds_charts', 'worlds_discover', 'worlds_experience_discovery', 'worlds_experience_shop', 'worlds_favorite', 'worlds_favorites',
      'worlds_friends_playing', 'worlds_game', 'worlds_game_servers', 'worlds_links', 'worlds_plaza', 'worlds_recent', 'worlds_search', 'worlds_vote',
    ]);
    for (const t of worldsDiscoveryTools) {
      const props = (t.inputSchema as { properties: Record<string, { description?: string }> }).properties;
      for (const p of Object.values(props)) expect(p.description).toBeTruthy();
    }
  });

  it('reads go to the v1 discovery routes', async () => {
    await tool('worlds_discover').handler({});
    await tool('worlds_charts').handler({ chart: 'trending', genre: 'obby' });
    await tool('worlds_search').handler({ q: 'obby', live: true });
    await tool('worlds_plaza').handler({});
    await tool('worlds_experience_discovery').handler({ key: 'tcg:grail-hunters' });
    await tool('worlds_favorites').handler({});
    await tool('worlds_experience_shop').handler({ experienceId: 'e1' });
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/discover/rows',
      'GET /v1/worlds/charts/trending',
      'GET /v1/worlds/search',
      'GET /v1/worlds/plaza',
      'GET /v1/worlds/discover/experiences/tcg%3Agrail-hunters',
      'GET /v1/worlds/favorites',
      'GET /v1/worlds/experiences/e1/shop',
    ]);
    expect(calls[1]!.arg).toEqual({ genre: 'obby', limit: undefined });
    expect(calls[2]!.arg).toEqual({ q: 'obby', live: true });
  });

  it('the /games launcher reads: a game page, its servers, Continue playing, friends', async () => {
    await tool('worlds_game').handler({ game: 'classic:0b7c1a52-2b44-4f7e-9d0f-6a3e5b1c9d20' });
    await tool('worlds_game_servers').handler({ game: '0b7c1a52-2b44-4f7e-9d0f-6a3e5b1c9d20' });
    await tool('worlds_recent').handler({});
    await tool('worlds_friends_playing').handler({});
    expect(calls.map((c) => `${c.verb} ${c.path}`)).toEqual([
      'GET /v1/worlds/games/classic%3A0b7c1a52-2b44-4f7e-9d0f-6a3e5b1c9d20',
      'GET /v1/worlds/games/0b7c1a52-2b44-4f7e-9d0f-6a3e5b1c9d20/servers',
      'GET /v1/worlds/recent',
      'GET /v1/worlds/friends/playing',
    ]);
  });

  it('votes and favourites are PUTs with the key in the body', async () => {
    await tool('worlds_vote').handler({ key: 'cards:pokemon', vote: 'down' });
    await tool('worlds_favorite').handler({ key: 'cards:pokemon', favorite: true });
    expect(calls).toEqual([
      { verb: 'PUT', path: '/v1/worlds/votes', arg: { key: 'cards:pokemon', vote: 'down' } },
      { verb: 'PUT', path: '/v1/worlds/favorites', arg: { key: 'cards:pokemon', favorite: true } },
    ]);
  });

  it('links pick the route by kind', async () => {
    await tool('worlds_links').handler({ kind: 'listing', id: 'nike-1' });
    await tool('worlds_links').handler({ kind: 'seller', id: 'kicks' });
    await tool('worlds_links').handler({ kind: 'card_game', id: 'grail-hunters' });
    expect(calls.map((c) => c.path)).toEqual(['/v1/worlds/links/listing/nike-1', '/v1/worlds/links/seller/kicks', '/v1/worlds/links/card-game/grail-hunters']);
  });
});
