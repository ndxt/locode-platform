import { describe, expect, it, vi } from 'vitest';
import { buildRuntimeMenuNavigationState, resolveRuntimeMenuPageId } from './runtime-menu-context';
import { createApplicationRuntimeRouterAdapter } from './runtime-router';
import { findApplicationMenuOpenKeysByPageId } from './application_pages/application-menu';
import type { NavigateFunction } from 'react-router-dom';

const app = 'P5r46zx8',
  province = 'd143277d',
  city = '632124b14990e4320603f4';
const pathname = (id: string, applicationId = app) => `/${applicationId}/page/${id}`;
const location = (id: string, state?: unknown) => ({
  pathname: pathname(id),
  search: '?__locodePreview=draft&djId=existing',
  hash: '',
  state,
});
const modules = [
  {
    moduleId: 'approval',
    moduleName: '行政审批',
    moduleType: 'O',
    preModuleId: app,
    pageCode: undefined,
    moduleUrl: undefined,
    iconUri: undefined,
    orderInd: 1,
  },
  {
    moduleId: 'registration',
    moduleName: '行政审批登记',
    moduleType: 'O',
    preModuleId: 'approval',
    pageCode: province,
    moduleUrl: undefined,
    iconUri: undefined,
    orderInd: 1,
  },
  {
    moduleId: 'query',
    moduleName: '查询',
    moduleType: 'O',
    preModuleId: 'approval',
    pageCode: 'query',
    moduleUrl: undefined,
    iconUri: undefined,
    orderInd: 2,
  },
];

describe('runtime menu navigation context', () => {
  it('retains the authorized registration menu and parent on the real city redirect', () => {
    const state = buildRuntimeMenuNavigationState(
      location(province),
      { pathname: pathname(city) },
      app,
    );
    const menu = resolveRuntimeMenuPageId(modules, city, location(city, state), app);
    expect(menu).toBe(province);
    expect(findApplicationMenuOpenKeysByPageId(modules, menu)).toEqual(['module-approval']);
  });
  it('uses a target own menu before any source', () => {
    const state = buildRuntimeMenuNavigationState(
      location(province),
      { pathname: pathname('query') },
      app,
    );
    expect(resolveRuntimeMenuPageId(modules, 'query', location('query', state), app)).toBe('query');
  });
  it('keeps the nearest authorized ancestor through multiple hidden redirects', () => {
    const a = buildRuntimeMenuNavigationState(
      location(province),
      { pathname: pathname(city) },
      app,
    );
    const b = buildRuntimeMenuNavigationState(
      location(city, a),
      { pathname: pathname('child') },
      app,
    );
    expect(resolveRuntimeMenuPageId(modules, 'child', location('child', b), app)).toBe(province);
    const withCity = [...modules, { ...modules[1]!, pageCode: city, moduleId: 'city-menu' }];
    expect(resolveRuntimeMenuPageId(withCity, 'child', location('child', b), app)).toBe(city);
  });
  it('preserves the browser entry after serialization and query updates', () => {
    const state = buildRuntimeMenuNavigationState(
      location(province),
      { pathname: pathname(city) },
      app,
    );
    const restored = JSON.parse(JSON.stringify(state));
    const samePageState = buildRuntimeMenuNavigationState(
      location(city, restored),
      { pathname: pathname(city) },
      app,
    );
    expect(samePageState).toEqual(state);
    expect(resolveRuntimeMenuPageId(modules, city, location(city, samePageState), app)).toBe(
      province,
    );
  });
  it('does not select an unauthorized, removed or absent menu', () => {
    const state = buildRuntimeMenuNavigationState(
      location(province),
      { pathname: pathname(city) },
      app,
    );
    expect(resolveRuntimeMenuPageId([], city, location(city, state), app)).toBeUndefined();
    expect(
      resolveRuntimeMenuPageId(modules.slice(2), city, location(city, state), app),
    ).toBeUndefined();
    expect(resolveRuntimeMenuPageId(modules, city, location(city), app)).toBeUndefined();
  });
  it('does not carry context across apps or accept external paths', () => {
    for (const target of [
      pathname(city, 'other'),
      'https://example.test' + pathname(city),
      '/login',
    ]) {
      expect(buildRuntimeMenuNavigationState(location(province), target, app)).toBeUndefined();
    }
    expect(
      buildRuntimeMenuNavigationState(location(province), pathname(city), undefined),
    ).toBeUndefined();
  });
  it('rejects malformed, foreign and stale history context', () => {
    const state = buildRuntimeMenuNavigationState(location(province), pathname(city), app)!;
    const valid = state.__locodeMenuNavigation as Record<string, unknown>;
    for (const change of [
      { applicationId: 'other' },
      { targetPageId: 'other' },
      { sourcePageIds: 'not-array' },
      { sourcePageIds: [null] },
      { sourcePageIds: Array(17).fill(province) },
    ]) {
      expect(
        resolveRuntimeMenuPageId(
          modules,
          city,
          location(city, { __locodeMenuNavigation: { ...valid, ...change } }),
          app,
        ),
      ).toBeUndefined();
    }
    expect(resolveRuntimeMenuPageId(modules, city, location('other', state), app)).toBeUndefined();
  });
  it('bounds histories and stores only page identifiers', () => {
    let current = location(province);
    for (let i = 0; i < 25; i++)
      current = location(
        `child-${i}`,
        buildRuntimeMenuNavigationState(current, pathname(`child-${i}`), app),
      );
    const state = current.state as { __locodeMenuNavigation: { sourcePageIds: string[] } };
    expect(state.__locodeMenuNavigation.sourcePageIds).toHaveLength(16);
    expect(JSON.stringify(state)).not.toContain('djId');
    expect(JSON.stringify(state)).not.toContain('existing');
  });
  it('router replace retains preview and draft key without exposing menu state as query', () => {
    const navigate = vi.fn() as unknown as NavigateFunction;
    const router = createApplicationRuntimeRouterAdapter({
      location: location(province),
      navigate,
      applicationId: app,
    });
    router.replace?.({ pageId: city, query: { djId: 'existing' }, params: { djId: 'existing' } });
    const [target, options] = vi.mocked(navigate).mock.calls[0]! as unknown as [
      { pathname: string; search: string },
      { replace: boolean; state: unknown },
    ];
    expect(target.pathname).toBe(pathname(city));
    expect(target.search).toBe('?__locodePreview=draft&djId=existing');
    expect(options.replace).toBe(true);
    expect(resolveRuntimeMenuPageId(modules, city, location(city, options.state), app)).toBe(
      province,
    );
  });
  it('router query change retains menu context and source params do not overwrite it', () => {
    const state = buildRuntimeMenuNavigationState(location(province), pathname(city), app);
    const navigate = vi.fn() as unknown as NavigateFunction;
    const router = createApplicationRuntimeRouterAdapter({
      location: location(city, state),
      navigate,
      applicationId: app,
    });
    router.setQuery?.({ pageNo: 2 });
    const [, options] = vi.mocked(navigate).mock.calls[0]! as unknown as [
      unknown,
      { state: unknown },
    ];
    expect(options.state).toMatchObject(state!);
    expect(resolveRuntimeMenuPageId(modules, city, location(city, options.state), app)).toBe(
      province,
    );
  });
  it.each(['?djId=case2', '#section', '?djId=case2#section'])(
    'preserves a string page destination unchanged while deriving menu identity from its pathname: %s',
    (suffix) => {
      const navigate = vi.fn();
      const target = pathname(city) + suffix;
      const router = createApplicationRuntimeRouterAdapter({
        location: location(province),
        navigate: navigate as NavigateFunction,
        applicationId: app,
      });
      router.push?.(target);
      expect(navigate.mock.calls[0]?.[0]).toBe(target);
      const state = navigate.mock.calls[0]?.[1]?.state;
      expect(resolveRuntimeMenuPageId(modules, city, location(city, state), app)).toBe(province);
      expect(state.__locodeMenuNavigation.targetPageId).toBe(city);
      expect(JSON.stringify(state)).not.toContain('case2');
      expect(JSON.stringify(state)).not.toContain('section');
      router.replace?.(target);
      expect(navigate.mock.calls[1]).toEqual([target, { replace: true, state }]);
    },
  );
  it.each([
    `https://example.test${pathname(city)}?djId=case2#section`,
    `//example.test${pathname(city)}?djId=case2#section`,
    `${pathname(city, 'other')}?djId=case2#section`,
    '/login?next=/P5r46zx8/page/632124b14990e4320603f4',
  ])(
    'query/hash parsing cannot turn a foreign or non-page target into a same-app route: %s',
    (target) => {
      expect(buildRuntimeMenuNavigationState(location(province), target, app)).toBeUndefined();
    },
  );
  it('menu clicks start a new entry without any inferred association', () => {
    // Native menu navigation does not pass state; this models its new history entry.
    expect(resolveRuntimeMenuPageId(modules, 'query', location('query'), app)).toBe('query');
    expect(resolveRuntimeMenuPageId(modules, city, location(city), app)).toBeUndefined();
  });
});
