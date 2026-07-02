/* @vitest-environment jsdom */
import { describe, expect, it, vi } from 'vitest';
import {
  collectReactPageExternalImports,
  loadReactPageExternalDependency,
  loadReactPageExternalModules,
  validateReactPageExternalImports,
} from './react-page-external-deps';

describe('react-page-external-deps', () => {
  it('collects static external import specifiers from TSX source', () => {
    expect(
      collectReactPageExternalImports(`
import dayjs from 'dayjs';
import * as echarts from 'echarts';
import * as THREE from 'three';
import type { ReactNode } from 'react';

export default function Page() {
  return <main />;
}
`),
    ).toEqual(['dayjs', 'echarts', 'react', 'three']);
  });

  it('rejects unsupported static imports', () => {
    const issues = validateReactPageExternalImports(['lodash']);

    expect(issues).toEqual([
      {
        specifier: 'lodash',
        message: 'React Page external dependency is not allowed: lodash.',
      },
    ]);
  });

  it('rejects static imports for script-global dependencies', () => {
    const issues = validateReactPageExternalImports(['baidu-map-gl']);

    expect(issues[0]?.message).toContain('locode.loadExternal');
  });

  it('loads allowed ESM dependencies with a fixed CDN URL', async () => {
    const importModule = vi.fn(async () => ({ default: 'dayjs-module' }));

    const modules = await loadReactPageExternalModules(['dayjs'], { importModule });

    expect(importModule).toHaveBeenCalledWith('https://esm.sh/dayjs@1.11.13');
    expect(modules.dayjs).toMatchObject({
      __esModule: true,
      default: 'dayjs-module',
    });
  });

  it('loads three as an allowed static ESM dependency', async () => {
    const importModule = vi.fn(async () => ({ Scene: vi.fn() }));

    const modules = await loadReactPageExternalModules(['three'], {
      importModule,
      useCache: false,
    });

    expect(importModule).toHaveBeenCalledWith('https://esm.sh/three@0.183.2');
    expect(modules.three).toMatchObject({
      __esModule: true,
      Scene: expect.any(Function),
    });
  });

  it('loads d3-geo and gsap as allowed static ESM dependencies', async () => {
    const importModule = vi.fn(async (url: string) =>
      url.includes('d3-geo') ? { geoMercator: vi.fn() } : { gsap: { timeline: vi.fn() } },
    );

    const modules = await loadReactPageExternalModules(['d3-geo', 'gsap'], {
      importModule,
      useCache: false,
    });

    expect(importModule).toHaveBeenCalledWith('https://esm.sh/d3-geo@3.1.1');
    expect(importModule).toHaveBeenCalledWith('https://esm.sh/gsap@3.13.0');
    expect(modules['d3-geo']).toMatchObject({
      __esModule: true,
      geoMercator: expect.any(Function),
    });
    expect(modules.gsap).toMatchObject({
      __esModule: true,
      gsap: { timeline: expect.any(Function) },
    });
  });

  it('rejects sc-datav host module imports so TSX pages must contain the page implementation', () => {
    const issues = validateReactPageExternalImports(['@shenbi/react-page-sc-datav']);

    expect(issues).toEqual([
      {
        specifier: '@shenbi/react-page-sc-datav',
        message:
          'React Page external dependency is not allowed: @shenbi/react-page-sc-datav.',
      },
    ]);
  });

  it('loads script-global dependencies through a script loader and returns the global value', async () => {
    const scriptLoader = vi.fn(async () => ({ Map: vi.fn() }));

    const value = await loadReactPageExternalDependency('baidu-map-gl', {
      config: { baiduMapAk: 'test-ak' },
      scriptLoader,
    });

    expect(scriptLoader).toHaveBeenCalledWith(
      expect.objectContaining({
        specifier: 'baidu-map-gl',
        kind: 'script-global',
      }),
      expect.objectContaining({ config: { baiduMapAk: 'test-ak' } }),
    );
    expect(value).toMatchObject({ Map: expect.any(Function) });
  });
});
