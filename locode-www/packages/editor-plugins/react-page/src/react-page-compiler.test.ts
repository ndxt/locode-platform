import { describe, expect, it } from 'vitest';
import { compileReactPageProject, compileReactPageSource } from './react-page-compiler';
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

  it('resolves static imports from preloaded external modules', () => {
    const result = compileReactPageSource(
      `
import dayjs from 'dayjs';

const formatted = dayjs('2026-07-01').format('YYYY-MM-DD');

export default function Page() {
  return formatted;
}
`,
      {
        modules: {
          dayjs: {
            __esModule: true,
            default: () => ({
              format: () => '2026-07-01',
            }),
          },
        },
      },
    );

    expect(result.ok).toBe(true);
  });

  it('resolves three namespace imports from preloaded external modules', () => {
    const result = compileReactPageSource(
      `
import * as THREE from 'three';

export default function Page() {
  return new THREE.Scene().type;
}
`,
      {
        modules: {
          three: {
            __esModule: true,
            Scene: class Scene {
              type = 'Scene';
            },
          },
        },
      },
    );

    expect(result.ok).toBe(true);
  });

  it('returns a displayable error when an imported module has not been loaded', () => {
    const result = compileReactPageSource(`
import dayjs from 'dayjs';

export default function Page() {
  return dayjs().format('YYYY-MM-DD');
}
`);

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('not loaded');
      expect(result.error).toContain('dayjs');
    }
  });

  it('resolves relative TSX modules from a React Page project graph', () => {
    const result = compileReactPageProject({
      entryFileName: 'index.page.tsx',
      source: `
import { label } from './components/label';

export default function Page() {
  return label;
}
`,
      modules: {
        './components/label.tsx': `export const label = '模块运行';`,
      },
    });

    expect(result.ok).toBe(true);
    if (result.ok) {
      expect(result.component({} as never)).toBe('模块运行');
    }
  });

  it('returns a displayable error when a relative module is missing', () => {
    const result = compileReactPageProject({
      entryFileName: 'index.page.tsx',
      source: `
import { label } from './components/missing';

export default function Page() {
  return label;
}
`,
      modules: {},
    });

    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.error).toContain('Cannot resolve React Page module');
      expect(result.error).toContain('./components/missing');
    }
  });
});
