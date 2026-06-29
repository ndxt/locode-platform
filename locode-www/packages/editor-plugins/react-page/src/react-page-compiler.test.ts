import { describe, expect, it } from 'vitest';
import { compileReactPageSource } from './react-page-compiler';
import { createReactPageTemplate } from './react-page-template';

describe('compileReactPageSource', () => {
  it('compiles the default React page template', () => {
    const result = compileReactPageSource(createReactPageTemplate());

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(typeof result.component).toBe('function');
      expect(result.js).toContain('exports.default');
    }
  });

  it('treats extensionless file names as TSX sources', () => {
    const result = compileReactPageSource(createReactPageTemplate('测试'), {
      fileName: '测试',
    });

    expect(result.ok).toBe(true);
  });

  it('returns diagnostics for TSX syntax errors', () => {
    const result = compileReactPageSource('export default function Page() { return <main>; }');

    expect(result.ok).toBe(false);
    expect(result.diagnostics.length).toBeGreaterThan(0);
  });

  it('requires a default component export', () => {
    const result = compileReactPageSource('export const value = 1;');

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('default React component');
    }
  });
});
