/**
 * Creator Studio tools (Items + the COSM card designer) dispatch to the right
 * /v1/creator verb and path, and none of them spends or mints (registration:
 * registry.test.ts).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const calls = vi.hoisted(() => [] as Array<{ verb: string; path: string; body?: unknown }>);

vi.mock('../api.js', () => ({
  apiGet: vi.fn(async (path: string) => { calls.push({ verb: 'GET', path }); return {}; }),
  apiPost: vi.fn(async (path: string, body: unknown) => { calls.push({ verb: 'POST', path, body }); return {}; }),
  apiPatch: vi.fn(async (path: string, body: unknown) => { calls.push({ verb: 'PATCH', path, body }); return {}; }),
  apiPut: vi.fn(async (path: string, body: unknown) => { calls.push({ verb: 'PUT', path, body }); return {}; }),
  apiDelete: vi.fn(async (path: string) => { calls.push({ verb: 'DELETE', path }); return {}; }),
  requirePat: vi.fn(() => 'crossly_pat_test'),
  configureClient: vi.fn(),
}));

const { creatorItemsTools } = await import('../tools/creator-items.js');
const { creatorCardsTools } = await import('../tools/creator-cards.js');

const ID = '11111111-2222-4333-8444-555555555555';
const tools = [...creatorItemsTools, ...creatorCardsTools];

beforeEach(() => { calls.length = 0; });

describe('creator studio tools', () => {
  it('are all described and never spend or mint', () => {
    for (const t of tools) {
      expect(t.name).not.toMatch(/buy|mint|pay|spend/);
      for (const [p, spec] of Object.entries(t.inputSchema.properties)) expect((spec as { description?: string }).description, `${t.name}.${p}`).toBeTruthy();
    }
  });

  it.each([
    ['creator_items_templates', {}, 'GET /v1/creator/items/templates'],
    ['creator_items_list_wearables', {}, 'GET /v1/creator/items/wearables'],
    ['creator_items_create_wearable', { templateKey: 'hoodie' }, 'POST /v1/creator/items/wearables'],
    ['creator_items_get_wearable', { id: ID }, `GET /v1/creator/items/wearables/${ID}`],
    ['creator_items_update_wearable', { id: ID, name: 'x' }, `PATCH /v1/creator/items/wearables/${ID}`],
    ['creator_items_delete_wearable', { id: ID }, `DELETE /v1/creator/items/wearables/${ID}`],
    ['creator_items_submit_wearable', { id: ID, previewImageUrl: 'https://x/y.png' }, `POST /v1/creator/items/wearables/${ID}/submit`],
    ['creator_items_upload_preview', { pngBase64: 'AA' }, 'POST /v1/creator/items/previews'],
    ['creator_items_check_model', { glbBase64: 'AA' }, 'POST /v1/creator/items/models/check'],
    ['creator_items_list_models', {}, 'GET /v1/creator/items/models'],
    ['creator_items_upload_model', { name: 'm', glbBase64: 'AA' }, 'POST /v1/creator/items/models'],
    ['creator_items_get_model', { id: ID }, `GET /v1/creator/items/models/${ID}`],
    ['creator_items_submit_model', { id: ID }, `POST /v1/creator/items/models/${ID}/submit`],
    ['creator_items_delete_model', { id: ID }, `DELETE /v1/creator/items/models/${ID}`],
    ['creator_cards_list_sets', {}, 'GET /v1/creator/cards/sets'],
    ['creator_cards_create_set', { gameId: 'my-game', setCode: 'MG1', name: 'My Game' }, 'POST /v1/creator/cards/sets'],
    ['creator_cards_get_set', { id: ID }, `GET /v1/creator/cards/sets/${ID}`],
    ['creator_cards_save_set', { id: ID, draft: { name: 'x' } }, `PUT /v1/creator/cards/sets/${ID}`],
    ['creator_cards_delete_set', { id: ID }, `DELETE /v1/creator/cards/sets/${ID}`],
    ['creator_cards_upload_art', { id: ID, slug: 'scout', pngBase64: 'AA' }, `POST /v1/creator/cards/sets/${ID}/art/scout`],
    ['creator_cards_check_set', { id: ID }, `POST /v1/creator/cards/sets/${ID}/check`],
    ['creator_cards_publish_set', { id: ID }, `POST /v1/creator/cards/sets/${ID}/publish`],
    ['creator_cards_progress', { id: ID }, `GET /v1/creator/cards/sets/${ID}/progress`],
    ['creator_card_games_list', {}, 'GET /v1/creator/cards/games'],
    ['creator_card_games_create', { gameId: 'mash-up', setCode: 'MU1', name: 'Mash Up', setIds: [ID] }, 'POST /v1/creator/cards/games'],
    ['creator_card_games_get', { id: ID }, `GET /v1/creator/cards/games/${ID}`],
    ['creator_card_games_save', { id: ID, name: 'x' }, `PUT /v1/creator/cards/games/${ID}`],
    ['creator_card_games_delete', { id: ID }, `DELETE /v1/creator/cards/games/${ID}`],
    ['creator_card_games_check', { id: ID }, `POST /v1/creator/cards/games/${ID}/check`],
    ['creator_card_games_publish', { id: ID }, `POST /v1/creator/cards/games/${ID}/publish`],
  ])('%s -> %s', async (name, args, expected) => {
    await tools.find((t) => t.name === name)!.handler(args);
    const c = calls[calls.length - 1]!;
    expect(`${c.verb} ${c.path}`).toBe(expected);
  });

  it('sends the draft itself as the save body, and the patch without the id', async () => {
    await creatorCardsTools.find((t) => t.name === 'creator_cards_save_set')!.handler({ id: ID, draft: { name: 'Set' } });
    expect(calls[0]!.body).toEqual({ name: 'Set' });
    await creatorItemsTools.find((t) => t.name === 'creator_items_update_wearable')!.handler({ id: ID, priceCosm: 5 });
    expect(calls[1]!.body).toEqual({ priceCosm: 5 });
  });
});
