import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { FileText, Rocket } from 'lucide-react';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { DOC_TYPE_EXTENSIONS, type TabState } from '@shenbi/editor-core';
import { AppShell as RawAppShell } from './AppShell';
import { resolveSidebarTabs } from './sidebar-tabs';
import type { WorkspacePersistenceAdapter } from '../persistence/workspace-persistence';

type AppShellProps = Omit<React.ComponentProps<typeof RawAppShell>, 'workspaceId'> & {
  workspaceId?: string;
};

function AppShell(props: AppShellProps) {
  return <RawAppShell {...props} workspaceId={props.workspaceId ?? 'primary-panel-workspace'} />;
}

function createTab(docType: TabState['docType']): TabState {
  return {
    fileId: `${docType}-1`,
    filePath: `/${docType}-1.json`,
    docType,
    fileName: `${docType}-1`,
    schema: {
      id: `${docType}-schema`,
      name: `${docType}-schema`,
      body: [],
    },
    isDirty: false,
  };
}

function createPanelLifecycleFixture() {
  const mounted = { ordinary: vi.fn(), background: vi.fn() };
  const unmounted = { ordinary: vi.fn(), background: vi.fn() };
  function Panel({ kind }: { kind: 'ordinary' | 'background' }) {
    const [count, setCount] = React.useState(0);
    React.useEffect(() => {
      mounted[kind]();
      return () => unmounted[kind]();
    }, [kind]);
    return <button onClick={() => setCount(count + 1)}>{`${kind} state ${count}`}</button>;
  }
  const plugins = [
    defineEditorPlugin({
      id: 'plugin.panel-lifecycle',
      name: 'Panel lifecycle',
      contributes: {
        activityBarItems: [
          {
            id: 'files',
            label: 'Ordinary panel',
            icon: FileText,
            active: true,
            target: { type: 'panel', panelId: 'files' },
          },
          {
            id: 'background.activity',
            label: 'Background panel',
            icon: Rocket,
            target: { type: 'panel', panelId: 'background' },
          },
        ],
        primaryPanels: [
          { id: 'files', label: 'Ordinary panel', render: () => <Panel kind="ordinary" /> },
          {
            id: 'background',
            label: 'Background panel',
            keepAlive: true,
            render: () => <Panel kind="background" />,
          },
        ],
      },
    }),
  ];
  const persistenceAdapter: WorkspacePersistenceAdapter = {
    getJSON: vi.fn().mockResolvedValue(undefined),
    setJSON: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  return { plugins, persistenceAdapter, mounted, unmounted };
}

describe('AppShell primary panels', () => {
  it('keeps activated background panels mounted and hidden while ordinary panels unmount', async () => {
    const fixture = createPanelLifecycleFixture();
    render(<AppShell plugins={fixture.plugins} persistenceAdapter={fixture.persistenceAdapter} />);

    expect(await screen.findByRole('button', { name: 'ordinary state 0' })).toBeVisible();
    expect(fixture.mounted.background).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: 'Background panel' }));
    fireEvent.click(screen.getByRole('button', { name: 'background state 0' }));
    expect(fixture.unmounted.ordinary).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Ordinary panel' }));
    expect(screen.getByText('background state 1')).not.toBeVisible();
    expect(screen.queryByRole('button', { name: 'background state 1' })).toBeNull();
    expect(screen.getByRole('button', { name: 'ordinary state 0' })).toBeVisible();
    expect(fixture.mounted.background).toHaveBeenCalledTimes(1);
    expect(fixture.unmounted.background).not.toHaveBeenCalled();
    expect(fixture.mounted.ordinary).toHaveBeenCalledTimes(2);

    fireEvent.click(screen.getByRole('button', { name: /Toggle Sidebar|切换侧边栏/ }));
    expect(screen.queryByText('ordinary state 0')).toBeNull();
    expect(screen.getByText('background state 1')).not.toBeVisible();
    expect(fixture.unmounted.ordinary).toHaveBeenCalledTimes(2);
    expect(fixture.unmounted.background).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: /Toggle Sidebar|切换侧边栏/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Background panel' }));
    expect(screen.getByRole('button', { name: 'background state 1' })).toBeVisible();
    expect(screen.getAllByText('background state 1')).toHaveLength(1);
    expect(fixture.mounted.background).toHaveBeenCalledTimes(1);
  });

  it('cleans up retained panels on workspace changes and plugin removal', async () => {
    const fixture = createPanelLifecycleFixture();
    const { rerender } = render(
      <AppShell
        workspaceId="panel-lifecycle-a"
        plugins={fixture.plugins}
        persistenceAdapter={fixture.persistenceAdapter}
      />,
    );
    await screen.findByRole('button', { name: 'ordinary state 0' });
    fireEvent.click(screen.getByRole('button', { name: 'Background panel' }));
    fireEvent.click(screen.getByRole('button', { name: 'background state 0' }));
    fireEvent.click(screen.getByRole('button', { name: 'Ordinary panel' }));

    rerender(
      <AppShell
        workspaceId="panel-lifecycle-b"
        plugins={fixture.plugins}
        persistenceAdapter={fixture.persistenceAdapter}
      />,
    );
    await waitFor(() => expect(fixture.unmounted.background).toHaveBeenCalledTimes(1));
    expect(screen.queryByText('background state 1')).toBeNull();
    expect(fixture.mounted.background).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Background panel' }));
    expect(screen.getByRole('button', { name: 'background state 0' })).toBeVisible();
    expect(fixture.mounted.background).toHaveBeenCalledTimes(2);

    rerender(
      <AppShell
        workspaceId="panel-lifecycle-b"
        plugins={[]}
        persistenceAdapter={fixture.persistenceAdapter}
      />,
    );
    expect(screen.queryByText('background state 0')).toBeNull();
    expect(fixture.unmounted.background).toHaveBeenCalledTimes(2);
    rerender(
      <AppShell
        workspaceId="panel-lifecycle-b"
        plugins={fixture.plugins}
        persistenceAdapter={fixture.persistenceAdapter}
      />,
    );
    await screen.findByRole('button', { name: 'ordinary state 0' });
    expect(screen.queryByText('background state 0')).toBeNull();
    expect(fixture.mounted.background).toHaveBeenCalledTimes(2);
  });

  it.each(['tableDesign', 'dict'] as const)(
    'opens %s files in the shared Files panel',
    async (docType) => {
      render(
        <AppShell
          plugins={[
            defineEditorPlugin({
              id: 'plugin.shared-files-routing-test',
              name: 'Shared Files Routing Test',
              contributes: {
                activityBarItems: [
                  {
                    id: 'files',
                    label: '文件',
                    icon: FileText,
                    order: 30,
                    active: true,
                    target: { type: 'panel', panelId: 'files' },
                    relatedDocTypes: Object.keys(DOC_TYPE_EXTENSIONS),
                  },
                  {
                    id: 'dict',
                    label: '配置与管理',
                    icon: FileText,
                    order: 60,
                    target: { type: 'panel', panelId: 'dictionary' },
                  },
                ],
                primaryPanels: [
                  {
                    id: 'files',
                    label: '文件',
                    render: () => <div>Shared Files Panel</div>,
                  },
                  {
                    id: 'dictionary',
                    label: '配置与管理',
                    render: () => <div>Configuration Panel</div>,
                  },
                ],
              },
            }),
          ]}
          tabs={[createTab('page'), createTab(docType)]}
          activeTabId="page-1"
        >
          <div>Canvas</div>
        </AppShell>,
      );

      fireEvent.click(screen.getByRole('button', { name: '配置与管理' }));
      expect(screen.getByText('Configuration Panel')).toBeInTheDocument();
      fireEvent.click(screen.getByText(`${docType}-1`));
      await waitFor(() => {
        expect(screen.getByText('Shared Files Panel')).toBeInTheDocument();
      });
      expect(screen.queryByText('Configuration Panel')).toBeNull();
      expect(screen.getByRole('button', { name: '文件' })).toHaveAttribute('aria-pressed', 'true');
    },
  );

  it('renders a files primary panel and page file context panel at the same time', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.files-panel',
            name: 'Files Panel',
            contributes: {
              activityBarItems: [
                {
                  id: 'files',
                  label: 'Files',
                  icon: FileText,
                  order: 5,
                  active: true,
                  target: { type: 'panel', panelId: 'files' },
                },
              ],
              primaryPanels: [
                {
                  id: 'files',
                  label: 'Files',
                  order: 5,
                  render: () => <div>Files Primary Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('page')]}
        activeTabId="page-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('Files Primary Panel')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('搜索组件...')).toBeInTheDocument();
    resolveSidebarTabs().forEach((tab) => {
      expect(screen.getAllByText(tab.label).length).toBeGreaterThan(0);
    });
    expect(screen.queryByText('Sidebar plugin loaded')).toBeNull();
  });

  it('toggles the active file context panel from the title bar', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.files-panel',
            name: 'Files Panel',
            contributes: {
              activityBarItems: [
                {
                  id: 'files',
                  label: 'Files',
                  icon: FileText,
                  order: 5,
                  active: true,
                  target: { type: 'panel', panelId: 'files' },
                },
              ],
              primaryPanels: [
                {
                  id: 'files',
                  label: 'Files',
                  order: 5,
                  render: () => <div>Files Primary Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('page')]}
        activeTabId="page-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('Files Primary Panel')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('搜索组件...')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Toggle Components Sidebar|切换组件侧边栏/ }),
    );

    expect(screen.getByText('Files Primary Panel')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('搜索组件...')).toBeNull();

    fireEvent.click(
      screen.getByRole('button', { name: /Toggle Components Sidebar|切换组件侧边栏/ }),
    );

    expect(screen.getByPlaceholderText('搜索组件...')).toBeInTheDocument();
  });

  it('toggles non-page canvas file context panels with the same title bar control', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.flow-context-toggle-test',
            name: 'Flow Context Toggle Test',
            contributes: {
              canvasRenderers: [
                {
                  id: 'flow-canvas-test',
                  docTypes: ['flow'],
                  render: () => <div>Flow Canvas</div>,
                },
              ],
              fileContextPanels: [
                {
                  id: 'flow.components.test',
                  label: 'Flow Components',
                  docTypes: ['flow'],
                  render: () => <div>Flow Components Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('flow')]}
        activeTabId="flow-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('Flow Canvas')).toBeInTheDocument();
    expect(screen.getByText('Flow Components Panel')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: /Toggle Components Sidebar|切换组件侧边栏/ }),
    );

    expect(screen.getByText('Flow Canvas')).toBeInTheDocument();
    expect(screen.queryByText('Flow Components Panel')).toBeNull();
  });

  it('opens a default active non-page file context panel when the cached tab is stale', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockImplementation(async (_workspaceId, namespace) => {
        if (namespace === 'layout') {
          return {
            showFileContextPanel: false,
            activeFileContextTabId: 'components',
          };
        }
        return {
          theme: 'light',
          locale: 'en-US',
        };
      }),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    render(
      <AppShell
        persistenceAdapter={adapter}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.database-context-default-test',
            name: 'Database Context Default Test',
            contributes: {
              canvasRenderers: [
                {
                  id: 'db-canvas-test',
                  docTypes: ['tableDesign'],
                  render: () => <div>Database Canvas</div>,
                },
              ],
              fileContextPanels: [
                {
                  id: 'database.groups.test',
                  label: '分组',
                  docTypes: ['tableDesign'],
                  defaultActive: true,
                  render: () => <div>Database Groups Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('tableDesign')]}
        activeTabId="db-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalledWith(
        'primary-panel-workspace',
        'layout',
        'workbench',
        expect.objectContaining({
          showFileContextPanel: true,
          activeFileContextTabId: 'database.groups.test',
        }),
      );
    });
    expect(screen.getByText('Database Canvas')).toBeInTheDocument();
    expect(screen.getByText('Database Groups Panel')).toBeInTheDocument();
  });

  it('opens a hidden default active non-page file context panel from cached layout', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockImplementation(async (_workspaceId, namespace) => {
        if (namespace === 'layout') {
          return {
            showFileContextPanel: false,
            activeFileContextTabId: 'database.groups.test',
          };
        }
        return {
          theme: 'light',
          locale: 'en-US',
        };
      }),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    render(
      <AppShell
        persistenceAdapter={adapter}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.database-context-hidden-default-test',
            name: 'Database Context Hidden Default Test',
            contributes: {
              canvasRenderers: [
                {
                  id: 'db-canvas-hidden-default-test',
                  docTypes: ['tableDesign'],
                  render: () => <div>Hidden Default Database Canvas</div>,
                },
              ],
              fileContextPanels: [
                {
                  id: 'database.groups.test',
                  label: '分组',
                  docTypes: ['tableDesign'],
                  defaultActive: true,
                  render: () => <div>Hidden Default Database Groups Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('tableDesign')]}
        activeTabId="db-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalledWith(
        'primary-panel-workspace',
        'layout',
        'workbench',
        expect.objectContaining({
          showFileContextPanel: true,
          activeFileContextTabId: 'database.groups.test',
        }),
      );
    });
    expect(screen.getByText('Hidden Default Database Canvas')).toBeInTheDocument();
    expect(screen.getByText('Hidden Default Database Groups Panel')).toBeInTheDocument();
  });

  it('adapts legacy sidebarTabs into the page file context panel', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.assets',
            name: 'Assets',
            contributes: {
              activityBarItems: [
                {
                  id: 'assets-activity',
                  label: 'Assets',
                  icon: Rocket,
                  order: 99,
                  target: { type: 'tab', tabId: 'assets' },
                },
              ],
              sidebarTabs: [
                {
                  id: 'assets',
                  label: 'Assets',
                  order: 99,
                  render: () => <div>Assets Compatibility Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('page')]}
        activeTabId="page-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByLabelText('Assets'));
    expect(screen.getByText('Assets Compatibility Panel')).toBeInTheDocument();
  });

  it('keeps the current primary panel when selecting an action activity item', () => {
    const openProjectMembers = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.action-activity',
            name: 'Action Activity',
            contributes: {
              activityBarItems: [
                {
                  id: 'files',
                  label: 'Files',
                  icon: FileText,
                  order: 5,
                  active: true,
                  target: { type: 'panel', panelId: 'files' },
                },
                {
                  id: 'locode.projectMembers',
                  label: '项目组员',
                  icon: Rocket,
                  order: 56,
                  target: { type: 'action' },
                  onClick: openProjectMembers,
                },
              ],
              primaryPanels: [
                {
                  id: 'files',
                  label: 'Files',
                  order: 5,
                  render: () => <div>Files Primary Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('page')]}
        activeTabId="page-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('Files Primary Panel')).toBeInTheDocument();
    expect(screen.getByLabelText('Files')).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByLabelText('项目组员'));

    expect(openProjectMembers).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Files Primary Panel')).toBeInTheDocument();
    expect(screen.getByLabelText('Files')).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByLabelText('项目组员')).toHaveAttribute('aria-pressed', 'false');
  });

  it('preserves fileContextPanels badgeCount for page file context tabs', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.file-context-badge',
            name: 'File Context Badge',
            contributes: {
              fileContextPanels: [
                {
                  id: 'plugin-diagnostics',
                  label: 'PluginDiagnostics',
                  order: 1,
                  badgeCount: ({ file }) => (file?.id === 'page-1' ? 7 : 0),
                  render: () => <div>Plugin diagnostics panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('page')]}
        activeTabId="page-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('PluginDiagnostics')).toBeInTheDocument();
    expect(screen.getByText('7')).toBeInTheDocument();
  });

  it('does not show the page file context panel for non-page files', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.files-panel',
            name: 'Files Panel',
            contributes: {
              activityBarItems: [
                {
                  id: 'files',
                  label: 'Files',
                  icon: FileText,
                  order: 5,
                  active: true,
                  target: { type: 'panel', panelId: 'files' },
                },
              ],
              primaryPanels: [
                {
                  id: 'files',
                  label: 'Files',
                  order: 5,
                  render: () => <div>Files Primary Panel</div>,
                },
              ],
            },
          }),
        ]}
        tabs={[createTab('api')]}
        activeTabId="api-1"
      >
        <div>Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('Files Primary Panel')).toBeInTheDocument();
    expect(screen.queryByPlaceholderText('搜索组件...')).toBeNull();
  });
});
