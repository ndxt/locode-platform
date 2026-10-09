import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { IssueStore } from './store';

describe('IssueStore application isolation', () => {
  it('drops query and cached data when the application changes', () => {
    const store = new IssueStore();
    const context = (applicationId: string): PluginContext => ({
      backend: { applicationId, request: async () => [] },
    });
    store.ensureApplication(context('app-a'));
    store.setQuery('is:closed label:bug');
    expect(store.getSnapshot().query).toContain('label:bug');

    store.ensureApplication(context('app-b'));

    expect(store.getSnapshot()).toMatchObject({
      applicationId: 'app-b',
      query: 'is:open',
      rows: [],
      details: {},
      comments: {},
    });
  });

  it('ignores a response that completes after switching applications', async () => {
    const store = new IssueStore();
    let resolveList: ((value: unknown) => void) | undefined;
    const requestA = vi.fn(
      () =>
        new Promise((resolve) => {
          resolveList = resolve;
        }),
    );
    const contextA: PluginContext = {
      backend: { applicationId: 'app-a', request: requestA as never },
    };
    const pending = store.loadList(contextA);
    store.ensureApplication({ backend: { applicationId: 'app-b', request: async () => [] } });
    resolveList?.({ objList: [{ taskId: 'old-task' }], pageDesc: { totalRows: 1 } });
    await pending;

    expect(store.getSnapshot()).toMatchObject({ applicationId: 'app-b', rows: [], total: 0 });
  });

  it.each(['response', 'error'])(
    'ignores an older filter %s after the current filter has loaded',
    async (settlement) => {
      const store = new IssueStore();
      const responses: {
        resolve: (value: unknown) => void;
        reject: (reason: Error) => void;
      }[] = [];
      const request = vi.fn(
        () =>
          new Promise((resolve, reject) => {
            responses.push({ resolve, reject });
          }),
      );
      const context: PluginContext = {
        backend: { applicationId: 'app-a', userCode: 'u1', request: request as never },
      };
      store.ensureApplication(context);
      store.setQuery('is:open assignee:@me');
      const older = store.loadList(context);
      store.setQuery('is:open');
      const current = store.loadList(context);

      responses[1]?.resolve({ objList: [{ taskId: 'current-task' }], pageDesc: { totalRows: 1 } });
      await current;
      if (settlement === 'response') {
        responses[0]?.resolve({ objList: [], pageDesc: { totalRows: 0 } });
      } else {
        responses[0]?.reject(new Error('obsolete request failed'));
      }
      await older;

      expect(store.getSnapshot()).toMatchObject({
        query: 'is:open',
        rows: [{ taskId: 'current-task' }],
        total: 1,
        loadingList: false,
        error: undefined,
      });
    },
  );
});
