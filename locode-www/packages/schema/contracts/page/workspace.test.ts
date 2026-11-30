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

it('requires tabs for the built-in business assistant framework while keeping other preferences', () => {
  const settings = {
    mode: 'single',
    restoreTabs: false,
    menuOverrides: { list: { open: 'new' } },
  };
  expect(
    readApplicationWorkspaceConfiguration(settings, { source: 'builtin', id: 'framework-assistant' }),
  ).toEqual({ ...settings, mode: 'tabs' });
  expect(
    readApplicationWorkspaceConfiguration(settings, { source: 'platform', id: 'framework-assistant' }),
  ).toEqual(settings);
});

it('retains native navigation and refresh contract predicates', () => {
  expect(isWorkspaceNavigation({ target: 'tab', reuse: 'match', title: 'Contracts' })).toBe(true);
  expect(isWorkspaceNavigation({ reuse: 'always' })).toBe(false);
  expect(isWorkspaceRefreshTarget({ key: 'contracts' })).toBe(true);
  expect(isWorkspaceRefreshTarget({ pageId: 'a', key: 'b' })).toBe(false);
});
