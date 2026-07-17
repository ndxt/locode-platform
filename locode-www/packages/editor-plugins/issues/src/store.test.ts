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
});
