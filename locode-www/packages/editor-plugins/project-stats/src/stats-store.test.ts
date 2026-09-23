import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { createProjectStatsStore } from './stats-store';
import type { ProjectStatsSnapshot } from './types';

type RequestHandler = (
  path: string,
  options?: { query?: Record<string, unknown> },
) => Promise<unknown>;

function createMockContext(request: RequestHandler): PluginContext {
  return {
    backend: {
      applicationId: 'app-1',
      topUnit: 'T1',
      request: (path: string, options?: { query?: Record<string, unknown> }) =>
        request(path, options),
    },
  } as unknown as PluginContext;
}

function createRoutingContext(
  routes: Record<string, unknown | (() => unknown)>,
  failing: string[] = [],
): PluginContext {
  return createMockContext(async (path) => {
    if (failing.includes(path)) {
      throw new Error('backend down');
    }
    const route = routes[path];
    if (route === undefined) {
      return undefined;
    }
    return typeof route === 'function' ? (route as () => unknown)() : route;
  });
}

const SUMMARY = {
  apiCount: 23,
  pageCount: 15,
  flowCount: 7,
  moduleCount: 4,
  weekSum: 88,
  monthSum: 320,
};
const ISSUE_STATS = {
  totals: { totalCount: 100, openCount: 12, closedCount: 88, unassignedCount: 3, mineCount: 5 },
  trend: [{ date: '2026-09-17', created: 2, closed: 1 }],
  byType: [{ key: 'B', value: 6 }],
  byPriority: [{ key: 'H', value: 4 }],
};
const TEST_STATS = {
  statsByTargetId: {
    'target-1': { total: 10, passed: 8, failed: 1, skipped: 1, notRun: 0, targetFileType: 'page' },
  },
};

function defaultRoutes(): Record<string, unknown> {
  return {
    '/dde/log/stats/app-summary': SUMMARY,
    '/dde/info/draft/query': { objList: [], pageDesc: { totalRows: 4 } },
    '/page/info/draft/query': { objList: [], pageDesc: { totalRows: 2 } },
    '/flow/define/draft/query': { objList: [], pageDesc: { totalRows: 1 } },
    '/app/document/app-1/testStats': TEST_STATS,
    '/file/info/stat/application/app-1': { fileCount: 1204, totalSize: 2048 },
    '/pm/issues/stats': ISSUE_STATS,
    '/dde/log/stats/app': [{ runBeginTime: '2026-09-17', successPieces: 30, errorPieces: 2 }],
    '/dde/log/stats/top-active': [{ optApiId: 'api-1', callSum: 40, taskName: '查询用户' }],
    '/dde/log/stats/top-failed': [{ optApiId: 'api-2', callSum: 9, taskName: '导出报表' }],
  };
}

function flushAsync() {
  return new Promise<void>((resolve) => setTimeout(resolve, 0));
}

describe('project-stats store', () => {
  it('deduplicates remounts while slower basics are pending after runtime finishes', async () => {
    let finishSummary!: (value: unknown) => void;
    const summary = new Promise((resolve) => {
      finishSummary = resolve;
    });
    const request = vi.fn(async (path: string) =>
      path === '/dde/log/stats/app-summary' ? summary : defaultRoutes()[path],
    );
    const context = createMockContext(request);
    const store = createProjectStatsStore();
    let finished = false;
    const first = store.load(context).then(() => {
      finished = true;
    });
    await flushAsync();
    expect(store.getSnapshot().loading.runtime).toBe(false);
    expect(finished).toBe(false);
    const second = store.load(context);
    expect(request).toHaveBeenCalledTimes(10);
    finishSummary(SUMMARY);
    await Promise.all([first, second]);
    expect(store.getSnapshot().summary).toEqual(SUMMARY);
    expect(request).toHaveBeenCalledTimes(10);
  });

  it('loads all groups and aggregates test stats by target', async () => {
    const context = createRoutingContext(defaultRoutes());
    const store = createProjectStatsStore();
    const promise = store.load(context);
    await promise;
    await flushAsync();

    const snapshot: ProjectStatsSnapshot = store.getSnapshot();
    expect(snapshot.applicationId).toBe('app-1');
    expect(snapshot.summary).toEqual(SUMMARY);
    expect(snapshot.drafts).toEqual({ apiDrafts: 4, pageDrafts: 2, flowDrafts: 1 });
    expect(snapshot.tests).toEqual(expect.objectContaining({ total: 10, passed: 8, failed: 1 }));
    expect(snapshot.files).toEqual({ fileCount: 1204, totalSize: 2048 });
    expect(snapshot.issues).toEqual(ISSUE_STATS);
    expect(snapshot.trend).toEqual([
      { runBeginTime: '2026-09-17', successPieces: 30, errorPieces: 2 },
    ]);
    expect(snapshot.topActive).toEqual([{ optApiId: 'api-1', callSum: 40, taskName: '查询用户' }]);
    expect(snapshot.topFailed).toEqual([{ optApiId: 'api-2', callSum: 9, taskName: '导出报表' }]);
    expect(snapshot.errors.basics).toBeUndefined();
    expect(snapshot.errors.issues).toBeUndefined();
    expect(snapshot.errors.runtime).toBeUndefined();
  });

  it('isolates group failures: a broken app-summary does not take down issues/runtime', async () => {
    const context = createRoutingContext(defaultRoutes(), ['/dde/log/stats/app-summary']);
    const store = createProjectStatsStore();
    await store.load(context);
    await flushAsync();

    const snapshot = store.getSnapshot();
    expect(snapshot.errors.basics).toBe('backend down');
    expect(snapshot.summary).toBeUndefined();
    expect(snapshot.issues).toEqual(ISSUE_STATS);
    expect(snapshot.topActive.length).toBe(1);
  });

  it('reuses loaded basics across mounts and forces refresh on demand', async () => {
    const request = vi.fn(async (path: string) => {
      const routes = defaultRoutes();
      return routes[path];
    });
    const context = createMockContext(request);
    const store = createProjectStatsStore();

    await store.load(context);
    await flushAsync();
    const firstLoadCalls = request.mock.calls.length;
    expect(firstLoadCalls).toBe(10);

    // 已加载过：再次 load（如主区页面与侧栏面板分别挂载）不重复请求。
    await store.load(context);
    await flushAsync();
    expect(request).toHaveBeenCalledTimes(firstLoadCalls);

    await store.load(context, { force: true });
    await flushAsync();
    expect(request).toHaveBeenCalledTimes(firstLoadCalls * 2);
  });

  it('switching the trend range only reloads the runtime group', async () => {
    const request = vi.fn(async (path: string, options?: { query?: Record<string, unknown> }) => {
      const routes = defaultRoutes();
      if (path === '/dde/log/stats/app' && options?.query?.statType === 'month') {
        return [{ runBeginTime: '2026-09-01', successPieces: 300, errorPieces: 20 }];
      }
      return routes[path];
    });
    const context = createMockContext(request);
    const store = createProjectStatsStore();

    await store.load(context);
    await flushAsync();
    const afterLoadCalls = request.mock.calls.length;

    await store.loadRuntime(context, 'month');
    await flushAsync();

    const snapshot = store.getSnapshot();
    expect(snapshot.statType).toBe('month');
    expect(snapshot.trend).toEqual([
      { runBeginTime: '2026-09-01', successPieces: 300, errorPieces: 20 },
    ]);
    // 只重拉了 runtime 三条（趋势 + 两个 Top 榜），basics/issues 不重复请求。
    expect(request.mock.calls.length).toBe(afterLoadCalls + 3);
    expect(request.mock.calls[afterLoadCalls][1]?.query).toMatchObject({ statType: 'month' });
  });
});
