import { describe, expect, it, vi } from 'vitest';
import { CapabilityStore } from './capability-store';

const scope = { userCode: 'A', topUnit: 'tenant', applicationId: 'app', loginEpoch: '1' };
const tool = (id: string, effect = 'read') => ({
  title: id,
  description: '',
  _meta: {
    optApiId: id,
    topUnit: 'tenant',
    applicationId: 'app',
    definitionDigest: 'a'.repeat(64),
    execution: { effect },
  },
});
const page = (tools: unknown[], nextCursor?: string) =>
  Response.json({ code: 0, data: { tools, nextCursor } });

describe('application capability memory cache', () => {
  it('retains distinct requested statistics when a leading clause only preserves approval filters', async () => {
    const entries = [
      {
        ...tool('review-detail'),
        title: '申请审批办理详情',
        description: '申请状态和产品数据说明',
      },
      { ...tool('states'), title: '申请单状态分布统计' },
      { ...tool('dimension'), title: '部门或产品申请量统计' },
      { ...tool('daily'), title: '每日申请量统计' },
      { ...tool('generic-a'), title: '部门统计', description: '日期单位口径状态真实数据' },
      { ...tool('generic-b'), title: '部门统计边界', description: '日期单位口径状态真实数据' },
      { ...tool('list'), title: '我的申请查询' },
    ];
    const store = new CapabilityStore(
      scope,
      vi.fn<typeof fetch>().mockResolvedValue(page(entries)),
    );
    const question =
      '保持7月的日期与全部审批状态，把统计维度改成产品并画条形图；另外查询同一期间的每日申请量并画折线图。请分别查询真实数据，说明单位和口径。';
    const candidates = (await store.candidates(question)).slice(0, 4).map((item) => item.optApiId);
    expect(candidates).toContain('dimension');
    expect(candidates).toContain('daily');
    expect(candidates[0]).not.toBe('review-detail');
  });
  it('keeps statistical queries ahead of writes when approval is a query condition', async () => {
    const store = new CapabilityStore(
      scope,
      vi.fn<typeof fetch>().mockResolvedValue(
        page([
          { ...tool('approve', 'write'), title: '申请审批通过' },
          { ...tool('reject', 'write'), title: '申请审批驳回' },
          { ...tool('stats'), title: '部门申请量统计', description: '按日期及审批状态统计' },
        ]),
      ),
    );
    expect((await store.candidates('统计我按部门的申请量，所有审批状态', 'all'))[0]?.optApiId).toBe(
      'stats',
    );
    expect((await store.candidates('审批通过这条申请', 'all'))[0]?.optApiId).toBe('approve');
  });
  it('keeps creation APIs and entry pages ahead of lists and approval for a new request', async () => {
    const apis = [
      {
        ...tool('a-detail'),
        title: '出库申请审批办理详情',
        description: '帮我办理出库申请前的详情',
      },
      { ...tool('b-query'), title: '我的出库申请查询' },
      { ...tool('c-reject', 'write'), title: '出库申请审批驳回' },
      { ...tool('d-approve', 'write'), title: '出库申请审批通过' },
      { ...tool('z-save', 'write'), title: '出库申请保存草稿' },
      { ...tool('expense-save', 'write'), title: '报销申请保存草稿' },
    ];
    const pages = [
      { pageId: 'list', title: '我的出库申请' },
      { pageId: 'approval', title: '出库申请审批办理' },
      { pageId: 'entry', title: '出库申请录入' },
    ].map((row) => ({
      ...row,
      applicationId: 'app',
      topUnit: 'tenant',
      definitionDigest: 'b'.repeat(64),
    }));
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const path = String(url);
      if (path.includes('/modules/')) return Response.json({ code: 0, data: [] });
      if (path.includes('/page/meta/'))
        return Response.json({
          code: 0,
          data: {
            applicationId: 'app',
            topUnit: 'tenant',
            entries: pages,
            hasMore: false,
          },
        });
      if (path.includes('/userTasks')) return Response.json({ code: 0, data: { objList: [] } });
      return page(apis);
    });
    const store = new CapabilityStore(scope, fetcher);
    const question = '我要申请 5 台电视机 和 1 台电脑 出库，请帮我办理';
    expect((await store.candidates(question, 'all'))[0]?.optApiId).toBe('z-save');
    expect(
      (await store.candidates('销售部门想申请 5 升汽油和 20 升柴油出库，请帮我办理', 'all'))[0]
        ?.optApiId,
    ).toBe('z-save');
    expect((await store.navigationCandidates(question))[0]).toEqual({
      source: 'page',
      id: 'entry',
    });
    expect((await store.candidates('查一下我7月份的出库申请', 'all'))[0]?.optApiId).toBe('b-query');
    expect(
      (await store.candidates('审批通过这条出库申请', 'all')).slice(0, 3).map((t) => t.optApiId),
    ).not.toContain('z-save');
    expect((await store.candidates('我要申请差旅报销，请帮我办理', 'all'))[0]?.optApiId).toBe(
      'expense-save',
    );
    expect(
      (
        await store.candidates(
          '销售部门想申请5升汽油出库，取货人查询验收员，请准备保存草稿卡片',
          'all',
        )
      )[0]?.optApiId,
    ).toBe('z-save');
    // Ranking never makes a write API executable as a read tool.
    expect((await store.candidates(question)).map((t) => t.optApiId)).not.toContain('z-save');
  });

  it('discovers pages and menus independently and keeps scoped pages after menu removal', async () => {
    let menuVisible = true;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const path = String(url);
      const data = path.includes('/modules/')
        ? menuVisible
          ? [
              {
                moduleId: 'menu1',
                moduleType: 'O',
                isInToolbar: true,
                pageCode: 'p1',
                moduleName: '项目',
              },
            ]
          : []
        : path.includes('/page/meta/')
          ? {
              applicationId: 'app',
              topUnit: 'tenant',
              entries: [
                {
                  pageId: 'p1',
                  applicationId: 'app',
                  topUnit: 'tenant',
                  title: '项目',
                  aliases: ['工程资料'],
                  definitionDigest: 'a'.repeat(64),
                },
              ],
              hasMore: false,
            }
          : { objList: [] };
      return Response.json({ code: 0, data });
    });
    const store = new CapabilityStore(scope, fetcher);
    expect(await store.navigationCandidates('工程资料')).toEqual(
      expect.arrayContaining([
        { source: 'page', id: 'p1' },
        { source: 'menu', id: 'menu1' },
      ]),
    );
    menuVisible = false;
    store.invalidate();
    expect(await store.navigationCandidates('工程资料')).toEqual([{ source: 'page', id: 'p1' }]);
  });

  it('exposes only the current user’s active tasks in this application as navigation targets', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const path = String(url);
      if (path.includes('/sys/auth/modules/')) return Response.json({ code: 0, data: [] });
      if (path.includes('/page/meta/entries'))
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', entries: [], hasMore: false },
        });
      if (path.includes('/flow/task/userTasks'))
        return Response.json({
          code: 0,
          data: {
            objList: [
              {
                userCode: 'A',
                applicationId: 'app',
                nodeType: 'C',
                nodeInstId: 'task-current',
                optApiId: 'approve-current',
                flowOptName: '出库申请审批',
                nodeName: '审批',
              },
              {
                userCode: 'B',
                applicationId: 'app',
                nodeType: 'C',
                nodeInstId: 'task-other-user',
                optApiId: 'approve-other-user',
              },
              {
                userCode: 'A',
                applicationId: 'other-app',
                nodeType: 'C',
                nodeInstId: 'task-other-app',
                optApiId: 'approve-other-app',
              },
              {
                userCode: 'A',
                applicationId: 'app',
                nodeType: 'F',
                nodeInstId: 'task-completed',
                optApiId: 'approve-completed',
              },
              {
                userCode: 'A',
                applicationId: 'app',
                nodeType: 'C',
                nodeInstId: 'task-without-api',
              },
            ],
          },
        });
      return Response.json({ code: 0, data: [] });
    });
    const store = new CapabilityStore(scope, fetcher);

    expect(await store.navigationCandidates('查看我的待办')).toEqual([
      { source: 'task', id: 'task-current' },
    ]);

    const taskRequest = fetcher.mock.calls.find(([url]) =>
      String(url).includes('/flow/task/userTasks'),
    );
    expect(taskRequest).toBeDefined();
    const query = new URL(String(taskRequest?.[0]), 'https://local.invalid').searchParams;
    expect(query.get('applicationId')).toBe('app');
    expect(query.get('userCode')).toBe('A');
  });

  it('keeps an explicitly named personal task ahead of similarly titled pages', async () => {
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      if (String(url).includes('/page/meta/entries')) {
        const entries = Array.from({ length: 4 }, (_, i) => ({
          applicationId: 'app',
          topUnit: 'tenant',
          pageId: `page-${i}`,
          title: '采购待办办理页',
          definitionDigest: 'a'.repeat(64),
        }));
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', entries, hasMore: false },
        });
      }
      if (String(url).includes('/flow/task/userTasks')) {
        const objList = ['PO-52', 'PO-520'].map((reference) => ({
          applicationId: 'app',
          userCode: 'A',
          nodeType: 'C',
          optApiId: 'bound-page',
          nodeInstId: `task-${reference}`,
          flowOptName: reference,
          nodeName: '一审',
        }));
        return Response.json({ code: 0, data: { objList } });
      }
      return Response.json({ code: 0, data: [] });
    });
    const store = new CapabilityStore(scope, fetcher);
    const ranked = await store.navigationCandidates('请打开采购单号 po-520 的待办办理页');
    expect(ranked[0]).toEqual({ source: 'task', id: 'task-PO-520' });
    expect(ranked.slice(0, 3)).toContainEqual({ source: 'page', id: 'page-0' });
    expect((await store.navigationCandidates('打开采购待办办理页'))[0]?.source).toBe('page');
  });

  it('continues past empty projected pages and refuses an incomplete or foreign catalog', async () => {
    let foreign = false;
    let fail = false;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const path = String(url);
      if (path.includes('/modules/')) return Response.json({ code: 0, data: [] });
      if (path.includes('/userTasks')) return Response.json({ code: 0, data: { objList: [] } });
      const next = new URL(path, 'https://local.invalid').searchParams.get('pageNo') === '2';
      if (next && fail) return new Response('', { status: 503 });
      return Response.json({
        code: 0,
        data: {
          applicationId: foreign ? 'other' : 'app',
          topUnit: 'tenant',
          entries: next
            ? [
                {
                  pageId: 'p',
                  title: '项目',
                  applicationId: 'app',
                  topUnit: 'tenant',
                  definitionDigest: 'a'.repeat(64),
                },
              ]
            : [],
          hasMore: !next,
          nextPage: next ? null : 2,
        },
      });
    });
    const store = new CapabilityStore(scope, fetcher);
    expect(await store.navigationCandidates('项目')).toEqual([{ source: 'page', id: 'p' }]);
    fail = true;
    store.invalidate();
    await expect(store.navigationCandidates('项目')).rejects.toThrow('暂不可用');
    fail = false;
    foreign = true;
    store.invalidate();
    await expect(store.navigationCandidates('项目')).rejects.toThrow('响应不完整');
  });

  it('coalesces directory reads and refreshes tasks independently at 0, 3, 12 and 16 minutes', async () => {
    let now = 0;
    const reads = { api: 0, menu: 0, page: 0, task: 0 };
    const fetcher = vi.fn<typeof fetch>(async (url) => {
      const path = String(url);
      if (path.includes('/dde/')) return page([tool(`api-${++reads.api}`)]);
      if (path.includes('/modules/')) {
        reads.menu++;
        return Response.json({ code: 0, data: [] });
      }
      if (path.includes('/page/meta/')) {
        reads.page++;
        return Response.json({
          code: 0,
          data: { applicationId: 'app', topUnit: 'tenant', entries: [], hasMore: false },
        });
      }
      return Response.json({
        code: 0,
        data: {
          objList: [
            {
              applicationId: 'app',
              userCode: 'A',
              nodeType: 'C',
              optApiId: 'action',
              nodeInstId: `task-${++reads.task}`,
            },
          ],
        },
      });
    });
    const store = new CapabilityStore(scope, fetcher, () => now);
    for (const [index, minute] of [0, 3, 12, 16].entries()) {
      now = minute * 60_000;
      const [api, first, second] = await Promise.all([
        store.load(),
        store.navigationCandidates('待办'),
        store.navigationCandidates('入口'),
      ]);
      const stableReads = minute < 15 ? 1 : 2;
      expect(api[0]?.optApiId).toBe(`api-${stableReads}`);
      expect(first).toEqual([{ source: 'task', id: `task-${index + 1}` }]);
      expect(second).toEqual(first);
      expect(reads).toEqual({
        api: stableReads,
        menu: stableReads,
        page: stableReads,
        task: index + 1,
      });
    }
  });

  it('retries an expired task source without reusing its old rows or reloading pages and menus', async () => {
    let now = 0;
    let taskReads = 0;
    const fetcher = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes('/userTasks')) {
        taskReads++;
        if (taskReads === 2) return new Response('', { status: 503 });
        return Response.json({
          code: 0,
          data: {
            objList: [
              {
                applicationId: 'app',
                userCode: 'A',
                nodeType: 'C',
                optApiId: 'action',
                nodeInstId: `task-${taskReads}`,
              },
            ],
          },
        });
      }
      return Response.json({
        code: 0,
        data: String(url).includes('/modules/')
          ? []
          : { applicationId: 'app', topUnit: 'tenant', entries: [], hasMore: false },
      });
    });
    const store = new CapabilityStore(scope, fetcher, () => now);
    expect(await store.navigationCandidates('待办')).toEqual([{ source: 'task', id: 'task-1' }]);
    now = 60_000;
    await expect(store.navigationCandidates('待办')).rejects.toThrow('暂不可用');
    expect(await store.navigationCandidates('待办')).toEqual([{ source: 'task', id: 'task-3' }]);
    expect(fetcher).toHaveBeenCalledTimes(5);
  });

  it('searches large page catalogs by keyword without caching the truncated full list', async () => {
    let now = 0;
    let fullReads = 0;
    let searchReads = 0;
    let menuReads = 0;
    let taskReads = 0;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const path = String(url);
      if (path.includes('/modules/')) {
        menuReads++;
        return Response.json({ code: 0, data: [] });
      }
      if (path.includes('/userTasks')) {
        taskReads++;
        return Response.json({ code: 0, data: { objList: [] } });
      }
      const query = new URL(path, 'https://local.invalid').searchParams;
      const searching = query.has('keyword');
      if (searching) searchReads++;
      else fullReads++;
      return Response.json({
        code: 0,
        data: {
          applicationId: 'app',
          topUnit: 'tenant',
          entries: searching
            ? [
                {
                  pageId: 'matched',
                  applicationId: 'app',
                  topUnit: 'tenant',
                  title: 'Project',
                  definitionDigest: 'a'.repeat(64),
                },
              ]
            : [],
          hasMore: !searching,
          nextPage: searching ? null : Number(query.get('pageNo')) + 1,
        },
      });
    });
    const store = new CapabilityStore(scope, fetcher, () => now);
    expect(await store.navigationCandidates('Project')).toEqual([
      { source: 'page', id: 'matched' },
    ]);
    expect(fullReads).toBe(20);
    await store.navigationCandidates('Project Accounting');
    now = 12 * 60_000;
    await store.navigationCandidates('Project Accounting');
    expect({ fullReads, searchReads, menuReads, taskReads }).toEqual({
      fullReads: 20,
      searchReads: 2,
      menuReads: 1,
      taskReads: 2,
    });
    now = 16 * 60_000;
    await store.navigationCandidates('Project Accounting');
    expect({ fullReads, searchReads, menuReads, taskReads }).toEqual({
      fullReads: 40,
      searchReads: 4,
      menuReads: 2,
      taskReads: 3,
    });
  });
  it('retrieves purpose and alternate names from authorized menu descriptions without merging equal titles', async () => {
    const menus = Array.from({ length: 8 }, (_, index) => ({
      moduleId: `menu-${index}`,
      moduleType: 'O',
      isInToolbar: 'T',
      moduleName: '办理入口',
      pageCode: `page-${index}`,
      moduleDesc: index >= 6 ? '领油、申请领用油料' : '归档查阅',
    }));
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) =>
      Response.json({
        code: 0,
        data: String(url).includes('/modules/')
          ? menus
          : String(url).includes('/page/meta/')
            ? { applicationId: 'app', topUnit: 'tenant', entries: [], hasMore: false }
            : { objList: [] },
      }),
    );
    const store = new CapabilityStore(scope, fetcher);
    const candidates = await store.navigationCandidates('申请领用油料');
    expect(candidates.slice(0, 2)).toEqual([
      { source: 'menu', id: 'menu-6' },
      { source: 'menu', id: 'menu-7' },
    ]);
    expect(
      candidates.every((candidate) => Object.keys(candidate).sort().join(',') === 'id,source'),
    ).toBe(true);
    menus[6]!.isInToolbar = 'F';
    store.invalidate();
    expect(await store.navigationCandidates('领油')).not.toContainEqual({
      source: 'menu',
      id: 'menu-6',
    });
  });
  it('distinguishes permission rejection and backend errors from a malformed catalog', async () => {
    for (const code of [401, 403]) {
      const fetcher = vi
        .fn<typeof fetch>()
        .mockResolvedValue(Response.json({ code, message: 'internal detail' }));
      await expect(new CapabilityStore(scope, fetcher).load()).rejects.toThrow('访问被拒绝');
    }
    await expect(
      new CapabilityStore(
        scope,
        vi
          .fn<typeof fetch>()
          .mockResolvedValue(Response.json({ code: 700, message: 'internal detail' })),
      ).load(),
    ).rejects.toThrow('错误码 700');
    await expect(
      new CapabilityStore(
        scope,
        vi.fn<typeof fetch>().mockResolvedValue(Response.json({ code: 0, data: {} })),
      ).load(),
    ).rejects.toThrow('响应不完整');
    expect(
      await new CapabilityStore(scope, vi.fn<typeof fetch>().mockResolvedValue(page([]))).load(),
    ).toEqual([]);
  });
  it('searches large catalogs by authorized keywords without retaining a partial full catalog', async () => {
    let sequence = 0;
    let revoked = false;
    const fetcher = vi.fn<typeof fetch>().mockImplementation(async (url) => {
      const query = new URL(String(url), 'https://test.invalid').searchParams;
      if (query.has('keyword'))
        return revoked ? new Response('', { status: 403 }) : page([tool('matched')]);
      return page([tool(`partial-${++sequence}`)], `cursor-${sequence}`);
    });
    const store = new CapabilityStore(scope, fetcher);
    expect(await store.candidates('库存')).toEqual([
      { optApiId: 'matched', definitionDigest: 'a'.repeat(64) },
    ]);
    expect(sequence).toBe(20);
    await store.candidates('库存');
    expect(fetcher).toHaveBeenCalledTimes(21);
    revoked = true;
    store.invalidate();
    await expect(store.candidates('库存')).rejects.toThrow('访问被拒绝');
  });

  it('merges concurrent loads, follows pagination and refreshes after TTL', async () => {
    let now = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([tool('read')], 'read'))
      .mockResolvedValueOnce(page([tool('write', 'write'), tool('unknown', 'unknown')]))
      .mockResolvedValueOnce(page([tool('new')]));
    const store = new CapabilityStore(scope, fetcher, () => now);
    const [first, second] = await Promise.all([store.candidates('read'), store.candidates('read')]);
    expect(first).toEqual(second);
    expect(first.map((t) => t.optApiId)).toEqual(['read']);
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(fetcher.mock.calls[0]?.[1]?.cache).toBe('no-store');
    await store.load();
    expect(fetcher).toHaveBeenCalledTimes(2);
    now = 15 * 60_000;
    expect((await store.load()).map((t) => t.optApiId)).toEqual(['new']);
  });

  it('drops late responses after identity invalidation and keeps the new request', async () => {
    let finish!: (response: Response) => void;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            finish = resolve;
          }),
      )
      .mockResolvedValueOnce(page([tool('new')]));
    const store = new CapabilityStore(scope, fetcher);
    const pending = store.load();
    store.invalidate();
    const fresh = store.load();
    finish(page([tool('old')]));
    await expect(pending).rejects.toThrow('状态已变化');
    expect((await fresh)[0]?.optApiId).toBe('new');
    expect((await store.load())[0]?.optApiId).toBe('new');
  });

  it('ignores a late task when an invalidation has already refreshed the navigation sources', async () => {
    let release!: (response: Response) => void;
    let taskReads = 0;
    const tasks = (id: string) =>
      Response.json({
        code: 0,
        data: {
          objList: [
            {
              applicationId: 'app',
              userCode: 'A',
              nodeType: 'C',
              optApiId: 'action',
              nodeInstId: id,
            },
          ],
        },
      });
    const fetcher = vi.fn<typeof fetch>(async (url) => {
      if (String(url).includes('/userTasks')) {
        if (++taskReads === 1)
          return new Promise<Response>((resolve) => {
            release = resolve;
          });
        return tasks('current');
      }
      return Response.json({
        code: 0,
        data: String(url).includes('/modules/')
          ? []
          : { applicationId: 'app', topUnit: 'tenant', entries: [], hasMore: false },
      });
    });
    const store = new CapabilityStore(scope, fetcher);
    const old = store.navigationCandidates('待办');
    store.invalidate();
    const fresh = await store.navigationCandidates('待办');
    release(tasks('old'));
    await expect(old).rejects.toThrow('状态已变化');
    expect(fresh).toEqual([{ source: 'task', id: 'current' }]);
    expect(await store.navigationCandidates('待办')).toEqual(fresh);
    expect(taskReads).toBe(2);
  });

  it('never falls back to expired data or a partially loaded catalog', async () => {
    let now = 0;
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([tool('old')]))
      .mockResolvedValueOnce(page([tool('partial')], 'cursor'))
      .mockResolvedValueOnce(new Response('', { status: 403 }))
      .mockResolvedValueOnce(page([]));
    const store = new CapabilityStore(scope, fetcher, () => now);
    await store.load();
    now = 15 * 60_000 + 1;
    await expect(store.candidates('x')).rejects.toThrow('访问被拒绝');
    expect(await store.candidates('x')).toEqual([]);
  });

  it('rejects cross-application metadata, duplicate IDs and looping pagination', async () => {
    const bad = tool('bad');
    bad._meta.applicationId = 'other';
    await expect(
      new CapabilityStore(scope, vi.fn<typeof fetch>().mockResolvedValue(page([bad]))).load(),
    ).rejects.toThrow('标识无效');
    await expect(
      new CapabilityStore(
        scope,
        vi.fn<typeof fetch>().mockResolvedValue(page([tool('a'), tool('a')])),
      ).load(),
    ).rejects.toThrow('标识无效');
    const fetcher = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(page([tool('a')], 'cursor'))
      .mockResolvedValueOnce(page([tool('b')], 'cursor'));
    await expect(new CapabilityStore(scope, fetcher).load()).rejects.toThrow('分页无效');
  });
});
