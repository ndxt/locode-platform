import { expect, it } from 'vitest';
import { readApplicationWorkspaceConfiguration } from '../../types/workspace';
import { validatePageStaticDocument } from './static-validation';

it('keeps legacy configuration single-page and normalizes optional menu policies', () => {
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
it('accepts old page navigation and the optional title, dirty and refresh contracts', () => {
  const body = { component: 'Container', children: [] };
  expect(
    validatePageStaticDocument(
      {
        id: 'page1',
        name: 'Page',
        body,
        lifecycle: {
          onMount: [{ type: 'navigate', to: { pageId: 'detail', query: { contractCode: 'A' } } }],
        },
      },
      { checks: ['schema'] },
    ).ok,
  ).toBe(true);
  expect(
    validatePageStaticDocument(
      {
        id: 'page1',
        name: 'Page',
        body,
        workspace: { title: '{{ params.contractCode }}', dirty: '{{ state.changed }}' },
        lifecycle: {
          onRefresh: [{ type: 'refreshTabs', target: { key: 'contracts' } }],
          onMount: [
            {
              type: 'navigate',
              to: {
                pageId: 'detail',
                workspace: { target: 'tab', reuse: 'match', title: '{{ params.contractCode }}' },
              },
            },
          ],
        },
      },
      { checks: ['schema'] },
    ).ok,
  ).toBe(true);
});
it('rejects malformed refresh targets and tab navigation instead of silently accepting unexecutable fields', () => {
  const result = validatePageStaticDocument(
    {
      id: 'page1',
      name: 'Page',
      body: { component: 'Container' },
      workspace: { dirty: 'false' },
      lifecycle: {
        onRefresh: [
          { type: 'refreshTabs', target: { pageId: 'a', key: 'b' } },
          { type: 'navigate', to: { pageId: 'x', workspace: { reuse: 'always' } } },
        ],
      },
    },
    { checks: ['schema'] },
  );
  expect(result.issues.map((issue) => issue.ruleId)).toEqual(
    expect.arrayContaining([
      'workspace-dirty-invalid',
      'workspace-refresh-target-invalid',
      'workspace-navigation-invalid',
    ]),
  );
});
