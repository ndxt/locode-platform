import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { VersionWorkbenchView } from '../../../packages/editor-plugins/app-settings/src/VersionWorkbenchView';
import {
  PROJECT_VERSION_COMMANDS as IDS,
  versionImportUpdateKeys,
} from '../../../packages/editor-plugins/app-settings/src/version-commands';

beforeEach(() => {
  const computedStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener() {},
      removeListener() {},
      addEventListener() {},
      removeEventListener() {},
    })),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});
describe('project version workbench', () => {
  const key = { kind: 'page', portableKey: 'page-source' };
  const source = {
    uploadId: 'upload',
    nodes: [],
    objects: [{ objectKey: key, sourceKey: { pageId: 'source' } }],
  };
  const diagnostic = {
    severity: 'ERROR',
    code: 'update_confirmation_required',
    sourceKey: { kind: 'page', sourceKey: { pageId: 'source' } },
    message: '需确认更新',
  };
  it('resolves confirmation keys by native kind and key without confirming unrelated objects', () => {
    expect(versionImportUpdateKeys(source, { diagnostics: [diagnostic] })).toEqual([key]);
    expect(
      versionImportUpdateKeys(source, {
        diagnostics: [
          { ...diagnostic, sourceKey: { kind: 'api', sourceKey: { pageId: 'source' } } },
        ],
      }),
    ).toEqual([]);
  });
  it('requires a selected update confirmation and re-plans with the original project counters before execution', async () => {
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history || command === IDS.releases) return [];
      if (command === IDS.upload) return source;
      if (command === IDS.targetOptions)
        return { generation: '4', projectRevision: '9', directories: [], resources: [] };
      if (command === IDS.importPlan) {
        const body = payload as { confirmedUpdateKeys: unknown[] };
        return {
          planId: body.confirmedUpdateKeys.length ? 'confirmed' : 'initial',
          fingerprint: 'hash',
          expectedGeneration: '4',
          expectedRevision: '9',
          canExecute: Boolean(body.confirmedUpdateKeys.length),
          diagnostics: body.confirmedUpdateKeys.length ? [] : [diagnostic],
          actions: [
            {
              sourceKey: { kind: 'page', key: { pageId: 'source' } },
              decision: body.confirmedUpdateKeys.length ? 'UPDATE' : 'REUSE',
              mappingMode: 'CREATED',
            },
          ],
        };
      }
      if (command === IDS.import)
        return { state: 'SUCCEEDED', operationId: 'original', dbApplied: true, generation: '5' };
      throw new Error(command);
    });
    const context = {
      backend: { applicationId: 'B' },
      commands: { execute },
    } as unknown as PluginContext;
    const view = render(<VersionWorkbenchView pluginContext={context} />);
    fireEvent.click(screen.getByRole('tab', { name: '导入模块' }));
    await screen.findByText('选择项目 ZIP 包');
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['zip'], 'project.zip', { type: 'application/zip' })] },
    });
    await screen.findByText('预览导入计划');
    fireEvent.click(screen.getByText('预览导入计划'));
    const update = await screen.findByLabelText('更新 page / page-source');
    expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeDisabled();
    fireEvent.click(update);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '确认所选更新并重新预检' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByText('确认所选更新并重新预检'));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeEnabled(),
    );
    const plans = execute.mock.calls.filter(([command]) => command === IDS.importPlan);
    expect(plans.map(([, payload]) => payload)).toEqual([
      {
        uploadId: 'upload',
        selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
        targetDirectoryId: null,
        moduleBindings: [],
        resourceBindings: [],
        confirmedUpdateKeys: [],
        expectedRevision: '9',
        expectedGeneration: '4',
      },
      {
        uploadId: 'upload',
        selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
        targetDirectoryId: null,
        moduleBindings: [],
        resourceBindings: [],
        confirmedUpdateKeys: [key],
        expectedRevision: '9',
        expectedGeneration: '4',
      },
    ]);
    fireEvent.click(screen.getByRole('button', { name: '确认添加到当前项目' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        IDS.import,
        expect.objectContaining({ plan: expect.objectContaining({ planId: 'confirmed' }) }),
      ),
    );
    expect(execute.mock.calls.filter(([command]) => command === IDS.targetOptions)).toHaveLength(1);
  });

  it('shows full native-key restore changes and requires confirmation before executing the frozen plan', async () => {
    const sourceCommitId = 'a'.repeat(40);
    const plan = {
      planId: 'restore-plan',
      fingerprint: 'f'.repeat(64),
      sourceCommitId,
      expectedRevision: '9',
      expectedGeneration: '4',
      expectedHead: 'b'.repeat(40),
      configRevision: '2',
      contentDigest: 'c'.repeat(64),
      protectionContentDigest: 'd'.repeat(64),
      canExecute: true,
      diagnostics: [],
      counts: { CREATE: 1, UPDATE: 1, REMOVE: 1 },
      changes: [
        { objectKey: { kind: 'page', key: { pageId: 'native-new' } }, decision: 'CREATE' },
        { objectKey: { kind: 'api', key: { apiId: 'native-update' } }, decision: 'UPDATE' },
        { objectKey: { kind: 'flow', key: { flowId: 'native-remove' } }, decision: 'REMOVE' },
      ],
    };
    const receipt = {
      operationType: 'RESTORE',
      state: 'NEEDS_REVIEW',
      phase: 'DB_APPLIED',
      dbApplied: true,
      generation: '5',
      operationId: 'original',
      canRetry: true,
      syncStatus: 'DB_APPLIED_GIT_PENDING',
    };
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [{ commitId: sourceCommitId, message: '来源快照' }];
      if (command === IDS.restorePlan) return plan;
      if (command === IDS.restore || command === IDS.retry) return receipt;
      throw new Error(command);
    });
    const context = {
      backend: { applicationId: 'B' },
      commands: { execute },
    } as unknown as PluginContext;
    render(<VersionWorkbenchView pluginContext={context} />);
    fireEvent.click(await screen.findByRole('button', { name: '预览恢复' }));
    await screen.findByText('全量恢复预览');
    expect(execute).toHaveBeenCalledWith(IDS.restorePlan, { sourceCommitId });
    expect(screen.getByText('flow / {"flowId":"native-remove"}')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '确认全量恢复' })).toBeDisabled();
    fireEvent.click(screen.getByText('已核对具体变更，确认用此提交全量替换当前项目开发态'));
    fireEvent.click(screen.getByRole('button', { name: '确认全量恢复' }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.restore, { plan }));
    await screen.findByText(
      '恢复已落库，Git 尚待补齐。保留并核对原操作；工作区冻结时重载项目，不要再次恢复。',
    );
    expect(screen.getByText('数据库已恢复，Git 待补')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '重试原操作' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.retry, { operationId: 'original' }),
    );
    expect(execute.mock.calls.filter(([command]) => command === IDS.restore)).toHaveLength(1);
    expect(screen.getByRole('button', { name: '预览恢复' })).toBeDisabled();
  });

  it('compares fixed Git commits and displays their unmodified file text using only read commands', async () => {
    const oldCommit = 'a'.repeat(40),
      newCommit = 'b'.repeat(40);
    const oldText = '{\n  "native": "old", "order": [2, 1]\n}\n';
    const newText = '{\n  "native": "new", "order": [2, 1]\n}\n';
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history)
        return [
          { commitId: oldCommit, message: '旧快照' },
          { commitId: newCommit, message: '新快照' },
        ];
      if (command === IDS.diff)
        return [
          { changeType: 'MODIFY', oldPath: 'pages/native.json', newPath: 'pages/native.json' },
        ];
      if (command === IDS.file)
        return {
          text: (payload as { commitId: string }).commitId === oldCommit ? oldText : newText,
        };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          { backend: { applicationId: 'B' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );
    await screen.findByText('旧快照');
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Git 比较原提交' }));
    fireEvent.click(await screen.findByText('aaaaaaaaaa 旧快照'));
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Git 比较新提交' }));
    fireEvent.click((await screen.findAllByText('bbbbbbbbbb 新快照')).at(-1)!);
    fireEvent.click(screen.getByRole('button', { name: '比较提交' }));
    fireEvent.click(await screen.findByRole('button', { name: '查看正文对比' }));
    const oldBody = await screen.findByRole('region', { name: '原提交正文' });
    const newBody = screen.getByRole('region', { name: '新提交正文' });
    expect(oldBody.querySelector('pre')?.textContent).toBe(oldText);
    expect(newBody.querySelector('pre')?.textContent).toBe(newText);
    expect(execute).toHaveBeenCalledWith(IDS.diff, { oldCommit, newCommit });
    expect(execute).toHaveBeenCalledWith(IDS.file, {
      commitId: oldCommit,
      path: 'pages/native.json',
    });
    expect(execute).toHaveBeenCalledWith(IDS.file, {
      commitId: newCommit,
      path: 'pages/native.json',
    });
    expect(
      execute.mock.calls.every(([command]) =>
        [IDS.pending, IDS.status, IDS.history, IDS.diff, IDS.file].includes(
          command as typeof IDS.pending,
        ),
      ),
    ).toBe(true);
  });
});
