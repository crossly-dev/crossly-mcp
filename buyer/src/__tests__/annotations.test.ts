/** Tool annotations (src/annotations.ts): buyer reads are read-only, and nothing named like a write is. */
import { describe, expect, it } from 'vitest';

import { listedTool, methodFromSource, toolAnnotations } from '../annotations.js';
import { ALL_TOOLS } from '../registry.js';

describe('buyer tool annotations', () => {
  it('reads the method from the handler', () => {
    expect(methodFromSource('(a) => apiGet("/v1/buyer/orders", a)')).toBe('GET');
    expect(methodFromSource('(a) => apiDelete(`/v1/buyer/wishlist/${a.id}`)')).toBe('DELETE');
    // A transformed module (vitest, a bundler) calls the import through its namespace.
    expect(methodFromSource('() => (0, __vi_import_0__.apiGet)("/v1/buyer/profile")')).toBe('GET');
    expect(methodFromSource('async (a) => { await apiGet("/x"); return apiPost("/y", a); }')).toBeNull();
  });

  it('marks most of the registry read-only, never a write-named tool', () => {
    const readOnly = ALL_TOOLS.filter((t) => toolAnnotations(t)?.readOnlyHint === true);
    expect(readOnly.length).toBeGreaterThan(ALL_TOOLS.length / 4);
    for (const t of readOnly) expect(t.name).not.toMatch(/^(delete|remove|create|cancel|add|place)_/);
  });

  it('tools/list carries them', () => {
    const t = ALL_TOOLS.find((x) => toolAnnotations(x)?.readOnlyHint)!;
    expect(listedTool(t).annotations).toMatchObject({ readOnlyHint: true });
  });
});
