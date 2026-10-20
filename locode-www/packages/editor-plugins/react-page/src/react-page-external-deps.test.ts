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

  it('loads dayjs from the bundled host without requesting a CDN', async () => {
    const dayjs = vi.fn();
    const importModule = vi.fn();

    const modules = await loadReactPageExternalModules(['dayjs'], {
      hostModules: { dayjs: { __esModule: true, default: dayjs } },
      importModule,
    });

    expect(importModule).not.toHaveBeenCalled();
    expect(modules.dayjs).toMatchObject({
      __esModule: true,
      default: dayjs,
    });
  });

  it('loads host dependencies from the runtime host module map', async () => {
    const scene = vi.fn();

    const modules = await loadReactPageExternalModules(['three'], {
      hostModules: {
        three: {
          __esModule: true,
          Scene: scene,
        },
      },
      useCache: false,
    });

    expect(modules.three).toMatchObject({
      __esModule: true,
      Scene: scene,
    });
  });

  it('loads sc-datav stack dependencies as host modules', async () => {
    const geoMercator = vi.fn();
    const timeline = vi.fn();

    const modules = await loadReactPageExternalModules(
      [
        'react',
        '@react-three/fiber',
        '@react-three/drei',
        'styled-components',
        'zustand',
        'autofit.js',
        'keli-heatmap.js',
        'd3-geo',
        'gsap',
      ],
      {
        hostModules: {
          react: { __esModule: true },
          '@react-three/fiber': { __esModule: true, Canvas: vi.fn() },
          '@react-three/drei': { __esModule: true, OrbitControls: vi.fn() },
          'styled-components': { __esModule: true, default: vi.fn() },
          zustand: { __esModule: true, create: vi.fn() },
          'autofit.js': { __esModule: true, default: vi.fn() },
          'keli-heatmap.js': { __esModule: true, default: vi.fn() },
          'd3-geo': { __esModule: true, geoMercator },
          gsap: { __esModule: true, gsap: { timeline } },
        },
      },
    );

    expect(modules['@react-three/fiber']).toMatchObject({
      __esModule: true,
      Canvas: expect.any(Function),
    });
    expect(modules['@react-three/drei']).toMatchObject({
      __esModule: true,
      OrbitControls: expect.any(Function),
    });
    expect(modules['d3-geo']).toMatchObject({
      __esModule: true,
      geoMercator,
    });
    expect(modules.gsap).toMatchObject({
      __esModule: true,
      gsap: { timeline },
    });
  });

  it('reports missing host registrations clearly', async () => {
    await expect(
      loadReactPageExternalModules(['@react-three/fiber'], {
        hostModules: {},
        useCache: false,
      }),
    ).rejects.toThrow('React Page host dependency is not registered: @react-three/fiber.');
  });

  it('rejects sc-datav host module imports so TSX pages must contain the page implementation', () => {
    const issues = validateReactPageExternalImports(['@shenbi/react-page-sc-datav']);

    expect(issues).toEqual([
      {
        specifier: '@shenbi/react-page-sc-datav',
        message: 'React Page external dependency is not allowed: @shenbi/react-page-sc-datav.',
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
