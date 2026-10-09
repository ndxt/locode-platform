import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { changeLanguage } from '@shenbi/i18n';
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

afterEach(async () => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await changeLanguage('zh-CN');
});
describe('project version workbench', () => {
  it('saves a full development snapshot without displaying or blocking on business coverage errors', async () => {
    const diagnostic = {
      severity: 'ERROR',
      code: 'missing_reference',
      message: '开发中的引用尚未闭合',
      referencePath: 'appSetUp.refs',
    };
    const plan = {
      planId: 'development-snapshot',
      fingerprint: 'f'.repeat(64),
      expectedRevision: '5',
      expectedGeneration: '0',
      expectedHead: null,
      configRevision: '1',
      packageScope: 'FULL',
      canExecute: true,
      counts: { objects: 3, files: 4 },
      diagnostics: [],
      coverage: { diagnostics: [diagnostic] },
    };
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.history) return [];
      if (command === IDS.snapshotPlan) return plan;
      if (command === IDS.download) return { downloaded: true };
      if (command === IDS.snapshot)
        return {
          operationId: 'saved-development',
          operationType: 'SNAPSHOT',
          state: 'SUCCEEDED',
        };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          {
            backend: { applicationId: 'development-project' },
            commands: { execute },
          } as unknown as PluginContext
        }
      />,
    );
    const preview = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    const confirm = await screen.findByRole('button', { name: '确认保存' });
    expect(confirm).toBeEnabled();
    expect(screen.queryByText('开发中的引用尚未闭合')).not.toBeInTheDocument();
    expect(
      screen.getByText('Git 原样保存和恢复项目内容，业务校验由各自编辑页面负责。'),
    ).toBeInTheDocument();
    const download = screen.getByRole('button', { name: '下载预览包' });
    fireEvent.click(download);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.download, {
        kind: 'snapshot',
        id: plan.planId,
      }),
    );
    await waitFor(() => expect(download).toBeEnabled());
    expect(execute.mock.calls.some(([command]) => command === IDS.snapshot)).toBe(false);
    expect(execute.mock.calls.filter(([command]) => command === IDS.snapshotPlan)).toHaveLength(1);
    fireEvent.click(confirm);
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.snapshot, { plan, note: '' }));
    expect(execute.mock.calls.filter(([command]) => command === IDS.snapshot)).toHaveLength(1);
    expect(execute.mock.calls.some(([command]) => command === IDS.exportPlan)).toBe(false);
  });

  it('keeps single-document commits viewable and explains why they cannot restore the entire project', async () => {
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.history)
        return [{ commitId: 'a'.repeat(40), packageScope: 'PARTIAL', message: '单文档提交' }];
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          {
            commands: { execute },
            backend: { applicationId: 'app', request: vi.fn() },
          } as unknown as PluginContext
        }
      />,
    );
    expect(await screen.findByText('单文档提交')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '查看' })).toBeEnabled();
    const restore = screen.getByRole('button', { name: '预览恢复' });
    expect(restore).toBeDisabled();
    expect(restore).toHaveAttribute(
      'title',
      '单文档版本请在控制台“版本管理”中恢复；整项目恢复需要完整快照。',
    );
    expect(execute.mock.calls.some(([command]) => command === IDS.restorePlan)).toBe(false);
  });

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
  const releasePlan = {
    planId: 'independent-release-plan',
    fingerprint: 'f'.repeat(64),
    expectedRevision: '5',
    expectedGeneration: '0',
    expectedHead: null,
    configRevision: '1',
    canExecute: true,
    tagName: 'release/ui-independent',
    counts: { objects: 3, files: 4 },
    diagnostics: [],
  };
  const releaseRow = {
    versionId: 'independent-version',
    versionLabel: 'UI独立发布',
    state: 'RELEASED',
    note: '已发布正式内容',
  };
  const releaseReceipt = {
    operationId: 'independent-release-receipt',
    operationType: 'RELEASE',
    state: 'SUCCEEDED',
  };
  function releaseHost(
    options: {
      pending?: unknown;
      list?: (released: boolean) => Promise<unknown>;
      release?: () => Promise<unknown>;
      reloadWorkspace?: () => Promise<unknown>;
      history?: unknown[];
      dismiss?: () => Promise<unknown>;
    } = {},
    applicationId = 'independent-release-project',
  ) {
    let released = false;
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return options.pending ?? null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.history) return options.history ?? [];
      if (command === IDS.releases)
        return options.list ? options.list(released) : released ? [releaseRow] : [];
      if (command === IDS.releasePlan) return releasePlan;
      if (command === IDS.snapshotPlan) return releasePlan;
      if (command === IDS.restorePlan)
        return { ...releasePlan, sourceCommitId: 'a'.repeat(40), changes: [] };
      if (command === IDS.snapshot)
        return { ...releaseReceipt, operationType: 'SNAPSHOT', operationId: 'next-snapshot' };
      if (command === IDS.release || command === IDS.recover) {
        released = true;
        return command === IDS.release && options.release ? options.release() : releaseReceipt;
      }
      if (command === IDS.dismiss) return options.dismiss?.() ?? { dismissed: true };
      if (command === IDS.reloadWorkspace) return options.reloadWorkspace?.();
      throw new Error(command);
    });
    return {
      execute,
      context: { backend: { applicationId }, commands: { execute } } as unknown as PluginContext,
    };
  }
  async function confirmRelease(execute: ReturnType<typeof releaseHost>['execute']) {
    fireEvent.click(screen.getByRole('tab', { name: '版本发布' }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
    fireEvent.change(screen.getByPlaceholderText('版本号（不含 Tag 前缀）'), {
      target: { value: releaseRow.versionLabel },
    });
    const preview = screen.getByRole('button', { name: '预览发布' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    fireEvent.click(await screen.findByRole('button', { name: '确认发布' }));
    await waitFor(() =>
      expect(execute.mock.calls.filter(([command]) => command === IDS.release)).toHaveLength(1),
    );
  }

  it('keeps release drafts and the open preflight plan across a real locale change', async () => {
    await changeLanguage('zh-CN');
    const { context, execute } = releaseHost();
    render(<VersionWorkbenchView pluginContext={context} />);
    fireEvent.click(screen.getByRole('tab', { name: '版本发布' }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
    const name = screen.getByPlaceholderText('版本号（不含 Tag 前缀）');
    fireEvent.change(name, { target: { value: '我的发布版本' } });
    fireEvent.click(screen.getByRole('button', { name: '预览发布' }));
    await screen.findByRole('button', { name: '确认发布' });
    const commandsBeforeSwitch = execute.mock.calls.length;

    await act(async () => changeLanguage('en-US'));

    expect(screen.getByRole('tab', { name: 'Publish version' })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    expect(screen.getByRole('button', { name: 'Confirm release' })).toBeEnabled();
    expect(screen.getByText('Release preview')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Version without tag prefix')).toBe(name);
    expect(name).toHaveValue('我的发布版本');
    expect(execute).toHaveBeenCalledTimes(commandsBeforeSwitch);
    expect(execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);

    await act(async () => changeLanguage('zh-CN'));
    expect(screen.getByRole('button', { name: '确认发布' })).toBeEnabled();
    expect(name).toHaveValue('我的发布版本');
    expect(execute).toHaveBeenCalledTimes(commandsBeforeSwitch);
  });

  it('delegates workspace recovery to the host without treating a list refresh as a workspace reload', async () => {
    const { context, execute } = releaseHost();
    render(<VersionWorkbenchView pluginContext={context} />);
    const reload = screen.getByRole('button', { name: '重新加载工作区' });
    await waitFor(() => expect(reload).toBeEnabled());
    expect(screen.getByText(/打开工作区时自动读取当前项目版本上下文/)).toBeInTheDocument();
    execute.mockClear();
    fireEvent.click(reload);
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.reloadWorkspace, undefined));
    await waitFor(() => expect(reload).toBeEnabled());
    expect(execute).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('工作区重新加载成功')).not.toBeInTheDocument();
    execute.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^刷\s*新$/ }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.history, undefined));
    expect(execute.mock.calls.some(([command]) => command === IDS.reloadWorkspace)).toBe(false);
  });

  it('keeps the working form when the host rejects a workspace reload and shows the repair reason', async () => {
    const { context, execute } = releaseHost({
      reloadWorkspace: async () => {
        throw new Error('工作区存在未保存内容，请先保存或导出备份');
      },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    const reload = screen.getByRole('button', { name: '重新加载工作区' });
    await waitFor(() => expect(reload).toBeEnabled());
    fireEvent.change(screen.getByPlaceholderText('本次保存说明'), {
      target: { value: '仍需保留的编辑说明' },
    });
    fireEvent.click(reload);
    await screen.findByText('重新加载工作区失败：工作区存在未保存内容，请先保存或导出备份');
    expect(screen.getByPlaceholderText('本次保存说明')).toHaveValue('仍需保留的编辑说明');
    expect(execute.mock.calls.filter(([command]) => command === IDS.reloadWorkspace)).toHaveLength(
      1,
    );
    expect(execute.mock.calls.some(([command]) => command === IDS.dismiss)).toBe(false);
    expect(reload).toBeEnabled();
  });

  it('blocks workspace reload until the original version operation is handled', async () => {
    const { context, execute } = releaseHost({
      pending: { ...releaseReceipt, state: 'UNKNOWN' },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    await screen.findByText(releaseReceipt.operationId);
    const reload = screen.getByRole('button', { name: '重新加载工作区' });
    expect(reload).toBeDisabled();
    fireEvent.click(reload);
    expect(execute.mock.calls.some(([command]) => command === IDS.reloadWorkspace)).toBe(false);
    expect(screen.getByRole('button', { name: '核对原操作' })).toBeEnabled();
  });

  it('keeps a succeeded result visible while allowing snapshot and restore previews', async () => {
    const { context, execute } = releaseHost({
      pending: releaseReceipt,
      history: [{ commitId: 'a'.repeat(40), packageScope: 'FULL', message: '完整快照' }],
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    await screen.findByText(releaseReceipt.operationId);
    const save = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    expect(await screen.findByRole('button', { name: '确认保存' })).toBeEnabled();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    const restore = screen.getByRole('button', { name: '预览恢复' });
    await waitFor(() => expect(restore).toBeEnabled());
    fireEvent.click(restore);
    await screen.findByText('全量恢复预览');
    expect(execute).toHaveBeenCalledWith(IDS.restorePlan, { sourceCommitId: 'a'.repeat(40) });
    expect(screen.getByText(releaseReceipt.operationId)).toBeInTheDocument();
    expect(execute.mock.calls.some(([command]) => command === IDS.dismiss)).toBe(false);
    expect(execute.mock.calls.some(([command]) => command === IDS.restore)).toBe(false);
  });

  it.each(['snapshot', 'release'] as const)(
    'rechecks and ends the succeeded tracker before starting the next %s',
    async (kind) => {
      const { context, execute } = releaseHost({ pending: releaseReceipt });
      render(<VersionWorkbenchView pluginContext={context} />);
      await screen.findByText(releaseReceipt.operationId);
      if (kind === 'release') await confirmRelease(execute);
      else {
        const preview = screen.getByRole('button', { name: '预览并保存到 Git' });
        await waitFor(() => expect(preview).toBeEnabled());
        fireEvent.click(preview);
        fireEvent.click(await screen.findByRole('button', { name: '确认保存' }));
        await waitFor(() =>
          expect(execute).toHaveBeenCalledWith(IDS.snapshot, { plan: releasePlan, note: '' }),
        );
      }
      const commands = execute.mock.calls.map(([command]) => command);
      expect(commands.filter((command) => command === IDS.dismiss)).toHaveLength(1);
      expect(commands.indexOf(IDS.dismiss)).toBeLessThan(commands.indexOf(IDS[kind]));
    },
  );

  it('ends a succeeded tracker once before workspace reload and keeps its result visible', async () => {
    const { context, execute } = releaseHost({ pending: releaseReceipt });
    render(<VersionWorkbenchView pluginContext={context} />);
    await screen.findByText(releaseReceipt.operationId);
    const reload = screen.getByRole('button', { name: '重新加载工作区' });
    await waitFor(() => expect(reload).toBeEnabled());
    fireEvent.click(reload);
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.reloadWorkspace, undefined));
    await waitFor(() => expect(reload).toBeEnabled());
    expect(screen.getByText(releaseReceipt.operationId)).toBeInTheDocument();
    fireEvent.click(reload);
    await waitFor(() =>
      expect(
        execute.mock.calls.filter(([command]) => command === IDS.reloadWorkspace),
      ).toHaveLength(2),
    );
    expect(execute.mock.calls.filter(([command]) => command === IDS.dismiss)).toHaveLength(1);
  });

  it('keeps the succeeded result and does not start a new snapshot when tracker completion is rejected', async () => {
    const { context, execute } = releaseHost({
      pending: releaseReceipt,
      dismiss: async () => {
        throw new Error('原操作仍需核对');
      },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    await screen.findByText(releaseReceipt.operationId);
    const preview = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    fireEvent.click(await screen.findByRole('button', { name: '确认保存' }));
    await screen.findByText('原操作仍需核对');
    expect(screen.getByText(releaseReceipt.operationId)).toBeInTheDocument();
    expect(execute.mock.calls.some(([command]) => command === IDS.snapshot)).toBe(false);
  });

  it('does not execute an old snapshot after delayed tracker completion and a project switch', async () => {
    let complete!: (value: unknown) => void;
    const delayed = new Promise((resolve) => {
      complete = resolve;
    });
    const original = releaseHost({ pending: releaseReceipt, dismiss: () => delayed });
    const view = render(<VersionWorkbenchView pluginContext={original.context} />);
    await screen.findByText(releaseReceipt.operationId);
    const preview = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    fireEvent.click(await screen.findByRole('button', { name: '确认保存' }));
    await waitFor(() => expect(original.execute).toHaveBeenCalledWith(IDS.dismiss, undefined));
    const next = releaseHost({}, 'next-project');
    view.rerender(<VersionWorkbenchView pluginContext={next.context} />);
    await waitFor(() => expect(next.execute).toHaveBeenCalledWith(IDS.status, undefined));
    await act(async () => complete({ dismissed: true }));
    expect(original.execute.mock.calls.some(([command]) => command === IDS.snapshot)).toBe(false);
    expect(next.execute.mock.calls.some(([command]) => command === IDS.snapshot)).toBe(false);
    expect(screen.queryByText(releaseReceipt.operationId)).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '预览并保存到 Git' })).toBeEnabled();
  });

  it.each(['RUNNING', 'FAILED', 'NEEDS_REVIEW', 'UNKNOWN'])(
    'keeps %s operations blocking new Git previews, release previews, and workspace reload',
    async (state) => {
      const { context, execute } = releaseHost({
        pending: { ...releaseReceipt, state, dbApplied: true },
        history: [{ commitId: 'a'.repeat(40), packageScope: 'FULL', message: '完整快照' }],
      });
      render(<VersionWorkbenchView pluginContext={context} />);
      await screen.findByText(releaseReceipt.operationId);
      expect(screen.getByRole('button', { name: '预览并保存到 Git' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '预览恢复' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '重新加载工作区' })).toBeDisabled();
      fireEvent.click(screen.getByRole('tab', { name: '版本发布' }));
      await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
      fireEvent.change(screen.getByPlaceholderText('版本号（不含 Tag 前缀）'), {
        target: { value: '下一个版本' },
      });
      expect(screen.getByRole('button', { name: '预览发布' })).toBeDisabled();
      expect(execute.mock.calls.some(([command]) => command === IDS.dismiss)).toBe(false);
      expect(execute.mock.calls.some(([command]) => command === IDS.releasePlan)).toBe(false);
    },
  );

  it('disables workspace reload while its host guard is running', async () => {
    let complete!: () => void;
    const delayed = new Promise<void>((resolve) => {
      complete = resolve;
    });
    const { context, execute } = releaseHost({ reloadWorkspace: () => delayed });
    render(<VersionWorkbenchView pluginContext={context} />);
    const reload = screen.getByRole('button', { name: '重新加载工作区' });
    await waitFor(() => expect(reload).toBeEnabled());
    fireEvent.click(reload);
    await waitFor(() => expect(reload).toBeDisabled());
    fireEvent.click(reload);
    expect(execute.mock.calls.filter(([command]) => command === IDS.reloadWorkspace)).toHaveLength(
      1,
    );
    await act(async () => complete());
    await waitFor(() => expect(reload).toBeEnabled());
  });

  it('refreshes release rows after one successful release and again after explicitly completing its receipt', async () => {
    const { context, execute } = releaseHost();
    render(<VersionWorkbenchView pluginContext={context} />);
    await confirmRelease(execute);
    await screen.findByText(releaseRow.versionLabel);
    expect(screen.getByText(releaseReceipt.operationId)).toBeInTheDocument();
    expect(execute).toHaveBeenCalledWith(IDS.releasePlan, {
      versionLabel: releaseRow.versionLabel,
      note: '',
    });
    expect(execute).toHaveBeenCalledWith(IDS.release, { plan: releasePlan });
    const done = screen.getByRole('button', { name: /^完\s*成$/ });
    await waitFor(() => expect(done).toBeEnabled());
    fireEvent.click(done);
    await waitFor(() =>
      expect(execute.mock.calls.filter(([command]) => command === IDS.releases)).toHaveLength(3),
    );
    expect(screen.queryByText(releaseReceipt.operationId)).not.toBeInTheDocument();
    expect(screen.getByText(releaseRow.versionLabel)).toBeInTheDocument();
    expect(execute.mock.calls.filter(([command]) => command === IDS.dismiss)).toHaveLength(1);
    expect(execute.mock.calls.filter(([command]) => command === IDS.release)).toHaveLength(1);
  });

  it('refreshes rows when the original unknown release is recovered as successful without sending another release', async () => {
    const { context, execute } = releaseHost({
      pending: { ...releaseReceipt, state: 'UNKNOWN' },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    fireEvent.click(screen.getByRole('tab', { name: '版本发布' }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
    expect(screen.queryByText(releaseRow.versionLabel)).not.toBeInTheDocument();
    const recover = screen.getByRole('button', { name: '核对原操作' });
    await waitFor(() => expect(recover).toBeEnabled());
    fireEvent.click(recover);
    await screen.findByText(releaseRow.versionLabel);
    await screen.findByText('已完成');
    const done = screen.getByRole('button', { name: /^完\s*成$/ });
    await waitFor(() => expect(done).toBeEnabled());
    fireEvent.click(done);
    await waitFor(() =>
      expect(execute.mock.calls.filter(([command]) => command === IDS.releases)).toHaveLength(3),
    );
    expect(execute.mock.calls.some(([command]) => command === IDS.releasePlan)).toBe(false);
    expect(execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);
    expect(execute.mock.calls.filter(([command]) => command === IDS.recover)).toHaveLength(1);
  });

  it('keeps the successful receipt when its automatic release-list read fails and never repeats the release', async () => {
    const { context, execute } = releaseHost({
      list: async (released) => {
        if (released) throw new Error('发布列表读取失败');
        return [];
      },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    await confirmRelease(execute);
    await screen.findByText('发布列表读取失败');
    expect(screen.getByText(releaseReceipt.operationId)).toBeInTheDocument();
    expect(screen.getByText('已完成')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '预览发布' })).toBeEnabled();
    expect(screen.getByRole('button', { name: /^完\s*成$/ })).toBeEnabled();
    expect(screen.queryByRole('button', { name: '确认发布' })).not.toBeInTheDocument();
    expect(execute.mock.calls.filter(([command]) => command === IDS.release)).toHaveLength(1);
    expect(execute.mock.calls.filter(([command]) => command === IDS.dismiss)).toHaveLength(0);
  });

  it.each(['release', 'list'] as const)(
    'ignores a delayed %s result after the active project changes',
    async (stage) => {
      let complete!: (value: unknown) => void;
      const delayed = new Promise((resolve) => {
        complete = resolve;
      });
      const original = releaseHost({
        ...(stage === 'release' ? { release: () => delayed } : {}),
        list: async (released) => (released ? delayed : []),
      });
      const view = render(<VersionWorkbenchView pluginContext={original.context} />);
      await confirmRelease(original.execute);
      if (stage === 'list')
        await waitFor(() =>
          expect(
            original.execute.mock.calls.filter(([command]) => command === IDS.releases),
          ).toHaveLength(2),
        );
      const nextRow = { ...releaseRow, versionId: 'next-version', versionLabel: '新项目已有版本' };
      const next = releaseHost({ list: async () => [nextRow] }, 'next-project');
      view.rerender(<VersionWorkbenchView pluginContext={next.context} />);
      await screen.findByText(nextRow.versionLabel);
      await act(async () => complete(stage === 'release' ? releaseReceipt : [releaseRow]));
      expect(screen.getByText(nextRow.versionLabel)).toBeInTheDocument();
      expect(screen.queryByText(releaseRow.versionLabel)).not.toBeInTheDocument();
      expect(screen.queryByText(releaseReceipt.operationId)).not.toBeInTheDocument();
      expect(next.execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);
      expect(
        original.execute.mock.calls.filter(([command]) => command === IDS.release),
      ).toHaveLength(1);
    },
  );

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
  it('maps source databases only to associated target databases before previewing the selected template', async () => {
    const apiKey = { kind: 'api', portableKey: 'source-stock-api' };
    const databaseKey = { kind: 'service', portableKey: 'source-h2' };
    const unusedKey = { kind: 'document', portableKey: 'unused-document' };
    const uploaded = {
      uploadId: 'database-template',
      nodes: [
        { id: 'stock-file', type: 'file', name: '库存查询.api.json' },
        { id: 'doc-file', type: 'file', name: '未选说明.json' },
      ],
      objects: [
        {
          objectKey: { kind: 'file-node', portableKey: 'stock-file' },
          sourceKey: { id: 'stock-file' },
        },
        {
          objectKey: { kind: 'file-node', portableKey: 'doc-file' },
          sourceKey: { id: 'doc-file' },
        },
        {
          objectKey: apiKey,
          sourceKey: { optApiId: 'source-stock-api' },
          definitions: [
            { state: 'DRAFT', locations: [{ role: 'BODY', path: '接口/库存查询.api.json' }] },
          ],
        },
        {
          objectKey: unusedKey,
          sourceKey: { docId: 'unused-document' },
          definitions: [
            { state: 'CURRENT', locations: [{ role: 'BODY', path: '文档/未选说明.json' }] },
          ],
        },
        {
          objectKey: databaseKey,
          sourceKey: { serviceId: 'source-h2' },
          serviceName: '来源 H2 数据库',
          serviceType: 'D',
          definitions: [
            {
              state: 'CURRENT',
              locations: [{ role: 'BODY', path: '.locode/services/source-h2.json' }],
            },
          ],
        },
        {
          objectKey: { kind: 'service', portableKey: 'source-http' },
          sourceKey: { serviceId: 'source-http' },
          serviceName: '来源 HTTP 服务',
          serviceType: 'H',
          definitions: [],
        },
      ],
      dependencies: [
        {
          fromObjectKey: { kind: 'file-node', portableKey: 'stock-file' },
          toObjectKey: apiKey,
          dependencyType: 'PROJECT',
          required: true,
          referencePath: '$.remoteId',
        },
        {
          fromObjectKey: { kind: 'file-node', portableKey: 'doc-file' },
          toObjectKey: unusedKey,
          dependencyType: 'PROJECT',
          required: true,
          referencePath: '$.remoteId',
        },
        {
          fromObjectKey: apiKey,
          toObjectKey: databaseKey,
          dependencyType: 'RESOURCE',
          required: true,
          referencePath: '$.steps.query.config.databaseId',
        },
      ],
      coverage: {
        diagnostics: [{ severity: 'ERROR', objectKey: unusedKey, message: '未选文档的引用问题' }],
      },
    };
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.upload) return uploaded;
      if (command === IDS.targetOptions)
        return {
          generation: '4',
          projectRevision: '9',
          directories: [],
          resources: [
            { kind: 'service', key: { serviceId: 'target-h2' }, name: '目标 H2', serviceType: 'D' },
            {
              kind: 'service',
              key: { serviceId: 'target-http' },
              name: '目标 HTTP',
              serviceType: 'H',
            },
            {
              kind: 'service',
              key: { serviceId: 'target-redis' },
              name: '目标 Redis',
              serviceType: 'R',
            },
          ],
        };
      if (command === IDS.importPlan) {
        const selection = (payload as { selection: { nodeIds: string[] } }).selection;
        return selection.nodeIds.includes('doc-file')
          ? {
              planId: 'selected-doc-plan',
              canExecute: false,
              diagnostics: [{ severity: 'ERROR', message: '本次已选文档的引用问题' }],
              actions: [],
            }
          : { planId: 'database-plan', canExecute: true, diagnostics: [], actions: [] };
      }
      throw new Error(command);
    });
    const view = render(
      <VersionWorkbenchView
        pluginContext={
          {
            backend: { applicationId: 'target-app' },
            commands: { execute },
          } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '导入模板' }));
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['zip'], 'template.zip')] },
    });
    await screen.findByText('数据库映射');
    expect(screen.getByText('接口/库存查询.api.json')).toBeInTheDocument();
    expect(screen.getByText('文档/未选说明.json')).toBeInTheDocument();
    expect(screen.queryByText('未选文档的引用问题')).not.toBeInTheDocument();
    expect(screen.getByText('source-h2')).toBeInTheDocument();
    expect(screen.getByText('$.steps.query.config.databaseId（必需）')).toBeInTheDocument();
    const preview = screen.getByRole('button', { name: '预览导入计划' });
    expect(preview).toBeDisabled();
    fireEvent.click(screen.getByLabelText('选择目录或对象'));
    const documentNode = screen.getByText('未选说明.json').closest('.ant-tree-treenode')!;
    fireEvent.click(documentNode.querySelector('.ant-tree-checkbox')!);
    expect(preview).toBeEnabled();
    expect(screen.queryByText('数据库映射')).not.toBeInTheDocument();
    fireEvent.click(documentNode.querySelector('.ant-tree-checkbox')!);
    const node = screen.getByText('库存查询.api.json').closest('.ant-tree-treenode')!;
    fireEvent.click(node.querySelector('.ant-tree-checkbox')!);
    expect(preview).toBeDisabled();
    const database = screen.getByRole('combobox', { name: '来源 H2 数据库目标数据库' });
    const databaseRow = database.closest('tr')!;
    expect(within(databaseRow).queryByText('高级：明确绑定原键')).not.toBeInTheDocument();
    fireEvent.mouseDown(database.closest('.ant-select')!);
    expect(await screen.findByText('目标 H2 (target-h2)')).toBeInTheDocument();
    expect(screen.queryByText('目标 HTTP (target-http)')).not.toBeInTheDocument();
    expect(screen.queryByText('目标 Redis (target-redis)')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('目标 H2 (target-h2)'));
    expect(preview).toBeEnabled();
    fireEvent.click(preview);
    await screen.findByRole('button', { name: '确认添加到当前项目' });
    expect(execute).toHaveBeenCalledWith(IDS.importPlan, {
      uploadId: 'database-template',
      selection: { mode: 'SELECTED', nodeIds: ['stock-file'], objectKeys: [] },
      targetDirectoryId: null,
      moduleBindings: [],
      resourceBindings: [{ source: databaseKey, target: { serviceId: 'target-h2' } }],
      confirmedUpdateKeys: [],
      expectedRevision: '9',
      expectedGeneration: '4',
    });
    expect(screen.queryByText('未选文档的引用问题')).not.toBeInTheDocument();
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    fireEvent.click(node.querySelector('.ant-tree-checkbox')!);
    fireEvent.click(documentNode.querySelector('.ant-tree-checkbox')!);
    expect(preview).toBeEnabled();
    expect(screen.queryByText('数据库映射')).not.toBeInTheDocument();
    fireEvent.click(preview);
    await screen.findByText('本次已选文档的引用问题');
    expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeDisabled();
    expect(execute).toHaveBeenLastCalledWith(
      IDS.importPlan,
      expect.objectContaining({
        selection: { mode: 'SELECTED', nodeIds: ['doc-file'], objectKeys: [] },
        resourceBindings: [],
      }),
    );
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
    fireEvent.click(screen.getByRole('tab', { name: '导入模板' }));
    await screen.findByText('选择项目 ZIP 包');
    const input = view.container.querySelector('input[type="file"]') as HTMLInputElement;
    fireEvent.change(input, {
      target: { files: [new File(['zip'], 'project.zip', { type: 'application/zip' })] },
    });
    await screen.findByText('预览导入计划');
    fireEvent.click(screen.getByText('预览导入计划'));
    const update = await screen.findByLabelText('更新 页面 / page-source');
    expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeDisabled();
    fireEvent.click(update);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '确认所选更新并重新预检' })).toBeEnabled(),
    );
    fireEvent.click(screen.getByText('确认所选更新并重新预检'));
    await waitFor(
      () => expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeEnabled(),
      { timeout: 5000 },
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

  it('binds authorized native resources, an exact page version, an external file and a relation through the frozen import plan', async () => {
    const pageKey = { kind: 'page', portableKey: 'page-portable' };
    const ruleKey = { kind: 'rule', portableKey: 'rule-portable' };
    const fileKey = { kind: 'external-file', portableKey: 'file-portable' };
    const relationKey = { kind: 'relation', portableKey: 'relation-portable' };
    const uploaded = {
      uploadId: 'upload-bindings',
      nodes: [],
      objects: [
        {
          objectKey: pageKey,
          sourceKey: { pageId: 'source-page' },
          definitions: [{ locations: [{ path: '工作台/主页.page.tsx.json', role: 'BODY' }] }],
        },
        {
          objectKey: ruleKey,
          sourceKey: { ruleId: 'source-rule' },
          definitions: [{ locations: [{ path: '.locode/rules/姓名校验.json', role: 'BODY' }] }],
        },
        {
          objectKey: relationKey,
          sourceKey: { relationId: 'source-relation' },
          definitions: [{ locations: [{ path: '.locode/relations/客户关系.json', role: 'BODY' }] }],
        },
      ],
      dependencies: [
        {
          fromObjectKey: ruleKey,
          toObjectKey: pageKey,
          referencePath: '$.page',
          dependencyType: 'PROJECT',
          required: true,
          version: '5',
        },
        {
          fromObjectKey: pageKey,
          toObjectKey: fileKey,
          referencePath: '$.logo.fileId',
          dependencyType: 'EXTERNAL_FILE',
          required: true,
        },
      ],
    };
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.upload) return uploaded;
      if (command === IDS.targetOptions)
        return {
          generation: '4',
          projectRevision: '9',
          directories: [],
          resources: [{ kind: 'rule', key: { ruleId: 'target-rule' }, name: '目标姓名校验' }],
        };
      if (command === IDS.importPlan)
        return {
          planId: 'bound-plan',
          canExecute: true,
          diagnostics: [],
          actions: [
            { sourceKey: { kind: 'page', key: { pageId: 'source-page' } }, decision: 'REUSE' },
          ],
          bindings: [
            {
              source: { kind: 'rule', key: { ruleId: 'source-rule' } },
              target: { kind: 'rule', key: { ruleId: 'target-rule' } },
              requiredAccess: 'R',
              exactVersions: {},
            },
            {
              source: { kind: 'page', key: { pageId: 'source-page' } },
              target: { kind: 'page', key: { pageId: 'target-page' } },
              requiredAccess: 'R',
              exactVersions: { '5': '9' },
            },
          ],
        };
      if (command === IDS.import)
        return { state: 'SUCCEEDED', operationId: 'original', generation: '5', dbApplied: true };
      throw new Error(command + String(payload));
    });
    const view = render(
      <VersionWorkbenchView
        pluginContext={
          { backend: { applicationId: 'B' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '导入模板' }));
    await screen.findByText('选择项目 ZIP 包');
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['zip'], 'bindings.zip')] },
    });
    await screen.findByText('$.logo.fileId（必需）');
    const ruleSelect = screen.getByRole('combobox', {
      name: '.locode/rules/姓名校验.json目标对象',
    });
    fireEvent.mouseDown(ruleSelect.closest('.ant-select')!);
    fireEvent.click(await screen.findByText('目标姓名校验'));
    const manual = (label: string, field: string, value: string) => {
      const checkbox = screen.getByLabelText(label);
      const details = checkbox.closest('details')!;
      fireEvent.click(within(details).getByText('高级：明确绑定原键'));
      fireEvent.click(checkbox);
      fireEvent.change(screen.getByLabelText(field), { target: { value } });
    };
    manual('明确绑定到其他已有页面', '工作台/主页.page.tsx.json目标pageId', 'target-page');
    manual('明确绑定到其他已有包外文件', '包外文件 / file-portable目标fileId', 'target-file');
    manual(
      '明确绑定到其他已有表关系',
      '.locode/relations/客户关系.json目标relationId',
      'target-relation',
    );
    fireEvent.click(screen.getByText('预览导入计划'));
    await screen.findByText('请为工作台/主页.page.tsx.json填写每个来源版本对应的精确目标版本');
    expect(execute.mock.calls.filter(([command]) => command === IDS.importPlan)).toHaveLength(0);
    fireEvent.change(screen.getByLabelText('工作台/主页.page.tsx.json来源版本5的目标版本'), {
      target: { value: '9' },
    });
    fireEvent.click(screen.getByText('预览导入计划'));
    await screen.findByText('最终引用与映射');
    await waitFor(() => expect(screen.getByText('5 → 9')).toBeVisible());
    expect(execute).toHaveBeenCalledWith(IDS.importPlan, {
      uploadId: 'upload-bindings',
      selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
      targetDirectoryId: null,
      moduleBindings: [],
      resourceBindings: [
        { source: pageKey, target: { pageId: 'target-page' }, exactVersions: { '5': '9' } },
        { source: ruleKey, target: { ruleId: 'target-rule' } },
        { source: relationKey, target: { relationId: 'target-relation' } },
        { source: fileKey, target: { fileId: 'target-file' } },
      ],
      confirmedUpdateKeys: [],
      expectedRevision: '9',
      expectedGeneration: '4',
    });
    fireEvent.click(screen.getByRole('button', { name: '确认添加到当前项目' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.import, {
        plan: expect.objectContaining({ planId: 'bound-plan' }),
      }),
    );
    expect(execute.mock.calls.filter(([command]) => command === IDS.targetOptions)).toHaveLength(1);
  });

  it('requires the complete native RolePower tuple while external roles retain their single key', async () => {
    const powerKey = { kind: 'role', portableKey: 'power-source' };
    const roleKey = { kind: 'role', portableKey: 'external-role' };
    const sourcePath = '.locode/role-powers/审批权限.json';
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.upload)
        return {
          uploadId: 'role-upload',
          nodes: [],
          objects: [
            {
              objectKey: powerKey,
              sourceKey: { roleCode: 'source-role', optApiId: 'source-api' },
              definitions: [{ locations: [{ path: sourcePath, role: 'BODY' }] }],
            },
          ],
          dependencies: [
            {
              fromObjectKey: powerKey,
              toObjectKey: roleKey,
              referencePath: '$.roleCode',
              dependencyType: 'RESOURCE',
              required: true,
            },
          ],
        };
      if (command === IDS.targetOptions)
        return {
          generation: '4',
          projectRevision: '9',
          directories: [],
          resources: [{ kind: 'role', key: { roleCode: 'listed-role' }, name: '已授权角色' }],
        };
      if (command === IDS.importPlan)
        return { planId: 'role-plan', canExecute: true, diagnostics: [], actions: [] };
      throw new Error(command);
    });
    const view = render(
      <VersionWorkbenchView
        pluginContext={
          { backend: { applicationId: 'B' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '导入模板' }));
    await screen.findByText('选择项目 ZIP 包');
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['zip'], 'roles.zip')] },
    });
    const powerRow = (await screen.findByText(sourcePath)).closest('tr')!;
    const roleRow = screen.getByText('$.roleCode（必需）').closest('tr')!;
    for (const row of [powerRow, roleRow]) {
      fireEvent.click(within(row).getByText('高级：明确绑定原键'));
      fireEvent.click(within(row).getByLabelText('明确绑定到其他已有角色'));
    }
    fireEvent.change(screen.getByLabelText(`${sourcePath}目标roleCode`), {
      target: { value: 'target-role' },
    });
    fireEvent.change(screen.getByLabelText('角色 / external-role目标roleCode'), {
      target: { value: 'target-external-role' },
    });
    expect(within(roleRow).queryByLabelText('角色 / external-role目标optApiId')).toBeNull();
    fireEvent.click(screen.getByText('预览导入计划'));
    await screen.findByText(`请为${sourcePath}选择目标对象或填写完整的明确绑定原键`);
    expect(execute.mock.calls.filter(([command]) => command === IDS.importPlan)).toHaveLength(0);
    fireEvent.change(screen.getByLabelText(`${sourcePath}目标optApiId`), {
      target: { value: 'target-api' },
    });
    fireEvent.click(screen.getByText('预览导入计划'));
    await screen.findByRole('button', { name: '确认添加到当前项目' });
    expect(execute).toHaveBeenCalledWith(IDS.importPlan, {
      uploadId: 'role-upload',
      selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
      targetDirectoryId: null,
      moduleBindings: [],
      resourceBindings: [
        { source: powerKey, target: { roleCode: 'target-role', optApiId: 'target-api' } },
        { source: roleKey, target: { roleCode: 'target-external-role' } },
      ],
      confirmedUpdateKeys: [],
      expectedRevision: '9',
      expectedGeneration: '4',
    });
    expect(execute.mock.calls.filter(([command]) => command === IDS.targetOptions)).toHaveLength(1);
  });

  it('keeps a missing required external project object blocked by the server plan', async () => {
    const externalKey = { kind: 'api', portableKey: 'missing-project-api' };
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.upload)
        return {
          ...source,
          dependencies: [
            {
              fromObjectKey: key,
              toObjectKey: externalKey,
              referencePath: '$.events.load.api',
              dependencyType: 'PROJECT',
              required: true,
              version: '7',
            },
          ],
        };
      if (command === IDS.targetOptions)
        return { generation: '4', projectRevision: '9', directories: [], resources: [] };
      if (command === IDS.importPlan)
        return {
          planId: 'blocked',
          canExecute: false,
          diagnostics: [
            {
              code: 'dependency_missing',
              severity: 'ERROR',
              referencePath: '$.events.load.api',
              message: '项目依赖对象缺失',
            },
          ],
        };
      throw new Error(command);
    });
    const view = render(
      <VersionWorkbenchView
        pluginContext={
          { backend: { applicationId: 'B' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '导入模板' }));
    await screen.findByText('选择项目 ZIP 包');
    fireEvent.change(view.container.querySelector('input[type="file"]')!, {
      target: { files: [new File(['zip'], 'missing.zip')] },
    });
    await screen.findByText('$.events.load.api（必需）');
    expect(screen.getByLabelText('接口 / missing-project-api来源版本7的目标版本')).toHaveValue('');
    fireEvent.click(screen.getByText('预览导入计划'));
    await screen.findByText('项目依赖对象缺失');
    expect(screen.getByRole('button', { name: '确认添加到当前项目' })).toBeDisabled();
    expect(execute.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
    expect(execute.mock.calls.filter(([command]) => command === IDS.targetOptions)).toHaveLength(1);
  });

  it('restores the confirmed native-key plan without displaying or blocking on business coverage errors', async () => {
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
      coverage: {
        diagnostics: [
          { severity: 'ERROR', code: 'missing_reference', message: '归档中的业务引用未闭合' },
        ],
      },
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
    expect(screen.queryByText('归档中的业务引用未闭合')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '确认全量恢复' })).toBeDisabled();
    fireEvent.click(screen.getByText('已核对具体变更，确认用此提交全量替换当前项目开发态'));
    expect(screen.getByRole('button', { name: '确认全量恢复' })).toBeEnabled();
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
