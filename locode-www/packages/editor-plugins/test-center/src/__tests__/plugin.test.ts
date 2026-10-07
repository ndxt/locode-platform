import React from 'react';
import type { PluginContext, SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { TestCenterStore } from '../test-center-store';
import type { TestCaseDraft, TestRunResult, TestTargetFile } from '../types';

const loadTestTargetTreeMock = vi.hoisted(() => vi.fn());
const loadEmbeddedTestCasesMock = vi.hoisted(() => vi.fn());
const saveTestCaseStatsForTargetMock = vi.hoisted(() => vi.fn());

vi.mock('@shenbi/monaco-tools', () => ({
  MonacoContent: () => null,
}));

vi.mock('../file-tree', async (importActual) => ({
  ...(await importActual<typeof import('../file-tree')>()),
  loadTestTargetTree: loadTestTargetTreeMock,
}));

vi.mock('../storage', async (importActual) => ({
  ...(await importActual<typeof import('../storage')>()),
  loadEmbeddedTestCases: loadEmbeddedTestCasesMock,
  saveTestCaseStatsForTarget: saveTestCaseStatsForTargetMock,
}));

import {
  TEST_CENTER_ACTIVITY_ITEM_ID,
  TEST_CENTER_PRIMARY_PANEL_ID,
  TEST_CENTER_RUN_TARGETS_COMMAND_ID,
  TEST_CENTER_WORKBENCH_VIEW_ID,
  createTestCenterPlugin,
  createTestCenterInstance,
} from '../plugin';
import { buildTestCenterOpenViewPayload, resolveTestCenterNodeStats } from '../TestCenterPanel';

function createContext(execute = vi.fn(async () => undefined)): PluginContext {
  return { commands: { execute } } as unknown as PluginContext;
}

function createSidebarContext(execute = vi.fn(async () => undefined)): SidebarTabRenderContext {
  return {
    environment: {
      pluginContext: createContext(execute),
    },
  } as unknown as SidebarTabRenderContext;
}

function getPluginStore(instance: ReturnType<typeof createTestCenterInstance>): TestCenterStore {
  const rendered = instance.plugin.contributes?.primaryPanels?.[0]?.render(createSidebarContext());
  expect(React.isValidElement(rendered)).toBe(true);
  return (rendered as React.ReactElement<{ store: TestCenterStore }>).props.store;
}

function createCase(target: TestTargetFile, patch: Partial<TestCaseDraft> = {}): TestCaseDraft {
  return {
    caseId: 'case-1',
    applicationId: 'app-1',
    targetFileId: target.id,
    targetFileType: target.fileType,
    targetPath: target.path,
    name: '查询用例',
    enabled: true,
    source: 'ai',
    tags: [],
    content: { kind: 'api-static', checks: ['graph', 'ports'] },
    ...patch,
  };
}

function failedRunResult(): TestRunResult {
  return {
    status: 'failed',
    duration: 12,
    error: '端口连线错误',
    logs: [{ level: 'error', message: 'edge_start_body: 来源端口应为 request', timestamp: 't1' }],
    requestLogs: [],
    assertionResults: [
      {
        name: '端口连线',
        passed: false,
        message: '来源端口错误',
        actual: 'success',
        expected: 'request',
      },
    ],
  };
}

async function waitUntil(predicate: () => boolean): Promise<void> {
  const startedAt = Date.now();
  while (!predicate()) {
    if (Date.now() - startedAt > 1000) {
      throw new Error('Timed out waiting for condition');
    }
    await new Promise((resolve) => setTimeout(resolve, 0));
  }
}

describe('test center plugin', () => {
  it('shares its primary panel store with the workbench and routes run commands to the test center', async () => {
    const instance = createTestCenterInstance();
    const { plugin } = instance;
    const tree = plugin.contributes?.primaryPanels?.[0]?.render(
      createSidebarContext(),
    ) as React.ReactElement<{
      store: TestCenterStore;
    }>;
    const view = plugin.contributes?.workbenchViews?.[0]?.render(createContext(), {
      fileId: 'test',
      fileName: '测试',
      viewId: 'test-center',
    }) as React.ReactElement<{ store: TestCenterStore }>;
    expect(tree.props.store).toBe(view.props.store);
    loadTestTargetTreeMock.mockResolvedValue({ tree: [], targets: [] });
    const execute = vi.fn(async () => undefined);
    await plugin.contributes?.commands?.[0]?.execute(createContext(execute), {
      targetIds: [],
      waitForCompletion: false,
    });
    expect(execute).toHaveBeenCalledWith('workbench.openPrimaryPanel', {
      panelId: TEST_CENTER_PRIMARY_PANEL_ID,
    });
  });
  beforeEach(() => {
    loadTestTargetTreeMock.mockReset();
    loadEmbeddedTestCasesMock.mockReset();
    saveTestCaseStatsForTargetMock.mockReset();
    saveTestCaseStatsForTargetMock.mockResolvedValue(true);
  });

  it('registers an independent test center navigation item and panel for its workbench tabs', () => {
    const plugin = createTestCenterPlugin();
    expect(plugin.contributes?.activityBarItems).toHaveLength(1);
    expect(plugin.contributes?.activityBarItems?.[0]).toMatchObject({
      id: TEST_CENTER_ACTIVITY_ITEM_ID,
      order: 91,
      section: 'main',
      target: {
        type: 'workbenchMode',
        modeId: 'ide',
        panelId: TEST_CENTER_PRIMARY_PANEL_ID,
      },
      relatedViewIds: [TEST_CENTER_WORKBENCH_VIEW_ID],
    });
    expect(plugin.contributes?.primaryPanels).toHaveLength(1);
    expect(plugin.contributes?.primaryPanels?.[0]).toMatchObject({
      id: TEST_CENTER_PRIMARY_PANEL_ID,
      modeId: 'ide',
      keepAlive: true,
    });
    expect(plugin.contributes?.workbenchViews?.[0]?.id).toBe(TEST_CENTER_WORKBENCH_VIEW_ID);
  });

  it('opens the test center panel and workbench and starts a global target run', async () => {
    const target: TestTargetFile = {
      id: 'api-1',
      name: '空白证查询',
      fileType: 'api',
      path: '/空白证查询.api.json',
    };
    const testCase = createCase(target);
    loadTestTargetTreeMock.mockResolvedValue({ tree: [], targets: [target] });
    loadEmbeddedTestCasesMock.mockResolvedValue([testCase]);
    const instance = createTestCenterInstance();
    const { plugin } = instance;
    const store = getPluginStore(instance);
    const execute = vi.fn(async () => undefined);
    const command = plugin.contributes?.commands?.find(
      (item) => item.id === TEST_CENTER_RUN_TARGETS_COMMAND_ID,
    );

    expect(command).toBeTruthy();
    const result = (await command?.execute(createContext(execute), {
      targetIds: ['api-1'],
      waitForCompletion: false,
    })) as { status: string };

    expect(execute).toHaveBeenCalledWith('workbench.openPrimaryPanel', {
      panelId: TEST_CENTER_PRIMARY_PANEL_ID,
    });
    expect(execute).toHaveBeenCalledWith(
      'workbench.openView',
      expect.objectContaining({ instanceId: 'api-1', activate: true }),
    );
    expect(store.getState().globalRun).toMatchObject({
      status: 'running',
      targetIds: ['api-1'],
      currentTargetId: 'api-1',
      total: 1,
      targetEnabledCounts: { 'api-1': 1 },
    });
    expect(result.status).toBe('running');
  });

  it('waits for a target run and returns compact failure details', async () => {
    const target: TestTargetFile = {
      id: 'api-1',
      name: '空白证查询',
      fileType: 'api',
      path: '/空白证查询.api.json',
    };
    const testCase = createCase(target, { caseId: 'case-fail', name: '端口检查' });
    loadTestTargetTreeMock.mockResolvedValue({ tree: [], targets: [target] });
    loadEmbeddedTestCasesMock.mockResolvedValue([testCase]);
    const instance = createTestCenterInstance();
    const { plugin } = instance;
    const store = getPluginStore(instance);
    const command = plugin.contributes?.commands?.find(
      (item) => item.id === TEST_CENTER_RUN_TARGETS_COMMAND_ID,
    );

    const pending = Promise.resolve(
      command?.execute(createContext(), { targetIds: ['api-1'], timeoutMs: 1000 }),
    ) as Promise<{
      status: string;
      totals: { failed: number };
      failures: Array<{ caseId?: string; error?: string; assertionResults?: unknown[] }>;
    }>;
    await waitUntil(() => store.getState().globalRun.status === 'running');

    store.setResult('case-fail', failedRunResult());
    store.completeGlobalRunCase('api-1:case-fail', 'failed');
    store.completeGlobalRunTarget('api-1');

    const result = await pending;

    expect(result.status).toBe('completed');
    expect(result.totals.failed).toBe(1);
    expect(result.failures).toHaveLength(1);
    expect(result.failures[0]).toMatchObject({
      targetFileId: 'api-1',
      targetName: '空白证查询',
      caseId: 'case-fail',
      caseName: '端口检查',
      error: '端口连线错误',
    });
    expect(result.failures[0]?.assertionResults).toHaveLength(1);
  });

  it('does not change navigation when running without activation', async () => {
    const target: TestTargetFile = { id: 'api-1', name: '查询', fileType: 'api' };
    loadTestTargetTreeMock.mockResolvedValue({ tree: [], targets: [target] });
    loadEmbeddedTestCasesMock.mockResolvedValue([createCase(target)]);
    const instance = createTestCenterInstance();
    const store = getPluginStore(instance);
    const execute = vi.fn(async () => undefined);

    await instance.plugin.contributes?.commands?.[0]?.execute(createContext(execute), {
      targetIds: ['api-1'],
      activate: false,
      waitForCompletion: false,
    });

    expect(execute).not.toHaveBeenCalled();
    expect(store.getState().globalRun.status).toBe('running');
  });

  it('opens a dedicated test case workbench tab for each target file', () => {
    const payload = buildTestCenterOpenViewPayload(
      {
        id: 'api-1',
        name: '空白证查询',
        fileType: 'api',
        path: '/空白证管理/空白证查询.api.json',
      },
      'api-1',
    );

    expect(payload).toEqual({
      viewId: TEST_CENTER_WORKBENCH_VIEW_ID,
      instanceId: 'api-1',
      label: '空白证查询 · 用例',
      activate: true,
      preview: true,
      params: {
        targetFileId: 'api-1',
        targetFileType: 'api',
        targetName: '空白证查询',
        targetPath: '/空白证管理/空白证查询.api.json',
      },
    });
  });

  it('shows zero test stats for unloaded target files', () => {
    expect(
      resolveTestCenterNodeStats(
        {
          id: 'api-1',
          type: 'file',
          name: '查询.api.json',
          fileType: 'api',
          path: '/查询.api.json',
        },
        {},
      ),
    ).toMatchObject({
      total: 0,
      enabled: 0,
      passed: 0,
      failed: 0,
      skipped: 0,
      notRun: 0,
    });

    expect(
      resolveTestCenterNodeStats(
        {
          id: 'flow-1',
          type: 'file',
          name: '审批.flow.json',
          fileType: 'flow',
          path: '/审批.flow.json',
        },
        {},
      ),
    ).toBeUndefined();
    expect(
      resolveTestCenterNodeStats(
        { id: 'dir-1', type: 'directory', name: '目录', path: '/目录' },
        {},
      ),
    ).toBe(undefined);
  });

  it('uses indexed stats for target files when available', () => {
    expect(
      resolveTestCenterNodeStats(
        {
          id: 'api-1',
          type: 'file',
          name: '查询.api.json',
          fileType: 'api',
          path: '/查询.api.json',
        },
        {
          'api-1': {
            total: 7,
            enabled: 6,
            passed: 3,
            failed: 1,
            skipped: 0,
            notRun: 3,
            lastStatus: 'failed',
          },
        },
      ),
    ).toMatchObject({
      total: 7,
      passed: 3,
      failed: 1,
      notRun: 3,
    });
  });
});
