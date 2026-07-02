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

  it('loads sc-datav as a local host module instead of a CDN import', async () => {
    const importModule = vi.fn(async () => {
      throw new Error('host modules must not call dynamic import');
    });

    const modules = await loadReactPageExternalModules(['@shenbi/react-page-sc-datav'], {
      importModule,
      useCache: false,
    });

    expect(importModule).not.toHaveBeenCalled();
    expect(modules['@shenbi/react-page-sc-datav']).toMatchObject({
      __esModule: true,
      ScDatavDemo1: expect.any(Function),
      ScDatavDemo2: expect.any(Function),
    });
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
