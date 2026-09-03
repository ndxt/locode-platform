import { describe, expect, it, vi } from 'vitest';
import { createAiUsagePlugin } from './plugin';
import {
  AI_USAGE_DETAILS_VIEW_ID,
  AI_USAGE_STATS_VIEW_ID,
  createAiUsageStore,
} from './ai-usage-store';
import {
  aiRequestLogsToCsv,
  buildAiUsageDashboard,
  defaultAiUsageFilters,
  filterAiRequestLogs,
  sortAiRequestDetails,
} from './usage-data';
import type { AiUsageLogRecord } from './types';

describe('editor-plugin-ai-usage', () => {
  it('contributes an activity bar entry, primary panel, and workbench views', () => {
    const plugin = createAiUsagePlugin({
      dataSource: { listLogs: async () => [] },
    });

    expect(plugin.id).toBe('shenbi.plugin.ai-usage');
    expect(plugin.contributes?.activityBarItems).toEqual([
      expect.objectContaining({
        id: 'ai-usage',
        label: 'AI 使用统计',
        order: 120,
        target: { type: 'panel', panelId: 'ai-usage' },
        relatedViewIds: [AI_USAGE_STATS_VIEW_ID, AI_USAGE_DETAILS_VIEW_ID],
      }),
    ]);
    expect(plugin.contributes?.activityBarItems?.[0]?.closeAuxiliaryOnSelect).toBeUndefined();
    expect(plugin.contributes?.primaryPanels).toEqual([
      expect.objectContaining({
        id: 'ai-usage',
        label: 'AI 使用统计',
        order: 60,
      }),
    ]);
    expect(plugin.contributes?.primaryPanels?.[0]?.allowOverflow).toBeUndefined();
    expect(plugin.contributes?.workbenchViews).toEqual([
      expect.objectContaining({
        id: AI_USAGE_STATS_VIEW_ID,
        label: '请求统计',
      }),
      expect.objectContaining({
        id: AI_USAGE_DETAILS_VIEW_ID,
        label: '请求明细',
      }),
    ]);
  });

  it('keeps usage state in a shared store', async () => {
    const records = [logRecord({ id: 'store', provider: 'openai', model: 'gpt-a' })];
    const store = createAiUsageStore({ listLogs: async () => records });
    const seen: string[] = [];
    const unsubscribe = store.subscribe(() => {
      seen.push(store.getSnapshot().loading ? 'loading' : 'ready');
    });

    await store.loadRecords();
    store.setActiveView(AI_USAGE_DETAILS_VIEW_ID);
    store.setFilters((current) => ({ ...current, provider: 'openai' }));
    unsubscribe();

    expect(seen).toContain('loading');
    expect(store.getSnapshot()).toMatchObject({
      records,
      loaded: true,
      activeViewId: AI_USAGE_DETAILS_VIEW_ID,
      filters: expect.objectContaining({ provider: 'openai' }),
    });
  });

  it('deletes usage logs through the optional data source API and reloads records', async () => {
    let records = [
      logRecord({ id: 'delete-a', provider: 'openai', model: 'gpt-a' }),
      logRecord({ id: 'delete-b', provider: 'openai', model: 'gpt-b' }),
      logRecord({ id: 'keep', provider: 'deepseek', model: 'deepseek-a' }),
    ];
    const deleteLogs = vi.fn(async (ids: string[]) => {
      const selected = new Set(ids);
      records = records.filter((record) => !selected.has(record.id));
    });
    const store = createAiUsageStore({
      listLogs: async () => records,
      deleteLogs,
    });

    await store.loadRecords();
    await store.deleteLogs(['delete-a', 'delete-b', 'delete-a']);

    expect(deleteLogs).toHaveBeenCalledTimes(1);
    expect(deleteLogs).toHaveBeenCalledWith(['delete-a', 'delete-b']);
    expect(store.getSnapshot()).toMatchObject({
      deleting: false,
      canDeleteLogs: true,
      records: [expect.objectContaining({ id: 'keep' })],
    });
  });

  it('filters usage logs by range, provider, model, status, and multiplier', () => {
    const filters = {
      ...defaultAiUsageFilters(new Date('2026-05-19T12:00:00.000Z')),
      startDate: '2026-05-01',
      endDate: '2026-05-31',
      provider: 'openai',
      model: 'gpt-a',
      status: 'success',
      multiplier: '0.2',
    };

    expect(
      filterAiRequestLogs(
        [
          logRecord({ id: 'match', provider: 'openai', model: 'gpt-a', creditMultiplier: 0.2 }),
          logRecord({
            id: 'provider',
            provider: 'deepseek',
            model: 'gpt-a',
            creditMultiplier: 0.2,
          }),
          logRecord({ id: 'model', provider: 'openai', model: 'gpt-b', creditMultiplier: 0.2 }),
          logRecord({
            id: 'status',
            provider: 'openai',
            model: 'gpt-a',
            status: 'error',
            creditMultiplier: 0.2,
          }),
          logRecord({ id: 'multiplier', provider: 'openai', model: 'gpt-a', creditMultiplier: 1 }),
          logRecord({
            id: 'range',
            provider: 'openai',
            model: 'gpt-a',
            startedAt: '2026-06-01T00:00:00.000Z',
            creditMultiplier: 0.2,
          }),
        ],
        filters,
      ).map((record) => record.id),
    ).toEqual(['match']);
  });

  it('builds dashboard totals, model slices, trend data, and detail ordering', () => {
    const records = [
      logRecord({
        id: 'later',
        provider: 'openai',
        model: 'gpt-a',
        startedAt: '2026-05-02T08:00:00.000Z',
        inputTokens: 10,
        outputTokens: 5,
        inputCacheTokens: 2,
        inputMissTokens: 8,
        totalTokens: 15,
        credits: 3,
        inputMissCost: 1,
        inputCacheCost: 2,
        outputCost: 3,
        totalCost: 6,
        currency: 'CNY',
        durationMs: 1000,
        firstTokenLatencyMs: 250,
      }),
      logRecord({
        id: 'earlier',
        provider: 'deepseek',
        model: 'deepseek-a',
        startedAt: '2026-05-01T08:00:00.000Z',
        status: 'error',
        inputTokens: 7,
        outputTokens: 0,
        totalTokens: 7,
        credits: 7,
        durationMs: 500,
      }),
    ];

    const dashboard = buildAiUsageDashboard(records);
    expect(dashboard.totals).toMatchObject({
      requestCount: 2,
      successCount: 1,
      errorCount: 1,
      inputTokens: 17,
      inputMissTokens: 15,
      outputTokens: 5,
      inputCacheTokens: 2,
      totalTokens: 22,
      credits: 2,
      costRecordCount: 1,
      inputMissCost: 1,
      inputCacheCost: 2,
      outputCost: 3,
      totalCost: 6,
      currency: 'CNY',
      avgDurationMs: 750,
      avgFirstTokenLatencyMs: 250,
      successRate: 0.5,
    });
    expect(dashboard.modelSlices.map((slice) => slice.requestCount)).toEqual([1, 1]);
    expect(dashboard.trend).toEqual([
      expect.objectContaining({ date: '2026-05-01', requestCount: 1 }),
      expect.objectContaining({ date: '2026-05-02', requestCount: 1 }),
    ]);
    expect(sortAiRequestDetails(records).map((record) => record.id)).toEqual(['later', 'earlier']);
  });

  it('exports only usage metadata to csv', () => {
    const csv = aiRequestLogsToCsv([
      logRecord({
        id: 'csv',
        provider: 'openai',
        model: 'gpt-a',
        inputTokens: 1,
        outputTokens: 2,
        inputCacheTokens: 3,
        inputMissTokens: 0,
        inputMissCost: 0,
        inputCacheCost: 0.000001,
        outputCost: 0.000012,
        totalCost: 0.000013,
        currency: 'CNY',
        pricingMatchedModel: 'gpt-a',
        credits: 0.6,
        creditMultiplier: 0.2,
      }),
    ]);

    expect(csv).toContain('时间,供应商,模型,首字事件时间(s)');
    expect(csv).toContain('非缓存输入 Tokens');
    expect(csv).toContain('非缓存输入费用,缓存输入费用,输出费用,总费用,币种,计费模型');
    expect(csv).toContain('openai,gpt-a');
    expect(csv).toContain('0,2,3,0,0.000001,0.000012,0.000013,CNY,gpt-a');
    expect(csv).toContain('0.2x');
    expect(csv).not.toContain('prompt');
    expect(csv).not.toContain('response');
  });
});

function logRecord(patch: Partial<AiUsageLogRecord>): AiUsageLogRecord {
  return {
    id: 'record',
    startedAt: '2026-05-19T08:00:00.000Z',
    endedAt: '2026-05-19T08:00:01.000Z',
    durationMs: 1000,
    streamed: true,
    status: 'success',
    inputTokens: 0,
    outputTokens: 0,
    inputCacheTokens: 0,
    totalTokens: 0,
    creditMultiplier: 1,
    credits: 0,
    ...patch,
  };
}
