/**
 * Tool annotations (src/annotations.ts): reads are marked read-only so MCP clients run them without a prompt,
 * deletes destructive, and nothing that writes is ever called read-only.
 */
import { describe, expect, it } from 'vitest';

import { annotationsForMethod, listedTool, methodFromSource, toolAnnotations, toolMethod } from '../annotations.js';
import { OPERATIONS } from '../generated/operations.js';
import { ALL_TOOLS } from '../registry.js';

describe('methodFromSource', () => {
  it('reads the one kind of call a handler makes', () => {
    expect(methodFromSource('(args) => apiGet(`/v1/orders`, args)')).toBe('GET');
    expect(methodFromSource('(args) => storeGet("/v1/webhooks", args)')).toBe('GET');
    expect(methodFromSource("(args) => storeSend('DELETE', `/v1/webhooks/${args.id}`, args)")).toBe('DELETE');
    expect(methodFromSource('(args) => apiPut(`/v1/x`, args)')).toBe('PUT');
    expect(methodFromSource("(a) => storeSend('POST', '/v1/x', a)")).toBe('POST');
  });

  it('gives up on a handler that reads and writes, or calls nothing it can see', () => {
    expect(methodFromSource('async (a) => { await apiGet("/v1/a"); return apiPost("/v1/b", a); }')).toBeNull();
    expect(methodFromSource('(a) => helper(a)')).toBeNull();
  });
});

describe('annotationsForMethod', () => {
  it('maps methods to hints', () => {
    expect(annotationsForMethod('GET')).toEqual({ readOnlyHint: true, destructiveHint: false, idempotentHint: true });
    expect(annotationsForMethod('DELETE')).toEqual({ readOnlyHint: false, destructiveHint: true, idempotentHint: true });
    expect(annotationsForMethod('PUT')).toEqual({ readOnlyHint: false, idempotentHint: true });
    expect(annotationsForMethod('POST')).toEqual({ readOnlyHint: false });
    expect(annotationsForMethod(null)).toBeUndefined();
  });
});

describe('the registry', () => {
  const opMethod = (op: string) => (OPERATIONS as Record<string, { method: string }>)[op]?.method.toUpperCase();

  it('a tool that names its operation takes that route method', () => {
    const named = ALL_TOOLS.filter((t) => t.operation && opMethod(t.operation));
    expect(named.length).toBeGreaterThan(100);
    for (const t of named) expect(toolMethod(t), t.name).toBe(opMethod(t.operation!));
  });

  it('marks read tools read-only and never a write tool', () => {
    const readOnly = ALL_TOOLS.filter((t) => toolAnnotations(t)?.readOnlyHint === true);
    // Most of the registry is reads; the derivation must find the bulk of them.
    expect(readOnly.length).toBeGreaterThan(ALL_TOOLS.length / 4);
    for (const t of readOnly) {
      if (t.operation && opMethod(t.operation)) expect(opMethod(t.operation), t.name).toBe('GET');
      expect(t.name, 'a read-only tool named like a write').not.toMatch(/^(delete|remove|create|cancel)_/);
    }
  });

  it('the hints Hermes asked about: list tools read-only, deletes destructive', () => {
    const byName = new Map(ALL_TOOLS.map((t) => [t.name, t]));
    expect(toolAnnotations(byName.get('list_webhooks')!)?.readOnlyHint).toBe(true);
    expect(toolAnnotations(byName.get('delete_webhook')!)).toMatchObject({ readOnlyHint: false, destructiveHint: true });
    expect(toolAnnotations(byName.get('test_webhook')!)?.readOnlyHint).toBe(false);
  });

  it('tools/list carries the annotations', () => {
    const t = ALL_TOOLS.find((x) => x.name === 'list_webhooks')!;
    expect(listedTool(t)).toMatchObject({ name: 'list_webhooks', annotations: { readOnlyHint: true } });
  });
});
