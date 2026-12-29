/**
 * The Skills extension (skills.ts, packages/mcp/skills/): declared in `server/discover` only, `skills/list` and
 * `skills/get` with a manifest computed from the served bytes, the files read through `resources/read`, and nothing
 * of it on the older revisions. Also what the skill's text may say.
 */
import { createHash } from 'node:crypto';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

import { describe, expect, it } from 'vitest';

import { handleHostedMcpPost } from '../hosted.js';
import { SKILLS_ROOT, skillWarnings } from '../skills.js';
import { selectTools } from '../toolsets.js';
import { errorOf, modern, recordingClient, resultOf } from './_modern.js';

const SKILLS = 'io.modelcontextprotocol/skills';
const URI = 'skill://crossly-reseller/SKILL.md';
const FILE = join(SKILLS_ROOT, 'crossly-reseller', 'SKILL.md');
const sha256 = (bytes: Buffer | string) => `sha256:${createHash('sha256').update(bytes).digest('hex')}`;

interface SkillEntry {
  uri: string;
  frontmatter: { name: string; description: string };
  resources: { uri: string; digest: string; size: number }[];
}

describe('Skills extension: declaration', () => {
  it('is declared under capabilities.extensions of server/discover, next to resources', async () => {
    const { capabilities } = resultOf<{ capabilities: { resources?: unknown; extensions?: Record<string, unknown> } }>(
      await modern('server/discover'),
    );
    expect(capabilities.resources).toBeTruthy();
    expect(capabilities.extensions?.[SKILLS]).toEqual({ directoryRead: true });
  });

  it('is not mentioned by initialize, and its methods do not exist on the older revisions', async () => {
    const { client } = recordingClient('a');
    const init = await handleHostedMcpPost({
      client,
      body: {
        jsonrpc: '2.0',
        id: 1,
        method: 'initialize',
        params: { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'c', version: '1' } },
      },
    });
    expect(JSON.stringify(init.body)).not.toContain('skills');
    for (const method of ['skills/list', 'skills/get']) {
      const out = await handleHostedMcpPost({ client, body: { jsonrpc: '2.0', id: 2, method, params: { uri: URI } } });
      expect((out.body as { error: { code: number } }).error.code, method).toBe(-32601);
    }
    const listed = await handleHostedMcpPost({ client, body: { jsonrpc: '2.0', id: 3, method: 'resources/list' } });
    expect(JSON.stringify(listed.body)).not.toContain('skill://');
    const read = await handleHostedMcpPost({
      client,
      body: { jsonrpc: '2.0', id: 4, method: 'resources/read', params: { uri: URI } },
    });
    expect((read.body as { error: { code: number } }).error.code).toBe(-32002);
  });

  it('loads every skill folder without a warning', async () => {
    await modern('skills/list');
    expect(skillWarnings).toEqual([]);
    expect(readdirSync(SKILLS_ROOT)).toEqual(['crossly-reseller']);
  });
});

describe('Skills extension: skills/list and skills/get', () => {
  it('lists crossly-reseller with its front matter and a manifest of the bytes on disk', async () => {
    const out = await modern('skills/list');
    expect(out.status).toBe(200);
    const result = resultOf<{ skills: SkillEntry[]; resultType: string; ttlMs: number; cacheScope: string }>(out);
    expect(result.resultType).toBe('complete');
    expect(typeof result.ttlMs).toBe('number');
    expect(result.cacheScope).toBe('public');
    expect(result.skills).toHaveLength(1);
    const skill = result.skills[0]!;
    expect(skill.uri).toBe(URI);
    expect(skill.frontmatter.name).toBe('crossly-reseller');
    expect(skill.frontmatter.description.length).toBeGreaterThan(40);
    expect(skill.frontmatter.description.length).toBeLessThanOrEqual(1024);
    const bytes = readFileSync(FILE);
    expect(skill.resources).toEqual([{ uri: URI, digest: sha256(bytes), size: bytes.length }]);
  });

  it('gets the same entry by URI, and refuses an unknown one with invalid params', async () => {
    const listed = resultOf<{ skills: SkillEntry[] }>(await modern('skills/list')).skills[0];
    const got = resultOf<{ skill: SkillEntry; resultType: string }>(await modern('skills/get', { uri: URI }));
    expect(got.skill).toEqual(listed);
    expect(got.resultType).toBe('complete');
    const missing = await modern('skills/get', { uri: 'skill://nope/SKILL.md' });
    expect(errorOf(missing).code).toBe(-32602);
  });

  it('serves the file through resources/read, byte for byte what the manifest promises', async () => {
    const manifest = resultOf<{ skills: SkillEntry[] }>(await modern('skills/list')).skills[0]!.resources[0]!;
    const read = resultOf<{ contents: { uri: string; mimeType: string; text: string }[] }>(
      await modern('resources/read', { uri: URI }, { name: URI }),
    );
    expect(read.contents).toHaveLength(1);
    expect(read.contents[0]!.uri).toBe(URI);
    expect(read.contents[0]!.mimeType).toBe('text/markdown');
    const served = Buffer.from(read.contents[0]!.text, 'utf8');
    expect(sha256(served)).toBe(manifest.digest);
    expect(served.length).toBe(manifest.size);
  });

  it('serves nothing outside the skills folder', async () => {
    for (const uri of [
      'skill://crossly-reseller/../../package.json',
      'skill://crossly-reseller/nope.md',
      'skill://../package.json',
    ]) {
      const out = await modern('resources/read', { uri }, { name: uri });
      expect(errorOf(out).code, uri).toBe(-32602);
    }
  });
});

describe('the crossly-reseller skill text', () => {
  const text = readFileSync(FILE, 'utf8');
  const body = text.replace(/^---\n[\s\S]*?\n---\n/, '');

  it('starts with name and description front matter, the name matching its folder', () => {
    const front = /^---\n([\s\S]*?)\n---\n/.exec(text)?.[1] ?? '';
    expect(front).toMatch(/^name: crossly-reseller$/m);
    expect(front).toMatch(/^description: .{40,}$/m);
  });

  it('names only tools the default toolset serves', () => {
    const served = new Set(selectTools(null, 'directory').tools.map((t) => t.name));
    const named = new Set([...body.matchAll(/`([a-z]+(?:_[a-z]+)+)`/g)].map((m) => m[1]!));
    for (const tool of [
      'get_analytics_summary',
      'get_analytics_today',
      'list_crossly_offers',
      'respond_to_crossly_offer',
      'list_conversations',
      'reply_to_conversation',
      'list_orders',
      'list_inventory',
      'list_listings',
      'crosspost_listing',
    ]) {
      expect(named.has(tool), tool).toBe(true);
    }
    // `needs_reply` and `needs_fulfillment` are argument values, not tools.
    const values = new Set(['needs_reply', 'needs_fulfillment']);
    for (const name of named) if (!values.has(name)) expect(served.has(name), name).toBe(true);
  });

  it('tells the model to confirm before every kind of change, and to reuse an idempotency key on a retry', () => {
    for (const phrase of [
      /publishes/,
      /delists/,
      /changes a price/,
      /replies to a buyer/,
      /offer/,
      /marks an order shipped/,
    ]) {
      expect(body).toMatch(phrase);
    }
    expect(body).toMatch(/wait for a clear yes/);
    expect(body).toMatch(/`idempotencyKey`/);
  });

  it('never says how a marketplace is reached, and claims no marketplace partnership', () => {
    for (const word of [
      /cookie/i,
      /extension/i,
      /session/i,
      /browser/i,
      /scrap/i,
      /log ?in/i,
      /sign-?in to (a|the|your) marketplace/i,
      /password/i,
      /credential/i,
      /partner/i,
      /official/i,
      /\bapi\b/i,
    ]) {
      expect(text).not.toMatch(word);
    }
    // No marketplace is named at all: the skill is about Crossly's tools.
    for (const brand of [/ebay/i, /poshmark/i, /mercari/i, /depop/i, /etsy/i, /facebook/i, /vinted/i, /grailed/i]) {
      expect(text).not.toMatch(brand);
    }
  });
});
