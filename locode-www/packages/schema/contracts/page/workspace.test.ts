import { expect, it } from 'vitest';
import {
  isWorkspaceNavigation,
  isWorkspaceRefreshTarget,
  readApplicationWorkspaceConfiguration,
} from '../../types/workspace';

it('reads optional workspace settings and menu policies', () => {
  expect(readApplicationWorkspaceConfiguration(undefined)).toEqual({
    mode: 'single',
    restoreTabs: true,
    menuOverrides: {},
  });
  expect(
    readApplicationWorkspaceConfiguration({
      mode: 'tabs',
      menuOverrides: { list: { refresh: true } },
    }),
  ).toMatchObject({ mode: 'tabs', menuOverrides: { list: { open: 'reuse', refresh: true } } });
});

it('retains native navigation and refresh contract predicates', () => {
  expect(isWorkspaceNavigation({ target: 'tab', reuse: 'match', title: 'Contracts' })).toBe(true);
  expect(isWorkspaceNavigation({ reuse: 'always' })).toBe(false);
  expect(isWorkspaceRefreshTarget({ key: 'contracts' })).toBe(true);
  expect(isWorkspaceRefreshTarget({ pageId: 'a', key: 'b' })).toBe(false);
});
