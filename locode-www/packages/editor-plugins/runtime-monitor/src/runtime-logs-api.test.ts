import { describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  getRuntimeApiLog,
  invokeRuntimeSystemLogAction,
  listRuntimeApiLogs,
  readRuntimeLogPage,
} from './runtime-logs-api';

function createContext(
  request = vi.fn().mockResolvedValue({ objList: [], pageDesc: { totalRows: 0 } }),
) {
  const context: PluginContext = {
    backend: { applicationId: 'current-app', topUnit: 'current-tenant', request },
  };
  return { context, request };
}

const EMPTY_FILTERS = {
  optApiId: '',
  beginTime: '',
  endTime: '',
  minDuration: null,
  maxDuration: null,
  result: '',
} as const;
const CURRENT_LOG = {
  logId: 'log-current',
  applicationId: 'current-app',
  topUnit: 'current-tenant',
};

describe('current application runtime logs', () => {
  it('queries every API within the current application without a selected API filter', async () => {
    const { context, request } = createContext();
    await listRuntimeApiLogs(context, EMPTY_FILTERS);
    expect(request).toHaveBeenCalledWith('/dde/log', {
      query: {
        applicationId: 'current-app',
        topUnit: 'current-tenant',
        pageNo: 1,
        pageSize: 20,
        orderBy: 'runBeginTime desc',
      },
    });
  });

  it('uses backend time and execution result fields without inventing log level queries', async () => {
    const { context, request } = createContext();
    await listRuntimeApiLogs(
      context,
      {
        ...EMPTY_FILTERS,
        optApiId: ' api-a ',
        beginTime: '2026-10-01 00:00:00',
        endTime: '2026-10-06 23:59:59',
        result: 'error',
      },
      2,
      50,
    );
    expect(request).toHaveBeenCalledWith('/dde/log', {
      query: {
        applicationId: 'current-app',
        topUnit: 'current-tenant',
        pageNo: 2,
        pageSize: 50,
        orderBy: 'runBeginTime desc',
        optApiId: 'api-a',
        runBeginTime_ge: '2026-10-01 00:00:00',
        runBeginTime_le: '2026-10-06 23:59:59',
        errorPieces_gt: 0,
      },
    });
  });

  it('supports open date ranges through the canonical backend time filters', async () => {
    const { context, request } = createContext();
    await listRuntimeApiLogs(context, { ...EMPTY_FILTERS, beginTime: '2026-10-05 17:00:00' });
    expect(request).toHaveBeenLastCalledWith('/dde/log', {
      query: {
        applicationId: 'current-app',
        topUnit: 'current-tenant',
        pageNo: 1,
        pageSize: 20,
        orderBy: 'runBeginTime desc',
        runBeginTime_ge: '2026-10-05 17:00:00',
      },
    });
    await listRuntimeApiLogs(context, { ...EMPTY_FILTERS, endTime: '2026-10-05 23:59:59' });
    expect(request).toHaveBeenLastCalledWith('/dde/log', {
      query: {
        applicationId: 'current-app',
        topUnit: 'current-tenant',
        pageNo: 1,
        pageSize: 20,
        orderBy: 'runBeginTime desc',
        runBeginTime_le: '2026-10-05 23:59:59',
      },
    });
  });

  it('rejects invalid dates and query-string syntax before making a request', async () => {
    const { context, request } = createContext();
    for (const beginTime of ['2026-02-30 17:00:00', '2026-10-05 17:00:00"] OR *:*']) {
      await expect(listRuntimeApiLogs(context, { ...EMPTY_FILTERS, beginTime })).rejects.toThrow(
        '有效',
      );
    }
    expect(request).not.toHaveBeenCalled();
  });

  it('rejects reversed date ranges', async () => {
    const { context, request } = createContext();
    await expect(
      listRuntimeApiLogs(context, {
        ...EMPTY_FILTERS,
        beginTime: '2026-10-06 17:00:00',
        endTime: '2026-10-05 23:59:59',
      }),
    ).rejects.toThrow('开始时间不能晚于结束时间');
    expect(request).not.toHaveBeenCalled();
  });

  it.each([
    [0, 0, { runDuringTime_ge: 0, runDuringTime_le: 0 }],
    [0, 2147483647, { runDuringTime_ge: 0, runDuringTime_le: 2147483647 }],
    [250, null, { runDuringTime_ge: 250 }],
    [null, 0, { runDuringTime_le: 0 }],
  ])(
    'sends inclusive duration bounds %s through %s in milliseconds',
    async (minDuration, maxDuration, query) => {
      const { context, request } = createContext();
      await listRuntimeApiLogs(context, { ...EMPTY_FILTERS, minDuration, maxDuration });
      expect(request).toHaveBeenCalledWith('/dde/log', {
        query: {
          topUnit: 'current-tenant',
          applicationId: 'current-app',
          pageNo: 1,
          pageSize: 20,
          orderBy: 'runBeginTime desc',
          ...query,
        },
      });
    },
  );

  it.each([-1, 1.5, 2147483648, Number.NaN, Number.POSITIVE_INFINITY])(
    'rejects invalid duration %s before making a request',
    async (duration) => {
      const { context, request } = createContext();
      for (const bound of ['minDuration', 'maxDuration'] as const) {
        await expect(
          listRuntimeApiLogs(context, { ...EMPTY_FILTERS, [bound]: duration }),
        ).rejects.toThrow('整数毫秒');
      }
      expect(request).not.toHaveBeenCalled();
    },
  );

  it('rejects reversed duration bounds before making a request', async () => {
    const { context, request } = createContext();
    await expect(
      listRuntimeApiLogs(context, { ...EMPTY_FILTERS, minDuration: 2, maxDuration: 1 }),
    ).rejects.toThrow('执行时长下限不能大于上限');
    expect(request).not.toHaveBeenCalled();
  });

  it('pins system log filters to the current application and tenant', async () => {
    const { context, request } = createContext();
    await invokeRuntimeSystemLogAction(context, 'list', {
      query: {
        applicationId: 'other-app',
        topUnit: 'other-tenant',
        logLevel: '0',
        optTime_ge: '2026-10-01',
        optTime_lt: '2026-10-07',
        userCode: ' alice ',
        moduleId: 'orders',
        optMethod: 'update',
      },
      page: { pageNo: 3, pageSize: 10 },
    });
    expect(request).toHaveBeenCalledWith('/sys/log', {
      query: {
        applicationId: 'current-app',
        topUnit: 'current-tenant',
        pageNo: 3,
        pageSize: 10,
        logLevel: '0',
        optTime_ge: '2026-10-01',
        optTime_lt: '2026-10-07',
        '(like)userCode_lk': 'alice',
        '(like)moduleId_lk': 'orders',
        '(like)optMethod_lk': 'update',
      },
    });
  });

  it('filters out other applications or tenants from both lists', async () => {
    const { context, request } = createContext();
    request.mockResolvedValue({
      objList: [
        CURRENT_LOG,
        { ...CURRENT_LOG, logId: 'other-app', applicationId: 'other-app' },
        { ...CURRENT_LOG, logId: 'other-tenant', topUnit: 'other-tenant' },
      ],
      pageDesc: { totalRows: 1 },
    });
    expect(await listRuntimeApiLogs(context, EMPTY_FILTERS)).toEqual({
      rows: [CURRENT_LOG],
      total: 1,
    });
    expect(await invokeRuntimeSystemLogAction(context, 'list')).toMatchObject({
      ok: true,
      data: { rows: [CURRENT_LOG], total: 1 },
    });
  });

  it('checks API log ownership before fetching execution step details', async () => {
    const { context, request } = createContext();
    request.mockResolvedValueOnce({ ...CURRENT_LOG, applicationId: 'other-app' });
    await expect(getRuntimeApiLog(context, 'foreign/id')).rejects.toThrow('不属于当前应用');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/dde/log/foreign%2Fid', undefined);
  });

  it('pins file history to its backend API ID even when a filter names another API', async () => {
    const { context, request } = createContext();
    const current = { ...CURRENT_LOG, optApiId: 'bound-api' };
    request.mockResolvedValue({
      objList: [current, { ...CURRENT_LOG, logId: 'foreign-api', optApiId: 'other-api' }],
      pageDesc: { totalRows: 1 },
    });
    expect(
      await listRuntimeApiLogs(
        context,
        {
          ...EMPTY_FILTERS,
          optApiId: 'other-api',
          result: 'success',
          minDuration: 0,
          maxDuration: 500,
        },
        1,
        20,
        'bound-api',
      ),
    ).toEqual({ rows: [current], total: 1 });
    expect(request).toHaveBeenCalledWith('/dde/log', {
      query: {
        applicationId: 'current-app',
        topUnit: 'current-tenant',
        pageNo: 1,
        pageSize: 20,
        orderBy: 'runBeginTime desc',
        optApiId: 'bound-api',
        errorPieces: 0,
        runDuringTime_ge: 0,
        runDuringTime_le: 500,
      },
    });
  });

  it('rejects details from another API before reading steps in a file console', async () => {
    const { context, request } = createContext();
    request.mockResolvedValue({ ...CURRENT_LOG, optApiId: 'other-api' });
    await expect(getRuntimeApiLog(context, 'log-current', 'bound-api')).rejects.toThrow(
      '不属于当前接口',
    );
    expect(request).toHaveBeenCalledTimes(1);
  });

  it('loads API details only after validating application and tenant ownership', async () => {
    const { context, request } = createContext();
    request.mockResolvedValueOnce(CURRENT_LOG).mockResolvedValueOnce([{ stepNo: 1 }]);
    expect(await getRuntimeApiLog(context, 'log-current')).toEqual({
      log: CURRENT_LOG,
      details: [{ stepNo: 1 }],
    });
    expect(request).toHaveBeenLastCalledWith('/dde/log/log-current/details', undefined);
  });

  it('rejects other-application system log details', async () => {
    const { context, request } = createContext();
    request.mockResolvedValue({ ...CURRENT_LOG, applicationId: 'other-app' });
    expect(
      await invokeRuntimeSystemLogAction(context, 'detail', { logId: 'foreign' }),
    ).toMatchObject({
      ok: false,
      reason: '该日志不属于当前应用。',
    });
  });

  it('does not issue broad tenant queries when application scope is missing', async () => {
    const { context, request } = createContext();
    context.backend!.applicationId = '';
    await expect(listRuntimeApiLogs(context, EMPTY_FILTERS)).rejects.toThrow('请先打开');
    expect(await invokeRuntimeSystemLogAction(context, 'list')).toMatchObject({ ok: false });
    expect(request).not.toHaveBeenCalled();
  });

  it('blocks deletes before any backend request', async () => {
    const { context, request } = createContext();
    expect(
      await invokeRuntimeSystemLogAction(context, 'deleteBatch', {
        beginDate: '2026-01-01',
      }),
    ).toMatchObject({ ok: false, reason: '应用运行日志只支持查看。' });
    expect(request).not.toHaveBeenCalled();
  });

  it('preserves real backend totals for wrapped pages', () => {
    expect(
      readRuntimeLogPage({
        code: 0,
        data: {
          objList: [CURRENT_LOG],
          pageDesc: { totalRows: 25000 },
        },
      }),
    ).toEqual({ rows: [CURRENT_LOG], total: 25000 });
  });

  it('surfaces a backend error envelope instead of interpreting a failed ES query as zero logs', async () => {
    const { context, request } = createContext();
    const failure = { code: 601, message: '查询ES失败:Connection is closed', data: null };
    request.mockResolvedValue(failure);
    await expect(listRuntimeApiLogs(context, EMPTY_FILTERS)).rejects.toThrow(failure.message);
    expect(() => readRuntimeLogPage(failure)).toThrow(failure.message);
  });

  it.each(['log', 'details'])('surfaces backend error envelopes when loading %s', async (stage) => {
    const { context, request } = createContext();
    const failure = { code: 601, message: '查询ES失败:Connection is closed' };
    if (stage === 'details') request.mockResolvedValueOnce(CURRENT_LOG);
    request.mockResolvedValue(failure);
    await expect(getRuntimeApiLog(context, 'log-current')).rejects.toThrow(failure.message);
    expect(request).toHaveBeenCalledTimes(stage === 'log' ? 1 : 2);
  });

  it('preserves wrapped success payloads for numeric and serialized zero codes', () => {
    for (const code of [0, '0']) {
      expect(
        readRuntimeLogPage({ code, data: { objList: [CURRENT_LOG], pageDesc: { totalRows: 5 } } }),
      ).toEqual({
        rows: [CURRENT_LOG],
        total: 5,
      });
    }
  });

  it('supports logs without a persisted execution-step document', async () => {
    const { context, request } = createContext();
    request.mockResolvedValueOnce(CURRENT_LOG).mockResolvedValueOnce({ code: 0, data: null });
    expect(await getRuntimeApiLog(context, CURRENT_LOG.logId)).toEqual({
      log: CURRENT_LOG,
      details: [],
    });
  });
});
