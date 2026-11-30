import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { Modal } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { createEditor, TabManager } from '@shenbi/editor-core';
import type { PluginContext, SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { changeLanguage } from '@shenbi/i18n';
import { VersionWorkbenchView as VersionWorkbenchContent } from '../../../packages/editor-plugins/app-settings/src/VersionWorkbenchView';
import { VersionSidebar } from '../../../packages/editor-plugins/app-settings/src/VersionSidebar';
import { APPLICATION_TEMPLATE_COMMANDS as TEMPLATES } from '../../../packages/editor-plugins/app-settings/src/application-template';
import { SUBMISSION_COMMANDS } from '../../../packages/editor-plugins/app-settings/src/specialty-submission';
import { createProjectVersionPlugin } from '../../../packages/editor-plugins/app-settings/src/version-plugin';
import { EditorTabs } from '../../../packages/editor-ui/src/ui/EditorTabs';
import {
  VERSION_NAVIGATION_ITEMS,
  type VersionSection,
} from '../../../packages/editor-plugins/app-settings/src/version-navigation';
import {
  PROJECT_VERSION_COMMANDS as IDS,
  versionImportUpdateKeys,
} from '../../../packages/editor-plugins/app-settings/src/version-commands';

function VersionWorkbenchView({ pluginContext }: { pluginContext: PluginContext }) {
  const [section, setSection] = useState<VersionSection>('git');
  const sidebarContext = useMemo<SidebarTabRenderContext>(
    () => ({
      file: { type: `project-version.${section}`, isWorkbench: true },
      selection: {},
      commands: {},
      environment: {
        pluginContext: {
          ...pluginContext,
          commands: {
            ...pluginContext.commands,
            execute: async (command, payload) => {
              if (command === 'workbench.openView') {
                const next = VERSION_NAVIGATION_ITEMS.find(
                  (item) => item.viewId === (payload as { viewId: string }).viewId,
                );
                if (next) setSection(next.id);
                return;
              }
              return pluginContext.commands?.execute?.(command, payload);
            },
          },
        },
      },
    }),
    [pluginContext, section],
  );
  return (
    <>
      <VersionSidebar context={sidebarContext} />
      <VersionWorkbenchContent key={section} pluginContext={pluginContext} section={section} />
    </>
  );
}

function sectionButton(label: string) {
  return within(screen.getByRole('navigation')).getByRole('button', {
    name: new RegExp(`^${label}`),
  });
}

async function openRecoveryMenu() {
  const trigger = screen.getByRole('button', { name: '异常处理' });
  await waitFor(() => expect(trigger).toBeEnabled());
  fireEvent.click(trigger);
  return within(await screen.findByRole('menu'));
}

async function workspaceReloadItem() {
  return (await openRecoveryMenu()).getByRole('menuitem', { name: '重新加载工作区' });
}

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
  await act(async () => Modal.destroyAll());
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  await changeLanguage('zh-CN');
});
describe('project version workbench', () => {
  it.each([
    { status: 'A', viewer: 'developer', reviewer: undefined, canContact: false },
    { status: 'A', viewer: 'developer', reviewer: 'reviewer-1', canContact: true },
    { status: 'T', viewer: 'developer', reviewer: 'reviewer-1', canContact: true },
    { status: 'T', viewer: 'developer', reviewer: 'developer', canContact: false },
    { status: 'F', viewer: 'developer', reviewer: 'developer', canContact: false },
    { status: 'F', viewer: 'developer', reviewer: 'reviewer-1', canContact: true },
    { status: 'D', viewer: 'developer', reviewer: 'reviewer-2', canContact: true },
    { status: 'T', viewer: undefined, reviewer: 'reviewer-1', canContact: false },
  ])(
    'sets reviewer contact to $canContact for $status with viewer $viewer and reviewer $reviewer',
    async ({ status, viewer, reviewer, canContact }) => {
      const reviewerName = reviewer && status !== 'D' ? '张明' : undefined;
      const execute = vi.fn(async (command: string) => {
        if (command === TEMPLATES.status) {
          return {
            eligible: true,
            template: {
              templateName: '工作台模板',
              templateStatus: status,
              lastUpdator: 'developer',
              lastUpdatorName: '张明',
              reviewer,
              reviewerName,
            },
          };
        }
        if (command === TEMPLATES.contact) return { open: true };
        if (command === IDS.pending) return null;
        if (command === IDS.status) return { enabled: false };
        if (command === IDS.releases) return [];
        throw new Error(command);
      });
      render(
        <VersionWorkbenchContent
          section="releases"
          pluginContext={
            {
              backend: { applicationId: 'release-app', userCode: viewer },
              commands: { execute },
            } as unknown as PluginContext
          }
        />,
      );
      fireEvent.click(await screen.findByRole('button', { name: '查看模板信息' }));
      const details = await screen.findByRole('dialog');
      const dialog = within(details);
      await dialog.findByDisplayValue('工作台模板');
      if (reviewer) expect(dialog.getByText(reviewerName ?? reviewer)).toBeInTheDocument();
      if (!canContact) {
        expect(dialog.queryByRole('button', { name: '联系审核人' })).toBeNull();
        return;
      }
      const contact = dialog.getByRole('button', { name: '联系审核人' });
      await waitFor(() => expect(contact).toBeEnabled());
      fireEvent.click(contact);
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(TEMPLATES.contact, {
          userCode: reviewer,
          userName: reviewerName,
        }),
      );
      await waitFor(() => expect(contact).toBeEnabled());
      expect(details).toBeVisible();
      expect(execute.mock.calls.map(([command]) => command)).not.toContain(TEMPLATES.apply);
    },
  );

  it.each([
    { status: undefined, canSubmit: true },
    { status: 'F', canSubmit: true },
    { status: 'A', canSubmit: false },
    { status: 'T', canSubmit: false },
    { status: 'D', canSubmit: false },
  ])(
    'limits template applications on the release page for status $status',
    async ({ status, canSubmit }) => {
      const execute = vi.fn(async (command: string) => {
        if (command === TEMPLATES.status)
          return {
            eligible: true,
            applicationName: '工作台模板',
            template: status ? { templateName: '工作台模板', templateStatus: status } : null,
          };
        if (command === TEMPLATES.apply || command === IDS.pending) return null;
        if (command === IDS.status) return { enabled: false };
        if (command === IDS.releases) return [];
        throw new Error(command);
      });
      render(
        <VersionWorkbenchContent
          section="releases"
          pluginContext={
            {
              backend: { applicationId: 'release-app' },
              commands: { execute },
            } as unknown as PluginContext
          }
        />,
      );
      const open = await screen.findByRole('button', {
        name: status ? '查看模板信息' : '申请为应用模板',
      });
      await waitFor(() => expect(open).toBeEnabled());
      fireEvent.click(open);
      const dialog = within(await screen.findByRole('dialog'));
      const nameField = await dialog.findByDisplayValue('工作台模板');
      if (canSubmit) {
        await waitFor(() => expect(nameField).toBeEnabled());
        fireEvent.click(await dialog.findByRole('button', { name: '提交申请' }));
        await waitFor(() =>
          expect(execute).toHaveBeenCalledWith(
            TEMPLATES.apply,
            expect.objectContaining({ templateName: '工作台模板' }),
          ),
        );
      } else {
        expect(nameField).toBeDisabled();
        expect(dialog.queryByRole('button', { name: '提交申请' })).toBeNull();
        const form = (nameField as HTMLInputElement).form!;
        await act(async () => {
          fireEvent.submit(form);
        });
        expect(execute.mock.calls.map(([command]) => command)).not.toContain(TEMPLATES.apply);
      }
    },
  );

  it('renders only the selected independent version page without writing on navigation', async () => {
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === TEMPLATES.status) return { eligible: false };
      if ([IDS.history, IDS.releases, IDS.importSessions].includes(command as typeof IDS.history))
        return [];
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          {
            backend: { applicationId: 'navigation-app' },
            commands: { execute },
          } as unknown as PluginContext
        }
      />,
    );
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.history, undefined));
    expect(screen.queryByRole('textbox', { name: '本次保存说明' })).not.toBeInTheDocument();
    for (const label of ['版本发布', '导出内容', '导入模块']) {
      fireEvent.click(sectionButton(label));
      expect(sectionButton(label)).toHaveAttribute('aria-current', 'page');
    }
    await screen.findByRole('combobox', { name: '继续已有导入会话' });
    expect(screen.queryByRole('button', { name: /^刷\s*新$/ })).not.toBeInTheDocument();
    fireEvent.click(sectionButton('Git 保存'));
    expect(screen.queryByRole('textbox', { name: '本次保存说明' })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('版本号（不含 Tag 前缀）')).not.toBeInTheDocument();
    expect(screen.queryByRole('combobox', { name: '继续已有导入会话' })).not.toBeInTheDocument();
    await waitFor(() =>
      expect(screen.getByRole('button', { name: '预览并保存到 Git' })).toBeEnabled(),
    );
    expect(
      execute.mock.calls.every(([command]) =>
        [
          IDS.pending,
          IDS.status,
          IDS.history,
          IDS.releases,
          IDS.importSessions,
          TEMPLATES.status,
          SUBMISSION_COMMANDS.status,
        ].includes(command as typeof IDS.pending),
      ),
    ).toBe(true);
  });

  it('uses native preview tabs and only pins a version page after a top-tab double click', async () => {
    const tabs = new TabManager();
    const editor = createEditor({ tabManager: tabs });
    const plugin = createProjectVersionPlugin();
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === 'workbench.openView') return editor.commands.execute(command, payload);
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if ([IDS.history, IDS.releases, IDS.importSessions].includes(command as typeof IDS.history))
        return [];
      throw new Error(command);
    });
    const pluginContext = {
      backend: { applicationId: 'native-navigation-app' },
      commands: { execute },
    } as unknown as PluginContext;
    function NativeHost() {
      const [snapshot, setSnapshot] = useState(() => tabs.getSnapshot());
      useEffect(() => {
        const unsubscribe = tabs.subscribe(setSnapshot);
        setSnapshot(tabs.getSnapshot());
        return unsubscribe;
      }, []);
      const active = snapshot.tabs.find((tab) => tab.fileId === snapshot.activeTabId);
      const viewId = active?.kind === 'workbench' ? active.viewId : undefined;
      const sidebarContext = useMemo<SidebarTabRenderContext>(
        () => ({
          file: { type: viewId, isWorkbench: active?.kind === 'workbench' },
          selection: {},
          commands: {},
          environment: { pluginContext },
        }),
        [viewId, active?.kind],
      );
      const view = plugin.contributes?.workbenchViews?.find((item) => item.id === viewId);
      return (
        <>
          <div role="region" aria-label="原生工作台页签">
            <EditorTabs
              tabs={snapshot.tabs}
              activeTabId={snapshot.activeTabId}
              onActivateTab={(fileId) => void editor.commands.execute('tab.activate', { fileId })}
              onPinTab={(fileId) => void editor.commands.execute('tab.pin', { fileId })}
            />
          </div>
          {plugin.contributes?.primaryPanels?.[0]?.render(sidebarContext)}
          <main key={viewId} aria-label="当前版本页面">
            {active?.kind === 'workbench' &&
              view?.render(pluginContext, {
                fileId: active.fileId,
                fileName: active.fileName,
                viewId: active.viewId,
                instanceId: active.instanceId,
                params: active.params,
              })}
          </main>
        </>
      );
    }
    const rendered = render(<NativeHost />);
    const tabList = screen.getByRole('region', { name: '原生工作台页签' });
    await within(tabList).findByText('Git 保存');
    for (const item of VERSION_NAVIGATION_ITEMS) {
      fireEvent.click(sectionButton(item.label));
      await waitFor(() =>
        expect(sectionButton(item.label)).toHaveAttribute('aria-current', 'page'),
      );
      expect(tabs.getTabs()).toEqual([
        expect.objectContaining({
          kind: 'workbench',
          fileId: `workbench:${item.viewId}`,
          viewId: item.viewId,
          isPreview: true,
        }),
      ]);
      expect(within(tabList).getByText(item.label)).toHaveClass('italic');
    }
    expect(screen.queryByRole('textbox', { name: '本次保存说明' })).not.toBeInTheDocument();
    expect(screen.queryByPlaceholderText('版本号（不含 Tag 前缀）')).not.toBeInTheDocument();

    fireEvent.doubleClick(within(tabList).getByText('导入模块'));
    await waitFor(() =>
      expect(tabs.getTab('workbench:project-version.import')?.isPreview).toBe(false),
    );
    expect(within(tabList).getByText('导入模块')).not.toHaveClass('italic');

    fireEvent.click(sectionButton('Git 保存'));
    fireEvent.click(sectionButton('Git 保存'));
    await waitFor(() => expect(sectionButton('Git 保存')).toHaveAttribute('aria-current', 'page'));
    expect(tabs.getTabs()).toEqual([
      expect.objectContaining({ viewId: 'project-version.import', isPreview: false }),
      expect.objectContaining({ viewId: 'project-version.git', isPreview: true }),
    ]);
    expect(tabs.getActiveTab()?.fileId).toBe('workbench:project-version.git');
    expect(screen.getByRole('button', { name: '预览并保存到 Git' })).toBeInTheDocument();
    expect(within(tabList).getByText('Git 保存')).toHaveClass('italic');

    fireEvent.click(sectionButton('版本发布'));
    await waitFor(() => expect(sectionButton('版本发布')).toHaveAttribute('aria-current', 'page'));
    expect(tabs.getTabs()).toEqual([
      expect.objectContaining({ viewId: 'project-version.import', isPreview: false }),
      expect.objectContaining({ viewId: 'project-version.releases', isPreview: true }),
    ]);
    expect(within(tabList).queryByText('Git 保存')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '预览发布' })).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('版本号（不含 Tag 前缀）')).not.toBeInTheDocument();

    fireEvent.click(within(tabList).getByText('导入模块'));
    await waitFor(() => expect(sectionButton('导入模块')).toHaveAttribute('aria-current', 'page'));
    expect(sectionButton('版本发布')).not.toHaveAttribute('aria-current');
    expect(tabs.getActiveTab()?.fileId).toBe('workbench:project-version.import');
    expect(screen.queryByPlaceholderText('版本号（不含 Tag 前缀）')).not.toBeInTheDocument();
    expect(screen.getByRole('combobox', { name: '继续已有导入会话' })).toBeInTheDocument();
    fireEvent.click(sectionButton('导入模块'));
    await waitFor(() => expect(tabs.getTabs()).toHaveLength(2));
    expect(tabs.getTab('workbench:project-version.import')?.isPreview).toBe(false);
    expect(
      execute.mock.calls.every(([command]) =>
        [
          'workbench.openView',
          IDS.pending,
          IDS.status,
          IDS.history,
          IDS.releases,
          IDS.importSessions,
          TEMPLATES.status,
          SUBMISSION_COMMANDS.status,
        ].includes(command),
      ),
    ).toBe(true);
    rendered.unmount();
    editor.destroy();
  });

  it.each(['git', 'releases'] as const)(
    'requires explicit ref skipping and another preflight before manual sync on %s',
    async (section) => {
      const base = {
        planId: 'sync-plan',
        fingerprint: 'a'.repeat(64),
        expectedRevision: '1',
        expectedGeneration: '0',
        configRevision: '2',
        skippedRefs: [],
        canExecute: false,
        rows: [
          {
            ref: 'refs/heads/development',
            kind: 'BRANCH',
            action: 'CONFLICT',
            localObjectId: 'a'.repeat(40),
            remoteObjectId: 'b'.repeat(40),
          },
          { ref: 'refs/tags/V1', kind: 'TAG', action: 'FETCH', remoteObjectId: 'c'.repeat(40) },
        ],
      };
      const checked = {
        ...base,
        planId: 'sync-replanned',
        skippedRefs: ['refs/heads/development'],
        canExecute: true,
      };
      const execute = vi.fn(async (command: string, payload?: unknown) => {
        if (command === IDS.pending) return null;
        if (command === IDS.status) return { enabled: true };
        if (command === IDS.history || command === IDS.releases) return [];
        if (command === IDS.syncPlan) return payload ? checked : base;
        if (command === IDS.sync)
          return {
            operationId: 'sync-op',
            operationType: 'GIT_SYNC',
            state: 'SUCCEEDED',
            dbApplied: false,
          };
        throw new Error(command);
      });
      render(
        <VersionWorkbenchContent
          section={section}
          pluginContext={
            { backend: { applicationId: 'app' }, commands: { execute } } as unknown as PluginContext
          }
        />,
      );
      const sync = screen.getByRole('button', { name: '手动同步' });
      await waitFor(() => expect(sync).toBeEnabled());
      fireEvent.click(sync);
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/FETCH 只更新本地 Git，不恢复平台草稿/)).toBeInTheDocument();
      expect(within(dialog).getByRole('button', { name: '确认同步' })).toBeDisabled();
      fireEvent.click(within(dialog).getAllByRole('checkbox')[1]!);
      expect(execute.mock.calls.filter(([command]) => command === IDS.syncPlan)).toHaveLength(1);
      fireEvent.click(within(dialog).getByRole('button', { name: '按跳过选择重新预检' }));
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(IDS.syncPlan, {
          skippedRefs: ['refs/heads/development'],
        }),
      );
      await waitFor(() =>
        expect(within(dialog).getByRole('button', { name: '确认同步' })).toBeEnabled(),
      );
      fireEvent.click(within(dialog).getByRole('button', { name: '确认同步' }));
      await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.sync, { plan: checked }));
      expect(
        execute.mock.calls.some(([command]) => command === IDS.restore || command === IDS.import),
      ).toBe(false);
    },
  );

  it.each(['git', 'releases'] as const)(
    'shows the same Git actions but disables manual synchronization for a local-only %s page',
    async (section) => {
      const execute = vi.fn(async (command: string) =>
        command === IDS.pending ? null : command === IDS.status ? { enabled: false } : [],
      );
      render(
        <VersionWorkbenchContent
          section={section}
          pluginContext={
            {
              backend: { applicationId: 'local-app' },
              commands: { execute },
            } as unknown as PluginContext
          }
        />,
      );
      const configuration = screen.getByRole('button', { name: 'Git 配置' });
      await waitFor(() => expect(configuration).toBeEnabled());
      const sync = screen.getByRole('button', { name: '手动同步' });
      expect(configuration.closest('.ant-card-head')).toContainElement(sync);
      expect(
        configuration.compareDocumentPosition(sync) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(sync).toBeDisabled();
      fireEvent.click(sync);
      expect(execute).not.toHaveBeenCalledWith(IDS.syncPlan, undefined);
      fireEvent.click(configuration);
      expect(execute).toHaveBeenCalledWith('workbench.openView', { viewId: 'settings' });
      expect(
        screen.getByRole('button', { name: section === 'git' ? '预览并保存到 Git' : '预览发布' }),
      ).toBeEnabled();
    },
  );

  it('shows the confirmed remote status independently while history is pending or fails', async () => {
    let rejectHistory!: (reason: Error) => void;
    const history = new Promise<unknown>((_resolve, reject) => {
      rejectHistory = reject;
    });
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true, branch: 'development' };
      if (command === IDS.history) return history;
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          { backend: { applicationId: 'app' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );

    await screen.findByText('已启用远端同步');
    expect(screen.getByText('development')).toBeInTheDocument();
    expect(screen.queryByText('本地 Git', { exact: true })).not.toBeInTheDocument();
    await act(async () => rejectHistory(new Error('历史读取失败，请检查仓库')));

    expect(await screen.findByText('历史读取失败，请检查仓库')).toBeInTheDocument();
    expect(screen.getByText('已启用远端同步')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '手动同步' })).toBeEnabled();
    expect(screen.queryByText('本地 Git', { exact: true })).not.toBeInTheDocument();
  });

  it('shows unknown status until verified and keeps history when a later status refresh fails', async () => {
    let statusReads = 0;
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) {
        if (++statusReads === 1) return { enabled: false };
        throw new Error('Git 状态读取失败');
      }
      if (command === IDS.history)
        return [{ commitId: 'a'.repeat(40), message: '已加载的开发提交' }];
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          { backend: { applicationId: 'app' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );

    expect(screen.getByText('Git 状态尚未确认')).toBeInTheDocument();
    expect(screen.queryByText('本地 Git', { exact: true })).not.toBeInTheDocument();
    await screen.findByText('本地 Git', { exact: true });
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '刷新' }));

    expect(await screen.findByText('Git 状态读取失败')).toBeInTheDocument();
    expect(screen.getByText('Git 状态尚未确认')).toBeInTheDocument();
    expect(screen.getByText('已加载的开发提交')).toBeInTheDocument();
    expect(screen.queryByText('本地 Git', { exact: true })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '手动同步' })).toBeDisabled();
  });

  it('ends inaccessible local tracking explicitly and reloads the clean workspace only on a separate action', async () => {
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending)
        return {
          state: 'LOCAL_INACCESSIBLE',
          canEndLocalTracking: true,
          idempotencyKey: 'original-key',
        };
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.history) return [];
      if (command === IDS.releases) return [];
      if (command === IDS.endLocalTracking)
        return { trackingEnded: true, requiresOriginalEnvironmentVerification: true };
      if (command === IDS.reloadWorkspace) return { reloading: true };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchContent
        section="export"
        pluginContext={
          { backend: { applicationId: 'app' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );
    const end = await screen.findByRole('button', { name: '结束当前本地跟踪' });
    expect(await workspaceReloadItem()).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('button', { name: '异常处理' }));
    fireEvent.click(end);
    const dialog = await screen.findByRole('dialog');
    expect(await within(dialog).findByText(/不撤销或重放服务端操作/)).toBeInTheDocument();
    fireEvent.click(await within(dialog).findByRole('button', { name: '确认结束并保留原记录' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.endLocalTracking, {
        idempotencyKey: 'original-key',
        confirmEndLocalTracking: true,
      }),
    );
    const reload = await workspaceReloadItem();
    await waitFor(() => expect(reload).not.toHaveAttribute('aria-disabled', 'true'));
    expect(
      execute.mock.calls.some(
        ([command]) =>
          command === IDS.reloadWorkspace || command === IDS.retry || command === IDS.restore,
      ),
    ).toBe(false);
    fireEvent.click(reload);
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.reloadWorkspace, undefined));
  });

  it('saves a full development snapshot without displaying or blocking on business coverage errors', async () => {
    const diagnostic = {
      severity: 'ERROR',
      code: 'missing_reference',
      message: '开发中的引用尚未闭合',
      referencePath: 'appSetUp.refs',
    };
    const plan = {
      planId: 'development-snapshot',
      branch: 'development',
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
    const savedCommit = { commitId: 'a'.repeat(40), packageScope: 'FULL', message: '本次快照' };
    const history: (typeof savedCommit)[] = [];
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.history) return [...history];
      if (command === IDS.snapshotPlan) return plan;
      if (command === IDS.download) return { downloaded: true };
      if (command === IDS.snapshot) {
        history.push(savedCommit);
        return {
          operationId: 'saved-development',
          operationType: 'SNAPSHOT',
          state: 'SUCCEEDED',
        };
      }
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
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(screen.queryByText('开发中的引用尚未闭合')).not.toBeInTheDocument();
    const dialog = within(screen.getByRole('dialog'));
    expect(dialog.getByText(/保存当前研发内容到开发分支/)).toAppearBefore(
      dialog.getByRole('textbox', { name: '本次保存说明' }),
    );
    expect(dialog.queryByText('development')).not.toBeInTheDocument();
    const download = screen.getByRole('button', { name: '下载预览包' });
    expect(dialog.getByText('文件：4')).toAppearBefore(download);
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
    expect(await screen.findByRole('row', { name: /本次快照/ })).toBeInTheDocument();
  });

  it('allows viewing and downloading a single-document commit while blocking full project restore', async () => {
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.history)
        return [{ commitId: 'a'.repeat(40), packageScope: 'PARTIAL', message: '单文档提交' }];
      if (command === IDS.download) return { downloaded: true };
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
    expect(screen.getByRole('row', { name: '提交 说明 提交时间 作者 操作' })).toBeVisible();
    expect(screen.getByRole('button', { name: '查看' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '下载' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.download, { kind: 'commit', id: 'a'.repeat(40) }),
    );
    const restore = screen.getByRole('button', { name: '预览恢复' });
    expect(restore).toBeDisabled();
    expect(restore).toHaveAttribute(
      'title',
      '单文档版本请在控制台“版本管理”中恢复；整项目恢复需要完整快照。',
    );
    expect(execute.mock.calls.some(([command]) => command === IDS.restorePlan)).toBe(false);
  });

  it('discards a cancelled snapshot note and ignores its late plan after reopening', async () => {
    let resolveFirst!: (value: unknown) => void;
    let resolveSecond!: (value: unknown) => void;
    const preview = vi
      .fn()
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveFirst = resolve;
          }),
      )
      .mockImplementationOnce(
        () =>
          new Promise((resolve) => {
            resolveSecond = resolve;
          }),
      );
    const { context, execute } = releaseHost({ snapshotPreview: preview });
    render(<VersionWorkbenchView pluginContext={context} />);
    const open = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(open).toBeEnabled());
    expect(screen.queryByRole('textbox', { name: '本次保存说明' })).not.toBeInTheDocument();
    fireEvent.click(open);
    const first = within(await screen.findByRole('dialog'));
    expect(first.getByText('Git 保存预览')).toBeInTheDocument();
    fireEvent.change(first.getByRole('textbox', { name: '本次保存说明' }), {
      target: { value: '已取消的说明' },
    });
    fireEvent.click(first.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(execute.mock.calls.some(([id]) => id === IDS.snapshot)).toBe(false);
    fireEvent.click(open);
    const next = within(await screen.findByRole('dialog'));
    const note = next.getByRole('textbox', { name: '本次保存说明' });
    expect(note).toHaveValue('');
    expect(note).toBeEnabled();
    expect(note).toHaveAttribute('maxlength', '2000');
    fireEvent.change(note, { target: { value: '本次草稿修改' } });
    await act(async () => resolveFirst({ ...releasePlan, planId: 'old' }));
    expect(next.getByRole('button', { name: /确认保存$/ })).toBeDisabled();
    const currentPlan = { ...releasePlan, planId: 'new' };
    await act(async () => resolveSecond(currentPlan));
    fireEvent.change(note, { target: { value: '最终的提交说明' } });
    fireEvent.click(next.getByRole('button', { name: '确认保存' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.snapshot, {
        plan: currentPlan,
        note: '最终的提交说明',
      }),
    );
    expect(preview).toHaveBeenCalledTimes(2);
    expect(execute.mock.calls.filter(([id]) => id === IDS.snapshot)).toHaveLength(1);
  });

  it('keeps the note and allows previewing again after the snapshot plan fails', async () => {
    const preview = vi
      .fn()
      .mockRejectedValueOnce(new Error('快照预览失败'))
      .mockResolvedValueOnce({ ...releasePlan, planId: 'ok' });
    const { context, execute } = releaseHost({ snapshotPreview: preview });
    render(<VersionWorkbenchView pluginContext={context} />);
    const open = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(open).toBeEnabled());
    fireEvent.click(open);
    const dialog = within(await screen.findByRole('dialog'));
    expect(await dialog.findByText('快照预览失败')).toBeInTheDocument();
    expect(dialog.getByRole('button', { name: '确认保存' })).toBeDisabled();
    const note = dialog.getByRole('textbox', { name: '本次保存说明' });
    fireEvent.change(note, { target: { value: '预览重试时保留' } });
    fireEvent.click(dialog.getByRole('button', { name: '重新读取预览' }));
    await waitFor(() => expect(dialog.getByRole('button', { name: '确认保存' })).toBeEnabled());
    expect(note).toHaveValue('预览重试时保留');
    expect(execute.mock.calls.some(([id]) => id === IDS.snapshot)).toBe(false);
  });

  const key = { kind: 'page', portableKey: 'page-source' };
  const source = {
    uploadId: 'upload',
    nodes: [],
    objects: [{ objectKey: key, sourceKey: { pageId: 'source' } }],
  };
  it('loads a selected template into the existing module import preview without creating a session', async () => {
    const execute = vi.fn(async (command: string, _payload?: unknown) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.importSessions) return [];
      if (command === TEMPLATES.list)
        return [{ templateId: 'template-1', templateName: '采购模板' }];
      if (command === TEMPLATES.importSource) return source;
      if (command === IDS.targetOptions) return { directories: [] };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchContent
        pluginContext={
          {
            backend: { applicationId: 'template-target' },
            commands: { execute },
          } as unknown as PluginContext
        }
        section="import"
        initialTemplateId="template-1"
      />,
    );
    const dialog = within(await screen.findByRole('dialog'));
    expect(dialog.getByText('从模板导入')).toBeInTheDocument();
    await dialog.findByText('采购模板');
    expect(execute.mock.calls.some(([command]) => command === TEMPLATES.importSource)).toBe(false);
    const load = await dialog.findByRole('button', { name: '载入模板' });
    await waitFor(() => expect(load).toBeEnabled());
    fireEvent.click(load);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(TEMPLATES.importSource, { templateId: 'template-1' }),
    );
    expect(execute).toHaveBeenCalledWith(IDS.targetOptions, { stage: 'design' });
    expect(execute.mock.calls.some(([command]) => command === IDS.createImportSession)).toBe(false);
  });
  it('loads pre-prepared template handoff directly without reopening the template picker', async () => {
    const execute = vi.fn(async (command: string, _payload?: unknown) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.importSessions) return [];
      if (command === IDS.targetOptions) return { directories: [] };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchContent
        pluginContext={
          {
            backend: { applicationId: 'template-target' },
            commands: { execute },
          } as unknown as PluginContext
        }
        section="import"
        initialTemplateId="template-1"
        initialPreparedSource={source}
      />,
    );
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.targetOptions, { stage: 'design' }),
    );
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(execute.mock.calls.some(([command]) => command === TEMPLATES.list)).toBe(false);
    expect(execute.mock.calls.some(([command]) => command === TEMPLATES.importSource)).toBe(false);
    expect(
      await screen.findByRole('button', { name: '冻结选择并创建导入会话' }),
    ).toBeInTheDocument();
  });
  const diagnostic = {
    severity: 'ERROR',
    code: 'update_confirmation_required',
    sourceKey: { kind: 'page', sourceKey: { pageId: 'source' } },
    message: '需确认更新',
  };
  const releasePlan = {
    planId: 'independent-release-plan',
    fingerprint: 'f'.repeat(64),
    contentDigest: 'c'.repeat(64),
    expectedRevision: '5',
    expectedGeneration: '0',
    expectedHead: null,
    configRevision: '1',
    canExecute: true,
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
      status?: () => Promise<unknown>;
      list?: (released: boolean) => Promise<unknown>;
      download?: () => Promise<unknown>;
      preview?: () => Promise<unknown>;
      snapshotPreview?: () => Promise<unknown>;
      release?: () => Promise<unknown>;
      reloadWorkspace?: () => Promise<unknown>;
      history?: unknown[];
      dismiss?: () => Promise<unknown>;
    } = {},
    applicationId = 'independent-release-project',
  ) {
    let released = false;
    const execute = vi.fn(async (command: string, payload?: unknown) => {
      if (command === IDS.pending) return options.pending ?? null;
      if (command === IDS.status) return options.status?.() ?? { enabled: true };
      if (command === IDS.history) return options.history ?? [];
      if (command === IDS.serverOperations || command === IDS.importSessions) return [];
      if (command === IDS.releases)
        return options.list ? options.list(released) : released ? [releaseRow] : [];
      if (command === IDS.download) return options.download?.() ?? { downloaded: true };
      if (command === IDS.releasePlan) return options.preview?.() ?? releasePlan;
      if (command === IDS.snapshotPlan) return options.snapshotPreview?.() ?? releasePlan;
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
  async function openReleaseDialog(execute: ReturnType<typeof releaseHost>['execute']) {
    fireEvent.click(sectionButton('版本发布'));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
    const preview = screen.getByRole('button', { name: '预览发布' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    return screen.findByRole('dialog', { name: '发布预览' });
  }
  async function confirmRelease(execute: ReturnType<typeof releaseHost>['execute']) {
    const dialog = await openReleaseDialog(execute);
    fireEvent.change(within(dialog).getByPlaceholderText('版本号（不含 Tag 前缀）'), {
      target: { value: releaseRow.versionLabel },
    });
    const confirm = within(dialog).getByRole('button', { name: '确认发布' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(execute.mock.calls.filter(([command]) => command === IDS.release)).toHaveLength(1),
    );
  }

  it.each(['git', 'releases', 'export', 'import'] as const)(
    'keeps normal %s recovery actions in a popup and lets users explicitly check and reload',
    async (section) => {
      const { context, execute } = releaseHost();
      render(<VersionWorkbenchContent section={section} pluginContext={context} />);
      const toolbar = screen.getByRole('button', { name: '异常处理' }).closest('header')!;
      const refreshButton = { name: /^刷\s*新$/ };
      if (section === 'git' || section === 'releases') {
        expect(await within(toolbar).findByRole('button', refreshButton)).toBeEnabled();
      } else {
        expect(within(toolbar).queryByRole('button', refreshButton)).not.toBeInTheDocument();
      }
      expect(within(toolbar).queryByRole('button', { name: '核对服务器原操作' })).toBeNull();
      expect(within(toolbar).queryByRole('button', { name: '重新加载工作区' })).toBeNull();
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      expect(
        execute.mock.calls.some(
          ([command]) => command === IDS.serverOperations || command === IDS.reloadWorkspace,
        ),
      ).toBe(false);
      const menu = await openRecoveryMenu();
      const check = menu.getByRole('menuitem', { name: '核对服务器原操作' });
      const reload = menu.getByRole('menuitem', { name: '重新加载工作区' });
      expect(check).not.toHaveAttribute('aria-disabled', 'true');
      expect(reload).not.toHaveAttribute('aria-disabled', 'true');
      expect(toolbar).not.toContainElement(check);
      fireEvent.click(check);
      await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.serverOperations, undefined));
      await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
      const reopened = await openRecoveryMenu();
      fireEvent.click(reopened.getByRole('menuitem', { name: '重新加载工作区' }));
      await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.reloadWorkspace, undefined));
      expect(
        execute.mock.calls.filter(([command]) => command === IDS.serverOperations),
      ).toHaveLength(1);
      expect(
        execute.mock.calls.filter(([command]) => command === IDS.reloadWorkspace),
      ).toHaveLength(1);
      expect(
        execute.mock.calls.some(([command]) =>
          [IDS.snapshot, IDS.release, IDS.restore, IDS.retry, IDS.dismiss].includes(
            command as typeof IDS.snapshot,
          ),
        ),
      ).toBe(false);
    },
  );

  it('keeps the recovery menu and host dirty-work protection when reload fails', async () => {
    const { context, execute } = releaseHost({
      reloadWorkspace: async () => {
        throw new Error('请先保存未保存内容');
      },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.history, undefined));
    const menu = await openRecoveryMenu();
    fireEvent.click(menu.getByRole('menuitem', { name: '重新加载工作区' }));
    expect(await screen.findByText('重新加载工作区失败：请先保存未保存内容')).toBeVisible();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '异常处理' })).toBeVisible();
    expect(screen.queryByRole('button', { name: '核对服务器原操作' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '重新加载工作区' })).not.toBeInTheDocument();
    expect(execute.mock.calls.filter(([command]) => command === IDS.reloadWorkspace)).toHaveLength(
      1,
    );
    expect(
      execute.mock.calls.some(([command]) =>
        [IDS.snapshot, IDS.release, IDS.restore, IDS.retry, IDS.dismiss].includes(
          command as typeof IDS.snapshot,
        ),
      ),
    ).toBe(false);
  });

  it.each([
    ['SNAPSHOT', 'git'],
    ['SNAPSHOT', 'releases'],
    ['RELEASE', 'git'],
    ['RELEASE', 'releases'],
  ] as const)(
    'summarizes a successful %s on the %s page using its actual operation type and collapsed details',
    async (operationType, section) => {
      const receipt = {
        ...releaseReceipt,
        operationType,
        operationId: `completed-${operationType}`,
      };
      const { context, execute } = releaseHost({ pending: receipt });
      render(<VersionWorkbenchView pluginContext={context} />);
      if (section === 'releases') fireEvent.click(sectionButton('版本发布'));
      const caption = operationType === 'SNAPSHOT' ? '保存成功' : '版本发布成功';
      const success = await screen.findByText(caption);
      expect(success).toBeVisible();
      expect(
        screen.queryByText(operationType === 'SNAPSHOT' ? '版本发布成功' : '保存成功'),
      ).not.toBeInTheDocument();
      const result = success.closest('.ant-card') as HTMLElement;
      const summary = within(result).getByText('详情');
      const details = summary.closest('details')!;
      expect(details).not.toHaveAttribute('open');
      expect(within(result).getByText(receipt.operationId)).not.toBeVisible();
      expect(screen.queryByRole('button', { name: '核对原操作' })).not.toBeInTheDocument();
      expect(
        screen.queryByRole('button', { name: '结束跟踪并重载干净工作区' }),
      ).not.toBeInTheDocument();
      expect(screen.getByRole('button', { name: '异常处理' })).toBeVisible();
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      const complete = within(result).getByRole('button', { name: /^完\s*成$/ });
      expect(within(result).getAllByRole('button')).toEqual([complete]);
      fireEvent.click(summary);
      await waitFor(() => expect(details).toHaveAttribute('open'));
      expect(within(result).getByText(/操作编号/)).toBeVisible();
      expect(within(result).getByText(receipt.operationId)).toBeVisible();
      await waitFor(() => expect(complete).toBeEnabled());
      fireEvent.click(complete);
      await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.dismiss, undefined));
      await waitFor(() => expect(screen.queryByText(caption)).not.toBeInTheDocument());
      expect(execute.mock.calls.filter(([command]) => command === IDS.dismiss)).toHaveLength(1);
      expect(
        execute.mock.calls.some(([command]) =>
          [
            IDS.snapshot,
            IDS.release,
            IDS.retry,
            IDS.recover,
            IDS.finishAndReload,
            IDS.reloadWorkspace,
          ].includes(command as typeof IDS.snapshot),
        ),
      ).toBe(false);
    },
  );

  it('keeps release drafts and the open release preview across a real locale change', async () => {
    await changeLanguage('zh-CN');
    const { context, execute } = releaseHost();
    render(<VersionWorkbenchView pluginContext={context} />);
    const dialog = await openReleaseDialog(execute);
    const name = within(dialog).getByPlaceholderText('版本号（不含 Tag 前缀）');
    const note = within(dialog).getByRole('textbox', { name: '发布说明' });
    fireEvent.change(name, { target: { value: '我的发布版本' } });
    fireEvent.change(note, { target: { value: '保留中文发布说明' } });
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: '确认发布' })).toBeEnabled(),
    );
    const commandsBeforeSwitch = execute.mock.calls.length;

    await act(async () => changeLanguage('en-US'));

    expect(sectionButton('Publish version')).toHaveAttribute('aria-current', 'page');
    expect(screen.getByRole('button', { name: 'Confirm release' })).toBeEnabled();
    expect(screen.getByText('Release preview')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Version without tag prefix')).toBe(name);
    expect(name).toHaveValue('我的发布版本');
    expect(note).toHaveValue('保留中文发布说明');
    expect(execute).toHaveBeenCalledTimes(commandsBeforeSwitch);
    expect(execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);

    await act(async () => changeLanguage('zh-CN'));
    expect(screen.getByRole('button', { name: '确认发布' })).toBeEnabled();
    expect(name).toHaveValue('我的发布版本');
    expect(note).toHaveValue('保留中文发布说明');
    expect(execute).toHaveBeenCalledTimes(commandsBeforeSwitch);
  });

  it('shows release counts before a version is entered and keeps drafts after cancelling', async () => {
    const { context, execute } = releaseHost();
    render(<VersionWorkbenchView pluginContext={context} />);
    fireEvent.click(sectionButton('版本发布'));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
    expect(screen.queryByPlaceholderText('版本号（不含 Tag 前缀）')).not.toBeInTheDocument();
    expect(screen.queryByRole('textbox', { name: '发布说明' })).not.toBeInTheDocument();
    const dialog = await openReleaseDialog(execute);
    const name = within(dialog).getByPlaceholderText('版本号（不含 Tag 前缀）');
    const note = within(dialog).getByRole('textbox', { name: '发布说明' });
    expect(name).toHaveAttribute('maxLength', '200');
    expect(note).toHaveAttribute('maxLength', '2000');
    expect(note).toHaveAttribute('placeholder', '填写本次发布的主要变更（可选）');
    await waitFor(() => expect(within(dialog).getByText('对象：3')).toBeVisible());
    expect(within(dialog).getByText('文件：4')).toBeVisible();
    expect(within(dialog).getByText(/将项目的正式内容保存到 release 分支/)).toAppearBefore(name);
    const download = within(dialog).getByRole('button', { name: '下载预览包' });
    expect(within(dialog).getByText('文件：4')).toAppearBefore(download);
    fireEvent.click(download);
    await waitFor(() => expect(download).toBeEnabled());
    expect(execute).toHaveBeenCalledWith(IDS.download, {
      kind: 'release-preview',
      id: releasePlan.planId,
    });
    const confirm = within(dialog).getByRole('button', { name: '确认发布' });
    expect(confirm).toBeDisabled();
    fireEvent.change(name, { target: { value: '   ' } });
    expect(confirm).toBeDisabled();

    fireEvent.change(name, { target: { value: '继续编辑的版本' } });
    fireEvent.change(note, { target: { value: '尚未发布的说明' } });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(within(dialog).getByRole('button', { name: /^(Cancel|取消)$/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const reopened = await openReleaseDialog(execute);
    expect(within(reopened).getByPlaceholderText('版本号（不含 Tag 前缀）')).toHaveValue(
      '继续编辑的版本',
    );
    expect(within(reopened).getByRole('textbox', { name: '发布说明' })).toHaveValue(
      '尚未发布的说明',
    );
    await waitFor(() => expect(within(reopened).getByText('对象：3')).toBeVisible());
    expect(within(reopened).getByRole('button', { name: '确认发布' })).toBeEnabled();
    expect(execute.mock.calls.filter(([command]) => command === IDS.releasePlan)).toHaveLength(2);
    expect(execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);
  });

  it('confirms the last edited label and note with one frozen release plan', async () => {
    const finalNote = '  修复导入\n新增发布说明  ';
    const { context, execute } = releaseHost({
      list: async (released) =>
        released ? [{ ...releaseRow, versionLabel: '1.2.1', note: finalNote }] : [],
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    const dialog = within(await openReleaseDialog(execute));
    await dialog.findByText('对象：3');
    const name = dialog.getByPlaceholderText('版本号（不含 Tag 前缀）');
    const note = dialog.getByRole('textbox', { name: '发布说明' });
    fireEvent.change(name, { target: { value: '1.2.0' } });
    fireEvent.change(note, { target: { value: '初稿' } });
    fireEvent.change(name, { target: { value: '  1.2.1  ' } });
    fireEvent.change(note, { target: { value: finalNote } });
    await waitFor(() => expect(dialog.getByText('V1.2.1')).toBeVisible());
    fireEvent.click(dialog.getByRole('button', { name: '确认发布' }));
    const row = await screen.findByRole('row', { name: /1\.2\.1/ });
    expect(row).toHaveTextContent(finalNote.trim().replaceAll('\n', ' '));
    expect(execute.mock.calls.filter(([command]) => command === IDS.releasePlan)).toEqual([
      [IDS.releasePlan, undefined],
    ]);
    expect(execute.mock.calls.filter(([command]) => command === IDS.release)).toEqual([
      [IDS.release, { plan: releasePlan, versionLabel: '1.2.1', note: finalNote }],
    ]);
  });

  it('keeps the frozen package available when remote checks block confirmation', async () => {
    const { context, execute } = releaseHost({
      preview: async () => ({ ...releasePlan, canExecute: false }),
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    const dialog = within(await openReleaseDialog(execute));
    await dialog.findByText('文件：4');
    fireEvent.change(dialog.getByPlaceholderText('版本号（不含 Tag 前缀）'), {
      target: { value: '1.2.1' },
    });
    expect(dialog.getByRole('button', { name: '确认发布' })).toBeDisabled();
    fireEvent.click(dialog.getByRole('button', { name: '下载预览包' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.download, {
        kind: 'release-preview',
        id: releasePlan.planId,
      }),
    );
  });

  it('allows correcting a rejected version label on the same plan', async () => {
    const { context, execute } = releaseHost({
      release: vi
        .fn()
        .mockRejectedValueOnce(new Error('目标 Tag 已存在，请修改版本号'))
        .mockResolvedValueOnce(releaseReceipt),
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    const dialog = await openReleaseDialog(execute);
    fireEvent.change(within(dialog).getByPlaceholderText('版本号（不含 Tag 前缀）'), {
      target: { value: '1.0' },
    });
    fireEvent.change(within(dialog).getByRole('textbox', { name: '发布说明' }), {
      target: { value: '保留失败后的输入' },
    });
    const confirm = within(dialog).getByRole('button', { name: '确认发布' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    expect(await within(dialog).findByText('目标 Tag 已存在，请修改版本号')).toBeVisible();
    expect(within(dialog).getByPlaceholderText('版本号（不含 Tag 前缀）')).toBeEnabled();
    expect(within(dialog).getByRole('textbox', { name: '发布说明' })).toHaveValue(
      '保留失败后的输入',
    );
    fireEvent.change(within(dialog).getByPlaceholderText('版本号（不含 Tag 前缀）'), {
      target: { value: '1.1' },
    });
    fireEvent.click(confirm);
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(execute.mock.calls.filter(([command]) => command === IDS.releasePlan)).toHaveLength(1);
    expect(execute).toHaveBeenCalledWith(IDS.release, {
      plan: releasePlan,
      versionLabel: '1.1',
      note: '保留失败后的输入',
    });
  });

  it('locks the release form during confirmation and ignores its receipt after a host change', async () => {
    let complete!: (value: unknown) => void;
    const delayed = new Promise((resolve) => {
      complete = resolve;
    });
    const original = releaseHost({ release: () => delayed });
    const view = render(<VersionWorkbenchView pluginContext={original.context} />);
    const dialog = await openReleaseDialog(original.execute);
    const name = within(dialog).getByPlaceholderText('版本号（不含 Tag 前缀）');
    const note = within(dialog).getByRole('textbox', { name: '发布说明' });
    fireEvent.change(name, { target: { value: '旧作用域的版本' } });
    fireEvent.change(note, { target: { value: '旧作用域的说明' } });
    const confirm = within(dialog).getByRole('button', { name: '确认发布' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(original.execute).toHaveBeenCalledWith(IDS.release, {
        plan: releasePlan,
        versionLabel: '旧作用域的版本',
        note: '旧作用域的说明',
      }),
    );
    expect(name).toBeDisabled();
    expect(note).toBeDisabled();
    const cancel = within(dialog).getByRole('button', { name: /^(Cancel|取消)$/ });
    expect(cancel).toBeDisabled();
    fireEvent.click(cancel);
    const close = within(dialog).queryByRole('button', { name: 'Close' });
    if (close) {
      expect(close).toBeDisabled();
      fireEvent.click(close);
    }
    await waitFor(() => expect(dialog).toBeVisible());
    const next = releaseHost();
    view.rerender(<VersionWorkbenchView pluginContext={next.context} />);
    await waitFor(() => expect(next.execute).toHaveBeenCalledWith(IDS.releases, undefined));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const freshDialog = await openReleaseDialog(next.execute);
    expect(within(freshDialog).getByPlaceholderText('版本号（不含 Tag 前缀）')).toHaveValue('');
    expect(within(freshDialog).getByRole('textbox', { name: '发布说明' })).toHaveValue('');
    await act(async () => complete(releaseReceipt));
    expect(within(freshDialog).getByRole('button', { name: '确认发布' })).toBeDisabled();
    expect(next.execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);
  });

  it('keeps release inputs editable while reading and ignores a cancelled preview result', async () => {
    let resolveOld!: (value: unknown) => void;
    const oldContent = new Promise((resolve) => {
      resolveOld = resolve;
    });
    const preview = vi.fn().mockReturnValueOnce(oldContent).mockResolvedValueOnce(releasePlan);
    const { context, execute } = releaseHost({ preview });
    render(<VersionWorkbenchView pluginContext={context} />);
    const first = within(await openReleaseDialog(execute));
    const name = first.getByPlaceholderText('版本号（不含 Tag 前缀）');
    expect(name).toBeEnabled();
    fireEvent.change(name, { target: { value: '0.0.3' } });
    expect(first.getByRole('button', { name: /确认发布$/ })).toBeDisabled();
    expect(first.queryByRole('button', { name: '下载预览包' })).not.toBeInTheDocument();
    fireEvent.click(first.getByRole('button', { name: /^(Cancel|取消)$/ }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    const reopened = within(await openReleaseDialog(execute));
    await waitFor(() => expect(reopened.getByText('对象：3')).toBeVisible());
    await act(async () => resolveOld({ ...releasePlan, counts: { objects: 9, files: 8 } }));
    expect(reopened.queryByText('对象：9')).not.toBeInTheDocument();
    expect(reopened.getByText('对象：3')).toBeVisible();
    expect(execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);
  });

  it('retries an unsuccessful release content read without discarding the entered version', async () => {
    const preview = vi
      .fn()
      .mockRejectedValueOnce(new Error('无法读取发布内容'))
      .mockResolvedValueOnce(releasePlan);
    const { context, execute } = releaseHost({ preview });
    render(<VersionWorkbenchView pluginContext={context} />);
    const dialog = within(await openReleaseDialog(execute));
    await waitFor(() => expect(dialog.getByText('无法读取发布内容')).toBeVisible());
    const name = dialog.getByPlaceholderText('版本号（不含 Tag 前缀）');
    fireEvent.change(name, { target: { value: '0.0.3' } });
    expect(dialog.getByRole('button', { name: '确认发布' })).toBeDisabled();
    fireEvent.click(dialog.getByRole('button', { name: '重新读取预览' }));
    expect(await dialog.findByText('对象：3')).toBeVisible();
    expect(name).toHaveValue('0.0.3');
    expect(dialog.getByRole('button', { name: '确认发布' })).toBeEnabled();
    expect(execute.mock.calls.filter(([command]) => command === IDS.releasePlan)).toHaveLength(2);
    expect(execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);
  });

  it.each(['download', 'release'] as const)(
    'requires a fresh plan after %s reports a stale plan',
    async (command) => {
      const updated = { ...releasePlan, planId: 'fresh-plan', counts: { objects: 3, files: 5 } };
      const stale = Object.assign(new Error('预览内容已过期'), {
        payload: { data: { object: 'RELEASE_PLAN_STALE' } },
      });
      const preview = vi.fn().mockResolvedValueOnce(releasePlan).mockResolvedValueOnce(updated);
      const { context, execute } = releaseHost({
        preview,
        [command]: vi.fn().mockRejectedValueOnce(stale).mockResolvedValueOnce({}),
      });
      render(<VersionWorkbenchView pluginContext={context} />);
      const dialog = within(await openReleaseDialog(execute));
      fireEvent.change(dialog.getByRole('textbox', { name: '发布说明' }), {
        target: { value: '本次发布说明' },
      });
      fireEvent.change(dialog.getByRole('textbox', { name: '版本' }), {
        target: { value: '1.2.1' },
      });
      await dialog.findByText('文件：4');
      fireEvent.click(
        dialog.getByRole('button', { name: command === 'release' ? '确认发布' : '下载预览包' }),
      );
      expect(await dialog.findByText('预览内容已过期')).toBeVisible();
      expect(dialog.getByRole('button', { name: '确认发布' })).toBeDisabled();
      fireEvent.click(dialog.getByRole('button', { name: '重新读取预览' }));
      expect(await dialog.findByText('文件：5')).toBeVisible();
      expect(dialog.getByRole('textbox', { name: '发布说明' })).toHaveValue('本次发布说明');
      fireEvent.click(dialog.getByRole('button', { name: '下载预览包' }));
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(IDS.download, {
          kind: 'release-preview',
          id: updated.planId,
        }),
      );
      expect(execute.mock.calls.filter(([id]) => id === IDS.release)).toHaveLength(
        command === 'release' ? 1 : 0,
      );
    },
  );

  it('delegates workspace recovery to the host without treating a list refresh as a workspace reload', async () => {
    const { context, execute } = releaseHost();
    render(<VersionWorkbenchView pluginContext={context} />);
    fireEvent.click(sectionButton('导出内容'));
    const reload = await workspaceReloadItem();
    expect(screen.getByText(/工作区打开时会读取项目版本上下文/)).toBeInTheDocument();
    execute.mockClear();
    fireEvent.click(reload);
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.reloadWorkspace, undefined));
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(execute).toHaveBeenCalledTimes(1);
    expect(screen.queryByText('工作区重新加载成功')).not.toBeInTheDocument();
    fireEvent.click(sectionButton('Git 保存'));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.history, undefined));
    await waitFor(() => expect(screen.getByRole('button', { name: /^刷\s*新$/ })).toBeEnabled());
    execute.mockClear();
    fireEvent.click(screen.getByRole('button', { name: /^刷\s*新$/ }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.history, undefined));
    expect(execute.mock.calls.some(([command]) => command === IDS.reloadWorkspace)).toBe(false);
  });

  it('keeps the save entry available when the host rejects a workspace reload and shows the repair reason', async () => {
    const { context, execute } = releaseHost({
      status: async () => {
        throw new Error('Git 状态读取失败');
      },
      reloadWorkspace: async () => {
        throw new Error('工作区存在未保存内容，请先保存或导出备份');
      },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    await screen.findByText('Git 状态读取失败');
    const menu = await openRecoveryMenu();
    const reload = menu.getByRole('menuitem', { name: '重新加载工作区' });
    expect(reload).not.toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(reload);
    await screen.findByText('重新加载工作区失败：工作区存在未保存内容，请先保存或导出备份');
    expect(screen.getByRole('button', { name: '预览并保存到 Git' })).toBeEnabled();
    expect(execute.mock.calls.filter(([command]) => command === IDS.reloadWorkspace)).toHaveLength(
      1,
    );
    expect(execute.mock.calls.some(([command]) => command === IDS.dismiss)).toBe(false);
    const reopened = await openRecoveryMenu();
    expect(reopened.getByRole('menuitem', { name: '重新加载工作区' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
  });

  it('blocks workspace reload until the original version operation is handled', async () => {
    const { context, execute } = releaseHost({
      pending: { ...releaseReceipt, state: 'UNKNOWN' },
    });
    render(<VersionWorkbenchView pluginContext={context} />);
    await screen.findByText(releaseReceipt.operationId);
    const menu = await openRecoveryMenu();
    const reload = menu.getByRole('menuitem', { name: '重新加载工作区' });
    expect(reload).toHaveAttribute('aria-disabled', 'true');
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
    await screen.findByText('版本发布成功');
    const save = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(save).toBeEnabled());
    fireEvent.click(save);
    await waitFor(() => expect(screen.getByRole('button', { name: '确认保存' })).toBeEnabled());
    fireEvent.click(within(screen.getByRole('dialog')).getByRole('button', { name: 'Close' }));
    const restore = screen.getByRole('button', { name: '预览恢复' });
    await waitFor(() => expect(restore).toBeEnabled());
    fireEvent.click(restore);
    await screen.findByText('全量恢复预览');
    expect(execute).toHaveBeenCalledWith(IDS.restorePlan, { sourceCommitId: 'a'.repeat(40) });
    expect(screen.getByText('版本发布成功')).toBeInTheDocument();
    expect(execute.mock.calls.some(([command]) => command === IDS.dismiss)).toBe(false);
    expect(execute.mock.calls.some(([command]) => command === IDS.restore)).toBe(false);
  });

  it.each(['snapshot', 'release'] as const)(
    'rechecks and ends the succeeded tracker before starting the next %s',
    async (kind) => {
      const { context, execute } = releaseHost({ pending: releaseReceipt });
      render(<VersionWorkbenchView pluginContext={context} />);
      await screen.findByText('版本发布成功');
      if (kind === 'release') await confirmRelease(execute);
      else {
        const preview = screen.getByRole('button', { name: '预览并保存到 Git' });
        await waitFor(() => expect(preview).toBeEnabled());
        fireEvent.click(preview);
        const confirm = await screen.findByRole('button', { name: '确认保存' });
        await waitFor(() => expect(confirm).toBeEnabled());
        fireEvent.click(confirm);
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
    fireEvent.click(sectionButton('导出内容'));
    await screen.findByText('版本发布成功');
    fireEvent.click(await workspaceReloadItem());
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.reloadWorkspace, undefined));
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    expect(screen.getByText('版本发布成功')).toBeInTheDocument();
    fireEvent.click(await workspaceReloadItem());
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
    await screen.findByText('版本发布成功');
    const preview = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    const confirm = await screen.findByRole('button', { name: '确认保存' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
    await screen.findByText('原操作仍需核对');
    expect(screen.getByText('版本发布成功')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '核对原操作' })).toBeEnabled();
    expect(execute.mock.calls.some(([command]) => command === IDS.snapshot)).toBe(false);
  });

  it('does not execute an old snapshot after delayed tracker completion and a project switch', async () => {
    let complete!: (value: unknown) => void;
    const delayed = new Promise((resolve) => {
      complete = resolve;
    });
    const original = releaseHost({ pending: releaseReceipt, dismiss: () => delayed });
    const view = render(<VersionWorkbenchView pluginContext={original.context} />);
    await screen.findByText('版本发布成功');
    const preview = screen.getByRole('button', { name: '预览并保存到 Git' });
    await waitFor(() => expect(preview).toBeEnabled());
    fireEvent.click(preview);
    const confirm = await screen.findByRole('button', { name: '确认保存' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(confirm);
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
      expect(screen.getByRole('button', { name: '手动同步' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '预览恢复' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '核对原操作' })).toBeEnabled();
      const gitMenu = await openRecoveryMenu();
      expect(gitMenu.getByRole('menuitem', { name: '重新加载工作区' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(gitMenu.getByRole('menuitem', { name: '核对服务器原操作' })).not.toHaveAttribute(
        'aria-disabled',
        'true',
      );
      fireEvent.click(sectionButton('版本发布'));
      await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
      expect(screen.getByRole('button', { name: '预览发布' })).toBeDisabled();
      expect(screen.getByRole('button', { name: '手动同步' })).toBeDisabled();
      const releaseMenu = await openRecoveryMenu();
      expect(releaseMenu.getByRole('menuitem', { name: '重新加载工作区' })).toHaveAttribute(
        'aria-disabled',
        'true',
      );
      expect(screen.queryByPlaceholderText('版本号（不含 Tag 前缀）')).not.toBeInTheDocument();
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
    fireEvent.click(sectionButton('导出内容'));
    fireEvent.click(await workspaceReloadItem());
    await waitFor(() => expect(screen.queryByRole('menu')).not.toBeInTheDocument());
    const reload = await workspaceReloadItem();
    expect(reload).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(reload);
    expect(execute.mock.calls.filter(([command]) => command === IDS.reloadWorkspace)).toHaveLength(
      1,
    );
    await act(async () => complete());
    await waitFor(() => expect(reload).not.toHaveAttribute('aria-disabled', 'true'));
  });

  it('refreshes release rows after one successful release and again after explicitly completing its receipt', async () => {
    const { context, execute } = releaseHost();
    render(<VersionWorkbenchView pluginContext={context} />);
    await confirmRelease(execute);
    await screen.findByText(releaseRow.versionLabel);
    expect(screen.getByText('版本发布成功')).toBeVisible();
    expect(screen.getByText(releaseReceipt.operationId)).not.toBeVisible();
    expect(execute).toHaveBeenCalledWith(IDS.releasePlan, undefined);
    expect(execute).toHaveBeenCalledWith(IDS.release, {
      plan: releasePlan,
      versionLabel: releaseRow.versionLabel,
      note: '',
    });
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
    fireEvent.click(sectionButton('版本发布'));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.releases, undefined));
    expect(screen.queryByText(releaseRow.versionLabel)).not.toBeInTheDocument();
    const recover = screen.getByRole('button', { name: '核对原操作' });
    await waitFor(() => expect(recover).toBeEnabled());
    fireEvent.click(recover);
    await screen.findByText(releaseRow.versionLabel);
    await screen.findByText('版本发布成功');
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
    expect(screen.getByText('版本发布成功')).toBeVisible();
    expect(screen.getByRole('button', { name: '核对原操作' })).toBeEnabled();
    const menu = await openRecoveryMenu();
    expect(menu.getByRole('menuitem', { name: '核对服务器原操作' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
    expect(menu.getByRole('menuitem', { name: '重新加载工作区' })).not.toHaveAttribute(
      'aria-disabled',
      'true',
    );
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
        diagnostics: [{ ...diagnostic, code: 'rebind_confirmation_required' }],
      }),
    ).toEqual([key]);
    expect(
      versionImportUpdateKeys(source, {
        diagnostics: [
          { ...diagnostic, sourceKey: { kind: 'api', sourceKey: { pageId: 'source' } } },
        ],
      }),
    ).toEqual([]);
  });
  it('reviews independent API rebinding separately and recalculates confirmations from each new plan', async () => {
    const firstApiKey = { kind: 'api', portableKey: 'first-api' };
    const secondApiKey = { kind: 'api', portableKey: 'second-api' };
    const frozenSource = {
      ...source,
      objects: [
        ...source.objects,
        {
          objectKey: firstApiKey,
          sourceKey: { optApiId: 'first-api-id' },
          definitions: [
            { state: 'CURRENT', locations: [{ role: 'BODY', path: '第一接口.api.json' }] },
          ],
        },
        {
          objectKey: secondApiKey,
          sourceKey: { optApiId: 'second-api-id' },
          definitions: [
            { state: 'DRAFT', locations: [{ role: 'BODY', path: '第二接口.api.json' }] },
          ],
        },
      ],
    };
    const rebind = (kind: string, sourceKey: object, previous: object, target: object) => ({
      severity: 'ERROR',
      code: 'rebind_confirmation_required',
      sourceKey: { kind, sourceKey },
      previousTargetKey: { kind, sourceKey: previous },
      targetKey: { kind, sourceKey: target },
      message: '需确认新的目标关联',
    });
    const firstDiagnostic = rebind(
      'api',
      { optApiId: 'first-api-id' },
      { optApiId: 'previous-api-one' },
      { optApiId: 'target-api-one' },
    );
    const secondDiagnostic = rebind(
      'api',
      { optApiId: 'second-api-id' },
      { optApiId: 'previous-api-two' },
      { optApiId: 'target-api-two' },
    );
    const diagnostics = [
      [firstDiagnostic, secondDiagnostic],
      [secondDiagnostic, diagnostic],
      [diagnostic],
      [],
    ];
    let planNumber = 0;
    const execute = vi.fn(async (command: string): Promise<unknown> => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.importSessions)
        return [{ sessionId: 'rebind-session', state: 'METADATA_VERIFIED' }];
      if (command === IDS.importSession)
        return {
          sessionId: 'rebind-session',
          state: 'METADATA_VERIFIED',
          sourceAvailable: true,
          source: frozenSource,
          selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
          diagnostics: [],
        };
      if (command === IDS.targetOptions)
        return { projectRevision: '7', generation: '3', resources: [] };
      if (command === IDS.saveImportDecisions) return { sessionRevision: '2' };
      if (command === IDS.importPlan) {
        const index = planNumber++;
        return {
          planId: `rebind-plan-${index}`,
          canExecute: index === 3,
          diagnostics: diagnostics[index],
          actions: [
            { sourceKey: firstApiKey, decision: 'REUSE', confirmedUpdate: index > 0 },
            { sourceKey: secondApiKey, decision: 'REUSE', confirmedUpdate: index > 1 },
          ],
        };
      }
      if (command === IDS.import)
        return { operationId: 'rebind-op', operationType: 'IMPORT', state: 'SUCCEEDED' };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          {
            backend: { applicationId: 'rebind-app' },
            commands: { execute },
          } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(sectionButton('导入模块'));
    const sessions = await screen.findByRole('combobox', { name: '继续已有导入会话' });
    await waitFor(() => expect(sessions).toBeEnabled());
    fireEvent.mouseDown(sessions.closest('.ant-select')!);
    fireEvent.click(await screen.findByText(/rebind-session ·/));
    await screen.findByRole('button', { name: '预览导入内容' });
    fireEvent.click(sectionButton('Git 保存'));
    await screen.findByRole('button', { name: '预览并保存到 Git' });
    fireEvent.click(sectionButton('导入模块'));
    const reopenedSessions = await screen.findByRole('combobox', { name: '继续已有导入会话' });
    expect(reopenedSessions).not.toBe(sessions);
    await waitFor(() => expect(reopenedSessions).toBeEnabled());
    fireEvent.mouseDown(reopenedSessions.closest('.ant-select')!);
    fireEvent.click(await screen.findByText(/rebind-session ·/));
    await screen.findByRole('button', { name: '预览导入内容' });
    expect(execute.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(2);
    expect(execute.mock.calls.some(([command]) => command === IDS.importPlan)).toBe(false);
    fireEvent.click(await screen.findByRole('button', { name: '预览导入内容' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByText(/此确认只改变关联，不覆盖新目标内容/)).toBeVisible(),
    );
    expect(
      within(dialog).getByText(/旧目标：.*previous-api-one.*新目标：.*target-api-one/),
    ).toBeVisible();
    expect(
      within(dialog).getByText(/旧目标：.*previous-api-two.*新目标：.*target-api-two/),
    ).toBeVisible();
    expect(within(dialog).getByRole('button', { name: '确认添加到当前项目' })).toBeDisabled();
    expect(within(dialog).getAllByRole('checkbox', { name: /确认重新绑定/ })).toHaveLength(2);
    expect(
      within(dialog)
        .getAllByRole('checkbox')
        .every((box) => !(box as HTMLInputElement).checked),
    ).toBe(true);
    fireEvent.click(
      within(dialog).getByRole('checkbox', { name: '确认重新绑定 第一接口.api.json' }),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: '确认重新绑定' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        IDS.importPlan,
        expect.objectContaining({ confirmedUpdateKeys: [firstApiKey] }),
      ),
    );
    const update = await within(dialog).findByRole('checkbox', { name: '更新 pageId: source' });
    expect(update).not.toBeChecked();
    const node = within(dialog).getByRole('checkbox', {
      name: '确认重新绑定 第二接口.api.json',
    });
    expect(node).not.toBeChecked();
    expect(
      within(dialog).queryByRole('checkbox', { name: '确认重新绑定 第一接口.api.json' }),
    ).not.toBeInTheDocument();
    fireEvent.click(node);
    fireEvent.click(within(dialog).getByRole('button', { name: '确认所选更改并重新预检' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        IDS.importPlan,
        expect.objectContaining({ confirmedUpdateKeys: [firstApiKey, secondApiKey] }),
      ),
    );
    await waitFor(() =>
      expect(
        within(dialog).queryByRole('checkbox', { name: /确认重新绑定/ }),
      ).not.toBeInTheDocument(),
    );
    const refreshedUpdate = within(dialog).getByRole('checkbox', {
      name: '更新 pageId: source',
    });
    expect(refreshedUpdate).not.toBeChecked();
    expect(execute.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
    fireEvent.click(refreshedUpdate);
    fireEvent.click(within(dialog).getByRole('button', { name: '确认所选更新并重新预检' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        IDS.importPlan,
        expect.objectContaining({ confirmedUpdateKeys: [firstApiKey, secondApiKey, key] }),
      ),
    );
    const confirm = await within(dialog).findByRole('button', { name: '确认添加到当前项目' });
    await waitFor(() => expect(confirm).toBeEnabled());
    expect(within(dialog).queryByText('更新', { exact: true })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /对象处理与跳过（2 项）/ }));
    expect(within(dialog).getAllByText('复用', { exact: true })).toHaveLength(2);
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.import, {
        plan: expect.objectContaining({
          planId: 'rebind-plan-3',
          actions: [
            { sourceKey: firstApiKey, decision: 'REUSE', confirmedUpdate: true },
            { sourceKey: secondApiKey, decision: 'REUSE', confirmedUpdate: true },
          ],
        }),
      }),
    );
  }, 15000);
  it('requires another reviewed plan after explicit skipping and labels the result as partial', async () => {
    const roleKey = { kind: 'role', portableKey: 'role-power-key' };
    const native = { roleCode: 'employee', optApiId: 'associated-api' };
    const frozenSource = {
      nodes: [],
      objects: [
        { objectKey: roleKey, sourceKey: native },
        {
          objectKey: { kind: 'api', portableKey: 'associated-api-key' },
          sourceKey: { optApiId: 'associated-api' },
          definitions: [{ locations: [{ role: 'BODY', path: '提交接口.api.json' }] }],
        },
      ],
      dependencies: [],
    };
    const execute = vi.fn(async (command: string, payload?: unknown): Promise<unknown> => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.importSessions)
        return [{ sessionId: 'skip-session', state: 'METADATA_VERIFIED' }];
      if (command === IDS.importSession)
        return {
          sessionId: 'skip-session',
          state: 'METADATA_VERIFIED',
          sourceAvailable: true,
          source: frozenSource,
          selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
          nextActions: ['abandon'],
          diagnostics: [],
        };
      if (command === IDS.targetOptions)
        return { projectRevision: '7', generation: '3', resources: [] };
      if (command === IDS.saveImportDecisions) return { sessionRevision: '2' };
      if (command === IDS.importPlan) {
        const skipped = (payload as { skippedObjectKeys: unknown[] }).skippedObjectKeys;
        return {
          planId: skipped.length ? 'partial-plan' : 'full-plan',
          canExecute: true,
          skippedObjectKeys: skipped,
          scope: skipped.length ? 'PARTIAL' : 'FULL',
          skippedObjects: skipped.length,
          diagnostics: [],
          actions: [
            {
              sourceKey: { kind: 'role', key: native },
              decision: skipped.length ? 'SKIP' : 'REUSE',
            },
          ],
        };
      }
      if (command === IDS.import)
        return {
          operationId: 'partial-op',
          operationType: 'IMPORT',
          state: 'SUCCEEDED',
          result: { scope: 'PARTIAL', skippedObjects: 1 },
        };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          {
            backend: { applicationId: 'skip-app' },
            commands: { execute },
          } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(sectionButton('导入模块'));
    const sessions = await screen.findByRole('combobox', { name: '继续已有导入会话' });
    await waitFor(() => expect(sessions).toBeEnabled());
    fireEvent.mouseDown(sessions.closest('.ant-select')!);
    fireEvent.click(await screen.findByText(/skip-session ·/));
    fireEvent.click(await screen.findByRole('button', { name: '预览导入内容' }));
    const dialog = await screen.findByRole('dialog');
    const confirm = await within(dialog).findByRole('button', { name: '确认添加到当前项目' });
    await waitFor(() => expect(confirm).toBeEnabled());
    fireEvent.click(within(dialog).getByRole('button', { name: /对象处理与跳过（1 项）/ }));
    fireEvent.click(
      within(dialog).getByRole('checkbox', { name: '明确跳过 employee → 提交接口.api.json' }),
    );
    expect(confirm).toBeDisabled();
    expect(execute.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
    fireEvent.click(within(dialog).getByRole('button', { name: '按跳过选择重新预检' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(
        IDS.importPlan,
        expect.objectContaining({ skippedObjectKeys: [roleKey] }),
      ),
    );
    expect(await within(dialog).findByText(/本次为部分导入：明确跳过 1 项/)).toBeVisible();
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: '确认添加到当前项目' })).toBeEnabled(),
    );
    fireEvent.click(within(dialog).getByRole('button', { name: '确认添加到当前项目' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.import, {
        plan: expect.objectContaining({
          planId: 'partial-plan',
          scope: 'PARTIAL',
          skippedObjects: 1,
        }),
      }),
    );
  }, 15000);

  it.each([false, true])(
    'summarizes automatic actions and supports real pending confirmations only (conflicts: %s)',
    async (hasConflicts) => {
      const objects = Array.from({ length: 18 }, (_, index) => ({
        objectKey: { kind: 'page', portableKey: `page-${index}` },
        sourceKey: { pageId: `source-${index}` },
        definitions: [{ locations: [{ role: 'BODY', path: `页面${index}.page.json` }] }],
      }));
      const pendingKeys = objects.slice(0, 2).map((object) => object.objectKey);
      const execute = vi.fn(async (command: string, payload?: unknown): Promise<unknown> => {
        if (command === IDS.pending) return null;
        if (command === IDS.status) return { enabled: false };
        if (command === IDS.history) return [];
        if (command === IDS.importSessions)
          return [{ sessionId: 'summary-session', state: 'METADATA_VERIFIED' }];
        if (command === IDS.importSession)
          return {
            sessionId: 'summary-session',
            state: 'METADATA_VERIFIED',
            sourceAvailable: true,
            source: { nodes: [], objects, dependencies: [] },
            selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
            diagnostics: [],
          };
        if (command === IDS.targetOptions)
          return { projectRevision: '7', generation: '3', resources: [] };
        if (command === IDS.saveImportDecisions) return { sessionRevision: '2' };
        if (command === IDS.importPlan) {
          const keys = (payload as { confirmedUpdateKeys: unknown[] }).confirmedUpdateKeys;
          const needsConfirmation = hasConflicts && keys.length !== pendingKeys.length;
          return {
            planId: needsConfirmation ? 'pending-plan' : 'ready-plan',
            canExecute: !needsConfirmation,
            counts: { UPDATE: objects.length },
            diagnostics: [
              { severity: 'INFO', code: 'mapping_preserved', message: '正常对象沿用既有身份映射' },
              ...(needsConfirmation
                ? objects.slice(0, 2).map((object, index) => ({
                    severity: 'ERROR',
                    code: 'update_confirmation_required',
                    reason: index ? 'EXISTING_SOURCE_ID_CONTENT_DIFFERENT' : 'TARGET_CHANGED',
                    sourceKey: { kind: 'page', sourceKey: object.sourceKey },
                    message: index
                      ? '首次同来源目标内容不同，请确认覆盖'
                      : '目标内容有独立修改，请确认覆盖',
                  }))
                : []),
            ],
            actions: objects.map((object) => ({
              sourceKey: { kind: 'page', key: object.sourceKey },
              decision: 'UPDATE',
            })),
            bindings: objects.map((object, index) => ({
              source: { kind: 'page', key: object.sourceKey },
              target: { kind: 'page', key: { pageId: `target-${index}` } },
              requiredAccess: 'W',
            })),
          };
        }
        if (command === IDS.import)
          return { operationId: 'summary-op', operationType: 'IMPORT', state: 'SUCCEEDED' };
        throw new Error(command);
      });
      render(
        <VersionWorkbenchView
          pluginContext={
            {
              backend: { applicationId: 'summary-app' },
              commands: { execute },
            } as unknown as PluginContext
          }
        />,
      );
      fireEvent.click(sectionButton('导入模块'));
      const sessions = await screen.findByRole('combobox', { name: '继续已有导入会话' });
      await waitFor(() => expect(sessions).toBeEnabled());
      fireEvent.mouseDown(sessions.closest('.ant-select')!);
      fireEvent.click(await screen.findByText(/summary-session ·/));
      fireEvent.click(await screen.findByRole('button', { name: '预览导入内容' }));
      const dialog = await screen.findByRole('dialog');
      await waitFor(() => expect(within(dialog).getByText('更新：18')).toBeVisible());
      expect(within(dialog).queryByText('正常对象沿用既有身份映射')).not.toBeInTheDocument();
      expect(within(dialog).queryByRole('table')).not.toBeInTheDocument();
      expect(
        within(dialog).getByRole('button', { name: /对象处理与跳过（18 项）/ }),
      ).toHaveAttribute('aria-expanded', 'false');
      const confirm = within(dialog).getByRole('button', { name: '确认添加到当前项目' });
      if (hasConflicts) {
        expect(confirm).toBeDisabled();
        expect(within(dialog).getByText('目标内容有独立修改，请确认覆盖')).toBeVisible();
        expect(within(dialog).getByText('首次同来源目标内容不同，请确认覆盖')).toBeVisible();
        expect(within(dialog).getAllByRole('checkbox')).toHaveLength(2);
        fireEvent.click(within(dialog).getByRole('button', { name: '全选待确认项' }));
        expect(
          within(dialog)
            .getAllByRole('checkbox')
            .every((box) => (box as HTMLInputElement).checked),
        ).toBe(true);
        fireEvent.click(within(dialog).getByRole('button', { name: '清除选择' }));
        expect(
          within(dialog)
            .getAllByRole('checkbox')
            .every((box) => !(box as HTMLInputElement).checked),
        ).toBe(true);
        expect(
          within(dialog).getByRole('button', { name: '确认所选更新并重新预检' }),
        ).toBeDisabled();
        fireEvent.click(within(dialog).getByRole('button', { name: '全选待确认项' }));
        expect(confirm).toBeDisabled();
        expect(execute.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
        fireEvent.click(within(dialog).getByRole('button', { name: '确认所选更新并重新预检' }));
        await waitFor(() =>
          expect(execute).toHaveBeenCalledWith(
            IDS.importPlan,
            expect.objectContaining({ confirmedUpdateKeys: pendingKeys }),
          ),
        );
      }
      await waitFor(() => expect(confirm).toBeEnabled());
      expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
      fireEvent.click(within(dialog).getByRole('button', { name: /最终引用与映射（18 项）/ }));
      const table = within(dialog).getByRole('table');
      expect(within(table).getAllByRole('row')).toHaveLength(9);
      expect(within(dialog).queryByRole('checkbox')).not.toBeInTheDocument();
      fireEvent.mouseDown(
        within(dialog).getByRole('combobox', { name: 'Page Size' }).closest('.ant-select')!,
      );
      fireEvent.click(await screen.findByText(/^100\s/));
      await waitFor(() => expect(within(table).getAllByRole('row')).toHaveLength(19));
      expect(execute.mock.calls.filter(([command]) => command === IDS.importPlan)).toHaveLength(
        hasConflicts ? 2 : 1,
      );
      fireEvent.click(confirm);
      await waitFor(() =>
        expect(execute).toHaveBeenCalledWith(IDS.import, {
          plan: expect.objectContaining({ planId: 'ready-plan' }),
        }),
      );
    },
    15000,
  );

  it('uses the same explicit retention categories in import preview, object actions and the receipt', async () => {
    const retention = {
      counts: { TARGET_CONFIG: 3, EXISTING_RESOURCE: 2, SOURCE_CONTEXT: 2 },
      objects: [
        {
          category: 'TARGET_CONFIG',
          reason: 'APPLICATION_CONFIG',
          name: '来源应用资料',
          sourceKey: { kind: 'application', key: { applicationId: 'source-app' } },
        },
        {
          category: 'TARGET_CONFIG',
          reason: 'WORKSPACE_CONTAINER',
          name: '来源工作区容器',
          sourceKey: { kind: 'document', key: { docId: 'workspace-source' } },
        },
        {
          category: 'TARGET_CONFIG',
          reason: 'TARGET_DOCUMENT',
          name: '目标说明文档',
          sourceKey: { kind: 'document', key: { docId: 'document-source' } },
        },
        {
          category: 'EXISTING_RESOURCE',
          reason: 'EXISTING_SERVICE',
          name: '业务数据库',
          sourceKey: { kind: 'service', key: { databaseCode: 'source-db' } },
          targetKey: { kind: 'service', key: { databaseCode: 'target-db' } },
        },
        {
          category: 'EXISTING_RESOURCE',
          reason: 'EXISTING_EXTERNAL_ROLE',
          name: '公共角色',
          sourceKey: { kind: 'role', key: { roleCode: 'public' } },
          targetKey: { kind: 'role', key: { roleCode: 'public' } },
        },
        {
          category: 'SOURCE_CONTEXT',
          reason: 'RESOURCE_BINDING_CONTEXT',
          name: '来源库授权上下文',
          sourceKey: {
            kind: 'resource-binding',
            key: { resourceId: 'source-db', applicationId: 'source-app' },
          },
        },
        {
          category: 'SOURCE_CONTEXT',
          reason: 'UNBOUND_RESOURCE_CONTEXT',
          name: '来源未绑定规则',
          sourceKey: { kind: 'rule', key: { ruleId: 'source-unbound-rule' } },
        },
      ],
    };
    const plan = {
      planId: 'retention-plan',
      canExecute: true,
      counts: { CREATE: 0, UPDATE: 0, REUSE: 0, KEEP_TARGET: 7, SKIP: 0 },
      diagnostics: [],
      retention,
      actions: retention.objects.map((object) => ({
        sourceKey: object.sourceKey,
        decision: 'KEEP_TARGET',
      })),
    };
    let imported = false;
    const execute = vi.fn(async (command: string): Promise<unknown> => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.importSessions)
        return [{ sessionId: 'retention-session', state: 'METADATA_VERIFIED' }];
      if (command === IDS.importSession)
        return {
          sessionId: 'retention-session',
          state: 'METADATA_VERIFIED',
          sourceAvailable: true,
          ...(imported
            ? { operation: { operationId: 'retention-op' }, importReport: { retention } }
            : {}),
          source: {
            nodes: [],
            objects: retention.objects.map((object, index) => ({
              objectKey: { kind: object.sourceKey.kind, portableKey: `retained-${index}` },
              sourceKey: object.sourceKey.key,
            })),
            dependencies: [],
          },
          selection: { mode: 'ALL', nodeIds: [], objectKeys: [] },
          diagnostics: [],
        };
      if (command === IDS.targetOptions)
        return { projectRevision: '7', generation: '3', resources: [] };
      if (command === IDS.saveImportDecisions) return { sessionRevision: '2' };
      if (command === IDS.importPlan) return plan;
      if (command === IDS.import) {
        imported = true;
        return {
          operationId: 'retention-op',
          operationType: 'IMPORT',
          state: 'SUCCEEDED',
          result: {
            sessionId: 'retention-session',
            counts: plan.counts,
            retention: { counts: retention.counts },
          },
        };
      }
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          {
            backend: { applicationId: 'retention-app' },
            commands: { execute },
          } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(sectionButton('导入模块'));
    const sessions = await screen.findByRole('combobox', { name: '继续已有导入会话' });
    await waitFor(() => expect(sessions).toBeEnabled());
    fireEvent.mouseDown(sessions.closest('.ant-select')!);
    fireEvent.click(await screen.findByText(/retention-session ·/));
    fireEvent.click(await screen.findByRole('button', { name: '预览导入内容' }));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() =>
      expect(within(dialog).getByRole('button', { name: /保留目标配置：3 项/ })).toBeVisible(),
    );
    expect(within(dialog).getByRole('button', { name: /绑定已有资源：2 项/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(within(dialog).getByRole('button', { name: /仅作来源上下文：2 项/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(within(dialog).queryByText('保留目标：7')).not.toBeInTheDocument();
    expect(within(dialog).queryByText('来源应用资料', { exact: false })).not.toBeInTheDocument();
    fireEvent.click(within(dialog).getByRole('button', { name: /绑定已有资源：2 项/ }));
    expect(within(dialog).getByText('数据库服务 · 业务数据库')).toBeVisible();
    expect(within(dialog).getByText('绑定目标已有服务资源，不复制来源连接配置。')).toBeVisible();
    expect(within(dialog).getByText(JSON.stringify(retention.objects[3]!.targetKey))).toBeVisible();
    fireEvent.click(within(dialog).getByRole('button', { name: /对象处理与跳过（7 项）/ }));
    const table = within(dialog).getByRole('table');
    expect(within(table).getAllByRole('cell', { name: '保留目标配置' })).toHaveLength(3);
    expect(within(table).getAllByRole('cell', { name: '绑定已有资源' })).toHaveLength(2);
    expect(within(table).getAllByRole('cell', { name: '仅作来源上下文' })).toHaveLength(2);
    expect(within(table).queryByText('保留目标', { exact: true })).not.toBeInTheDocument();
    const sessionReadsBeforeApply = execute.mock.calls.filter(
      ([command]) => command === IDS.importSession,
    ).length;
    fireEvent.click(within(dialog).getByRole('button', { name: '确认添加到当前项目' }));
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.import, { plan }));
    await screen.findByText('retention-op');
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.queryByText('保留目标：7')).not.toBeInTheDocument();
    const report = screen.getByRole('region', { name: '保留与引用处理' });
    expect(within(report).getByRole('button', { name: /保留目标配置：3 项/ })).toHaveAttribute(
      'aria-expanded',
      'false',
    );
    expect(execute.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(
      sessionReadsBeforeApply + 1, // The session panel reads back each new operation receipt.
    );
    fireEvent.click(within(report).getByRole('button', { name: /仅作来源上下文：2 项/ }));
    expect(await within(report).findByText('校验规则 · 来源未绑定规则')).toBeVisible();
    expect(
      within(report).getByText('未建立目标绑定的来源资源仅作上下文，不写入目标。'),
    ).toBeVisible();
    expect(execute.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(
      sessionReadsBeforeApply + 2,
    );
    fireEvent.click(within(report).getByRole('button', { name: /绑定已有资源：2 项/ }));
    expect(within(report).getByText('数据库服务 · 业务数据库')).toBeVisible();
    expect(execute.mock.calls.filter(([command]) => command === IDS.importSession)).toHaveLength(
      sessionReadsBeforeApply + 2,
    );
  }, 15000);

  it.each(['RESTORE', 'SNAPSHOT', 'RELEASE'])(
    'keeps %s counts unchanged outside module import',
    async (operationType) => {
      const execute = vi.fn(async (command: string) => {
        if (command === IDS.pending)
          return {
            operationId: 'other-operation',
            operationType,
            state: 'SUCCEEDED',
            result: { counts: { KEEP_TARGET: 7 } },
          };
        if (command === IDS.status) return { enabled: false };
        if (command === IDS.history) return [];
        throw new Error(command);
      });
      render(
        <VersionWorkbenchView
          pluginContext={
            {
              backend: { applicationId: 'other-app' },
              commands: { execute },
            } as unknown as PluginContext
          }
        />,
      );
      const count = await screen.findByText('保留目标：7');
      if (operationType === 'SNAPSHOT' || operationType === 'RELEASE') {
        const summary = screen.getByText('详情');
        const details = summary.closest('details')!;
        expect(details).not.toHaveAttribute('open');
        expect(count).not.toBeVisible();
        fireEvent.click(summary);
        await waitFor(() => expect(details).toHaveAttribute('open'));
      }
      expect(count).toBeVisible();
      expect(screen.queryByRole('region', { name: '保留与引用处理' })).not.toBeInTheDocument();
    },
  );

  it('rejects retention details from another operation and lets the original receipt retry', async () => {
    const counts = { TARGET_CONFIG: 1, EXISTING_RESOURCE: 0, SOURCE_CONTEXT: 0 };
    const retention = {
      counts,
      objects: [
        {
          category: 'TARGET_CONFIG',
          reason: 'APPLICATION_CONFIG',
          name: '正确回执的应用',
          sourceKey: { kind: 'application', key: { applicationId: 'retained-app' } },
        },
      ],
    };
    let reads = 0;
    const execute = vi.fn(async (command: string): Promise<unknown> => {
      if (command === IDS.pending)
        return {
          operationId: 'receipt-op',
          operationType: 'IMPORT',
          state: 'SUCCEEDED',
          result: { sessionId: 'receipt-session', retention: { counts } },
        };
      if (command === IDS.status) return { enabled: false };
      if (command === IDS.history) return [];
      if (command === IDS.importSession)
        return {
          sessionId: 'receipt-session',
          operation: { operationId: ++reads === 1 ? 'wrong-op' : 'receipt-op' },
          importReport: { retention },
        };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          {
            backend: { applicationId: 'receipt-app' },
            commands: { execute },
          } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(await screen.findByRole('button', { name: /保留目标配置：1 项/ }));
    expect(await screen.findByText(/会话中的内容操作与当前回执不一致/)).toBeVisible();
    expect(screen.queryByText('应用配置 · 正确回执的应用')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /保留目标配置：1 项/ })).toBeVisible();
    expect(execute).toHaveBeenCalledWith(IDS.importSession, { sessionId: 'receipt-session' });
    fireEvent.click(screen.getByRole('button', { name: '重新读取明细' }));
    expect(await screen.findByText('应用配置 · 正确回执的应用')).toBeVisible();
    expect(reads).toBe(2);
    expect(execute.mock.calls.some(([command]) => command === IDS.import)).toBe(false);
  });

  it('ignores late receipt details after the host scope changes even with the same application and operation IDs', async () => {
    let complete!: (value: unknown) => void;
    const delayed = new Promise((resolve) => {
      complete = resolve;
    });
    const makeHost = (count: number, load: () => Promise<unknown>) => {
      const execute = vi.fn(async (command: string): Promise<unknown> => {
        if (command === IDS.pending)
          return {
            operationId: 'same-op',
            operationType: 'IMPORT',
            state: 'SUCCEEDED',
            result: {
              sessionId: `session-${count}`,
              retention: {
                counts: { TARGET_CONFIG: count, EXISTING_RESOURCE: 0, SOURCE_CONTEXT: 0 },
              },
            },
          };
        if (command === IDS.status) return { enabled: false };
        if (command === IDS.history) return [];
        if (command === IDS.importSession) return load();
        throw new Error(command);
      });
      return {
        execute,
        context: {
          backend: { applicationId: 'same-app' },
          commands: { execute },
        } as unknown as PluginContext,
      };
    };
    const original = makeHost(1, () => delayed);
    const next = makeHost(2, async () => ({
      sessionId: 'session-2',
      operation: { operationId: 'same-op' },
      importReport: {
        retention: {
          counts: { TARGET_CONFIG: 2, EXISTING_RESOURCE: 0, SOURCE_CONTEXT: 0 },
          objects: [0, 1].map((index) => ({
            category: 'TARGET_CONFIG',
            reason: 'TARGET_DOCUMENT',
            name: `当前环境文档${index}`,
            sourceKey: { kind: 'document', key: { docId: `new-${index}` } },
          })),
        },
      },
    }));
    const view = render(<VersionWorkbenchView pluginContext={original.context} />);
    fireEvent.click(await screen.findByRole('button', { name: /保留目标配置：1 项/ }));
    await waitFor(() =>
      expect(original.execute).toHaveBeenCalledWith(IDS.importSession, { sessionId: 'session-1' }),
    );
    view.rerender(<VersionWorkbenchView pluginContext={next.context} />);
    await screen.findByRole('button', { name: /保留目标配置：2 项/ });
    await act(async () =>
      complete({
        sessionId: 'session-1',
        operation: { operationId: 'same-op' },
        importReport: {
          retention: {
            counts: { TARGET_CONFIG: 1, EXISTING_RESOURCE: 0, SOURCE_CONTEXT: 0 },
            objects: [
              {
                category: 'TARGET_CONFIG',
                reason: 'TARGET_DOCUMENT',
                name: '旧环境文档',
                sourceKey: { kind: 'document', key: { docId: 'old' } },
              },
            ],
          },
        },
      }),
    );
    expect(screen.queryByText('文档 · 旧环境文档')).not.toBeInTheDocument();
    expect(screen.queryByText(/当前项目或操作已变化/)).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /保留目标配置：2 项/ }));
    expect(await screen.findByText('文档 · 当前环境文档0')).toBeVisible();
    expect(next.execute).toHaveBeenCalledWith(IDS.importSession, { sessionId: 'session-2' });
  });

  it('previews a published tag as drafts and requires review before restoring the development branch', async () => {
    const plan = {
      ...releasePlan,
      sourceType: 'RELEASE',
      sourceVersionId: 'v2',
      sourceTagName: 'v2.0',
      sourceCommitId: 'b'.repeat(40),
      changes: [],
    };
    const execute = vi.fn(async (command: string) => {
      if (command === IDS.pending) return null;
      if (command === IDS.status) return { enabled: true };
      if (command === IDS.history) return [];
      if (command === IDS.releases)
        return [{ versionId: 'v2', versionLabel: '2.0', state: 'RELEASED' }];
      if (command === IDS.download) return { downloaded: true };
      if (command === IDS.restorePlan) return plan;
      if (command === IDS.restore)
        return { operationId: 'restore-v2', operationType: 'RESTORE', state: 'SUCCEEDED' };
      throw new Error(command);
    });
    render(
      <VersionWorkbenchView
        pluginContext={
          { backend: { applicationId: 'A' }, commands: { execute } } as unknown as PluginContext
        }
      />,
    );
    fireEvent.click(sectionButton('版本发布'));
    expect(screen.getByRole('row', { name: '版本 说明 发布时间 状态 操作' })).toBeVisible();
    const actions = within(await screen.findByRole('cell', { name: /下载.*恢复此版本/ }));
    fireEvent.click(actions.getByRole('button', { name: '下载' }));
    await waitFor(() =>
      expect(execute).toHaveBeenCalledWith(IDS.download, { kind: 'release', id: 'v2' }),
    );
    const restore = actions.getByRole('button', { name: '恢复此版本' });
    await waitFor(() => expect(restore).toBeEnabled());
    fireEvent.click(restore);
    await screen.findByText('v2.0');
    expect(execute).toHaveBeenCalledWith(IDS.restorePlan, { versionId: 'v2' });
    const confirm = screen.getByRole('button', { name: '确认全量恢复' });
    expect(confirm).toBeDisabled();
    fireEvent.click(
      screen.getByRole('checkbox', { name: '已核对具体变更，确认用此提交全量替换当前项目开发态' }),
    );
    fireEvent.click(confirm);
    await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.restore, { plan }));
    expect(execute.mock.calls.some(([command]) => command === IDS.release)).toBe(false);
  });
  it.each([true, false, null, 'other-plan', 'other-fingerprint'] as const)(
    'replaces the prior release result after a restore error only when its original receipt proves dbApplied=%s',
    async (dbApplied) => {
      const plan = { ...releasePlan, sourceType: 'RELEASE', sourceVersionId: 'v2', changes: [] };
      let pending: Record<string, unknown> | null = {
        operationId: 'prior-release',
        operationType: 'RELEASE',
        state: 'SUCCEEDED',
      };
      const execute = vi.fn(async (command: string) => {
        if (command === IDS.pending) return pending;
        if (command === IDS.status) return { enabled: true };
        if (command === IDS.history) return [];
        if (command === IDS.releases)
          return [{ versionId: 'v2', versionLabel: '2.0', state: 'RELEASED' }];
        if (command === IDS.restorePlan) return plan;
        if (command === IDS.dismiss) {
          pending = null;
          return { dismissed: true };
        }
        if (command === IDS.restore) {
          pending =
            dbApplied === null
              ? null
              : {
                  operationId: 'original-restore',
                  operationType: 'RESTORE',
                  state: dbApplied ? 'SUCCEEDED' : 'UNKNOWN',
                  dbApplied: dbApplied !== false,
                  tracking: {
                    command: {
                      planId: dbApplied === 'other-plan' ? 'another-plan' : plan.planId,
                      fingerprint:
                        dbApplied === 'other-fingerprint' ? 'other-fingerprint' : plan.fingerprint,
                    },
                  },
                };
          throw new Error('工作区版本已变化或仍有本地修改，无法替换缓存。');
        }
        if (command === IDS.finishAndReload) return { reloading: true };
        throw new Error(command);
      });
      render(
        <VersionWorkbenchView
          pluginContext={
            { backend: { applicationId: 'A' }, commands: { execute } } as unknown as PluginContext
          }
        />,
      );
      await screen.findByText('版本发布成功');
      fireEvent.click(sectionButton('版本发布'));
      fireEvent.click(await screen.findByRole('button', { name: '恢复此版本' }));
      fireEvent.click(
        await screen.findByRole('checkbox', {
          name: '已核对具体变更，确认用此提交全量替换当前项目开发态',
        }),
      );
      fireEvent.click(screen.getByRole('button', { name: '确认全量恢复' }));
      if (dbApplied === true) {
        await screen.findByText('original-restore');
        expect(screen.queryByText('prior-release')).not.toBeInTheDocument();
        expect(screen.queryByRole('button', { name: '确认全量恢复' })).not.toBeInTheDocument();
        expect(screen.getByText(/恢复已提交，工作区缓存尚未替换/)).toBeVisible();
        fireEvent.click(screen.getByRole('button', { name: '结束跟踪并重载干净工作区' }));
        await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.finishAndReload, undefined));
      } else {
        await screen.findByText('工作区版本已变化或仍有本地修改，无法替换缓存。');
        expect(screen.getByRole('button', { name: '确认全量恢复' })).toBeInTheDocument();
        expect(screen.queryByText(/恢复已提交，工作区缓存尚未替换/)).not.toBeInTheDocument();
      }
      expect(execute.mock.calls.filter(([command]) => command === IDS.restore)).toHaveLength(1);
    },
  );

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

  it.each(['RESTORE', 'SNAPSHOT', 'RELEASE'])(
    'requires explicit confirmation before stopping %s automatic push and offers a workspace reload',
    async (operationType) => {
      const original = {
        operationId: 'restore-original',
        operationType,
        state: operationType === 'RESTORE' ? 'NEEDS_REVIEW' : 'FAILED',
        phase: operationType === 'RESTORE' ? 'DB_APPLIED' : 'LOCAL_COMMITTED',
        dbApplied: operationType === 'RESTORE',
        canAbandonGitSync: true,
        canRetry: true,
      };
      const execute = vi.fn(async (command: string) => {
        if (command === IDS.pending || command === IDS.recover) return original;
        if (command === IDS.status) return { enabled: false };
        if (command === IDS.history) return [];
        if (command === IDS.abandonGitSync)
          return {
            ...original,
            state: 'ABANDONED',
            canAbandonGitSync: false,
            canRetry: false,
            checkpoint: { gitSyncAbandoned: true },
          };
        if (command === IDS.reloadWorkspace) return { reloading: true };
        throw new Error(command);
      });
      const context = {
        backend: { applicationId: 'B' },
        commands: { execute },
      } as unknown as PluginContext;
      render(<VersionWorkbenchView pluginContext={context} />);
      fireEvent.click(await screen.findByRole('button', { name: '停止后续自动推送' }));
      const dialog = await screen.findByRole('dialog');
      expect(within(dialog).getByText(/本地 commit、分支或 tag/)).toBeInTheDocument();
      expect(execute.mock.calls.some(([command]) => command === IDS.abandonGitSync)).toBe(false);
      fireEvent.click(within(dialog).getByRole('button', { name: '确认停止并保留全部已完成内容' }));
      await screen.findByText('已停止续办');
      expect(execute).toHaveBeenCalledWith(IDS.abandonGitSync, {
        operationId: 'restore-original',
        confirmStopGitSync: true,
      });
      const menu = await openRecoveryMenu();
      fireEvent.click(menu.getByRole('menuitem', { name: '重新加载工作区' }));
      await waitFor(() => expect(execute).toHaveBeenCalledWith(IDS.reloadWorkspace, undefined));
      expect(
        execute.mock.calls.some(([command]) =>
          [IDS.restore, IDS.retry, IDS.release].includes(command as typeof IDS.restore),
        ),
      ).toBe(false);
    },
  );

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
