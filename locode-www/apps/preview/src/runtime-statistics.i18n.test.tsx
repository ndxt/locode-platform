import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import type { PluginBackendService } from '@shenbi/editor-plugin-api';
import { collectPluginContributes } from '@shenbi/editor-plugin-api';
import { EditorTabs } from '../../../packages/editor-ui/src/ui/EditorTabs';
import { createAiUsagePlugin } from '../../../packages/editor-plugins/ai-usage/src/plugin';
import { createAiUsageStore } from '../../../packages/editor-plugins/ai-usage/src/ai-usage-store';
import { AiUsageStatsView } from '../../../packages/editor-plugins/ai-usage/src/AiUsagePanel';
import { createProjectStatsPlugin } from '../../../packages/editor-plugins/project-stats/src/plugin';
import { createTestCenterInstance } from '../../../packages/editor-plugins/test-center/src/plugin';
vi.stubGlobal(
  'ResizeObserver',
  class {
    observe() {}
    unobserve() {}
    disconnect() {}
  },
);
Object.defineProperty(window, 'matchMedia', {
  writable: true,
  value: () => ({
    matches: false,
    addListener() {},
    removeListener() {},
    addEventListener() {},
    removeEventListener() {},
    dispatchEvent() {
      return false;
    },
  }),
});
vi.mock('@ant-design/charts', () => ({ Line: () => null, Column: () => null, Bar: () => null }));
afterEach(async () => {
  cleanup();
  await changeLanguage('zh-CN');
});
describe('monitoring and test center with real bilingual resources', () => {
  it('preserves AI usage filters and the selected details tab without reloading logs', async () => {
    const listLogs = vi.fn(async () => [
      {
        id: 'request',
        provider: '用户供应商',
        model: '模型原名',
        startedAt: new Date().toISOString(),
        durationMs: 10,
        streamed: false,
        status: 'success' as const,
        inputTokens: 20,
        outputTokens: 30,
        inputCacheTokens: 0,
        totalTokens: 50,
        creditMultiplier: 1,
        credits: 50,
      },
    ]);
    const plugin = createAiUsagePlugin({ dataSource: { listLogs } });
    const view = plugin.contributes!.workbenchViews![0]!;
    const renderer = view.render;
    render(<>{view.render({}, { fileId: 'usage', fileName: '固定统计', viewId: view.id })}</>);
    await waitFor(() => expect(screen.getAllByText('用户供应商').length).toBeGreaterThan(0));
    fireEvent.click(screen.getByRole('tab', { name: '请求明细' }));
    const tab = screen.getByRole('tab', { name: '请求明细' });
    const start = screen.getByLabelText('开始日期');
    fireEvent.change(start, { target: { value: '2026-01-01' } });
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(screen.getByRole('tab', { name: 'Request details' })).toBe(tab);
    expect(tab).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByLabelText('Start date')).toBe(start);
    expect(start).toHaveValue('2026-01-01');
    expect(listLogs).toHaveBeenCalledTimes(1);
    expect(view.render).toBe(renderer);
    expect(view.label).toBe('AI usage statistics');
  });
  it('keeps frontend AI errors live after filter updates and preserves backend diagnostics', async () => {
    const listLogs = vi.fn(async () => {
      throw null;
    });
    const store = createAiUsageStore({ listLogs });
    render(<AiUsageStatsView store={store} />);
    await screen.findByText('读取 AI 使用日志失败');
    await act(async () => {
      store.setPreset('last7Days');
      await changeLanguage('en-US');
    });
    expect(screen.getByText('Failed to load AI usage logs')).toBeInTheDocument();
    expect(listLogs).toHaveBeenCalledTimes(1);
    const opaque = createAiUsageStore({
      listLogs: async () => {
        throw new Error('后台原始诊断');
      },
    });
    await opaque.loadRecords();
    expect(opaque.getSnapshot().error).toBe('后台原始诊断');
  });
  it('updates project statistics chrome without refetching or replacing its contribution', async () => {
    const request = vi.fn(async (path: string) =>
      path === '/pm/issues/stats'
        ? {
            totals: {
              totalCount: 0,
              openCount: 0,
              closedCount: 0,
              unassignedCount: 0,
              mineCount: 0,
            },
            trend: [],
            byType: [],
            byPriority: [],
          }
        : {},
    );
    const plugin = createProjectStatsPlugin();
    const view = plugin.contributes!.workbenchViews![0]!;
    const renderer = view.render;
    render(
      <>
        {view.render(
          {
            backend: {
              applicationId: 'app',
              topUnit: 'tenant',
              request: request as PluginBackendService['request'],
            },
          },
          { fileId: 'stats', fileName: '固定统计', viewId: view.id },
        )}
      </>,
    );
    await screen.findByText(/工件规模、API 运行与开发任务概览/);
    await waitFor(() => expect(request.mock.calls.length).toBeGreaterThan(0));
    await act(async () => {
      await Promise.resolve();
    });
    const calls = request.mock.calls.length;
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(
      screen.getByText(/Overview of artifacts, API runtime, and development tasks/),
    ).toBeInTheDocument();
    expect(request).toHaveBeenCalledTimes(calls);
    expect(view.render).toBe(renderer);
    expect(view.label).toBe('Project statistics');
  });
  it('projects the test suffix while preserving stored names, dirty state, parameters, and store', async () => {
    const instance = createTestCenterInstance();
    const view = instance.plugin.contributes!.workbenchViews![0]!;
    const collected = collectPluginContributes([instance.plugin]);
    expect(collected.workbenchViews?.[0]).toBe(view);
    const getTabLabel = view.getTabLabel!;
    const tab = {
      kind: 'workbench' as const,
      fileId: 'case',
      fileName: '用户接口 · 用例',
      viewId: view.id,
      instanceId: 'user-api',
      params: { targetName: '用户接口', targetFileId: 'user-api' },
      isDirty: true,
    };
    const raw = JSON.stringify(tab);
    const renderIdentity = view.render;
    const getStore = () =>
      (
        instance.plugin.contributes!.primaryPanels![0]!.render({
          environment: {},
          selection: {},
          commands: {},
        }) as React.ReactElement<{ store: unknown }>
      ).props.store;
    const store = getStore();
    render(
      <EditorTabs
        tabs={[tab]}
        activeTabId={tab.fileId}
        workbenchLabelByViewId={{ [view.id]: getTabLabel }}
      />,
    );
    const label = screen.getByText('用户接口 · 用例');
    const element = label.closest('[draggable]');
    await act(async () => {
      await changeLanguage('en-US');
    });
    expect(screen.getByText('用户接口 · Tests').closest('[draggable]')).toBe(element);
    expect(screen.getByText('用户接口 · Tests')).toHaveClass('italic');
    expect(JSON.stringify(tab)).toBe(raw);
    expect(view.render).toBe(renderIdentity);
    expect(view.getTabLabel).toBe(getTabLabel);
    expect(getStore()).toBe(store);
  });
});
