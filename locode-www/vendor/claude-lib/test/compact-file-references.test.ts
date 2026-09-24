import { describe, expect, it } from 'vitest';
import { clipCompactText } from '../packages/core/src/runtime/compactFileReferences.js';

describe('conditional file reference fidelity', () => {
  it.each([
    '/workspace/仓库管理系统需求文档.md',
    '/workspace/Design  Notes/Schema.JSON',
    'D:\\Project Files\\Design  Notes.md',
    'skill://locode-api/references/recipes/expression-functions.md',
    '../Design Notes/Schema.json',
    '仓库管理系统需求文档.md',
  ])('drops a boundary reference wholly instead of clipping %s', (path) => {
    const complete = 'Previous step completed.\n';
    const text = `${complete}Read ${path} before continuing.\nLater steps.`;
    const clipped = clipCompactText(text, complete.length + 6 + Math.floor(path.length / 2));
    expect(clipped).toBe(complete.trimEnd());
    expect(clipCompactText(text, text.length)).toBe(text);
  });

  it('keeps exact spaces and case in complete references while discarding obsolete later ones', () => {
    const retained = 'Read /workspace/Design  Notes/Schema.JSON';
    const discarded = '/workspace/Old Requirements.md';
    const text = `${retained}\nNo longer needed: ${discarded}`;
    expect(clipCompactText(text, retained.length + 24)).toBe(retained);
  });

  it('still bounds ordinary text without file references', () => {
    expect(clipCompactText('x'.repeat(1200), 700)).toHaveLength(700);
  });
});
