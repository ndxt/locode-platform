import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { AppShell as RawAppShell, resolveVisibleAuxiliaryPanels } from './AppShell';
import { SelectionOverlay } from './SelectionOverlay';
import { afterEach, beforeEach, describe, it, expect, vi } from 'vitest';
import React from 'react';
import { defineEditorPlugin, type CanvasRendererRenderContext } from '@shenbi/editor-plugin-api';
import type { CanvasSurfaceHandle } from '../canvas/types';
import {
  LocalWorkspacePersistenceAdapter,
  type WorkspacePersistenceAdapter,
} from '../persistence/workspace-persistence';
import type { ComponentContract, PageSchema } from '@shenbi/schema';
import { createPageCanvasPlugin } from '@shenbi/editor-plugin-page-canvas';
import { EditorState, DOC_TYPE_EXTENSIONS, History } from '@shenbi/editor-core';
import { usePageDebugStore } from '../store/pageDebugStore';
import { useDiagnosticStore } from '../store/diagnosticStore';
import { i18n } from '@shenbi/i18n';
import { COMPONENT_USAGE_STORAGE_KEY } from '../panels/component-usage';

const pageCanvasPlugin = createPageCanvasPlugin();

function MockIcon() {
  return <span aria-hidden>Icon</span>;
}

type AppShellProps = Omit<React.ComponentProps<typeof RawAppShell>, 'workspaceId'> & {
  workspaceId?: string;
};

function AppShell(props: AppShellProps) {
  const mergedPlugins = React.useMemo(() => {
    const base = props.plugins ?? [];
    return [pageCanvasPlugin, ...base];
  }, [props.plugins]);
  return (
    <RawAppShell
      {...props}
      plugins={mergedPlugins}
      workspaceId={props.workspaceId ?? 'test-workspace'}
    />
  );
}

function createPageTab() {
  return {
    kind: 'file' as const,
    fileId: 'page-1',
    filePath: '/page-1.json',
    docType: 'page' as const,
    fileName: 'Page 1',
    schema: { id: 'page', name: 'Page 1', body: [] },
    isDirty: false,
  };
}

function createReactPageTab() {
  return {
    kind: 'file' as const,
    fileId: 'react-page-1',
    filePath: '/react-page-1.page.tsx',
    docType: 'react-page' as const,
    fileName: 'React Page 1',
    schema: 'export default function Page() { return <main>React Page 1</main>; }',
    isDirty: false,
  };
}

function createApiTab() {
  return {
    kind: 'file' as const,
    fileId: 'api-1',
    filePath: '/api-1.api.json',
    docType: 'api' as const,
    fileName: 'API 1',
    schema: { id: 'api-1', name: 'API 1', type: 'api-gateway', nodes: [], edges: [] },
    isDirty: false,
  };
}

function createDbTab() {
  return {
    kind: 'file' as const,
    fileId: 'db-1',
    filePath: '/db-1.db.json',
    docType: 'tableDesign' as const,
    fileName: 'DB 1',
    schema: { id: 'db-1', name: 'DB 1' },
    isDirty: false,
  };
}

function createDictTab() {
  return {
    kind: 'file' as const,
    fileId: 'dict-1',
    filePath: '/dict-1.dict.json',
    docType: 'dict' as const,
    fileName: 'Dictionary 1',
    schema: { id: 'dict-1', name: 'Dictionary 1' },
    isDirty: false,
  };
}

function createFlowTab() {
  return {
    kind: 'file' as const,
    fileId: 'flow-1',
    filePath: '/flow-1.flow.json',
    docType: 'flow' as const,
    fileName: 'Flow 1',
    schema: { id: 'flow-1', name: 'Flow 1', type: 'workflow-flow', nodes: [], edges: [] },
    isDirty: false,
  };
}

function createMenuTab() {
  return {
    kind: 'file' as const,
    fileId: 'menu-1',
    filePath: '/menu-1.menu.json',
    docType: 'menu' as const,
    fileName: 'Menu 1',
    schema: { id: 'menu-1', name: 'Menu 1' },
    isDirty: false,
  };
}

function createMarkdownTab() {
  return {
    kind: 'file' as const,
    fileId: 'readme-1',
    filePath: '/README.md',
    docType: 'requirement' as const,
    fileName: 'README',
    isDirty: false,
  };
}

function createWorkbenchTab() {
  return {
    kind: 'workbench' as const,
    fileId: 'workbench:agent-trace',
    viewId: 'agent-trace',
    fileName: 'Agent Trace',
    isDirty: false,
  };
}

function createSettingsWorkbenchTab() {
  return {
    kind: 'workbench' as const,
    fileId: 'workbench:settings',
    viewId: 'settings',
    fileName: 'Settings',
    isDirty: false,
  };
}

function createAiUsageStatsWorkbenchTab() {
  return {
    kind: 'workbench' as const,
    fileId: 'workbench:ai-usage.stats',
    viewId: 'ai-usage.stats',
    fileName: '请求统计',
    isDirty: false,
  };
}

function createResourceDetailsWorkbenchTab() {
  return {
    kind: 'workbench' as const,
    fileId: 'workbench:resource-details:api-1',
    viewId: 'resource-details',
    instanceId: 'api-1',
    fileName: 'API 1 · 详情',
    params: {
      targetFileId: 'api-1',
    },
    isDirty: false,
  };
}

function createFilesAiUsageSyncPlugin() {
  return defineEditorPlugin({
    id: 'plugin.files-ai-usage-sync',
    name: 'Files and AI Usage Sync Plugin',
    contributes: {
      activityBarItems: [
        {
          id: 'files',
          label: 'Files',
          icon: MockIcon,
          order: 5,
          active: true,
          target: {
            type: 'panel',
            panelId: 'files',
          },
          relatedDocTypes: ['page', 'mobile', 'api', 'requirement'],
        },
        {
          id: 'ai-usage',
          label: 'AI 使用统计',
          icon: MockIcon,
          order: 60,
          target: {
            type: 'panel',
            panelId: 'ai-usage',
          },
          relatedViewIds: ['ai-usage.stats'],
        },
      ],
      primaryPanels: [
        {
          id: 'files',
          label: 'Files',
          render: () => <div>Files Panel</div>,
        },
        {
          id: 'ai-usage',
          label: 'AI 使用统计',
          render: () => <div>AI Usage Panel</div>,
        },
      ],
      workbenchViews: [
        {
          id: 'ai-usage.stats',
          label: '请求统计',
          render: () => <div>AI Usage Stats View</div>,
        },
      ],
    },
  });
}

function createFilesResourceDetailsSyncPlugin() {
  return defineEditorPlugin({
    id: 'plugin.files-resource-details-sync',
    name: 'Files and Resource Details Sync Plugin',
    contributes: {
      activityBarItems: [
        {
          id: 'files',
          label: 'Files',
          icon: MockIcon,
          order: 5,
          active: true,
          target: {
            type: 'panel',
            panelId: 'files',
          },
          relatedDocTypes: ['page', 'mobile', 'api', 'requirement'],
        },
        {
          id: 'resource-details.activity',
          label: 'Resource Details',
          icon: MockIcon,
          order: 40,
          target: {
            type: 'panel',
            panelId: 'resource-details',
          },
          relatedViewIds: ['resource-details'],
        },
      ],
      primaryPanels: [
        {
          id: 'files',
          label: 'Files',
          render: () => <div>Files Panel</div>,
        },
        {
          id: 'resource-details',
          label: 'Resource Details',
          keepAlive: true,
          render: () => <div>Resource Details Panel</div>,
        },
      ],
      workbenchViews: [
        {
          id: 'resource-details',
          label: '资源详情',
          render: (_context, tab) => (
            <div>
              {`Resource Details Workspace Content:${tab.instanceId}:${String(
                tab.params?.['targetFileId'],
              )}`}
            </div>
          ),
        },
      ],
    },
  });
}

function createFilesWorkbenchRelatedSyncPlugin() {
  return defineEditorPlugin({
    id: 'plugin.files-workbench-related-sync',
    name: 'Files and Related Workbench Sync Plugin',
    contributes: {
      activityBarItems: [
        {
          id: 'files',
          label: 'Files',
          icon: MockIcon,
          order: 5,
          active: true,
          target: {
            type: 'panel',
            panelId: 'files',
          },
          relatedDocTypes: Object.keys(DOC_TYPE_EXTENSIONS),
        },
        {
          id: 'dict',
          label: '资源',
          icon: MockIcon,
          order: 32,
          target: {
            type: 'panel',
            panelId: 'dictionary',
          },
          relatedViewIds: [
            'dictionary.dict',
            'dictionary.validation',
            'dictionary.permissionExpression',
          ],
        },
        {
          id: 'permission',
          label: '权限管理',
          icon: MockIcon,
          order: 38,
          target: {
            type: 'panel',
            panelId: 'permission',
          },
          relatedViewIds: ['permission.menu', 'permission.role', 'permission.grant'],
        },
      ],
      primaryPanels: [
        {
          id: 'files',
          label: 'Files',
          render: () => <div>Files Panel</div>,
        },
        {
          id: 'dictionary',
          label: '数据字典',
          render: () => <div>Dictionary Panel</div>,
        },
        {
          id: 'permission',
          label: '权限管理',
          render: () => <div>Permission Panel</div>,
        },
      ],
      workbenchViews: [
        {
          id: 'workflow.instances',
          label: '流程实例列表',
          render: () => <div>Workflow Instances View</div>,
        },
        {
          id: 'dictionary.dict',
          label: '数据字典',
          render: () => <div>Dictionary Workbench View</div>,
        },
        {
          id: 'permission.menu',
          label: '菜单配置',
          render: () => <div>Permission Menu View</div>,
        },
      ],
    },
  });
}

function createSettingsWorkbenchPlugin() {
  return defineEditorPlugin({
    id: 'plugin.settings',
    name: 'Settings Plugin',
    contributes: {
      activityBarItems: [
        {
          id: 'settings',
          label: 'Settings',
          icon: MockIcon,
          order: 10,
          section: 'bottom',
          target: { type: 'workbenchView', viewId: 'settings' },
        },
      ],
      workbenchViews: [
        {
          id: 'settings',
          label: 'Settings',
          icon: MockIcon,
          render: () => (
            <div>
              <h1>应用设置</h1>
              <div>应用基础信息</div>
              <div>品牌与外观</div>
            </div>
          ),
        },
      ],
    },
  });
}

function createTestPointerEvent(
  type: string,
  init: {
    pointerId: number;
    clientX: number;
    clientY: number;
    button?: number;
    target?: EventTarget | null;
    currentTarget?: EventTarget | null;
  },
) {
  const event = new Event(type, { bubbles: true, cancelable: true }) as Event & {
    pointerId: number;
    clientX: number;
    clientY: number;
    button: number;
  };
  const properties: PropertyDescriptorMap = {
    pointerId: { value: init.pointerId },
    clientX: { value: init.clientX },
    clientY: { value: init.clientY },
    button: { value: init.button ?? 0 },
  };
  if (init.target !== undefined) {
    properties.target = { value: init.target };
  }
  if (init.currentTarget !== undefined) {
    properties.currentTarget = { value: init.currentTarget };
  }
  Object.defineProperties(event, properties);
  return event;
}

function createWorkbenchSessionTab(sessionId = 'session-a') {
  return {
    kind: 'workbench' as const,
    fileId: `workbench:agent-trace:${sessionId}`,
    viewId: 'agent-trace',
    instanceId: sessionId,
    params: {
      sessionId,
    },
    fileName: `Session ${sessionId}`,
    isDirty: false,
  };
}

function createComponentContract(componentType = 'Button'): ComponentContract {
  return {
    componentType,
    category: 'general',
    icon: 'MousePointer2',
  } as ComponentContract;
}

function readComponentUsageCount(componentType: string): number {
  const raw = localStorage.getItem(COMPONENT_USAGE_STORAGE_KEY);
  const parsed = raw ? JSON.parse(raw) : {};
  return parsed[componentType]?.count ?? 0;
}

function createDataTransferMock(): DataTransfer {
  const store = new Map<string, string>();
  return {
    dropEffect: 'none',
    effectAllowed: 'all',
    files: [] as unknown as FileList,
    items: [] as unknown as DataTransferItemList,
    types: [],
    clearData(format?: string) {
      if (format) {
        store.delete(format);
        return;
      }
      store.clear();
    },
    getData(format: string) {
      return store.get(format) ?? '';
    },
    setData(format: string, data: string) {
      store.set(format, data);
    },
    setDragImage() {},
  } as unknown as DataTransfer;
}

function fireCanvasPointerEvent(
  target: Element,
  type: 'pointerdown' | 'pointermove' | 'pointerup',
  init: MouseEventInit = {},
) {
  fireEvent(
    target,
    new MouseEvent(type, {
      bubbles: true,
      cancelable: true,
      ...init,
    }),
  );
}

describe('AppShell', () => {
  beforeEach(async () => {
    localStorage.clear();
    await i18n.changeLanguage('en-US');
    await new LocalWorkspacePersistenceAdapter(window.localStorage).setJSON(
      'test-workspace',
      'preferences',
      'workbench',
      { locale: 'en-US' },
    );
    usePageDebugStore.setState({
      files: {},
      nextFocusToken: 1,
    });
    useDiagnosticStore.setState({
      files: {},
    });
  });

  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('zh-CN');
  });

  it('connects toolbar search tabs to the workspace content reader and opens its result', async () => {
    const file = {
      id: 'search-file',
      name: 'Notes',
      type: 'file' as const,
      docType: 'requirement' as const,
      path: '/Notes.md',
      parentId: null,
      createdAt: 1,
      updatedAt: 1,
    };
    const onSearchOpenFile = vi.fn();
    const searchText = vi.fn(async () => ({
      matches: [
        {
          fileId: file.id,
          lineNumber: 2,
          columnNumber: 1,
          text: 'needle',
          matchStart: 0,
          matchLength: 6,
        },
      ],
      searchedFiles: 1,
      failedFileIds: [],
      truncated: false,
      complete: true,
    }));
    render(
      <AppShell searchFiles={[file]} onSearchOpenFile={onSearchOpenFile} searchText={searchText} />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Search (Ctrl+Shift+F)' }));
    expect(screen.getByRole('tab', { name: 'Files', exact: true })).toHaveAttribute(
      'aria-selected',
      'true',
    );
    fireEvent.click(screen.getByRole('tab', { name: 'Full text' }));
    fireEvent.change(screen.getByLabelText('Search file contents'), {
      target: { value: 'needle' },
    });
    const result = await screen.findByRole('option', { name: /Notes/ });
    expect(searchText).toHaveBeenCalledWith('needle', [file], expect.any(AbortSignal));
    expect(within(result).getByText(/^(Line 2|第 2 行)$/)).toBeInTheDocument();
    fireEvent.click(result);

    expect(onSearchOpenFile).toHaveBeenCalledWith(file.id, {
      fileId: file.id,
      docType: 'requirement',
    });
    expect(screen.queryByRole('dialog', { name: /^(Search|搜索)$/ })).not.toBeInTheDocument();
  });

  it.each([createPageTab, createApiTab, createDbTab, createReactPageTab])(
    'shows a loading target instead of mounting its document, then offers retry on failure',
    async (createTab) => {
      const tab = createTab();
      const execute = vi.fn(async () => undefined);
      const { rerender } = render(
        <AppShell
          workspaceId={`file-loading-${tab.docType}`}
          tabs={[{ ...tab, loadState: 'loading' }]}
          activeTabId={tab.fileId}
          pluginContext={{ commands: { execute } } as never}
        >
          <div>Previous file canvas</div>
        </AppShell>,
      );
      const loading = await screen.findByTestId('file-load-state');
      expect(loading).toHaveAttribute('aria-busy', 'true');
      expect(within(loading).getByText(tab.fileName)).toBeInTheDocument();
      expect(screen.queryByText('Previous file canvas')).not.toBeInTheDocument();
      expect(screen.queryByText('No editor available for this file type')).not.toBeInTheDocument();
      rerender(
        <AppShell
          workspaceId={`file-loading-${tab.docType}`}
          tabs={[{ ...tab, loadState: 'error', loadError: '网络不可用' }]}
          activeTabId={tab.fileId}
          pluginContext={{ commands: { execute } } as never}
        />,
      );
      expect(await screen.findByText('网络不可用')).toBeInTheDocument();
      fireEvent.click(screen.getByRole('button', { name: '重试' }));
      expect(execute).toHaveBeenCalledWith('tab.open', { fileId: tab.fileId });
    },
  );

  it('内部 reveal 命令会在主页与 Dialog 范围间切换并选中 schema 节点', async () => {
    const onCanvasSelectNode = vi.fn();
    const onBreadcrumbSelect = vi.fn();
    const onEnterSubview = vi.fn();
    const onRevealCommandResult = vi.fn();
    const revealPlugin = defineEditorPlugin({
      id: 'plugin.test-reveal-command',
      name: 'Test Reveal Command',
      contributes: {
        auxiliaryPanels: [
          {
            id: 'test-reveal-panel',
            label: 'Test reveal',
            defaultOpen: true,
            render: (context) => (
              <div>
                <button
                  type="button"
                  onClick={() => {
                    const result = context.commands?.execute('canvas.revealTarget', {
                      fileId: 'page-1',
                      target: { kind: 'schema-node', id: 'edit-dialog' },
                    });
                    onRevealCommandResult(result);
                  }}
                >
                  Reveal dialog
                </button>
                <button
                  type="button"
                  onClick={() =>
                    void context.commands?.execute('canvas.revealTarget', {
                      fileId: 'page-1',
                      target: { kind: 'schema-node', id: 'body-card' },
                    })
                  }
                >
                  Reveal body
                </button>
              </div>
            ),
          },
        ],
      },
    });
    const pageTab = {
      ...createPageTab(),
      schema: {
        id: 'page-1',
        name: 'Page 1',
        body: [{ id: 'body-card', component: 'Card', props: {}, children: [] }],
        dialogs: [{ id: 'edit-dialog', component: 'Modal', props: {}, children: [] }],
      },
    };

    render(
      <AppShell
        tabs={[pageTab]}
        activeTabId="page-1"
        plugins={[revealPlugin]}
        onCanvasSelectNode={onCanvasSelectNode}
        onBreadcrumbSelect={onBreadcrumbSelect}
        sidebarProps={{ onEnterSubview }}
      >
        <div data-shenbi-node-id="body-card">Body card</div>
      </AppShell>,
    );

    fireEvent.click(await screen.findByRole('button', { name: 'Reveal dialog' }));
    expect(onRevealCommandResult).toHaveBeenCalledWith({ queued: true, fileId: 'page-1' });
    await waitFor(() => {
      expect(onBreadcrumbSelect).toHaveBeenCalledWith('__subview_root__');
      expect(onEnterSubview).toHaveBeenCalledWith('dialogs.0');
      expect(onCanvasSelectNode).toHaveBeenCalledWith('edit-dialog');
    });

    onBreadcrumbSelect.mockClear();
    onCanvasSelectNode.mockClear();
    fireEvent.click(screen.getByRole('button', { name: 'Reveal body' }));
    await waitFor(() => {
      expect(onBreadcrumbSelect).toHaveBeenCalledWith('__subview_root__');
      expect(onCanvasSelectNode).toHaveBeenCalledWith('body-card');
    });
  });

  it('renderer 返回 not-found 后会消费目标，切换标签不会再次意外聚焦', async () => {
    const revealTarget = vi.fn((_fileId: string, _target: unknown) => 'not-found' as const);

    function RevealRenderer({ context }: { context: CanvasRendererRenderContext }) {
      const fileId = context.file.id ?? 'unknown';
      React.useEffect(() => {
        const runtime = {
          revealTarget: (target: { kind: string }) => revealTarget(fileId, target),
        };
        context.canvasHost.interaction.onRuntimeReady?.(runtime);
        return () => context.canvasHost.interaction.onRuntimeReady?.(null);
      }, [context.canvasHost.interaction, fileId]);
      return <div data-testid="reveal-runtime-file">{fileId}</div>;
    }

    const revealPlugin = defineEditorPlugin({
      id: 'plugin.test-reveal-lifecycle',
      name: 'Test Reveal Lifecycle',
      contributes: {
        canvasRenderers: [
          {
            id: 'test-reveal-lifecycle-renderer',
            docTypes: ['api'],
            render: (context) => <RevealRenderer context={context} />,
          },
        ],
        auxiliaryPanels: [
          {
            id: 'test-reveal-lifecycle-panel',
            label: 'Reveal lifecycle',
            defaultOpen: true,
            render: (context) => (
              <button
                type="button"
                onClick={() =>
                  void context.commands?.execute('canvas.revealTarget', {
                    fileId: 'api-2',
                    target: { kind: 'gateway-node', id: 'missing-node' },
                  })
                }
              >
                Queue API 2 reveal
              </button>
            ),
          },
        ],
      },
    });
    const tabs = [
      createApiTab(),
      {
        ...createApiTab(),
        fileId: 'api-2',
        filePath: '/api-2.api.json',
        fileName: 'API 2',
      },
    ];

    function Host() {
      const [activeTabId, setActiveTabId] = React.useState('api-1');
      return (
        <>
          <button type="button" onClick={() => setActiveTabId('api-1')}>
            Activate API 1
          </button>
          <button type="button" onClick={() => setActiveTabId('api-2')}>
            Activate API 2
          </button>
          <AppShell tabs={tabs} activeTabId={activeTabId} plugins={[revealPlugin]} />
        </>
      );
    }

    render(<Host />);
    fireEvent.click(await screen.findByRole('button', { name: 'Queue API 2 reveal' }));
    expect(revealTarget).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: 'Activate API 2' }));
    await waitFor(() => {
      expect(revealTarget).toHaveBeenCalledTimes(1);
      expect(revealTarget).toHaveBeenCalledWith('api-2', {
        kind: 'gateway-node',
        id: 'missing-node',
      });
    });

    fireEvent.click(screen.getByRole('button', { name: 'Activate API 1' }));
    fireEvent.click(screen.getByRole('button', { name: 'Activate API 2' }));
    await waitFor(() => {
      expect(screen.getByTestId('reveal-runtime-file')).toHaveTextContent('api-2');
    });
    expect(revealTarget).toHaveBeenCalledTimes(1);
  });

  it('远端冲突条提供比较、保留本地与接受远端操作', () => {
    const onCompare = vi.fn();
    const onKeepLocal = vi.fn();
    const onAcceptRemote = vi.fn();

    render(
      <AppShell
        tabs={[{ ...createPageTab(), isDirty: true }]}
        activeTabId="page-1"
        remoteConflictFileIds={new Set(['page-1'])}
        remoteChangeConflict={{
          message: 'MCP 已更新远端内容，本地未保存修改仍被保留',
          onCompare,
          onKeepLocal,
          onAcceptRemote,
        }}
      >
        <div>Page content</div>
      </AppShell>,
    );

    expect(screen.getByRole('alert')).toHaveTextContent('本地未保存修改仍被保留');
    fireEvent.click(screen.getByRole('button', { name: 'Compare' }));
    fireEvent.click(screen.getByRole('button', { name: 'Keep local' }));
    fireEvent.click(screen.getByRole('button', { name: 'Accept remote' }));
    expect(onCompare).toHaveBeenCalledTimes(1);
    expect(onKeepLocal).toHaveBeenCalledTimes(1);
    expect(onAcceptRemote).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId('editor-tab-remote-conflict')).toBeInTheDocument();
  });

  it('辅助面板宽度拖拽后会持久化并在重新挂载后恢复', async () => {
    window.localStorage.clear();
    const persistenceAdapter = new LocalWorkspacePersistenceAdapter(window.localStorage);
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.tool-width',
        name: 'Tool Width Plugin',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'plugin-tool-width',
              label: 'PluginToolWidth',
              order: 99,
              defaultOpen: true,
              defaultWidth: 300,
              render: () => <div>Plugin Tool Width Panel</div>,
            },
          ],
        },
      }),
    ];

    const firstRender = render(
      <AppShell plugins={plugins} persistenceAdapter={persistenceAdapter}>
        <div>Content</div>
      </AppShell>,
    );

    const firstPanel = (await screen.findByText('Plugin Tool Width Panel')).closest('div[style]');
    expect(firstPanel).not.toBeNull();
    expect(firstPanel).toHaveStyle({ width: '300px' });

    const resizeHandle = firstPanel?.querySelector('.cursor-col-resize');
    expect(resizeHandle).not.toBeNull();
    fireEvent.mouseDown(resizeHandle as Element, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 900 });
    fireEvent.mouseUp(document);

    await waitFor(() => {
      expect(firstPanel).toHaveStyle({ width: '400px' });
    });
    await waitFor(async () => {
      const stored = await persistenceAdapter.getJSON<{
        auxiliaryPanelLayouts?: Record<string, { dockedWidth: number }>;
      }>('test-workspace', 'layout', 'workbench');
      expect(stored?.auxiliaryPanelLayouts?.['plugin-tool-width']?.dockedWidth).toBe(400);
    });

    firstRender.unmount();

    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
        persistenceAdapter={persistenceAdapter}
      >
        <div>Content</div>
      </AppShell>,
    );

    const secondPanel = (await screen.findByText('Plugin Tool Width Panel')).closest('div[style]');
    expect(secondPanel).not.toBeNull();
    await waitFor(() => {
      expect(secondPanel).toHaveStyle({ width: '400px' });
    });
  });

  it('可浮动辅助面板支持拖动缩放、恢复停靠并按工作区和面板持久化', async () => {
    window.localStorage.clear();
    const workspaceId = 'floating-auxiliary-panel-workspace';
    const persistenceAdapter = new LocalWorkspacePersistenceAdapter(window.localStorage);
    let panelMounts = 0;

    function StatefulAssistantPanel() {
      const [draft, setDraft] = React.useState('');
      React.useEffect(() => {
        panelMounts += 1;
      }, []);
      return (
        <input
          aria-label="Floating assistant draft"
          value={draft}
          onChange={(event) => setDraft(event.target.value)}
        />
      );
    }

    const plugins = [
      defineEditorPlugin({
        id: 'plugin.floating-assistant',
        name: 'Floating Assistant Plugin',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'floating-assistant',
              label: 'FloatingAssistant',
              defaultOpen: true,
              defaultWidth: 420,
              floatable: true,
              render: () => <StatefulAssistantPanel />,
            },
          ],
        },
      }),
    ];

    const firstRender = render(
      <AppShell workspaceId={workspaceId} persistenceAdapter={persistenceAdapter} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    const mainContainer = document.querySelector('[data-shenbi-main-container="true"]');
    expect(mainContainer).not.toBeNull();
    Object.defineProperty(mainContainer, 'clientWidth', { configurable: true, value: 1200 });
    Object.defineProperty(mainContainer, 'clientHeight', { configurable: true, value: 800 });
    (mainContainer as HTMLElement).getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 1200,
        bottom: 800,
        width: 1200,
        height: 800,
        toJSON: () => ({}),
      }) as DOMRect;

    const draft = await screen.findByLabelText('Floating assistant draft');
    fireEvent.change(draft, { target: { value: '尚未发送的内容' } });
    const frame = draft.closest('[data-auxiliary-panel-mode]');
    expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'docked');

    fireEvent.click(screen.getByRole('button', { name: /FloatingAssistant/ }));
    expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
    expect(frame).toHaveClass('absolute');
    expect(frame).not.toHaveClass('shrink-0');
    expect(frame).toHaveStyle({ width: '420px', height: '720px' });
    expect(document.querySelectorAll('[data-auxiliary-panel-resize]')).toHaveLength(8);
    expect(screen.getByLabelText('Floating assistant draft')).toHaveValue('尚未发送的内容');
    expect(panelMounts).toBe(1);

    const dragHandle = frame?.querySelector('[data-auxiliary-panel-drag-handle="true"]');
    expect(dragHandle).not.toBeNull();
    act(() => {
      dragHandle?.dispatchEvent(
        createTestPointerEvent('pointerdown', {
          pointerId: 31,
          clientX: 300,
          clientY: 100,
        }),
      );
      document.dispatchEvent(
        createTestPointerEvent('pointermove', {
          pointerId: 31,
          clientX: 100,
          clientY: 140,
        }),
      );
      document.dispatchEvent(
        createTestPointerEvent('pointerup', {
          pointerId: 31,
          clientX: 100,
          clientY: 140,
        }),
      );
    });

    const southeastHandle = frame?.querySelector('[data-auxiliary-panel-resize="se"]');
    expect(southeastHandle).not.toBeNull();
    act(() => {
      southeastHandle?.dispatchEvent(
        createTestPointerEvent('pointerdown', {
          pointerId: 32,
          clientX: 0,
          clientY: 0,
        }),
      );
      document.dispatchEvent(
        createTestPointerEvent('pointermove', {
          pointerId: 32,
          clientX: 100,
          clientY: 50,
        }),
      );
      document.dispatchEvent(
        createTestPointerEvent('pointerup', {
          pointerId: 32,
          clientX: 100,
          clientY: 50,
        }),
      );
    });

    let persistedFloatingBounds:
      | { x: number; y: number; width: number; height: number }
      | undefined;
    await waitFor(async () => {
      const stored = await persistenceAdapter.getJSON<{
        auxiliaryPanelLayouts?: Record<
          string,
          {
            mode: string;
            floatingBounds: { x: number; y: number; width: number; height: number };
          }
        >;
      }>(workspaceId, 'layout', 'workbench');
      const layout = stored?.auxiliaryPanelLayouts?.['floating-assistant'];
      expect(layout?.mode).toBe('floating');
      expect(layout?.floatingBounds.x).toBeGreaterThanOrEqual(16);
      expect(layout?.floatingBounds.y).toBeGreaterThanOrEqual(16);
      expect(layout?.floatingBounds.width).toBeGreaterThan(420);
      expect(layout?.floatingBounds.height).toBeGreaterThanOrEqual(320);
      persistedFloatingBounds = layout?.floatingBounds;
    });

    const assistantToggle = screen.getByRole('button', {
      name: /Toggle Assistant Panel|切换助手面板/,
    });
    fireEvent.click(assistantToggle);
    expect(screen.getByLabelText('Floating assistant draft')).not.toBeVisible();
    expect(screen.getByLabelText('Floating assistant draft')).toHaveValue('尚未发送的内容');
    expect(panelMounts).toBe(1);
    fireEvent.click(assistantToggle);
    await waitFor(() => {
      expect(
        screen.getByLabelText('Floating assistant draft').closest('[data-auxiliary-panel-mode]'),
      ).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
      expect(screen.getByLabelText('Floating assistant draft')).toHaveValue('尚未发送的内容');
      expect(panelMounts).toBe(1);
    });

    firstRender.unmount();
    render(
      <AppShell workspaceId={workspaceId} persistenceAdapter={persistenceAdapter} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    const restoredDraft = await screen.findByLabelText('Floating assistant draft');
    const restoredFrame = restoredDraft.closest('[data-auxiliary-panel-mode]');
    await waitFor(() => {
      expect(restoredFrame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
      expect(restoredFrame).toHaveStyle({
        width: `${persistedFloatingBounds?.width}px`,
        height: `${persistedFloatingBounds?.height}px`,
      });
    });

    fireEvent.click(screen.getByRole('button', { name: /FloatingAssistant/ }));
    expect(restoredFrame).toHaveAttribute('data-auxiliary-panel-mode', 'docked');
    expect(restoredFrame).toHaveStyle({ width: '420px' });
    await waitFor(async () => {
      const stored = await persistenceAdapter.getJSON<{
        auxiliaryPanelLayouts?: Record<string, { mode: string; dockedWidth: number }>;
      }>(workspaceId, 'layout', 'workbench');
      expect(stored?.auxiliaryPanelLayouts?.['floating-assistant']?.mode).toBe('docked');
      expect(stored?.auxiliaryPanelLayouts?.['floating-assistant']?.dockedWidth).toBe(420);
    });
  });

  it('不支持浮动的辅助面板会把旧缓存中的浮动态自动归一为停靠态', async () => {
    window.localStorage.clear();
    const workspaceId = 'fixed-auxiliary-panel-workspace';
    const persistenceAdapter = new LocalWorkspacePersistenceAdapter(window.localStorage);
    await persistenceAdapter.setJSON(workspaceId, 'layout', 'workbench', {
      showAssistantPanel: true,
      activeAuxiliaryPanelId: 'fixed-assistant',
      auxiliaryPanelLayouts: {
        'fixed-assistant': {
          mode: 'floating',
          dockedWidth: 410,
          floatingBounds: { x: 120, y: 80, width: 420, height: 600 },
        },
      },
    });
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.fixed-assistant',
        name: 'Fixed Assistant Plugin',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'fixed-assistant',
              label: 'FixedAssistant',
              defaultOpen: true,
              defaultWidth: 410,
              render: () => <div>Fixed Assistant Panel</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell workspaceId={workspaceId} persistenceAdapter={persistenceAdapter} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    const frame = (await screen.findByText('Fixed Assistant Panel')).closest(
      '[data-auxiliary-panel-mode]',
    );
    expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'docked');
    await waitFor(() => {
      expect(frame).toHaveStyle({ width: '410px' });
    });
    expect(
      screen.queryByRole('button', { name: /弹出FixedAssistant|Pop out FixedAssistant/ }),
    ).not.toBeInTheDocument();
    await waitFor(async () => {
      const stored = await persistenceAdapter.getJSON<{
        auxiliaryPanelLayouts?: Record<string, { mode: string }>;
      }>(workspaceId, 'layout', 'workbench');
      expect(stored?.auxiliaryPanelLayouts?.['fixed-assistant']?.mode).toBe('docked');
    });
  });

  it('缓存明确隐藏辅助面板时不会因 defaultOpen 提前挂载聊天子树', async () => {
    let resolveLayout!: (value: unknown) => void;
    const layoutPromise = new Promise<unknown>((resolve) => {
      resolveLayout = resolve;
    });
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn(
        <T,>(_workspaceId: string, namespace: string): Promise<T | undefined> =>
          namespace === 'layout' ? (layoutPromise as Promise<T>) : Promise.resolve(undefined),
      ),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    let mounts = 0;
    function HiddenAssistant() {
      React.useEffect(() => {
        mounts += 1;
      }, []);
      return <div>Persisted Hidden Assistant Body</div>;
    }
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.persisted-hidden-assistant',
        name: 'Persisted Hidden Assistant Plugin',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'persisted-hidden-assistant',
              label: 'PersistedHiddenAssistant',
              defaultOpen: true,
              titleBarButton: { icon: MockIcon, title: 'Persisted Hidden Assistant' },
              render: () => <HiddenAssistant />,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="persisted-hidden-assistant-workspace"
        persistenceAdapter={adapter}
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.queryByText('Persisted Hidden Assistant Body')).not.toBeInTheDocument();
    expect(mounts).toBe(0);

    await act(async () => {
      resolveLayout({
        showAssistantPanel: false,
        activeAuxiliaryPanelId: 'persisted-hidden-assistant',
      });
      await layoutPromise;
    });
    await waitFor(() => expect(adapter.setJSON).toHaveBeenCalled());

    expect(screen.queryByText('Persisted Hidden Assistant Body')).not.toBeInTheDocument();
    expect(mounts).toBe(0);

    fireEvent.click(screen.getByRole('button', { name: 'Persisted Hidden Assistant' }));
    expect(await screen.findByText('Persisted Hidden Assistant Body')).toBeInTheDocument();
    expect(mounts).toBe(1);
  });

  it('hydration 返回旧缓存时不会覆盖用户已完成的弹出拖动和隐藏操作', async () => {
    let resolveLayout!: (value: unknown) => void;
    const layoutPromise = new Promise<unknown>((resolve) => {
      resolveLayout = resolve;
    });
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn(
        <T,>(_workspaceId: string, namespace: string): Promise<T | undefined> =>
          namespace === 'layout' ? (layoutPromise as Promise<T>) : Promise.resolve(undefined),
      ),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.auxiliary-hydration-race',
        name: 'Auxiliary Hydration Race Plugin',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'auxiliary-hydration-race',
              label: 'HydrationRaceAssistant',
              defaultOpen: true,
              defaultWidth: 420,
              floatable: true,
              titleBarButton: { icon: MockIcon, title: 'Hydration Race Assistant' },
              render: () => <div>Hydration Race Assistant Body</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="auxiliary-hydration-race-workspace"
        persistenceAdapter={adapter}
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Hydration Race Assistant' }));
    const body = await screen.findByText('Hydration Race Assistant Body');
    const frame = body.closest('[data-auxiliary-panel-mode]');
    const mainContainer = document.querySelector('[data-shenbi-main-container="true"]');
    expect(frame).not.toBeNull();
    expect(mainContainer).not.toBeNull();
    Object.defineProperty(mainContainer, 'clientWidth', { configurable: true, value: 1200 });
    Object.defineProperty(mainContainer, 'clientHeight', { configurable: true, value: 800 });
    (mainContainer as HTMLElement).getBoundingClientRect = () =>
      ({
        x: 0,
        y: 0,
        top: 0,
        left: 0,
        right: 1200,
        bottom: 800,
        width: 1200,
        height: 800,
        toJSON: () => ({}),
      }) as DOMRect;

    fireEvent.click(screen.getByRole('button', { name: /HydrationRaceAssistant/ }));
    expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
    const dragHandle = frame?.querySelector('[data-auxiliary-panel-drag-handle="true"]');
    act(() => {
      dragHandle?.dispatchEvent(
        createTestPointerEvent('pointerdown', {
          pointerId: 41,
          clientX: 300,
          clientY: 100,
        }),
      );
      document.dispatchEvent(
        createTestPointerEvent('pointermove', {
          pointerId: 41,
          clientX: 200,
          clientY: 150,
        }),
      );
      document.dispatchEvent(
        createTestPointerEvent('pointerup', {
          pointerId: 41,
          clientX: 200,
          clientY: 150,
        }),
      );
    });
    const userTransform = (frame as HTMLElement).style.transform;
    fireEvent.click(screen.getByRole('button', { name: 'Hydration Race Assistant' }));
    expect(body).not.toBeVisible();

    await act(async () => {
      resolveLayout({
        showAssistantPanel: true,
        activeAuxiliaryPanelId: 'auxiliary-hydration-race',
        assistantPanelSize: 300,
        auxiliaryPanelLayouts: {
          'auxiliary-hydration-race': {
            mode: 'docked',
            dockedWidth: 300,
            floatingBounds: { x: 40, y: 40, width: 360, height: 320 },
          },
        },
      });
      await layoutPromise;
    });
    await waitFor(() => expect(adapter.setJSON).toHaveBeenCalled());

    expect(body).not.toBeVisible();
    expect(frame).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
    expect(frame).toHaveStyle({ width: '420px', height: '720px', transform: userTransform });
  });

  it('不同 workspaceId 的布局状态互不污染', async () => {
    window.localStorage.clear();

    const firstRender = render(
      <AppShell workspaceId="workspace-a">
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Toggle Sidebar|切换侧边栏/ }));
    firstRender.unmount();

    render(
      <AppShell workspaceId="workspace-b">
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();
    });
  });

  it.each([undefined, 'stats', 'removed'])(
    '恢复项目导航标签 %s，缺失时使用默认文件标签',
    async (savedItemId) => {
      const adapter: WorkspacePersistenceAdapter = {
        getJSON: vi.fn().mockResolvedValue({ activeActivityItemId: savedItemId }),
        setJSON: vi.fn().mockResolvedValue(undefined),
        remove: vi.fn().mockResolvedValue(undefined),
      };
      const plugins = [
        defineEditorPlugin({
          id: 'plugin.navigation-memory',
          name: 'Navigation Memory',
          contributes: {
            activityBarItems: ['stats', 'files'].map((id, order) => ({
              id,
              label: id,
              icon: MockIcon,
              order,
              active: id === 'files',
              target: { type: 'panel' as const, panelId: `${id}-panel` },
            })),
            primaryPanels: ['stats', 'files'].map((id) => ({
              id: `${id}-panel`,
              label: id,
              render: () => <div>{id} navigation content</div>,
            })),
          },
        }),
      ];
      render(
        <AppShell
          workspaceId="navigation-project"
          persistenceAdapter={adapter}
          plugins={plugins}
        />,
      );
      const expectedItemId = savedItemId === 'stats' ? 'stats' : 'files';
      await waitFor(() => {
        expect(screen.getByText(`${expectedItemId} navigation content`)).toBeInTheDocument();
        expect(adapter.setJSON).toHaveBeenCalledWith(
          'navigation-project',
          'layout',
          'workbench',
          expect.objectContaining({ activeActivityItemId: expectedItemId }),
        );
      });
      fireEvent.click(
        screen.getByRole('button', { name: expectedItemId === 'stats' ? 'files' : 'stats' }),
      );
      await waitFor(() => {
        expect(adapter.setJSON).toHaveBeenCalledWith(
          'navigation-project',
          'layout',
          'workbench',
          expect.objectContaining({
            activeActivityItemId: expectedItemId === 'stats' ? 'files' : 'stats',
          }),
        );
      });
    },
  );

  it('会通过自定义 persistenceAdapter 读写布局状态', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue({
        showSidebar: false,
      }),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    render(
      <AppShell persistenceAdapter={adapter}>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(adapter.getJSON).toHaveBeenCalledWith('test-workspace', 'layout', 'workbench');
    });
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });

    fireEvent.click(screen.getByRole('button', { name: /Toggle Sidebar|切换侧边栏/ }));

    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalled();
    });
  });

  it('当前活动 tab 是 admin 时，不会被持久化中的 ide mode 覆盖', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi
        .fn()
        .mockResolvedValueOnce({
          activeWorkbenchModeId: 'ide',
        })
        .mockResolvedValueOnce(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const adminTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.resource.database',
      viewId: 'admin.resource.database',
      fileName: '数据与服务',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-mode-hydration',
        name: 'Admin Mode Hydration Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'ide.toolbox',
              label: '设计器功能',
              icon: MockIcon,
              order: 1,
              target: { type: 'panel', panelId: 'ide-panel' },
            },
            {
              id: 'admin.resource',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'ide-panel',
              label: 'IDE Panel',
              render: () => <div>IDE Panel</div>,
            },
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        tabs={[adminTab]}
        activeTabId={adminTab.fileId}
        plugins={plugins}
        persistenceAdapter={adapter}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '资源管理' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '设计器功能' })).toBeNull();
    });
  });

  it('tabs 尚未恢复时，会优先使用持久化的 admin mode 初始化活动栏', async () => {
    window.localStorage.setItem(
      'shenbi:workspace:test-workspace:layout:workbench',
      JSON.stringify({
        activeWorkbenchModeId: 'admin',
      }),
    );

    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-mode-initial-layout',
        name: 'Admin Mode Initial Layout Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'ide.toolbox',
              label: '设计器功能',
              icon: MockIcon,
              order: 1,
              target: { type: 'panel', panelId: 'ide-panel' },
            },
            {
              id: 'admin.resource',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'ide-panel',
              label: 'IDE Panel',
              render: () => <div>IDE Panel</div>,
            },
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        plugins={plugins}
        persistenceAdapter={new LocalWorkspacePersistenceAdapter(window.localStorage)}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '资源管理' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '设计器功能' })).toBeNull();
    });
  });

  it('显式 IDE 入口会覆盖持久化的 admin mode', async () => {
    window.localStorage.setItem(
      'shenbi:workspace:test-workspace:layout:workbench',
      JSON.stringify({
        activeWorkbenchModeId: 'admin',
      }),
    );

    const plugins = [
      defineEditorPlugin({
        id: 'plugin.ide-mode-explicit-entry',
        name: 'Explicit IDE Mode Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'ide.toolbox',
              label: '设计器功能',
              icon: MockIcon,
              order: 1,
              target: { type: 'panel', panelId: 'ide-panel' },
            },
            {
              id: 'admin.resource',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'ide-panel',
              label: 'IDE Panel',
              render: () => <div>IDE Panel</div>,
            },
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        plugins={plugins}
        persistenceAdapter={new LocalWorkspacePersistenceAdapter(window.localStorage)}
        initialWorkbenchModeId="ide"
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '设计器功能' })).toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '资源管理' })).toBeNull();
    });
  });

  it('renders all main shell regions', () => {
    render(
      <AppShell tabs={[createPageTab()]} activeTabId="page-1">
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    // Verify regions by presence of characteristic text or roles
    expect(document.querySelector('[data-shenbi-shortcut-area="activity-bar"]')).not.toBeNull();
    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();
    expect(document.querySelector('[data-shenbi-shortcut-area="inspector"]')).not.toBeNull();
    expect(screen.getByRole('contentinfo', { name: 'Centit · Locode' })).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /[Ee]xport image|image export/ }),
    ).toBeInTheDocument();
    expect(screen.getByText('Locode IDE')).toBeInTheDocument();
    expect(screen.getByTestId('test-content')).toBeInTheDocument();
  });

  it('shows the current unified report when the console is opened', async () => {
    window.localStorage.clear();
    await new LocalWorkspacePersistenceAdapter(window.localStorage).setJSON(
      'diagnostic-console-workspace',
      'preferences',
      'workbench',
      { locale: 'en-US' },
    );
    render(
      <AppShell
        workspaceId="diagnostic-console-workspace"
        tabs={[createPageTab()]}
        activeTabId="page-1"
      >
        <div>Content</div>
      </AppShell>,
    );
    await waitFor(() =>
      expect(useDiagnosticStore.getState().getFileDiagnostics('page-1').length).toBeGreaterThan(0),
    );
    fireEvent.click(screen.getByRole('button', { name: /Toggle Console|切换控制台/ }));
    const problems = await screen.findByRole('tab', { name: /^Problems/ });
    fireEvent.click(problems);
    expect(await screen.findByText('Page body cannot be empty')).toBeInTheDocument();
  });

  it('updates the page report after body edits, undo and redo with stable document and tab objects', async () => {
    const initialSchema: PageSchema = { body: { id: 'root', component: 'Container' } };
    const state = new EditorState(initialSchema);
    const history = new History(initialSchema);
    const pluginContext = {
      document: {
        getSchema: () => state.getSchema(),
        replaceSchema: (schema: PageSchema) => {
          history.push(schema);
          state.setSchema(schema);
        },
        subscribe: (listener: (schema: PageSchema) => void) =>
          state.subscribe((snapshot) => listener(snapshot.schema)),
      },
    };
    const tabs = [{ ...createPageTab(), schema: initialSchema }];
    render(
      <AppShell tabs={tabs} activeTabId="page-1" pluginContext={pluginContext}>
        <div>Content</div>
      </AppShell>,
    );
    await waitFor(() =>
      expect(useDiagnosticStore.getState().files['page-1']?.status).toBe('ready'),
    );
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toEqual([]);
    fireEvent.click(screen.getByRole('button', { name: /Toggle Console|切换控制台/ }));
    fireEvent.click(await screen.findByRole('tab', { name: /^Problems/ }));

    // The host objects and tab schema remain unchanged while the actual document changes.
    act(() => pluginContext.document.replaceSchema({ body: [] }));
    expect(await screen.findByText('Page body cannot be empty')).toBeInTheDocument();
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toEqual([
      expect.objectContaining({ code: 'page.bodyRequired', target: { path: '/body' } }),
    ]);
    expect(tabs[0].schema).toBe(initialSchema);

    act(() => state.setSchema(history.undo()!));
    await waitFor(() =>
      expect(screen.queryByText('Page body cannot be empty')).not.toBeInTheDocument(),
    );
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toEqual([]);

    act(() => state.setSchema(history.redo()!));
    expect(await screen.findByText('Page body cannot be empty')).toBeInTheDocument();
  });
  it('locates a method problem in JSON without opening its editor or writing the document', async () => {
    const schema: PageSchema = {
      body: { id: 'root', component: 'Container' },
      methods: {
        submit: { body: [{ type: 'callMethod', name: 'missingMethod' }] },
      },
    };
    const originalJson = JSON.stringify(schema, null, 2);
    const state = new EditorState(schema);
    const replaceSchema = vi.fn((next: PageSchema) => {
      state.setSchema(next);
      state.setDirty(true);
    });
    const onSchemaChange = vi.fn();
    const onDirtyChange = vi.fn();
    const pluginContext = {
      document: {
        getSchema: () => state.getSchema(),
        replaceSchema,
        subscribe: (listener: (schema: PageSchema) => void) =>
          state.subscribe((snapshot) => listener(snapshot.schema)),
      },
    };
    render(
      <AppShell
        tabs={[{ ...createPageTab(), schema }]}
        activeTabId="page-1"
        pluginContext={pluginContext}
        onCanvasDocumentSchemaChange={onSchemaChange}
        onCanvasDocumentDirtyChange={onDirtyChange}
      >
        <div>Content</div>
      </AppShell>,
    );
    await waitFor(() =>
      expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toEqual([
        expect.objectContaining({
          code: 'page.methodNotFound',
          target: { path: '/methods/submit/body/0/name' },
        }),
      ]),
    );
    fireEvent.click(screen.getByRole('button', { name: /Toggle Console|切换控制台/ }));
    fireEvent.click(await screen.findByRole('tab', { name: /^Problems/ }));
    fireEvent.click(screen.getByRole('button', { name: /^Locate$/ }));

    await waitFor(() =>
      expect(document.querySelector('textarea[spellcheck="false"]')).toHaveValue(originalJson),
    );
    const input = document.querySelector('textarea[spellcheck="false"]') as HTMLTextAreaElement;
    await waitFor(() =>
      expect(input.value.slice(input.selectionStart, input.selectionEnd)).toBe('"missingMethod"'),
    );
    expect(screen.queryByTestId('page-context-detail-panel')).not.toBeInTheDocument();
    expect(replaceSchema).not.toHaveBeenCalled();
    expect(onSchemaChange).not.toHaveBeenCalled();
    expect(onDirtyChange).not.toHaveBeenCalled();
    expect(state.getSchema()).toBe(schema);
    expect(state.getIsDirty()).toBe(false);
    expect(JSON.stringify(state.getSchema(), null, 2)).toBe(originalJson);
  });
  it('refreshes shared provider results on notifications and unsubscribes on unmount', async () => {
    let notify: (() => void) | undefined;
    let message = 'First report';
    const unsubscribe = vi.fn();
    const provider = vi.fn(() => [
      {
        level: 'warning' as const,
        code: 'SHARED',
        messageKey: 'validation.reportText',
        params: { text: message },
        target: { path: '' },
      },
    ]);
    const plugin = defineEditorPlugin({
      id: 'shared-report',
      name: 'Shared report',
      contributes: {
        diagnosticProviders: [
          {
            id: 'shared-report',
            docTypes: ['page'],
            provide: provider,
            subscribe: (listener) => {
              notify = listener;
              return unsubscribe;
            },
          },
        ],
      },
    });
    const app = render(
      <AppShell
        workspaceId="shared-report"
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={[plugin]}
      >
        <div>Content</div>
      </AppShell>,
    );
    await waitFor(() =>
      expect(
        useDiagnosticStore
          .getState()
          .getFileDiagnostics('page-1')
          .find((issue) => issue.code === 'SHARED')?.params?.text,
      ).toBe('First report'),
    );
    message = 'New shared report';
    act(() => notify?.());
    await waitFor(() =>
      expect(
        useDiagnosticStore
          .getState()
          .getFileDiagnostics('page-1')
          .find((issue) => issue.code === 'SHARED')?.params?.text,
      ).toBe('New shared report'),
    );
    app.unmount();
    expect(unsubscribe).toHaveBeenCalledOnce();
  });

  it('opens the documents site from the title bar help button', () => {
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);

    render(
      <AppShell documentsUrl="https://docs.example.test/">
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Project Documents|项目文档/ }));

    expect(openSpy).toHaveBeenCalledWith(
      'https://docs.example.test/',
      '_blank',
      'noopener,noreferrer',
    );
    openSpy.mockRestore();
  });

  it('页面文件显示默认检查器 tabs', () => {
    render(
      <AppShell tabs={[createPageTab()]} activeTabId="page-1">
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    const inspector = document.querySelector('[data-shenbi-shortcut-area="inspector"]');
    expect(inspector).not.toBeNull();
    const inspectorQueries = within(inspector as HTMLElement);
    expect(inspectorQueries.getByText(/^(Props|属性)$/)).toBeInTheDocument();
    expect(inspectorQueries.getByText(/^(Events|事件)$/)).toBeInTheDocument();
    expect(inspectorQueries.getByText(/^(Advanced|高级)$/)).toBeInTheDocument();
    expect(inspectorQueries.getByText(/^(Style|样式)$/)).toBeInTheDocument();
  });

  it('api 文件只显示注册的属性和高级检查器 tabs', () => {
    const apiInspectorPlugin = defineEditorPlugin({
      id: 'plugin.api-inspector',
      name: 'API Inspector',
      contributes: {
        inspectorTabs: [
          {
            id: 'props',
            label: '属性',
            docTypes: ['api'],
            order: 10,
            render: () => <div>API 属性面板</div>,
          },
          {
            id: 'logic',
            label: '高级',
            docTypes: ['api'],
            order: 30,
            render: () => <div>API 高级面板</div>,
          },
        ],
      },
    });

    render(
      <AppShell tabs={[createApiTab()]} activeTabId="api-1" plugins={[apiInspectorPlugin]}>
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    const inspector = document.querySelector('[data-shenbi-shortcut-area="inspector"]');
    expect(inspector).not.toBeNull();
    const inspectorQueries = within(inspector as HTMLElement);
    expect(inspectorQueries.getByText('属性')).toBeInTheDocument();
    expect(inspectorQueries.getByText('高级')).toBeInTheDocument();
    expect(inspectorQueries.queryByText(/^(Events|事件)$/)).toBeNull();
    expect(inspectorQueries.queryByText(/^(Style|样式)$/)).toBeNull();
  });

  it('无匹配检查器 tab 的其他文件类型不渲染右侧检查器', () => {
    render(
      <AppShell tabs={[createDbTab()]} activeTabId="db-1">
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shenbi-shortcut-area="inspector"]')).toBeNull();
  });

  it('其他文件类型注册匹配检查器 tab 后显示右侧检查器', () => {
    const dbInspectorPlugin = defineEditorPlugin({
      id: 'plugin.db-inspector',
      name: 'DB Inspector',
      contributes: {
        inspectorTabs: [
          {
            id: 'db-props',
            label: 'DB属性',
            docTypes: ['tableDesign'],
            order: 10,
            render: () => <div>DB 属性面板</div>,
          },
        ],
      },
    });

    render(
      <AppShell tabs={[createDbTab()]} activeTabId="db-1" plugins={[dbInspectorPlugin]}>
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    const inspector = document.querySelector('[data-shenbi-shortcut-area="inspector"]');
    expect(inspector).not.toBeNull();
    expect(within(inspector as HTMLElement).getByText('DB 属性面板')).toBeInTheDocument();
  });

  it('当前页面文件命中 Debug 事件时会自动展开底栏并切换到 Debug 页', async () => {
    window.localStorage.clear();
    render(
      <AppShell tabs={[createPageTab()]} activeTabId="page-1">
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    expect(screen.queryByText(/Actions Trace|动作轨迹/)).not.toBeInTheDocument();

    act(() => {
      const store = usePageDebugStore.getState();
      store.recordActionEvent('page-1', {
        executionId: 'exec:test',
        scope: { kind: 'method', id: 'method:queryList' },
        actionType: 'fetch',
        actionPath: '0',
        actionKey: 'method:queryList@0',
        depth: 0,
        phase: 'error',
        timestamp: 140,
        contextSnapshot: { state: {}, computed: {}, ds: {} },
        error: 'boom',
      });
    });

    await waitFor(() => {
      expect(screen.getByText('boom')).toBeInTheDocument();
    });
  });

  it('shows an empty state instead of canvas chrome when the tab workspace has no open tabs', () => {
    render(
      <AppShell tabs={[]} activeTabId={undefined}>
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    expect(screen.getByText(/No file open|无文件打开/)).toBeInTheDocument();
    expect(screen.getByText(/Open Command Palette|打开命令面板/)).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /[Ee]xport image|image export/ }),
    ).not.toBeInTheDocument();
    expect(screen.queryByRole('toolbar', { name: 'Canvas tools' })).not.toBeInTheDocument();
    expect(screen.queryByLabelText('Canvas zoom controls')).not.toBeInTheDocument();
  });

  it('renders contributed workbench views inside the main workspace area', () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.agent-trace',
        name: 'Agent Trace Plugin',
        contributes: {
          workbenchViews: [
            {
              id: 'agent-trace',
              label: 'Agent Trace',
              render: () => <div>Trace Workspace Content</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell tabs={[createWorkbenchTab()]} activeTabId="workbench:agent-trace" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByText('Trace Workspace Content')).toBeInTheDocument();
    expect(screen.queryByText('No editor available for this file type')).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /[Ee]xport image|image export/ }),
    ).not.toBeInTheDocument();
  });

  it('renders a plugin-contributed settings workbench view inside the main workspace area', () => {
    render(
      <AppShell
        tabs={[createSettingsWorkbenchTab()]}
        activeTabId="workbench:settings"
        plugins={[createSettingsWorkbenchPlugin()]}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByRole('heading', { name: '应用设置' })).toBeInTheDocument();
    expect(screen.getByText('应用基础信息')).toBeInTheDocument();
    expect(screen.getByText('品牌与外观')).toBeInTheDocument();
    expect(screen.queryByText('No editor available for this file type')).not.toBeInTheDocument();
  });

  it('shows the workbench toolbar only for workbench views that opt in', () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.agent-trace-toolbar',
        name: 'Agent Trace Toolbar Plugin',
        contributes: {
          workbenchViews: [
            {
              id: 'agent-trace',
              label: 'Agent Trace',
              showWorkbenchToolbar: true,
              render: () => <div>Trace Workspace Content</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell tabs={[createWorkbenchTab()]} activeTabId="workbench:agent-trace" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByText('Trace Workspace Content')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /[Ee]xport image|image export/ }),
    ).toBeInTheDocument();
  });

  it('hides the workbench toolbar for dictionary file tabs', () => {
    render(
      <AppShell tabs={[createDictTab()]} activeTabId="dict-1">
        <div data-testid="test-content">Content</div>
      </AppShell>,
    );

    expect(
      screen.queryByRole('button', { name: /[Ee]xport image|image export/ }),
    ).not.toBeInTheDocument();
  });

  it('passes the active workbench tab instance metadata into the workbench view renderer', () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.agent-trace-instance',
        name: 'Agent Trace Instance Plugin',
        contributes: {
          workbenchViews: [
            {
              id: 'agent-trace',
              label: 'Agent Trace',
              render: (_context, tab) => (
                <div>
                  Workbench Session:{tab.instanceId}:{String(tab.params?.['sessionId'])}
                </div>
              ),
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        tabs={[createWorkbenchSessionTab('session-42')]}
        activeTabId="workbench:agent-trace:session-42"
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByText('Workbench Session:session-42:session-42')).toBeInTheDocument();
  });

  it('allows switching from the resource details workbench tab back to a regular file tab', () => {
    const onActivateTab = vi.fn();
    const tabs = [
      createPageTab(),
      {
        kind: 'workbench' as const,
        fileId: 'workbench:resource-details',
        viewId: 'resource-details',
        fileName: '资源详情',
        isDirty: false,
      },
    ];
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.resource-details-workbench',
        name: 'Resource Details Workbench Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'resource-details.activity',
              label: 'Resource Details',
              icon: MockIcon,
              target: { type: 'panel', panelId: 'resource-details' },
              relatedViewIds: ['resource-details'],
            },
          ],
          primaryPanels: [
            {
              id: 'resource-details',
              label: 'Resource Details',
              keepAlive: true,
              render: () => <div>Resource Details Panel</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'resource-details',
              label: '资源详情',
              render: () => <div>Resource Details Workspace Content</div>,
            },
          ],
        },
      }),
    ];

    const { rerender } = render(
      <AppShell
        tabs={tabs}
        activeTabId="workbench:resource-details"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByText('Resource Details Workspace Content')).toBeInTheDocument();
    fireEvent.click(screen.getByText('Page 1'));
    expect(onActivateTab).toHaveBeenCalledWith('page-1');

    rerender(
      <AppShell tabs={tabs} activeTabId="page-1" plugins={plugins} onActivateTab={onActivateTab}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.queryByText('Resource Details Workspace Content')).not.toBeInTheDocument();
  });

  it('restores the independent Resource Details panel for its instance tabs', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockImplementation(async (_workspaceId, namespace) => {
        if (namespace === 'layout') {
          return {
            showSidebar: false,
            showFileContextPanel: false,
            activePrimaryPanelId: '',
          };
        }
        return { theme: 'light', locale: 'en-US' };
      }),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const tabs = [
      createPageTab(),
      {
        kind: 'workbench' as const,
        fileId: 'workbench:resource-details:api-1',
        viewId: 'resource-details',
        instanceId: 'api-1',
        fileName: 'API 1 · 详情',
        params: {
          targetFileId: 'api-1',
        },
        isDirty: false,
      },
    ];
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.resource-details-instance',
        name: 'Resource Details Instance Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'resource-details.activity',
              label: 'Resource Details',
              icon: MockIcon,
              target: {
                type: 'panel',
                panelId: 'resource-details',
              },
              relatedViewIds: ['resource-details'],
            },
          ],
          primaryPanels: [
            {
              id: 'resource-details',
              label: 'Resource Details',
              keepAlive: true,
              render: () => <div>Resource Details Panel</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'resource-details',
              label: '资源详情',
              render: (_context, tab) => (
                <div>
                  {`Resource Details Workspace Content:${tab.instanceId}:${String(
                    tab.params?.['targetFileId'],
                  )}`}
                </div>
              ),
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="resource-details-panel-restore"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="workbench:resource-details:api-1"
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByText('Resource Details Workspace Content:api-1:api-1')).toBeInTheDocument();
    expect(await screen.findByText('Resource Details Panel')).toBeVisible();
    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalledWith(
        'resource-details-panel-restore',
        'layout',
        'workbench',
        expect.objectContaining({
          activePrimaryPanelId: 'resource-details',
          showFileContextPanel: true,
          showSidebar: true,
        }),
      );
    });
  });

  it('syncs to the independent Resource Details panel when clicking its workbench tab', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const onActivateTab = vi.fn();
    const tabs = [createPageTab(), createResourceDetailsWorkbenchTab()];
    const plugins = [createFilesResourceDetailsSyncPlugin()];

    const { rerender } = render(
      <AppShell
        workspaceId="resource-details-click-panel-sync"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="page-1"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();

    fireEvent.click(screen.getByText('API 1 · 详情'));
    expect(onActivateTab).toHaveBeenCalledWith('workbench:resource-details:api-1');
    expect(await screen.findByText('Resource Details Panel')).toBeVisible();
    expect(screen.queryByText('Files Panel')).not.toBeInTheDocument();
    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    expect(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Resource Details' }),
    ).toHaveAttribute('aria-pressed', 'true');

    rerender(
      <AppShell
        workspaceId="resource-details-click-panel-sync"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="workbench:resource-details:api-1"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('Resource Details Workspace Content:api-1:api-1')).toBeInTheDocument();
    expect(screen.getByText('Resource Details Panel')).toBeVisible();

    fireEvent.click(screen.getByText('Page 1'));
    expect(onActivateTab).toHaveBeenCalledWith('page-1');
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(screen.getByText('Resource Details Panel')).not.toBeVisible();
  });

  it('keeps activity action entries useful without clearing the current panel', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const onOpenProjectMembers = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.activity-action-behavior',
        name: 'Activity Action Behavior Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'files',
              label: 'Files',
              icon: MockIcon,
              order: 5,
              active: true,
              target: {
                type: 'panel',
                panelId: 'files',
              },
            },
            {
              id: 'locode.projectMembers',
              label: '项目组员',
              icon: MockIcon,
              order: 56,
              target: { type: 'action' },
              onClick: onOpenProjectMembers,
            },
          ],
          primaryPanels: [
            {
              id: 'files',
              label: 'Files',
              render: () => <div>Files Panel</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="activity-action-behavior"
        persistenceAdapter={adapter}
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '项目组员' }));
    expect(onOpenProjectMembers).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Files Panel')).toBeInTheDocument();
    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Files' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('syncs related workbench tabs and retains Files for workflow instances', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const onActivateTab = vi.fn();
    const permissionTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:permission.menu',
      viewId: 'permission.menu',
      fileName: '菜单配置',
      isDirty: false,
    };
    const dictionaryTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:dictionary.dict',
      viewId: 'dictionary.dict',
      fileName: '数据字典',
      isDirty: false,
    };
    const workflowTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:workflow.instances:flow-1',
      viewId: 'workflow.instances',
      instanceId: 'flow-1',
      fileName: '流程实例列表',
      params: { flowCode: 'flow-1' },
      isDirty: false,
    };
    const tabs = [createPageTab(), permissionTab, dictionaryTab, workflowTab];
    const plugins = [createFilesWorkbenchRelatedSyncPlugin()];

    const { rerender } = render(
      <AppShell
        workspaceId="related-workbench-panel-sync"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="page-1"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    const targets = [
      {
        tab: permissionTab,
        tabLabel: '菜单配置',
        panelLabel: 'Permission Panel',
        activityLabel: '权限管理',
      },
      {
        tab: dictionaryTab,
        tabLabel: '数据字典',
        panelLabel: 'Dictionary Panel',
        activityLabel: '资源',
      },
      {
        tab: workflowTab,
        tabLabel: '流程实例列表',
        panelLabel: 'Files Panel',
        activityLabel: 'Files',
      },
    ];

    for (const target of targets) {
      fireEvent.click(screen.getByText(target.tabLabel));
      expect(onActivateTab).toHaveBeenCalledWith(target.tab.fileId);
      expect(await screen.findByText(target.panelLabel)).toBeInTheDocument();
      if (target.panelLabel !== 'Files Panel') {
        expect(screen.queryByText('Files Panel')).not.toBeInTheDocument();
      }
      const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
      expect(activityBar).not.toBeNull();
      expect(
        within(activityBar as HTMLElement).getByRole('button', { name: target.activityLabel }),
      ).toHaveAttribute('aria-pressed', 'true');

      rerender(
        <AppShell
          workspaceId="related-workbench-panel-sync"
          persistenceAdapter={adapter}
          tabs={tabs}
          activeTabId={target.tab.fileId}
          plugins={plugins}
          onActivateTab={onActivateTab}
        >
          <div>File Canvas</div>
        </AppShell>,
      );

      expect(screen.getByText(target.panelLabel)).toBeInTheDocument();
      fireEvent.click(screen.getByText('Page 1'));
      expect(onActivateTab).toHaveBeenCalledWith('page-1');
      expect(await screen.findByText('Files Panel')).toBeInTheDocument();

      rerender(
        <AppShell
          workspaceId="related-workbench-panel-sync"
          persistenceAdapter={adapter}
          tabs={tabs}
          activeTabId="page-1"
          plugins={plugins}
          onActivateTab={onActivateTab}
        >
          <div>File Canvas</div>
        </AppShell>,
      );
    }
  });

  it('uses the shared Files panel for page, API, database, dictionary, flow, menu and markdown tabs', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const activateSpy = vi.fn();
    const tabs = [
      createPageTab(),
      createApiTab(),
      createDbTab(),
      createDictTab(),
      createFlowTab(),
      createMenuTab(),
      createMarkdownTab(),
    ];
    const plugins = [createFilesWorkbenchRelatedSyncPlugin()];

    function ControlledShell() {
      const [activeTabId, setActiveTabId] = React.useState('page-1');
      const handleActivateTab = (fileId: string) => {
        activateSpy(fileId);
        setActiveTabId(fileId);
      };
      return (
        <AppShell
          workspaceId="file-type-activity-panel-sync"
          persistenceAdapter={adapter}
          tabs={tabs}
          activeTabId={activeTabId}
          plugins={plugins}
          onActivateTab={handleActivateTab}
        >
          <div>File Canvas</div>
        </AppShell>
      );
    }

    render(<ControlledShell />);

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    const targets = [
      { tabLabel: 'API 1', fileId: 'api-1', panelLabel: 'Files Panel', activityLabel: 'Files' },
      { tabLabel: 'DB 1', fileId: 'db-1', panelLabel: 'Files Panel', activityLabel: 'Files' },
      {
        tabLabel: 'Dictionary 1',
        fileId: 'dict-1',
        panelLabel: 'Files Panel',
        activityLabel: 'Files',
      },
      {
        tabLabel: 'Flow 1',
        fileId: 'flow-1',
        panelLabel: 'Files Panel',
        activityLabel: 'Files',
      },
      {
        tabLabel: 'Menu 1',
        fileId: 'menu-1',
        panelLabel: 'Files Panel',
        activityLabel: 'Files',
      },
      { tabLabel: 'README', fileId: 'readme-1', panelLabel: 'Files Panel', activityLabel: 'Files' },
    ];

    for (const target of targets) {
      fireEvent.click(screen.getByText(target.tabLabel));
      expect(activateSpy).toHaveBeenCalledWith(target.fileId);
      expect(await screen.findByText(target.panelLabel)).toBeInTheDocument();
      const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
      expect(activityBar).not.toBeNull();
      expect(
        within(activityBar as HTMLElement).getByRole('button', { name: target.activityLabel }),
      ).toHaveAttribute('aria-pressed', 'true');
    }
  });

  it('falls back to Files for file tabs without related file type activity panels', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const activateSpy = vi.fn();
    const tabs = [createPageTab(), createDbTab()];
    const plugins = [createFilesAiUsageSyncPlugin()];

    function ControlledShell() {
      const [activeTabId, setActiveTabId] = React.useState('page-1');
      const handleActivateTab = (fileId: string) => {
        activateSpy(fileId);
        setActiveTabId(fileId);
      };
      return (
        <AppShell
          workspaceId="file-type-panel-sync-fallback"
          persistenceAdapter={adapter}
          tabs={tabs}
          activeTabId={activeTabId}
          plugins={plugins}
          onActivateTab={handleActivateTab}
        >
          <div>File Canvas</div>
        </AppShell>
      );
    }

    render(<ControlledShell />);

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(
      within(activityBar as HTMLElement).getByRole('button', { name: 'AI 使用统计' }),
    );
    expect(await screen.findByText('AI Usage Panel')).toBeInTheDocument();

    fireEvent.click(screen.getByText('DB 1'));
    expect(activateSpy).toHaveBeenCalledWith('db-1');
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(screen.queryByText('AI Usage Panel')).not.toBeInTheDocument();
    expect(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Files' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('syncs activity panels when switching between related workbench tabs and file tabs', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const onActivateTab = vi.fn();
    const tabs = [createPageTab(), createAiUsageStatsWorkbenchTab()];
    const plugins = [createFilesAiUsageSyncPlugin()];

    const { rerender } = render(
      <AppShell
        workspaceId="tab-panel-sync"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="workbench:ai-usage.stats"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('AI Usage Stats View')).toBeInTheDocument();
    expect(await screen.findByText('AI Usage Panel')).toBeInTheDocument();
    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    expect(
      within(activityBar as HTMLElement).getByRole('button', { name: 'AI 使用统计' }),
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByText('Page 1'));
    expect(onActivateTab).toHaveBeenCalledWith('page-1');
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(screen.queryByText('AI Usage Panel')).not.toBeInTheDocument();

    rerender(
      <AppShell
        workspaceId="tab-panel-sync"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="page-1"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('Files Panel')).toBeInTheDocument();
    expect(screen.queryByText('AI Usage Panel')).not.toBeInTheDocument();
    const fileActivityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(fileActivityBar).not.toBeNull();
    expect(
      within(fileActivityBar as HTMLElement).getByRole('button', { name: 'Files' }),
    ).toHaveAttribute('aria-pressed', 'true');

    fireEvent.click(screen.getByText('请求统计'));
    expect(onActivateTab).toHaveBeenCalledWith('workbench:ai-usage.stats');

    rerender(
      <AppShell
        workspaceId="tab-panel-sync"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="workbench:ai-usage.stats"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('AI Usage Panel')).toBeInTheDocument();
    const restoredActivityBar = document.querySelector(
      '[data-shenbi-shortcut-area="activity-bar"]',
    );
    expect(restoredActivityBar).not.toBeNull();
    expect(
      within(restoredActivityBar as HTMLElement).getByRole('button', { name: 'AI 使用统计' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps the file panel on the first file-tab click even when layout hydration resolves later', async () => {
    let resolveLayout!: (value: unknown) => void;
    const layoutPromise = new Promise<unknown>((resolve) => {
      resolveLayout = resolve;
    });
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn(
        <T,>(namespace: string): Promise<T | undefined> =>
          namespace === 'layout' ? (layoutPromise as Promise<T>) : Promise.resolve(undefined),
      ),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const tabs = [createPageTab(), createAiUsageStatsWorkbenchTab()];
    const plugins = [createFilesAiUsageSyncPlugin()];

    function ControlledShell() {
      const [activeTabId, setActiveTabId] = React.useState('workbench:ai-usage.stats');
      return (
        <AppShell
          workspaceId="tab-panel-sync-hydration-race"
          persistenceAdapter={adapter}
          tabs={tabs}
          activeTabId={activeTabId}
          plugins={plugins}
          onActivateTab={setActiveTabId}
        >
          <div>File Canvas</div>
        </AppShell>
      );
    }

    render(<ControlledShell />);

    expect(screen.getByText('AI Usage Stats View')).toBeInTheDocument();
    expect(await screen.findByText('AI Usage Panel')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Page 1'));
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(screen.queryByText('AI Usage Panel')).not.toBeInTheDocument();

    await act(async () => {
      resolveLayout({
        activePrimaryPanelId: 'ai-usage',
        activeWorkbenchModeId: 'ide',
        showSidebar: true,
        showFileContextPanel: true,
      });
      await layoutPromise;
    });

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(screen.queryByText('AI Usage Panel')).not.toBeInTheDocument();
  });

  it('activates the last file tab when clicking the Files activity from an AI usage workbench tab', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const activateSpy = vi.fn();
    const tabs = [createPageTab(), createAiUsageStatsWorkbenchTab()];
    const plugins = [createFilesAiUsageSyncPlugin()];

    function ControlledShell() {
      const [activeTabId, setActiveTabId] = React.useState('workbench:ai-usage.stats');
      const handleActivateTab = (fileId: string) => {
        activateSpy(fileId);
        setActiveTabId(fileId);
      };
      return (
        <AppShell
          workspaceId="files-activity-activates-file-tab"
          persistenceAdapter={adapter}
          tabs={tabs}
          activeTabId={activeTabId}
          plugins={plugins}
          onActivateTab={handleActivateTab}
        >
          <div>File Canvas</div>
        </AppShell>
      );
    }

    render(<ControlledShell />);

    expect(screen.getByText('AI Usage Stats View')).toBeInTheDocument();
    expect(await screen.findByText('AI Usage Panel')).toBeInTheDocument();

    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(within(activityBar as HTMLElement).getByRole('button', { name: 'Files' }));

    expect(activateSpy).toHaveBeenCalledWith('page-1');
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(screen.getByText('File Canvas')).toBeInTheDocument();
    expect(screen.queryByText('AI Usage Stats View')).not.toBeInTheDocument();
    expect(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Files' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('opens the shared Files panel when clicking Files activity from a standalone workbench', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const activateSpy = vi.fn();
    const tabs = [createDbTab(), createSettingsWorkbenchTab()];
    const plugins = [createFilesWorkbenchRelatedSyncPlugin(), createSettingsWorkbenchPlugin()];

    function ControlledShell() {
      const [activeTabId, setActiveTabId] = React.useState('workbench:settings');
      const handleActivateTab = (fileId: string) => {
        activateSpy(fileId);
        setActiveTabId(fileId);
      };
      return (
        <AppShell
          workspaceId="files-activity-keeps-files-panel-for-db-tab"
          persistenceAdapter={adapter}
          tabs={tabs}
          activeTabId={activeTabId}
          plugins={plugins}
          onActivateTab={handleActivateTab}
        >
          <div>File Canvas</div>
        </AppShell>
      );
    }

    render(<ControlledShell />);

    expect(screen.getByText('应用设置')).toBeInTheDocument();
    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(within(activityBar as HTMLElement).getByRole('button', { name: 'Files' }));

    expect(activateSpy).toHaveBeenCalledWith('db-1');
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Files' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('keeps a manually selected activity panel while staying on the same file tab', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const plugins = [createFilesAiUsageSyncPlugin()];

    render(
      <AppShell
        workspaceId="file-tab-manual-panel"
        persistenceAdapter={adapter}
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();

    fireEvent.click(
      within(activityBar as HTMLElement).getByRole('button', { name: 'AI 使用统计' }),
    );

    expect(await screen.findByText('AI Usage Panel')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.queryByText('Files Panel')).not.toBeInTheDocument();
    });
    expect(
      within(activityBar as HTMLElement).getByRole('button', { name: 'AI 使用统计' }),
    ).toHaveAttribute('aria-pressed', 'true');
  });

  it('restores the file panel sidebar after switching back from a standalone workbench tab', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const tabs = [createPageTab(), createSettingsWorkbenchTab()];
    const plugins = [createFilesAiUsageSyncPlugin(), createSettingsWorkbenchPlugin()];

    const { rerender } = render(
      <AppShell
        workspaceId="standalone-workbench-file-panel-restore"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="workbench:settings"
        plugins={plugins}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('应用设置')).toBeInTheDocument();
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });

    fireEvent.click(screen.getByText('Page 1'));
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();

    rerender(
      <AppShell
        workspaceId="standalone-workbench-file-panel-restore"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="page-1"
        plugins={plugins}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();
    expect(screen.queryByText('应用设置')).not.toBeInTheDocument();
  });

  it('restores the shared Files panel for a database file after switching back from a standalone workbench tab', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const tabs = [createDbTab(), createSettingsWorkbenchTab()];
    const plugins = [createFilesWorkbenchRelatedSyncPlugin(), createSettingsWorkbenchPlugin()];

    const { rerender } = render(
      <AppShell
        workspaceId="standalone-workbench-db-panel-restore"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="workbench:settings"
        plugins={plugins}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('应用设置')).toBeInTheDocument();
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });

    fireEvent.click(screen.getByText('DB 1'));
    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();

    rerender(
      <AppShell
        workspaceId="standalone-workbench-db-panel-restore"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="db-1"
        plugins={plugins}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();
    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();
    expect(screen.queryByText('应用设置')).not.toBeInTheDocument();
  });

  it('hides the sidebar when clicking a standalone workbench tab from a file tab', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const onActivateTab = vi.fn();
    const tabs = [createPageTab(), createSettingsWorkbenchTab()];
    const plugins = [createFilesAiUsageSyncPlugin(), createSettingsWorkbenchPlugin()];

    const { rerender } = render(
      <AppShell
        workspaceId="standalone-workbench-click-hide"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="page-1"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(await screen.findByText('Files Panel')).toBeInTheDocument();

    fireEvent.click(screen.getByText('Settings'));
    expect(onActivateTab).toHaveBeenCalledWith('workbench:settings');
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });

    rerender(
      <AppShell
        workspaceId="standalone-workbench-click-hide"
        persistenceAdapter={adapter}
        tabs={tabs}
        activeTabId="workbench:settings"
        plugins={plugins}
        onActivateTab={onActivateTab}
      >
        <div>File Canvas</div>
      </AppShell>,
    );

    expect(screen.getByText('应用设置')).toBeInTheDocument();
    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
  });

  it('clicking a panel-backed activity item shows the sidebar panel without opening a workbench tab', () => {
    const execute = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.agent-trace-panel',
        name: 'Agent Trace Panel Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'trace-panel-activity',
              label: 'Agent Trace',
              icon: MockIcon,
              order: 41,
              target: {
                type: 'panel',
                panelId: 'trace-panel',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'trace-panel',
              label: 'Agent Trace',
              render: () => <div>Trace Sessions</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
        pluginContext={{
          commands: {
            execute,
          },
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Agent Trace' }),
    );

    expect(screen.getByText('Trace Sessions')).toBeInTheDocument();
    expect(execute).not.toHaveBeenCalledWith('workbench.openView', expect.anything());
    expect(screen.getByText('Page 1')).toBeInTheDocument();
  });

  it('keeps the primary panel visible for workbench mode activity items with panel targets', async () => {
    const execute = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-mode-panel',
        name: 'Admin Mode Panel Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'admin-mode-activity',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              active: true,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        plugins={plugins}
        initialWorkbenchModeId="admin"
        pluginContext={{
          commands: {
            execute,
          },
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(within(activityBar as HTMLElement).getByRole('button', { name: '资源管理' }));

    expect(await screen.findByText('Admin Resource Menu')).toBeInTheDocument();
    expect(execute).toHaveBeenCalledWith('workbench.openView', {
      viewId: 'admin.resource.database',
      label: '数据与服务',
    });
  });
  it('hides the primary panel for workbench mode activity items without panel targets', async () => {
    const execute = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.standalone-admin-entry',
        name: 'Standalone Admin Entry Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'admin-my-apps-entry',
              label: '我的应用',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                viewId: 'admin.myApplications',
                label: '我的应用',
              },
            },
          ],
          workbenchViews: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              render: () => <div>My Apps View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
        pluginContext={{
          commands: {
            execute,
          },
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '我的应用' }));

    expect(execute).toHaveBeenCalledWith('workbench.openView', {
      viewId: 'admin.myApplications',
      label: '我的应用',
    });
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });
  });

  it('routes admin activity items through admin.openView and warns once on denial', async () => {
    const execute = vi.fn(async (commandId: string) => {
      if (commandId === 'admin.openView') {
        return {
          opened: false,
          reason: '该页面需要租户管理员或拥有者权限',
        };
      }
      return undefined;
    });
    const warning = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.denied-admin-entry',
        name: 'Denied Admin Entry Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'admin.group.application',
              label: '授权管理',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                viewId: 'admin.application.authorization',
                label: '授权管理',
              },
            },
          ],
          workbenchViews: [
            {
              id: 'admin.application.authorization',
              modeId: 'admin',
              label: '授权管理',
              render: () => <div>Authorization View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
        pluginContext={{
          commands: {
            execute,
          },
          notifications: {
            warning,
          },
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: '授权管理' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('admin.openView', {
        viewId: 'admin.application.authorization',
      });
    });
    expect(execute).not.toHaveBeenCalledWith('workbench.openView', expect.anything());
    expect(warning).toHaveBeenCalledWith('该页面需要租户管理员或拥有者权限');
  });

  it('filters admin navigation out of ide mode by the declared mode', () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-entry-visibility',
        name: 'Admin Entry Visibility Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                viewId: 'admin.myApplications',
                label: '我的应用',
              },
            },
            {
              id: 'ide.toolbox',
              label: '设计器功能',
              icon: MockIcon,
              order: 2,
              target: { type: 'panel', panelId: 'ide-panel' },
            },
          ],
          primaryPanels: [
            {
              id: 'ide-panel',
              label: 'IDE Panel',
              render: () => <div>IDE Panel</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell tabs={[createPageTab()]} activeTabId="page-1" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByRole('button', { name: '设计器功能' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '我的应用' })).toBeNull();
  });

  it('keeps the primary panel hidden when activating a standalone workbench tab', async () => {
    const standaloneTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.myApplications',
      viewId: 'admin.myApplications',
      fileName: '我的应用',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.standalone-admin-tab',
        name: 'Standalone Admin Tab Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'admin-my-apps-entry',
              modeId: 'admin',
              label: '我的应用',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                viewId: 'admin.myApplications',
                label: '我的应用',
              },
            },
          ],
          workbenchViews: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              render: () => <div>My Apps View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell tabs={[standaloneTab]} activeTabId={standaloneTab.fileId} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByText('My Apps View')).toBeInTheDocument();
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });
  });

  it('filters ide navigation out of admin mode by the declared mode', () => {
    const standaloneTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.resource.database',
      viewId: 'admin.resource.database',
      fileName: '数据与服务',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-back-entry-visibility',
        name: 'Admin Back Entry Visibility Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'files',
              modeId: 'ide',
              label: '文件',
              icon: MockIcon,
              order: 0,
              target: {
                type: 'panel',
                panelId: 'files',
              },
            },
            {
              id: 'admin.resource',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell tabs={[standaloneTab]} activeTabId={standaloneTab.fileId} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByRole('button', { name: '资源管理' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '文件' })).toBeNull();
  });

  it('keeps admin title bar focused on tenant help and personal settings', () => {
    const execute = vi.fn();
    const onOpenDocuments = vi.fn();
    const openSpy = vi.spyOn(window, 'open').mockImplementation(() => null);
    const adminTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.myApplications',
      viewId: 'admin.myApplications',
      fileName: '我的应用',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-title-bar-actions',
        name: 'Admin Title Bar Actions Plugin',
        contributes: {
          workbenchViews: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              render: () => <div>Admin My Applications View</div>,
            },
            {
              id: 'admin.personalSettings',
              modeId: 'admin',
              label: '个人设置',
              render: () => <div>Admin Personal Settings View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        tabs={[adminTab]}
        activeTabId={adminTab.fileId}
        plugins={plugins}
        pluginContext={{ commands: { execute } }}
        userName="杨准生"
        userTenantRoleName="租户管理员"
        documentsUrl="https://docs.example.test/product/"
        onOpenDocuments={onOpenDocuments}
        onOpenSwaggerDocs={vi.fn()}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(
      screen.getByRole('button', { name: /文档中心|Documentation Center/ }),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /导入项目包|Import Project Package/ })).toBeNull();
    expect(screen.queryByRole('button', { name: /导出项目包|Export Project Package/ })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Swagger 文档' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Locode MCP 配置|Locode MCP Setup/ })).toBeNull();

    fireEvent.click(screen.getByRole('button', { name: /文档中心|Documentation Center/ }));
    expect(openSpy).toHaveBeenCalledWith(
      'https://docs.example.test/product/',
      '_blank',
      'noopener,noreferrer',
    );
    expect(onOpenDocuments).not.toHaveBeenCalled();
    openSpy.mockRestore();

    fireEvent.click(screen.getByRole('button', { name: /个人设置|Personal Settings/ }));
    expect(execute).toHaveBeenCalledWith('admin.openView', {
      viewId: 'admin.personalSettings',
    });
  });

  it('opens the configured initial admin view instead of restoring an ide layout mode', async () => {
    const execute = vi.fn();
    const persistenceAdapter = new LocalWorkspacePersistenceAdapter();
    const workspaceId = 'initial-admin-view-workspace';
    await persistenceAdapter.setJSON(workspaceId, 'layout', 'workbench', {
      activeWorkbenchModeId: 'ide',
    });
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.initial-admin-view',
        name: 'Initial Admin View Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                viewId: 'admin.myApplications',
                label: '我的应用',
              },
            },
          ],
          workbenchViews: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              render: () => <div>Admin My Applications View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId={workspaceId}
        persistenceAdapter={persistenceAdapter}
        plugins={plugins}
        pluginContext={{ commands: { execute } }}
        initialWorkbenchModeId="admin"
        initialWorkbenchView={{ viewId: 'admin.myApplications', label: '我的应用' }}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByRole('button', { name: '我的应用' })).toBeInTheDocument();
    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('workbench.openView', {
        viewId: 'admin.myApplications',
        label: '我的应用',
      });
    });
  });

  it('always opens the initial admin view even when another workbench tab is active', async () => {
    const execute = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.initial-admin-view-override',
        name: 'Initial Admin View Override Plugin',
        contributes: {
          workbenchViews: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              render: () => <div>Admin My Applications View</div>,
            },
            {
              id: 'admin.tenant.current',
              modeId: 'admin',
              label: '当前租户',
              render: () => <div>Current Tenant View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        tabs={[
          {
            kind: 'workbench',
            fileId: 'workbench:admin.tenant.current',
            viewId: 'admin.tenant.current',
            fileName: '当前租户',
            isDirty: false,
          },
        ]}
        activeTabId="workbench:admin.tenant.current"
        plugins={plugins}
        pluginContext={{ commands: { execute } }}
        initialWorkbenchModeId="admin"
        initialWorkbenchView={{ viewId: 'admin.myApplications', label: '我的应用' }}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('workbench.openView', {
        viewId: 'admin.myApplications',
        label: '我的应用',
      });
    });
  });

  it('restores the matching admin panel and activity item when switching from a standalone admin tab to a grouped admin tab', async () => {
    const myAppsTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.myApplications',
      viewId: 'admin.myApplications',
      fileName: '我的应用',
      isDirty: false,
    };
    const resourceTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.resource.database',
      viewId: 'admin.resource.database',
      fileName: '数据与服务',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-tab-switch-restore',
        name: 'Admin Tab Switch Restore Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'admin-my-apps-entry',
              modeId: 'admin',
              label: '我的应用',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                viewId: 'admin.myApplications',
                label: '我的应用',
              },
            },
            {
              id: 'admin-resource-entry',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              order: 2,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.myApplications',
              modeId: 'admin',
              label: '我的应用',
              render: () => <div>My Apps View</div>,
            },
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    const { rerender } = render(
      <AppShell tabs={[myAppsTab, resourceTab]} activeTabId={myAppsTab.fileId} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });

    rerender(
      <AppShell tabs={[myAppsTab, resourceTab]} activeTabId={resourceTab.fileId} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(await screen.findByText('Admin Resource Menu')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '资源管理' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
  });

  it('allows toggling the sidebar off for grouped admin workbench tabs', async () => {
    let executeHostCommand!: (command: string) => unknown;
    const resourceTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.resource.database',
      viewId: 'admin.resource.database',
      fileName: '数据与服务',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-layout-toggle-sidebar',
        name: 'Admin Layout Toggle Sidebar Plugin',
        activate: (context) => {
          executeHostCommand = (command) => context.commands?.execute(command);
        },
        contributes: {
          activityBarItems: [
            {
              id: 'admin-resource-entry',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="admin-layout-toggle-sidebar"
        tabs={[resourceTab]}
        activeTabId={resourceTab.fileId}
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(await screen.findByText('Admin Resource Menu')).toBeInTheDocument();

    act(() => {
      executeHostCommand('layout.toggleSidebar');
    });

    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });
  });

  it('supports maximize and restore commands for grouped admin workbench tabs', async () => {
    let executeHostCommand!: (command: string) => unknown;
    const resourceTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.resource.database',
      viewId: 'admin.resource.database',
      fileName: '数据与服务',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-layout-maximize',
        name: 'Admin Layout Maximize Plugin',
        activate: (context) => {
          executeHostCommand = (command) => context.commands?.execute(command);
        },
        contributes: {
          activityBarItems: [
            {
              id: 'admin-resource-entry',
              modeId: 'admin',
              label: '资源管理',
              icon: MockIcon,
              order: 1,
              target: {
                type: 'workbenchMode',
                modeId: 'admin',
                panelId: 'admin-panel',
                viewId: 'admin.resource.database',
                label: '数据与服务',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'admin-panel',
              modeId: 'admin',
              label: '后台管理',
              render: () => <div>Admin Resource Menu</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'admin.resource.database',
              modeId: 'admin',
              label: '数据与服务',
              render: () => <div>Admin Resource View</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="admin-layout-maximize"
        tabs={[resourceTab]}
        activeTabId={resourceTab.fileId}
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(await screen.findByText('Admin Resource Menu')).toBeInTheDocument();

    act(() => {
      executeHostCommand('layout.toggleMaximize');
    });

    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });

    act(() => {
      executeHostCommand('layout.toggleMaximize');
    });
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();
    });
  });

  it('clicking an activity item with closeAuxiliaryOnSelect closes the assistant panel', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.ai-usage-layout',
        name: 'AI Usage Layout Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'ai-usage-activity',
              label: 'AI 使用统计',
              icon: MockIcon,
              order: 41,
              closeAuxiliaryOnSelect: true,
              target: {
                type: 'panel',
                panelId: 'ai-usage-panel',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'ai-usage-panel',
              label: 'AI 使用统计',
              render: () => <div>AI Usage Sidebar</div>,
            },
          ],
          auxiliaryPanels: [
            {
              id: 'assistant-panel',
              label: 'Assistant Panel',
              order: 99,
              defaultOpen: true,
              render: () => <div>Assistant Panel Body</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="activity-close-assistant-test"
        persistenceAdapter={adapter}
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(await screen.findByText('Assistant Panel Body')).toBeInTheDocument();

    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(
      within(activityBar as HTMLElement).getByRole('button', { name: 'AI 使用统计' }),
    );

    expect(screen.getByText('AI Usage Sidebar')).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByText('Assistant Panel Body')).not.toBeVisible();
    });
  });

  it('clicking a regular panel-backed activity item keeps the assistant panel open', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.regular-layout',
        name: 'Regular Layout Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'regular-activity',
              label: 'Regular Panel',
              icon: MockIcon,
              order: 42,
              target: {
                type: 'panel',
                panelId: 'regular-panel',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'regular-panel',
              label: 'Regular Panel',
              render: () => <div>Regular Sidebar</div>,
            },
          ],
          auxiliaryPanels: [
            {
              id: 'regular-assistant-panel',
              label: 'Regular Assistant Panel',
              order: 99,
              defaultOpen: true,
              render: () => <div>Regular Assistant Body</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell
        workspaceId="activity-regular-assistant-test"
        persistenceAdapter={adapter}
        tabs={[createPageTab()]}
        activeTabId="page-1"
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(await screen.findByText('Regular Assistant Body')).toBeInTheDocument();
    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Regular Panel' }),
    );

    expect(screen.getByText('Regular Sidebar')).toBeInTheDocument();
    expect(screen.getByText('Regular Assistant Body')).toBeInTheDocument();
  });

  it('clicking a plugin-contributed settings activity item opens a workbench tab and hides the sidebar', async () => {
    const execute = vi.fn();
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockResolvedValue(undefined),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    render(
      <AppShell
        workspaceId="settings-activity-test"
        persistenceAdapter={adapter}
        tabs={[createPageTab()]}
        activeTabId="page-1"
        pluginContext={{
          commands: {
            execute,
          },
        }}
        plugins={[createSettingsWorkbenchPlugin()]}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();

    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalledWith(
        'settings-activity-test',
        'layout',
        'workbench',
        expect.objectContaining({ showSidebar: true }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: 'Settings' }));

    expect(execute).toHaveBeenCalledWith(
      'workbench.openView',
      expect.objectContaining({
        viewId: 'settings',
      }),
    );
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });
  });

  it('卸载时会清理挂载的主题 class', () => {
    const { unmount } = render(
      <AppShell>
        <div>Theme Content</div>
      </AppShell>,
    );

    expect(document.documentElement.classList.contains('theme-light')).toBe(true);
    unmount();
    expect(document.documentElement.classList.contains('theme-light')).toBe(false);
  });

  it('switching tabs remounts the canvas renderer for the next file', async () => {
    const mountSpy = vi.fn();
    const unmountSpy = vi.fn();
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.gateway-renderer-test',
        name: 'Gateway Renderer Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'gateway-renderer-test',
              docTypes: ['api'],
              render: (context) => {
                const fileId = context.file.id ?? 'unknown';
                return (
                  <TestCanvasRenderer fileId={fileId} onMount={mountSpy} onUnmount={unmountSpy} />
                );
              },
            },
          ],
        },
      }),
    ];
    const tabs = [
      {
        fileId: 'api-1',
        filePath: '/api-1.json',
        docType: 'api' as const,
        fileName: 'API 1',
        schema: { id: 'api-1', name: 'API 1', body: [] },
        isDirty: false,
      },
      {
        fileId: 'api-2',
        filePath: '/api-2.json',
        docType: 'api' as const,
        fileName: 'API 2',
        schema: { id: 'api-2', name: 'API 2', body: [] },
        isDirty: false,
      },
    ];

    const { rerender } = render(
      <AppShell tabs={tabs} activeTabId="api-1" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByTestId('test-canvas-renderer')).toHaveTextContent('api-1');
    expect(mountSpy).toHaveBeenCalledTimes(1);
    expect(unmountSpy).not.toHaveBeenCalled();

    rerender(
      <AppShell tabs={tabs} activeTabId="api-2" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('test-canvas-renderer')).toHaveTextContent('api-2');
    });
    expect(mountSpy).toHaveBeenCalledTimes(2);
    expect(unmountSpy).toHaveBeenCalledTimes(1);
  });

  it('switching renderer tabs reseeds document content for the next file', async () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.gateway-renderer-content-test',
        name: 'Gateway Renderer Content Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'gateway-renderer-content-test',
              docTypes: ['api'],
              render: (context) => (
                <div data-testid="test-canvas-renderer-content">
                  {String(context.file.id)}:
                  {String((context.content as { id?: string } | undefined)?.id ?? 'none')}
                </div>
              ),
            },
          ],
        },
      }),
    ];
    const tabs = [
      {
        fileId: 'api-1',
        filePath: '/api-1.json',
        docType: 'api' as const,
        fileName: 'API 1',
        schema: { id: 'api-1', name: 'API 1', body: [] },
        isDirty: false,
      },
      {
        fileId: 'api-2',
        filePath: '/api-2.json',
        docType: 'api' as const,
        fileName: 'API 2',
        schema: { id: 'api-2', name: 'API 2', body: [] },
        isDirty: false,
      },
    ];
    const rendererContentByFileId: Record<string, Record<string, unknown>> = {
      'api-1': { id: 'doc-api-1', type: 'api-gateway' },
      'api-2': { id: 'doc-api-2', type: 'api-gateway' },
    };

    const { rerender } = render(
      <AppShell
        tabs={tabs}
        activeTabId="api-1"
        plugins={plugins}
        getRendererContent={(fileId) => rendererContentByFileId[fileId]}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByTestId('test-canvas-renderer-content')).toHaveTextContent('api-1:doc-api-1');

    rerender(
      <AppShell
        tabs={tabs}
        activeTabId="api-2"
        plugins={plugins}
        getRendererContent={(fileId) => rendererContentByFileId[fileId]}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('test-canvas-renderer-content')).toHaveTextContent(
        'api-2:doc-api-2',
      );
    });
  });

  it('acknowledges the saved file without flushing the active renderer or losing newer content', () => {
    const flush = vi.fn();
    const acknowledged = vi.fn();
    const rendered = vi.fn();
    let receipt!: (
      fileId: string,
      content: object | string,
      working: object | string,
      metadata?: { contentAcknowledged?: boolean },
    ) => void;
    const subscribe = (callback: typeof receipt) => {
      receipt = callback;
      return () => {};
    };
    function Probe({ context }: { context: CanvasRendererRenderContext }) {
      rendered(context.content, context.contentAcknowledgement);
      React.useEffect(() => context.document?.onSaveRequest(flush), [context.document]);
      React.useEffect(
        () => context.document?.onDidSave?.((content) => acknowledged(context.file.id, content)),
        [context.document, context.file.id],
      );
      return <div data-testid="saved-renderer-body">{JSON.stringify(context.content)}</div>;
    }
    const plugins = [
      defineEditorPlugin({
        id: 'save-receipt-probe',
        name: 'Save receipt',
        contributes: {
          canvasRenderers: [
            {
              id: 'save-receipt-probe',
              docTypes: ['api'],
              render: (context) => <Probe context={context} />,
            },
          ],
        },
      }),
    ];
    const tabs = [createApiTab(), { ...createApiTab(), fileId: 'api-2', fileName: 'API 2' }];
    const bodies: Record<string, object> = {
      'api-1': { name: 'first' },
      'api-2': { name: 'second' },
    };
    const getContent = (id: string) => bodies[id];
    const props = {
      tabs,
      plugins,
      getRendererContent: getContent,
      onRendererSaveNotify: subscribe,
    };
    const view = render(
      <AppShell {...props} activeTabId="api-1">
        Content
      </AppShell>,
    );
    view.rerender(
      <AppShell {...props} activeTabId="api-2">
        Content
      </AppShell>,
    );
    act(() => receipt('api-1', bodies['api-1']!, bodies['api-1']!, { contentAcknowledged: true }));
    expect(acknowledged).not.toHaveBeenCalled();
    expect(screen.getByTestId('saved-renderer-body')).toHaveTextContent('second');
    expect(rendered).toHaveBeenLastCalledWith(bodies['api-2'], undefined);
    const saved = { name: 'normalized second', version: 2 };
    bodies['api-2'] = saved;
    rendered.mockClear();
    act(() => receipt('api-2', saved, saved, { contentAcknowledged: true }));
    expect(acknowledged).toHaveBeenLastCalledWith('api-2', saved);
    expect(screen.getByTestId('saved-renderer-body')).toHaveTextContent('normalized second');
    // The first render of the saved body already identifies its origin, before
    // the passive onDidSave hook can acknowledge renderer history.
    expect(rendered.mock.calls.find(([body]) => body === saved)).toEqual([
      saved,
      { content: saved, workingContent: saved },
    ]);
    const edited = { name: 'newer local edit', version: 2 };
    bodies['api-2'] = edited;
    act(() => receipt('api-2', saved, edited, { contentAcknowledged: true }));
    expect(screen.getByTestId('saved-renderer-body')).toHaveTextContent('newer local edit');
    expect(rendered).toHaveBeenLastCalledWith(edited, {
      content: saved,
      workingContent: edited,
    });
    // An ordinary external notification cannot inherit an earlier save proof,
    // even if it happens to carry the same working body.
    act(() => receipt('api-2', saved, edited));
    expect(rendered).toHaveBeenLastCalledWith(edited, undefined);
    act(() => receipt('api-2', saved, edited, { contentAcknowledged: true }));
    bodies['api-2'] = { name: 'external change' };
    view.rerender(
      <AppShell {...props} activeTabId="api-2" rendererContentVersion={1}>
        Content
      </AppShell>,
    );
    expect(rendered).toHaveBeenLastCalledWith(bodies['api-2'], undefined);
    bodies['api-2'] = edited;
    view.rerender(
      <AppShell {...props} activeTabId="api-2" rendererContentVersion={2}>
        Content
      </AppShell>,
    );
    expect(rendered).toHaveBeenLastCalledWith(edited, undefined);
    expect(flush).not.toHaveBeenCalled();
  });

  it('rendererContentVersion invalidates same-tab renderer session content', async () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.renderer-content-version-test',
        name: 'Renderer Content Version Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'renderer-content-version-test',
              docTypes: ['api'],
              render: (context) => (
                <div data-testid="test-canvas-renderer-content-version">
                  {String(context.file.id)}:
                  {String((context.content as { id?: string } | undefined)?.id ?? 'none')}
                </div>
              ),
            },
          ],
        },
      }),
    ];
    const tabs = [createApiTab()];
    const rendererContentByFileId: Record<string, Record<string, unknown>> = {
      'api-1': { id: 'doc-api-1', type: 'api-gateway' },
    };
    const getRendererContent = (fileId: string) => rendererContentByFileId[fileId];

    const { rerender } = render(
      <AppShell
        tabs={tabs}
        activeTabId="api-1"
        plugins={plugins}
        getRendererContent={getRendererContent}
        rendererContentVersion={0}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByTestId('test-canvas-renderer-content-version')).toHaveTextContent(
      'api-1:doc-api-1',
    );

    rendererContentByFileId['api-1'] = { id: 'doc-api-1-agent', type: 'api-gateway' };

    rerender(
      <AppShell
        tabs={tabs}
        activeTabId="api-1"
        plugins={plugins}
        getRendererContent={getRendererContent}
        rendererContentVersion={0}
      >
        <div>Content</div>
      </AppShell>,
    );
    expect(screen.getByTestId('test-canvas-renderer-content-version')).toHaveTextContent(
      'api-1:doc-api-1',
    );

    rerender(
      <AppShell
        tabs={tabs}
        activeTabId="api-1"
        plugins={plugins}
        getRendererContent={getRendererContent}
        rendererContentVersion={1}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('test-canvas-renderer-content-version')).toHaveTextContent(
        'api-1:doc-api-1-agent',
      );
    });
  });

  it('passes runtime page opener to react-page canvas renderers', () => {
    function RendererProbe({ context }: { context: CanvasRendererRenderContext }) {
      return (
        <button type="button" onClick={() => context.canvasHost.interaction.onOpenRuntimePage?.()}>
          Open React Runtime
        </button>
      );
    }

    const plugins = [
      defineEditorPlugin({
        id: 'plugin.react-page-runtime-opener-test',
        name: 'React Page Runtime Opener Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'react-page-runtime-opener-test',
              docTypes: ['react-page'],
              render: (context) => <RendererProbe context={context} />,
            },
          ],
        },
      }),
    ];
    const reactPageTab = createReactPageTab();
    const onOpenRuntimePage = vi.fn();

    render(
      <AppShell
        tabs={[reactPageTab]}
        activeTabId="react-page-1"
        plugins={plugins}
        getRendererContent={() => reactPageTab.schema}
        onOpenRuntimePage={onOpenRuntimePage}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Open React Runtime' }));

    expect(onOpenRuntimePage).toHaveBeenCalledWith(
      expect.objectContaining({
        fileId: 'react-page-1',
        docType: 'react-page',
      }),
    );
  });

  it('rendererContentVersion overrides stale provider content after renderer-local updates', async () => {
    const onCanvasDocumentDirtyChange = vi.fn();
    const localDocument = { id: 'doc-api-1-local', type: 'api-gateway' };
    function RendererProbe({ context }: { context: CanvasRendererRenderContext }) {
      const contentId = String((context.content as { id?: string } | undefined)?.id ?? 'none');

      React.useEffect(() => {
        if (contentId === 'doc-api-1') {
          context.document?.markDirty(true);
          context.document?.replaceDocument?.(localDocument);
        }
      }, [contentId, context.document]);

      return (
        <>
          <div data-testid="renderer-external-content">{contentId}</div>
          <button onClick={() => context.document?.markDirty(true)}>继续编辑已恢复文件</button>
        </>
      );
    }

    const plugins = [
      defineEditorPlugin({
        id: 'plugin.renderer-external-content-test',
        name: 'Renderer External Content Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'renderer-external-content-test',
              docTypes: ['api'],
              render: (context) => <RendererProbe context={context} />,
            },
          ],
        },
      }),
    ];
    const tabs = [createApiTab()];
    const rendererContentByFileId: Record<string, Record<string, unknown>> = {
      'api-1': { id: 'doc-api-1', type: 'api-gateway' },
    };
    const getRendererContent = (fileId: string) => rendererContentByFileId[fileId];

    const { rerender } = render(
      <AppShell
        tabs={tabs}
        activeTabId="api-1"
        plugins={plugins}
        onCanvasDocumentDirtyChange={onCanvasDocumentDirtyChange}
        getRendererContent={getRendererContent}
        rendererContentVersion={0}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByTestId('renderer-external-content')).toHaveTextContent('doc-api-1');
    await waitFor(() => {
      expect(screen.getByTestId('renderer-external-content')).toHaveTextContent('doc-api-1-local');
    });

    expect(onCanvasDocumentDirtyChange).toHaveBeenCalledTimes(1);
    rendererContentByFileId['api-1'] = { id: 'doc-api-1-agent', type: 'api-gateway' };

    rerender(
      <AppShell
        tabs={tabs}
        activeTabId="api-1"
        plugins={plugins}
        onCanvasDocumentDirtyChange={onCanvasDocumentDirtyChange}
        getRendererContent={getRendererContent}
        rendererContentVersion={1}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('renderer-external-content')).toHaveTextContent('doc-api-1-agent');
    });
    expect(onCanvasDocumentDirtyChange).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: '继续编辑已恢复文件' }));
    expect(onCanvasDocumentDirtyChange).toHaveBeenCalledTimes(2);
    expect(onCanvasDocumentDirtyChange).toHaveBeenLastCalledWith('api-1', true);
  });

  it.each([false, true])(
    'rendererContentVersion acknowledges identical content only when the host is clean (dirty=%s)',
    (isDirty) => {
      const onCanvasDocumentDirtyChange = vi.fn();
      const unchangedContent = { id: 'same-document', type: 'api-gateway' };
      const plugins = [
        defineEditorPlugin({
          id: 'plugin.renderer-identical-recovery',
          name: 'Identical recovery',
          contributes: {
            canvasRenderers: [
              {
                id: 'renderer-identical-recovery',
                docTypes: ['api'],
                render: (context) => (
                  <button onClick={() => context.document?.markDirty(true)}>编辑相同正文</button>
                ),
              },
            ],
          },
        }),
      ];
      const renderShell = (version: number) => (
        <AppShell
          tabs={[{ ...createApiTab(), isDirty }]}
          activeTabId="api-1"
          plugins={plugins}
          getRendererContent={() => unchangedContent}
          rendererContentVersion={version}
          onCanvasDocumentDirtyChange={onCanvasDocumentDirtyChange}
        >
          <div>Content</div>
        </AppShell>
      );
      const app = render(renderShell(0));
      fireEvent.click(screen.getByRole('button', { name: '编辑相同正文' }));
      expect(onCanvasDocumentDirtyChange).toHaveBeenCalledTimes(1);
      app.rerender(renderShell(1));
      fireEvent.click(screen.getByRole('button', { name: '编辑相同正文' }));
      expect(onCanvasDocumentDirtyChange).toHaveBeenCalledTimes(isDirty ? 1 : 2);
    },
  );

  it('reopens JSON viewer with the current page schema from a stable document getter', async () => {
    let schema = { id: 'page', name: 'Saved page', body: [] };
    const tabs = [{ ...createPageTab(), isDirty: true }];
    const pluginContext = { document: { getSchema: () => schema as never } };
    render(
      <AppShell tabs={tabs} activeTabId="page-1" pluginContext={pluginContext}>
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /(?:View|查看) JSON/ }));
    await waitFor(() =>
      expect(document.querySelector('textarea[spellcheck="false"]')).toHaveValue(
        JSON.stringify(schema, null, 2),
      ),
    );
    fireEvent.keyDown(window, { key: 'Escape' });

    schema = { ...schema, name: 'Unsaved page input' };
    fireEvent.click(screen.getByRole('button', { name: /(?:View|查看) JSON/ }));
    await waitFor(() =>
      expect(document.querySelector('textarea[spellcheck="false"]')).toHaveValue(
        JSON.stringify(schema, null, 2),
      ),
    );
  });

  it('reopens JSON viewer with the current database working content from a stable getter', async () => {
    let content = { id: 'db-1', graph: { groups: [] as { id: string; name: string }[] } };
    const tabs = [{ ...createDbTab(), isDirty: true }];
    const getRendererContent = () => content;
    render(
      <AppShell tabs={tabs} activeTabId="db-1" getRendererContent={getRendererContent}>
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /(?:View|查看) JSON/ }));
    await waitFor(() =>
      expect(document.querySelector('textarea[spellcheck="false"]')).toHaveValue(
        JSON.stringify(content, null, 2),
      ),
    );
    fireEvent.keyDown(window, { key: 'Escape' });

    content = { ...content, graph: { groups: [{ id: 'new-group', name: 'Unsaved group' }] } };
    fireEvent.click(screen.getByRole('button', { name: /(?:View|查看) JSON/ }));
    await waitFor(() =>
      expect(document.querySelector('textarea[spellcheck="false"]')).toHaveValue(
        JSON.stringify(content, null, 2),
      ),
    );
  });

  it('renderer 通过 documentContext.replaceDocument 更新同文件内容后会刷新宿主可见内容', async () => {
    function RendererProbe({ context }: { context: CanvasRendererRenderContext }) {
      React.useEffect(() => {
        if (context.content?.id === 'doc-api-1') {
          context.document?.replaceDocument?.({
            id: 'doc-api-1-updated',
            type: 'api-gateway',
          });
        }
      }, [context.content, context.document]);

      return <div data-testid="renderer-live-content">{String(context.content?.id ?? 'none')}</div>;
    }

    const plugins = [
      defineEditorPlugin({
        id: 'plugin.renderer-live-sync-test',
        name: 'Renderer Live Sync Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'api-renderer-live-sync',
              docTypes: ['api'],
              render: (context) => <RendererProbe context={context} />,
            },
          ],
        },
      }),
    ];
    const tabs = [
      {
        fileId: 'api-1',
        filePath: '/api-1.json',
        docType: 'api' as const,
        fileName: 'API 1',
        schema: { id: 'api-1', name: 'API 1', body: [] },
        isDirty: false,
      },
    ];

    function Host() {
      const [rendererContentByFileId, setRendererContentByFileId] = React.useState<
        Record<string, Record<string, unknown>>
      >({
        'api-1': { id: 'doc-api-1', type: 'api-gateway' },
      });
      const rendererContentRef = React.useRef(rendererContentByFileId);

      React.useEffect(() => {
        rendererContentRef.current = rendererContentByFileId;
      }, [rendererContentByFileId]);

      const getRendererContent = React.useCallback(
        (fileId: string) => rendererContentRef.current[fileId],
        [],
      );
      const handleCanvasDocumentSchemaChange = React.useCallback(
        (fileId: string, schema: Record<string, unknown>) => {
          setRendererContentByFileId((previous) => ({
            ...previous,
            [fileId]: schema,
          }));
        },
        [],
      );

      return (
        <AppShell
          tabs={tabs}
          activeTabId="api-1"
          plugins={plugins}
          getRendererContent={getRendererContent}
          onCanvasDocumentSchemaChange={handleCanvasDocumentSchemaChange}
        >
          <div>Content</div>
        </AppShell>
      );
    }

    render(<Host />);

    expect(screen.getByTestId('renderer-live-content')).toHaveTextContent('doc-api-1');
    await waitFor(() => {
      expect(screen.getByTestId('renderer-live-content')).toHaveTextContent('doc-api-1-updated');
    });
  });

  it('会在相同 docType 下优先命中 matches 返回 true 的 canvas renderer', async () => {
    const shadowMatches = vi.fn((context: { file: { name?: string; path?: string } }) =>
      (context.file.path ?? context.file.name ?? '').endsWith('.page.json.txt'),
    );
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.db-renderer-match-test',
        name: 'DB Renderer Match Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'db-renderer-shadow',
              order: 5,
              docTypes: ['tableDesign'],
              matches: shadowMatches,
              render: (context) => (
                <div data-testid="matched-db-renderer">
                  Shadow Renderer:{String(context.file.path ?? context.file.name)}
                </div>
              ),
            },
            {
              id: 'db-renderer-generic',
              order: 10,
              docTypes: ['tableDesign'],
              render: () => <div data-testid="generic-db-renderer">Generic Renderer</div>,
            },
          ],
        },
      }),
    ];
    const tabs = [
      {
        fileId: 'db-1',
        filePath: '/shadow/opportunityList.page.json.txt',
        docType: 'tableDesign' as const,
        fileName: 'opportunityList.page.json.txt',
        schema: { route: '/opportunity/list' },
        isDirty: false,
      },
    ];

    render(
      <AppShell
        tabs={tabs}
        activeTabId="db-1"
        plugins={plugins}
        getRendererContent={() => ({ route: '/opportunity/list' })}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('matched-db-renderer')).toHaveTextContent(
        'Shadow Renderer:/shadow/opportunityList.page.json.txt',
      );
    });
    expect(screen.queryByTestId('generic-db-renderer')).not.toBeInTheDocument();
    expect(shadowMatches).toHaveBeenCalledWith({
      file: {
        id: 'db-1',
        name: 'opportunityList.page.json.txt',
        path: '/shadow/opportunityList.page.json.txt',
        type: 'tableDesign',
      },
      content: { route: '/opportunity/list' },
    });
  });

  it('当 docType 命中但没有 renderer 通过 matches 时仍显示默认兜底文案', async () => {
    const shadowMatches = vi.fn(() => false);
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.db-renderer-fallback-test',
        name: 'DB Renderer Fallback Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'db-renderer-shadow-only',
              docTypes: ['tableDesign'],
              matches: shadowMatches,
              render: () => <div>Shadow Renderer</div>,
            },
          ],
        },
      }),
    ];
    const tabs = [
      {
        fileId: 'db-2',
        filePath: '/shadow/plain.txt',
        docType: 'tableDesign' as const,
        fileName: 'plain.txt',
        schema: { raw: true },
        isDirty: false,
      },
    ];

    render(
      <AppShell
        tabs={tabs}
        activeTabId="db-2"
        plugins={plugins}
        getRendererContent={() => ({ raw: true })}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByText('No editor available for this file type')).toBeInTheDocument();
    });
    expect(shadowMatches).toHaveBeenCalledWith({
      file: {
        id: 'db-2',
        name: 'plain.txt',
        path: '/shadow/plain.txt',
        type: 'tableDesign',
      },
      content: { raw: true },
    });
  });

  it('没有 file context tabs 的 db renderer 不会额外展开左侧文件上下文栏', async () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.db-renderer-no-context-panel-test',
        name: 'DB Renderer No Context Panel Test',
        contributes: {
          canvasRenderers: [
            {
              id: 'db-renderer-shadow-viewer',
              docTypes: ['tableDesign'],
              render: () => <div data-testid="db-renderer-without-context">Shadow Docs Viewer</div>,
            },
          ],
        },
      }),
    ];
    const tabs = [
      {
        fileId: 'db-3',
        filePath: '/shadow/opportunityList.page.json.txt',
        docType: 'tableDesign' as const,
        fileName: 'opportunityList.page.json.txt',
        isDirty: false,
      },
    ];

    render(
      <AppShell tabs={tabs} activeTabId="db-3" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('db-renderer-without-context')).toBeInTheDocument();
    });
    expect(document.querySelectorAll('[data-shenbi-shortcut-area="sidebar"]')).toHaveLength(1);
  });

  it('renders markdown tabs with editable source and preview', async () => {
    const onSchemaChange = vi.fn();

    render(
      <AppShell
        tabs={[createMarkdownTab()]}
        activeTabId="readme-1"
        getRendererContent={() => '# README\n\n---\n\nBody'}
        onCanvasDocumentSchemaChange={onSchemaChange}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.queryByText('No editor available for this file type')).not.toBeInTheDocument();
    expect(screen.queryByTestId('markdown-preview')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Split' }));
    expect(screen.getByRole('heading', { name: 'README' })).toBeInTheDocument();

    const textarea = document.querySelector(
      '.shenbi-markdown-editor__source',
    ) as HTMLTextAreaElement;
    expect(textarea.value).toBe('# README\n\n---\n\nBody');
    const preview = screen.getByTestId('markdown-preview');
    expect(within(preview).getByRole('separator')).toBeInTheDocument();
    expect(within(preview).queryByText('---')).not.toBeInTheDocument();

    fireEvent.change(textarea, {
      target: { value: '# README\n\nUpdated' },
    });

    await waitFor(() => {
      expect(onSchemaChange).toHaveBeenCalledWith('readme-1', '# README\n\nUpdated');
    });
  });

  it('renders streaming markdown tabs as read-only live output', async () => {
    render(
      <AppShell
        tabs={[
          {
            ...createMarkdownTab(),
            isGenerating: true,
            readOnlyReason: 'AI 正在写入文档',
          },
        ]}
        activeTabId="readme-1"
        getRendererContent={() => '# README\n\nStreaming'}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.getByText('AI 正在写入文档')).toBeInTheDocument();
    const textarea = document.querySelector(
      '.shenbi-markdown-editor__source',
    ) as HTMLTextAreaElement;
    expect(textarea.readOnly).toBe(true);
  });

  it('restores Markdown view preferences by document ID with tenant, user and application isolation', async () => {
    const modeButton = (mode: string) =>
      screen.getByRole('button', {
        name: i18n.t(`shellChrome.markdown.${mode}`, { ns: 'editorUi' }),
      });
    const records = new Map<string, unknown>();
    const persistenceAdapter: WorkspacePersistenceAdapter = {
      getJSON: async <T,>(workspaceId: string, namespace: string, key: string) =>
        records.get(JSON.stringify([workspaceId, namespace, key])) as T | undefined,
      setJSON: async (workspaceId, namespace, key, value) => {
        records.set(JSON.stringify([workspaceId, namespace, key]), structuredClone(value));
      },
      remove: async (workspaceId, namespace, key) => {
        records.delete(JSON.stringify([workspaceId, namespace, key]));
      },
    };
    const renderShell = (userCode: string, applicationId: string, topUnit = 'tenant-a') => (
      <AppShell
        workspaceId="markdown-preferences"
        persistenceAdapter={persistenceAdapter}
        pluginContext={{
          backend: { userCode, applicationId, topUnit, request: vi.fn() },
        }}
        tabs={[createMarkdownTab()]}
        activeTabId="readme-1"
        getRendererContent={() => '# README'}
      >
        <div>Content</div>
      </AppShell>
    );
    const view = render(renderShell('user-a', 'app-a'));
    expect(modeButton('source')).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(modeButton('preview'));
    await waitFor(() => {
      expect(JSON.stringify([...records.values()])).toContain('preview');
    });
    view.rerender(renderShell('user-b', 'app-a'));
    await waitFor(() => {
      expect(modeButton('source')).toHaveAttribute('aria-pressed', 'true');
    });
    view.rerender(renderShell('user-a', 'app-b'));
    await waitFor(() => {
      expect(modeButton('source')).toHaveAttribute('aria-pressed', 'true');
    });
    view.rerender(renderShell('user-a', 'app-a', 'tenant-b'));
    await waitFor(() => {
      expect(modeButton('source')).toHaveAttribute('aria-pressed', 'true');
    });
    view.rerender(renderShell('user-a', 'app-a'));
    await waitFor(() => {
      expect(modeButton('preview')).toHaveAttribute('aria-pressed', 'true');
    });
  });

  it('点击画布节点会触发 onCanvasSelectNode', () => {
    const onCanvasSelectNode = vi.fn();
    const onCanvasDeselectNode = vi.fn();
    render(
      <AppShell onCanvasSelectNode={onCanvasSelectNode} onCanvasDeselectNode={onCanvasDeselectNode}>
        <div data-shenbi-node-id="node-1">Canvas Node</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByText('Canvas Node'));
    expect(onCanvasSelectNode).toHaveBeenCalledWith('node-1');
    expect(onCanvasDeselectNode).not.toHaveBeenCalled();
  });

  it('点击列级覆盖层命中区域时会选中真实表格节点', () => {
    const onCanvasSelectNode = vi.fn();
    render(
      <AppShell onCanvasSelectNode={onCanvasSelectNode}>
        <div data-shenbi-node-id="__TABLE_BODY_table-1_0" data-shenbi-select-node-id="table-1">
          Body Cell
        </div>
      </AppShell>,
    );

    fireEvent.click(screen.getByText('Body Cell'));
    expect(onCanvasSelectNode).toHaveBeenCalledWith('table-1');
    expect(onCanvasSelectNode).not.toHaveBeenCalledWith('__TABLE_BODY_table-1_0');
  });

  it('点击画布内交互控件时会选中节点但不会触发控件业务', () => {
    const onCanvasSelectNode = vi.fn();
    const onButtonClick = vi.fn();
    render(
      <AppShell onCanvasSelectNode={onCanvasSelectNode}>
        <button type="button" data-shenbi-node-id="node-1" onClick={onButtonClick}>
          Canvas Button
        </button>
      </AppShell>,
    );

    const button = screen.getByRole('button', { name: 'Canvas Button' });
    fireEvent.pointerDown(button);
    fireEvent.click(button);

    expect(onCanvasSelectNode).toHaveBeenCalledWith('node-1');
    expect(onButtonClick).not.toHaveBeenCalled();
  });

  it('交互控件 pointerdown 被拦截时仍会选中节点', () => {
    const onCanvasSelectNode = vi.fn();
    const onButtonClick = vi.fn();
    render(
      <AppShell onCanvasSelectNode={onCanvasSelectNode}>
        <button type="button" data-shenbi-node-id="node-1" onClick={onButtonClick}>
          Canvas Button
        </button>
      </AppShell>,
    );

    const button = screen.getByRole('button', { name: 'Canvas Button' });
    fireEvent.pointerDown(button);

    expect(onCanvasSelectNode).toHaveBeenCalledWith('node-1');
    expect(onButtonClick).not.toHaveBeenCalled();
  });

  it('点击画布空白会触发 onCanvasDeselectNode', () => {
    const onCanvasDeselectNode = vi.fn();
    render(
      <AppShell onCanvasDeselectNode={onCanvasDeselectNode}>
        <div data-shenbi-node-id="node-1">Canvas Node</div>
      </AppShell>,
    );

    const surfaceRoot = screen.getByText('Canvas Node').parentElement;
    expect(surfaceRoot).not.toBeNull();
    fireEvent.click(surfaceRoot as Element);
    expect(onCanvasDeselectNode).toHaveBeenCalledTimes(1);
  });

  it('点击画布外层网格空白会触发 onCanvasDeselectNode', () => {
    const onCanvasDeselectNode = vi.fn();
    render(
      <AppShell onCanvasDeselectNode={onCanvasDeselectNode}>
        <div data-shenbi-node-id="node-1">Canvas Node</div>
      </AppShell>,
    );

    const canvas = document.querySelector('[data-shenbi-shortcut-area="canvas"]') as HTMLElement;
    expect(canvas).not.toBeNull();

    fireCanvasPointerEvent(canvas, 'pointerdown', { button: 0, clientX: 12, clientY: 16 });
    fireCanvasPointerEvent(canvas, 'pointerup', { button: 0, clientX: 12, clientY: 16 });

    expect(onCanvasDeselectNode).toHaveBeenCalledTimes(1);
  });

  it('拖动画布外层网格时不会触发 onCanvasDeselectNode', () => {
    const onCanvasDeselectNode = vi.fn();
    render(
      <AppShell onCanvasDeselectNode={onCanvasDeselectNode}>
        <div data-shenbi-node-id="node-1">Canvas Node</div>
      </AppShell>,
    );

    const canvas = document.querySelector('[data-shenbi-shortcut-area="canvas"]') as HTMLElement;
    expect(canvas).not.toBeNull();

    fireCanvasPointerEvent(canvas, 'pointerdown', { button: 0, clientX: 12, clientY: 16 });
    fireCanvasPointerEvent(canvas, 'pointermove', { clientX: 32, clientY: 16 });
    fireCanvasPointerEvent(canvas, 'pointerup', { button: 0, clientX: 32, clientY: 16 });

    expect(onCanvasDeselectNode).not.toHaveBeenCalled();
  });

  it('平移工具下点击画布外层网格不会触发 onCanvasDeselectNode', () => {
    const onCanvasDeselectNode = vi.fn();
    render(
      <AppShell onCanvasDeselectNode={onCanvasDeselectNode}>
        <div data-shenbi-node-id="node-1">Canvas Node</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByTitle('Hand Tool (H)'));
    const canvas = document.querySelector('[data-shenbi-shortcut-area="canvas"]') as HTMLElement;
    expect(canvas).not.toBeNull();

    fireCanvasPointerEvent(canvas, 'pointerdown', { button: 0, clientX: 12, clientY: 16 });
    fireCanvasPointerEvent(canvas, 'pointerup', { button: 0, clientX: 12, clientY: 16 });

    expect(onCanvasDeselectNode).not.toHaveBeenCalled();
  });

  it('支持通过 plugins 注入侧栏和检查器 tab', async () => {
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.empty',
        name: 'Empty Plugin',
      }),
      defineEditorPlugin({
        id: 'plugin.demo',
        name: 'Demo Plugin',
        contributes: {
          activityBarItems: [
            {
              id: 'demo',
              label: 'Demo',
              icon: MockIcon,
              order: 99,
            },
          ],
          sidebarTabs: [
            {
              id: 'plugin-assets',
              label: 'PluginAssets',
              order: 99,
              render: () => <div>Plugin Assets Panel</div>,
            },
          ],
          inspectorTabs: [
            {
              id: 'plugin-debug',
              label: 'PluginDebug',
              order: 99,
              render: () => <div>Plugin Debug Panel</div>,
            },
          ],
          auxiliaryPanels: [
            {
              id: 'plugin-helper',
              label: 'PluginHelper',
              order: 99,
              render: () => <div>Plugin Helper Panel</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell tabs={[createPageTab()]} activeTabId="page-1" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(await screen.findByText('PluginAssets'));
    expect(screen.getByText('Plugin Assets Panel')).toBeInTheDocument();

    fireEvent.click(screen.getByText('PluginDebug'));
    expect(screen.getByText('Plugin Debug Panel')).toBeInTheDocument();

    expect(screen.getByLabelText('Demo')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /Toggle Assistant Panel|切换助手面板/ }));
    expect(screen.getByText('Plugin Helper Panel')).toBeInTheDocument();
  });

  it('会为带 titleBarButton 的辅助面板渲染多个助手按钮并支持切换', async () => {
    let chatMounts = 0;
    function StatefulChatPanel() {
      const [draft, setDraft] = React.useState('');
      React.useEffect(() => {
        chatMounts += 1;
      }, []);
      return (
        <div>
          Assistant Chat Panel
          <input
            aria-label="Assistant Chat Draft"
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
          />
        </div>
      );
    }

    const plugins = [
      defineEditorPlugin({
        id: 'plugin.assistant.chat',
        name: 'Assistant Chat',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'assistant-chat',
              label: 'Assistant Chat',
              order: 90,
              floatable: true,
              titleBarButton: {
                icon: MockIcon,
                title: 'Assistant Chat',
              },
              render: () => <StatefulChatPanel />,
            },
          ],
        },
      }),
      defineEditorPlugin({
        id: 'plugin.assistant.agent',
        name: 'Assistant Agent',
        contributes: {
          auxiliaryPanels: [
            {
              id: 'assistant-agent',
              label: 'Assistant Agent',
              order: 91,
              titleBarButton: {
                icon: MockIcon,
                title: 'Assistant Agent',
              },
              render: () => <div>Assistant Agent Panel</div>,
            },
          ],
        },
      }),
    ];

    render(
      <AppShell tabs={[createPageTab()]} activeTabId="page-1" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.queryByText('Assistant Chat Panel')).not.toBeInTheDocument();
    expect(chatMounts).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Assistant Chat' }));
    expect(screen.getByText('Assistant Chat Panel')).toBeInTheDocument();
    expect(chatMounts).toBe(1);
    fireEvent.change(screen.getByLabelText('Assistant Chat Draft'), {
      target: { value: '切换面板也要保留的草稿' },
    });
    fireEvent.click(
      screen.getByRole('button', { name: /弹出Assistant Chat|Pop out Assistant Chat/ }),
    );
    expect(
      screen.getByText('Assistant Chat Panel').closest('[data-auxiliary-panel-mode]'),
    ).toHaveAttribute('data-auxiliary-panel-mode', 'floating');

    fireEvent.click(screen.getByRole('button', { name: 'Assistant Agent' }));
    expect(screen.getByText('Assistant Chat Panel')).not.toBeVisible();
    expect(screen.getByLabelText('Assistant Chat Draft')).toHaveValue('切换面板也要保留的草稿');
    expect(chatMounts).toBe(1);
    expect(screen.getByText('Assistant Agent Panel')).toBeInTheDocument();
    expect(
      screen.getByText('Assistant Agent Panel').closest('[data-auxiliary-panel-mode]'),
    ).toHaveAttribute('data-auxiliary-panel-mode', 'docked');

    fireEvent.click(screen.getByRole('button', { name: 'Assistant Chat' }));
    expect(screen.getByText('Assistant Chat Panel')).toBeVisible();
    expect(screen.getByLabelText('Assistant Chat Draft')).toHaveValue('切换面板也要保留的草稿');
    expect(chatMounts).toBe(1);
    expect(
      screen.getByText('Assistant Chat Panel').closest('[data-auxiliary-panel-mode]'),
    ).toHaveAttribute('data-auxiliary-panel-mode', 'floating');
    expect(screen.getByText('Assistant Agent Panel')).not.toBeVisible();

    fireEvent.click(screen.getByRole('button', { name: 'Assistant Chat' }));
    await waitFor(() => {
      expect(screen.getByText('Assistant Chat Panel')).not.toBeVisible();
      expect(screen.getByLabelText('Assistant Chat Draft')).toHaveValue('切换面板也要保留的草稿');
    });
  });

  it('hides the locode AI agents auxiliary panel in admin mode', () => {
    const panels = [
      {
        id: 'plugin-helper',
        label: 'Plugin Helper',
        order: 91,
        render: () => <div>Plugin Helper Panel</div>,
      },
      {
        id: 'locode-ai-agents',
        label: 'AI Agents',
        order: 90,
        render: () => <div>AI Agents Panel</div>,
      },
    ];

    expect(resolveVisibleAuxiliaryPanels(panels).map((panel) => panel.id)).toEqual([
      'locode-ai-agents',
      'plugin-helper',
    ]);
    expect(resolveVisibleAuxiliaryPanels(panels, 'ide').map((panel) => panel.id)).toEqual([
      'locode-ai-agents',
      'plugin-helper',
    ]);
    expect(resolveVisibleAuxiliaryPanels(panels, 'admin').map((panel) => panel.id)).toEqual([
      'plugin-helper',
    ]);
  });

  it('hides the locode AI agents panel for admin tabs and restores it in ide mode', async () => {
    const adminTab = {
      kind: 'workbench' as const,
      fileId: 'workbench:admin.personalSettings',
      viewId: 'admin.personalSettings',
      fileName: '个人设置',
      isDirty: false,
    };
    const plugins = [
      defineEditorPlugin({
        id: 'plugin.admin-ai-agent-visibility',
        name: 'Admin AI Agent Visibility Plugin',
        contributes: {
          workbenchViews: [
            {
              id: 'admin.personalSettings',
              modeId: 'admin',
              label: '个人设置',
              render: () => <div>Personal Settings View</div>,
            },
          ],
          auxiliaryPanels: [
            {
              id: 'locode-ai-agents',
              label: 'AI Agents',
              order: 90,
              defaultOpen: true,
              titleBarButton: {
                icon: MockIcon,
                title: 'AI Agents',
              },
              render: () => <div>AI Agents Panel</div>,
            },
          ],
        },
      }),
    ];
    const { unmount } = render(
      <AppShell
        workspaceId="admin-ai-agent-visibility-test"
        tabs={[adminTab]}
        activeTabId={adminTab.fileId}
        plugins={plugins}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.queryByText('AI Agents Panel')).not.toBeInTheDocument();

    unmount();

    render(
      <AppShell workspaceId="admin-ai-agent-visibility-test" plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(await screen.findByText('AI Agents Panel')).toBeInTheDocument();
  });

  it('会在挂载时激活插件并在卸载时清理', () => {
    const cleanup = vi.fn();
    const activate = vi.fn(() => cleanup);

    const { unmount } = render(
      <AppShell
        pluginContext={{
          notifications: {
            info: vi.fn(),
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.activate',
            name: 'Activate Plugin',
            activate,
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(activate).toHaveBeenCalledTimes(1);
    unmount();
    expect(cleanup).toHaveBeenCalledTimes(1);
  });

  it('插件激活抛错时会通知错误且不影响其他插件', () => {
    const error = vi.fn();
    const healthyActivate = vi.fn();

    render(
      <AppShell
        pluginContext={{
          notifications: {
            error,
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.broken',
            name: 'Broken Plugin',
            activate: () => {
              throw new Error('boom');
            },
          }),
          defineEditorPlugin({
            id: 'plugin.healthy',
            name: 'Healthy Plugin',
            activate: healthyActivate,
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(error).toHaveBeenCalledWith('Plugin "Broken Plugin" failed to activate: boom');
    expect(healthyActivate).toHaveBeenCalledTimes(1);
  });

  it('插件异步激活失败时会通知错误', async () => {
    const error = vi.fn();

    render(
      <AppShell
        pluginContext={{
          notifications: {
            error,
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.async-broken',
            name: 'Async Broken Plugin',
            activate: async () => {
              throw new Error('async boom');
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(error).toHaveBeenCalledWith(
        'Plugin "Async Broken Plugin" failed to activate: async boom',
      );
    });
  });

  it('异步激活插件在卸载后 resolve cleanup 也会立即清理', async () => {
    let resolveCleanup!: (value: (() => void) | undefined) => void;
    const cleanup = vi.fn();

    const { unmount } = render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.async-cleanup',
            name: 'Async Cleanup Plugin',
            activate: () =>
              new Promise<(() => void) | undefined>((resolve) => {
                resolveCleanup = resolve;
              }),
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    unmount();
    resolveCleanup(cleanup);

    await waitFor(() => {
      expect(cleanup).toHaveBeenCalledTimes(1);
    });
  });

  it('插件上下文命令总线优先执行插件命令并回退宿主命令', () => {
    const pluginExecute = vi.fn();
    const hostExecute = vi.fn();

    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        pluginContext={{
          commands: {
            execute: hostExecute,
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.commands',
            name: 'Commands Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.run',
                  title: 'Plugin Run',
                  execute: pluginExecute,
                },
              ],
              sidebarTabs: [
                {
                  id: 'command-tab',
                  label: 'CommandTab',
                  order: 99,
                  render: ({ environment }) => (
                    <div>
                      <button
                        type="button"
                        onClick={() =>
                          void environment.pluginContext?.commands?.execute('plugin.run')
                        }
                      >
                        Run Plugin Command
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          void environment.pluginContext?.commands?.execute('host.run')
                        }
                      >
                        Run Host Command
                      </button>
                    </div>
                  ),
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByText('CommandTab'));
    fireEvent.click(screen.getByRole('button', { name: 'Run Plugin Command' }));
    fireEvent.click(screen.getByRole('button', { name: 'Run Host Command' }));

    expect(pluginExecute).toHaveBeenCalledTimes(1);
    expect(hostExecute).toHaveBeenCalledTimes(1);
    expect(hostExecute).toHaveBeenCalledWith('host.run', undefined);
  });

  it('插件声明的快捷键可以触发命令', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.shortcuts',
            name: 'Shortcuts Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.shortcuts.run',
                  title: 'Shortcut Run',
                  execute: pluginExecute,
                },
              ],
              shortcuts: [
                {
                  id: 'plugin.shortcuts.run.binding',
                  commandId: 'plugin.shortcuts.run',
                  keybinding: 'Mod+S',
                  when: 'editorFocused',
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.keyDown(screen.getByText('Content'), { key: 's', ctrlKey: true });

    expect(pluginExecute).toHaveBeenCalledTimes(1);
  });

  it('页面画布支持 Alt+N 打开组件快速插入面板并聚焦搜索', async () => {
    const onInsertComponent = vi.fn();

    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        sidebarProps={{
          contracts: [createComponentContract()],
          onInsertComponent,
        }}
      >
        <div>Content</div>
        <div data-definition-view="flow" onKeyDown={(event) => event.stopPropagation()}>
          <button>历史浏览</button>
        </div>
        <div data-instance-view="flow" onKeyDown={(event) => event.stopPropagation()}>
          <button>实例浏览</button>
        </div>
      </AppShell>,
    );

    for (const previewLabel of ['历史浏览', '实例浏览']) {
      const previewShortcut = new KeyboardEvent('keydown', {
        key: 'n',
        altKey: true,
        bubbles: true,
        cancelable: true,
      });
      fireEvent(screen.getByText(previewLabel), previewShortcut);
      expect(previewShortcut.defaultPrevented).toBe(false);
      expect(screen.queryByTestId('component-quick-insert-panel')).toBeNull();
      expect(onInsertComponent).not.toHaveBeenCalled();
    }

    const shortcutEvent = new KeyboardEvent('keydown', {
      key: 'n',
      altKey: true,
      bubbles: true,
      cancelable: true,
    });
    const dispatchResult = fireEvent(screen.getByText('Content'), shortcutEvent);

    expect(dispatchResult).toBe(false);
    expect(shortcutEvent.defaultPrevented).toBe(true);

    const panel = await screen.findByTestId('component-quick-insert-panel');
    const searchInput = within(panel).getByTestId('component-quick-insert-search');
    await waitFor(() => expect(searchInput).toHaveFocus());

    fireEvent.click(within(panel).getByText('Button'));

    expect(onInsertComponent).toHaveBeenCalledWith('Button');
    expect(readComponentUsageCount('Button')).toBe(1);
    expect(screen.queryByTestId('component-quick-insert-panel')).toBeNull();
  });

  it('Alt+N 插入 Button 后会打开点击事件辅助请求', async () => {
    const onInsertComponent = vi.fn(() => 'body.0');

    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        sidebarProps={{
          contracts: [createComponentContract()],
          onInsertComponent,
        }}
        inspectorProps={{
          tabs: [
            {
              id: 'props',
              label: 'Props',
              render: () => <div>Props Tab</div>,
            },
            {
              id: 'events',
              label: 'Events',
              render: (context) => (
                <div>Event Assist: {context.commands?.eventAssistOpenRequest?.eventName}</div>
              ),
            },
          ],
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent(
      screen.getByText('Content'),
      new KeyboardEvent('keydown', {
        key: 'n',
        altKey: true,
        bubbles: true,
        cancelable: true,
      }),
    );

    const panel = await screen.findByTestId('component-quick-insert-panel');
    fireEvent.click(within(panel).getByText('Button'));

    expect(onInsertComponent).toHaveBeenCalledWith('Button');
    await waitFor(() => {
      expect(screen.getByText('Event Assist: onClick')).toBeInTheDocument();
    });
  });

  it('侧栏 pointer 拖拽组件会记录常用组件次数', async () => {
    render(
      <AppShell
        tabs={[createPageTab()]}
        activeTabId="page-1"
        sidebarProps={{
          contracts: [createComponentContract()],
          onInsertComponent: vi.fn(),
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    const componentLabel = await screen.findByText('Button');
    fireEvent(
      componentLabel,
      createTestPointerEvent('pointerdown', {
        pointerId: 21,
        clientX: 10,
        clientY: 10,
        target: componentLabel,
      }),
    );
    fireEvent(
      window,
      createTestPointerEvent('pointermove', {
        pointerId: 21,
        clientX: 30,
        clientY: 10,
      }),
    );

    expect(readComponentUsageCount('Button')).toBe(1);
  });

  it('输入框聚焦时默认屏蔽快捷键', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.shortcuts.blocked',
            name: 'Blocked Shortcuts Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.shortcuts.blocked.run',
                  title: 'Blocked Shortcut Run',
                  execute: pluginExecute,
                },
              ],
              shortcuts: [
                {
                  id: 'plugin.shortcuts.blocked.run.binding',
                  commandId: 'plugin.shortcuts.blocked.run',
                  keybinding: 'Mod+S',
                },
              ],
            },
          }),
        ]}
      >
        <input aria-label="editor-input" />
      </AppShell>,
    );

    const input = screen.getByLabelText('editor-input');
    act(() => {
      input.focus();
    });
    fireEvent.keyDown(input, { key: 's', ctrlKey: true });

    expect(pluginExecute).not.toHaveBeenCalled();
  });

  it('输入框聚焦时宿主保存快捷键仍会触发，避免落到浏览器默认保存', () => {
    const hostExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          commands: {
            execute: hostExecute,
          },
        }}
      >
        <input aria-label="editor-input" />
      </AppShell>,
    );

    const input = screen.getByLabelText('editor-input');
    act(() => {
      input.focus();
    });
    fireEvent.keyDown(input, { key: 's', ctrlKey: true });

    expect(hostExecute).toHaveBeenCalledWith('file.saveSchema', undefined);
  });

  it('快捷键不会绕过命令禁用态', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          selection: {
            getSelectedNodeId: () => undefined,
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.shortcuts.disabled',
            name: 'Disabled Shortcut Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.shortcuts.disabled.run',
                  title: 'Disabled Shortcut Run',
                  enabledWhen: 'hasSelection',
                  execute: pluginExecute,
                },
              ],
              shortcuts: [
                {
                  id: 'plugin.shortcuts.disabled.run.binding',
                  commandId: 'plugin.shortcuts.disabled.run',
                  keybinding: 'Mod+Shift+K',
                  when: 'editorFocused',
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.keyDown(screen.getByText('Content'), { key: 'k', ctrlKey: true, shiftKey: true });

    expect(pluginExecute).not.toHaveBeenCalled();
  });

  it('区域焦点快捷键会按目标区域生效', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.shortcuts.sidebar-focus',
            name: 'Sidebar Focus Shortcut Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.shortcuts.sidebar-focus.run',
                  title: 'Sidebar Focus Run',
                  execute: pluginExecute,
                },
              ],
              shortcuts: [
                {
                  id: 'plugin.shortcuts.sidebar-focus.run.binding',
                  commandId: 'plugin.shortcuts.sidebar-focus.run',
                  keybinding: 'Mod+Shift+L',
                  when: 'sidebarFocused',
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.keyDown(screen.getByText('Content'), { key: 'l', ctrlKey: true, shiftKey: true });
    expect(pluginExecute).not.toHaveBeenCalled();

    const sidebarArea = document.querySelector('[data-shenbi-shortcut-area="sidebar"]');
    expect(sidebarArea).not.toBeNull();
    fireEvent.keyDown(sidebarArea as Element, { key: 'l', ctrlKey: true, shiftKey: true });
    expect(pluginExecute).toHaveBeenCalledTimes(1);
  });

  it('可以打开命令面板并展示命令与快捷键', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette',
            name: 'Palette Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.run',
                  title: 'Palette Run',
                  execute: vi.fn(),
                },
              ],
              shortcuts: [
                {
                  id: 'plugin.palette.run.binding',
                  commandId: 'plugin.palette.run',
                  keybinding: 'Mod+R',
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    const searchInput = screen.getByLabelText('Command Palette Search');
    const palette = searchInput.closest('.w-\\[560px\\]');

    expect(searchInput).toBeInTheDocument();
    expect(palette).not.toBeNull();
    expect(
      within(palette as HTMLElement).getByRole('option', { name: /Open Command Palette/ }),
    ).toBeInTheDocument();
    expect(
      within(palette as HTMLElement).getByRole('option', { name: /Palette Run/ }),
    ).toBeInTheDocument();
    expect(within(palette as HTMLElement).getByText('Mod+R')).toBeInTheDocument();
  });

  it('命令面板可以执行插件命令', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette.run',
            name: 'Palette Run Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.execute',
                  title: 'Palette Execute',
                  execute: pluginExecute,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Palette Execute/ }));

    expect(pluginExecute).toHaveBeenCalledTimes(1);
  });

  it('宿主内置命令会出现在命令面板中', () => {
    const hostExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          commands: {
            execute: hostExecute,
          },
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    const searchInput = screen.getByLabelText('Command Palette Search');
    const palette = searchInput.closest('.w-\\[560px\\]');

    expect(palette).not.toBeNull();
    expect(
      within(palette as HTMLElement).getByRole('option', { name: /Save File/ }),
    ).toBeInTheDocument();
    expect(
      within(palette as HTMLElement).getByRole('option', { name: /Undo/ }),
    ).toBeInTheDocument();
    expect(
      within(palette as HTMLElement).getByRole('option', { name: /Toggle Sidebar|切换侧边栏/ }),
    ).toBeInTheDocument();
    expect(within(palette as HTMLElement).getByText('Mod+S')).toBeInTheDocument();
    expect(within(palette as HTMLElement).getByText('Mod+Z')).toBeInTheDocument();
  });

  it('宿主快捷键可以打开命令面板', () => {
    render(
      <AppShell>
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.keyDown(screen.getByText('Content'), { key: 'p', ctrlKey: true, shiftKey: true });

    expect(screen.getByLabelText('Command Palette Search')).toBeInTheDocument();
  });

  it('宿主命令默认不会显示在工具栏中', () => {
    const hostExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          commands: {
            execute: hostExecute,
          },
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.queryByRole('button', { name: 'Save File' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Undo' })).toBeNull();
  });

  it('未聚焦编辑器时 editorFocused 命令不会出现在菜单中', async () => {
    render(
      <div>
        <button type="button">Outside Trigger</button>
        <AppShell
          plugins={[
            defineEditorPlugin({
              id: 'plugin.focus-aware',
              name: 'Focus Aware Plugin',
              contributes: {
                commands: [
                  {
                    id: 'plugin.focus-aware.run',
                    title: 'Focused Only Command',
                    when: 'editorFocused',
                    execute: vi.fn(),
                  },
                ],
                menus: [
                  {
                    id: 'plugin.focus-aware.run.menu',
                    label: 'Focused Only Command',
                    commandId: 'plugin.focus-aware.run',
                    target: 'toolbar-start',
                    order: 90,
                  },
                ],
              },
            }),
          ]}
        >
          <div>Content</div>
        </AppShell>
      </div>,
    );

    const outsideButton = screen.getByRole('button', { name: 'Outside Trigger' });
    act(() => {
      outsideButton.focus();
    });

    await waitFor(() => {
      expect(
        screen.queryByRole('button', { name: 'Focused Only Command' }),
      ).not.toBeInTheDocument();
    });
  });

  it('插件声明的菜单可以执行命令', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.menus',
            name: 'Menus Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.menus.run',
                  title: 'Menu Run',
                  execute: pluginExecute,
                },
              ],
              menus: [
                {
                  id: 'plugin.menus.entry',
                  label: 'Plugin Menu Run',
                  commandId: 'plugin.menus.run',
                  order: 90,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Plugin Menu Run' }));

    expect(pluginExecute).toHaveBeenCalledTimes(1);
  });

  it('宿主上下文菜单会显示在画布区域中', () => {
    const hostExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          commands: {
            execute: hostExecute,
          },
        }}
      >
        <div>Canvas Content</div>
      </AppShell>,
    );

    fireEvent.contextMenu(screen.getByText('Canvas Content'));

    expect(screen.getByRole('menu', { name: 'Canvas context menu' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Save File' })).toBeInTheDocument();
    expect(screen.getByRole('menuitem', { name: 'Undo' })).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: /Open Command Palette|打开命令面板/ }),
    ).toBeInTheDocument();
  });

  it('宿主上下文菜单会按区域切换菜单项', () => {
    render(
      <AppShell
        inspectorProps={{
          tabs: [
            {
              id: 'advanced',
              label: 'Advanced',
              order: 10,
              render: () => <div>Advanced Panel</div>,
            },
          ],
        }}
      >
        <div>Canvas Content</div>
      </AppShell>,
    );

    const sidebarArea = document.querySelector('[data-shenbi-shortcut-area="sidebar"]');
    const activityBarArea = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(sidebarArea).not.toBeNull();
    expect(activityBarArea).not.toBeNull();

    fireEvent.contextMenu(sidebarArea as Element);
    expect(screen.getByRole('menuitem', { name: /Toggle Sidebar|切换侧边栏/ })).toBeInTheDocument();
    expect(screen.queryByRole('menuitem', { name: 'Save File' })).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('menu'));
    const inspectorArea = document.querySelector('[data-shenbi-shortcut-area="inspector"]');
    expect(inspectorArea).not.toBeNull();
    fireEvent.contextMenu(inspectorArea as Element);
    expect(screen.getByRole('menuitem', { name: 'Hide Inspector' })).toBeInTheDocument();
    expect(
      screen.queryByRole('menuitem', { name: /Toggle Sidebar|切换侧边栏/ }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('menu'));
    fireEvent.contextMenu(activityBarArea as Element);
    expect(
      screen.getByRole('menuitem', {
        name: /Show Console|Hide Console|显示控制台|隐藏控制台/,
      }),
    ).toBeInTheDocument();
  });

  it('插件声明的上下文菜单可以执行命令', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.context-menus',
            name: 'Context Menus Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.context.run',
                  title: 'Context Run',
                  execute: pluginExecute,
                },
              ],
              contextMenus: [
                {
                  id: 'plugin.context.entry',
                  label: 'Plugin Context Run',
                  commandId: 'plugin.context.run',
                  order: 90,
                  when: 'editorFocused && !inputFocused',
                },
              ],
            },
          }),
        ]}
      >
        <div>Canvas Content</div>
      </AppShell>,
    );

    fireEvent.contextMenu(screen.getByText('Canvas Content'));
    fireEvent.click(screen.getByRole('menuitem', { name: 'Plugin Context Run' }));

    expect(pluginExecute).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('menu', { name: 'Canvas context menu' })).not.toBeInTheDocument();
  });

  it('插件声明的上下文菜单可以指定目标区域', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.context-targets',
            name: 'Context Targets Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.context-targets.run',
                  title: 'Sidebar Context Run',
                  execute: pluginExecute,
                },
              ],
              contextMenus: [
                {
                  id: 'plugin.context-targets.sidebar',
                  label: 'Sidebar Context Run',
                  commandId: 'plugin.context-targets.run',
                  area: 'sidebar',
                  order: 50,
                  when: 'sidebarFocused',
                },
              ],
            },
          }),
        ]}
      >
        <div>Canvas Content</div>
      </AppShell>,
    );

    const sidebarArea = document.querySelector('[data-shenbi-shortcut-area="sidebar"]');
    expect(sidebarArea).not.toBeNull();
    fireEvent.contextMenu(sidebarArea as Element);
    fireEvent.click(screen.getByRole('menuitem', { name: 'Sidebar Context Run' }));

    expect(pluginExecute).toHaveBeenCalledTimes(1);
  });

  it('命令面板会按命令 when 过滤不可见命令', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.command-visibility',
            name: 'Command Visibility Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.command-visibility.run',
                  title: 'Hidden Without Selection',
                  when: 'hasSelection',
                  execute: vi.fn(),
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    expect(
      screen.queryByRole('option', { name: /Hidden Without Selection/ }),
    ).not.toBeInTheDocument();
  });

  it('命令面板、工具栏菜单和上下文菜单会展示禁用态', () => {
    const pluginExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          selection: {
            getSelectedNodeId: () => undefined,
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.command-enabled',
            name: 'Command Enabled Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.command-enabled.run',
                  title: 'Disabled Without Selection',
                  enabledWhen: 'hasSelection',
                  execute: pluginExecute,
                },
              ],
              menus: [
                {
                  id: 'plugin.command-enabled.menu',
                  label: 'Disabled Menu Run',
                  commandId: 'plugin.command-enabled.run',
                  order: 30,
                },
              ],
              contextMenus: [
                {
                  id: 'plugin.command-enabled.context',
                  label: 'Disabled Context Run',
                  commandId: 'plugin.command-enabled.run',
                  order: 30,
                },
              ],
            },
          }),
        ]}
      >
        <div>Canvas Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    const disabledPaletteCommand = screen.getByRole('option', {
      name: /Disabled Without Selection/,
    });
    expect(disabledPaletteCommand).toBeDisabled();
    fireEvent.click(disabledPaletteCommand);

    const disabledToolbarMenu = screen.getByRole('button', { name: 'Disabled Menu Run' });
    expect(disabledToolbarMenu).toBeDisabled();
    fireEvent.click(disabledToolbarMenu);

    fireEvent.contextMenu(screen.getByText('Canvas Content'));
    const disabledContextMenu = screen.getByRole('menuitem', { name: 'Disabled Context Run' });
    expect(disabledContextMenu).toBeDisabled();
    fireEvent.click(disabledContextMenu);

    expect(pluginExecute).not.toHaveBeenCalled();
  });

  it('命令面板会按 category 分组展示宿主命令', () => {
    const hostExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          commands: {
            execute: hostExecute,
          },
        }}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    expect(screen.getByText('Workbench')).toBeInTheDocument();
    expect(screen.getByText('File')).toBeInTheDocument();
    expect(screen.getByText('Edit')).toBeInTheDocument();
    expect(screen.getByText('Layout')).toBeInTheDocument();
  });

  it('命令面板会展示插件命令 description', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.command-meta',
            name: 'Command Meta Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.command-meta.run',
                  title: 'Generate Mock Data',
                  category: 'Data',
                  description: 'Generate placeholder records for the selected table.',
                  execute: vi.fn(),
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    const searchInput = screen.getByLabelText('Command Palette Search');
    const palette = searchInput.closest('.w-\\[560px\\]');

    expect(palette).not.toBeNull();
    expect(within(palette as HTMLElement).getByText('Data')).toBeInTheDocument();
    expect(
      within(palette as HTMLElement).getByText(
        'Generate placeholder records for the selected table.',
      ),
    ).toBeInTheDocument();
  });

  it('命令面板支持 aliases 和 keywords 搜索', async () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.command-search-meta',
            name: 'Command Search Meta Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.command-search-meta.persist',
                  title: 'Persist Selected Schema',
                  aliases: ['save schema'],
                  keywords: ['store', 'persist'],
                  execute: vi.fn(),
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    const searchInput = screen.getByLabelText('Command Palette Search');

    fireEvent.change(searchInput, { target: { value: 'save schema' } });
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Persist Selected Schema/ })).toBeInTheDocument();
    });

    fireEvent.change(searchInput, { target: { value: 'store' } });
    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Persist Selected Schema/ })).toBeInTheDocument();
    });
  });

  it('命令面板会在空搜索时展示最近使用命令', async () => {
    const firstExecute = vi.fn();
    const secondExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette.recent',
            name: 'Palette Recent Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.recent.first',
                  title: 'Recent First',
                  category: 'RecentGroup',
                  execute: firstExecute,
                },
                {
                  id: 'plugin.palette.recent.second',
                  title: 'Recent Second',
                  category: 'RecentGroup',
                  execute: secondExecute,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Recent First/ }));
    expect(firstExecute).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Recent Second/ }));
    expect(secondExecute).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    const recentHeader = await screen.findByText('Recent');
    const recentGroup = recentHeader.parentElement;
    expect(recentGroup).not.toBeNull();
    const recentOptions = within(recentGroup as HTMLElement).getAllByRole('option');
    expect(recentOptions).toHaveLength(2);
    expect(recentOptions[0]).toHaveAccessibleName(/Recent Second/);
    expect(recentOptions[1]).toHaveAccessibleName(/Recent First/);
  });

  it('命令面板最近使用命令会去重并前移', async () => {
    const firstExecute = vi.fn();
    const secondExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette.recent-dedupe',
            name: 'Palette Recent Dedupe Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.recent-dedupe.first',
                  title: 'Dedupe First',
                  category: 'RecentDedupe',
                  execute: firstExecute,
                },
                {
                  id: 'plugin.palette.recent-dedupe.second',
                  title: 'Dedupe Second',
                  category: 'RecentDedupe',
                  execute: secondExecute,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Dedupe First/ }));
    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Dedupe Second/ }));
    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Dedupe First/ }));

    expect(firstExecute).toHaveBeenCalledTimes(2);
    expect(secondExecute).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    const recentGroup = (await screen.findByText('Recent')).parentElement;
    expect(recentGroup).not.toBeNull();
    const recentOptions = within(recentGroup as HTMLElement).getAllByRole('option');
    expect(recentOptions).toHaveLength(2);
    expect(recentOptions[0]).toHaveTextContent('Dedupe First');
    expect(recentOptions[1]).toHaveTextContent('Dedupe Second');
  });

  it('命令面板空搜索时回车会执行最近分组第一项', async () => {
    const firstExecute = vi.fn();
    const secondExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette.recent-enter',
            name: 'Palette Recent Enter Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.recent-enter.first',
                  title: 'Recent Enter First',
                  category: 'RecentEnter',
                  execute: firstExecute,
                },
                {
                  id: 'plugin.palette.recent-enter.second',
                  title: 'Recent Enter Second',
                  category: 'RecentEnter',
                  execute: secondExecute,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Recent Enter First/ }));
    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    fireEvent.click(screen.getByRole('option', { name: /Recent Enter Second/ }));

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    const searchInput = screen.getByLabelText('Command Palette Search');

    await waitFor(() => {
      expect(screen.getByRole('option', { name: /Recent Enter Second/ })).toHaveAttribute(
        'aria-selected',
        'true',
      );
    });

    fireEvent.keyDown(searchInput, { key: 'Enter' });

    expect(secondExecute).toHaveBeenCalledTimes(2);
    expect(firstExecute).toHaveBeenCalledTimes(1);
  });

  it('工具栏菜单会按 target 放到不同区域并按 group 分隔', () => {
    render(
      <AppShell
        breadcrumbItems={[{ id: 'test-root', label: 'Page' }]}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.toolbar-layout',
            name: 'Toolbar Layout Plugin',
            contributes: {
              commands: [
                { id: 'plugin.toolbar-layout.left', title: 'Left Tool', execute: vi.fn() },
                { id: 'plugin.toolbar-layout.right', title: 'Right Tool', execute: vi.fn() },
              ],
              menus: [
                {
                  id: 'plugin.toolbar-layout.left.menu',
                  label: 'Left Tool',
                  commandId: 'plugin.toolbar-layout.left',
                  target: 'toolbar-start',
                  group: 'plugin-left',
                  order: 10,
                },
                {
                  id: 'plugin.toolbar-layout.right.menu',
                  label: 'Right Tool',
                  commandId: 'plugin.toolbar-layout.right',
                  target: 'toolbar-end',
                  group: 'plugin-right',
                  order: 10,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    const leftButton = screen.getByRole('button', { name: 'Left Tool' });
    const rightButton = screen.getByRole('button', { name: 'Right Tool' });
    const breadcrumb = screen.getByText('Page');

    expect(
      breadcrumb.compareDocumentPosition(leftButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      leftButton.compareDocumentPosition(rightButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
  });

  it('上下文菜单会按 group 渲染分隔线', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.context-groups',
            name: 'Context Groups Plugin',
            contributes: {
              commands: [
                { id: 'plugin.context-groups.first', title: 'First Group Item', execute: vi.fn() },
                {
                  id: 'plugin.context-groups.second',
                  title: 'Second Group Item',
                  execute: vi.fn(),
                },
              ],
              contextMenus: [
                {
                  id: 'plugin.context-groups.first.item',
                  label: 'First Group Item',
                  commandId: 'plugin.context-groups.first',
                  group: 'edit',
                  order: 90,
                },
                {
                  id: 'plugin.context-groups.second.item',
                  label: 'Second Group Item',
                  commandId: 'plugin.context-groups.second',
                  group: 'danger',
                  order: 100,
                },
              ],
            },
          }),
        ]}
      >
        <div>Canvas Content</div>
      </AppShell>,
    );

    fireEvent.contextMenu(screen.getByText('Canvas Content'));

    const menu = screen.getByRole('menu', { name: 'Canvas context menu' });
    expect(within(menu).getAllByRole('separator').length).toBeGreaterThanOrEqual(1);
  });

  it('命令面板支持键盘导航并通过回车执行命令', async () => {
    const firstExecute = vi.fn();
    const secondExecute = vi.fn();

    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette.keyboard',
            name: 'Palette Keyboard Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.keyboard.first',
                  title: 'First Command',
                  category: 'PaletteNav',
                  execute: firstExecute,
                },
                {
                  id: 'plugin.palette.keyboard.second',
                  title: 'Second Command',
                  category: 'PaletteNav',
                  execute: secondExecute,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    const searchInput = screen.getByLabelText('Command Palette Search');
    fireEvent.change(searchInput, { target: { value: 'palettenav' } });

    await waitFor(() => {
      const firstButton = screen.getByRole('option', { name: /First Command/ });
      const secondButton = screen.getByRole('option', { name: /Second Command/ });
      expect(firstButton).toHaveAttribute('aria-selected', 'true');
      expect(secondButton).toHaveAttribute('aria-selected', 'false');
    });

    fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /First Command/ })).toHaveAttribute(
      'aria-selected',
      'false',
    );
    expect(screen.getByRole('option', { name: /Second Command/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(secondExecute).toHaveBeenCalledTimes(1);
    expect(firstExecute).not.toHaveBeenCalled();
    expect(screen.queryByLabelText('Command Palette Search')).not.toBeInTheDocument();
  });

  it('命令面板键盘导航会跳过禁用命令', async () => {
    const enabledExecute = vi.fn();

    render(
      <AppShell
        pluginContext={{
          selection: {
            getSelectedNodeId: () => undefined,
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette.disabled-keyboard',
            name: 'Palette Disabled Keyboard Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.disabled-keyboard.blocked',
                  title: 'Blocked Command',
                  category: 'PaletteDisabledNav',
                  enabledWhen: 'hasSelection',
                  execute: vi.fn(),
                },
                {
                  id: 'plugin.palette.disabled-keyboard.enabled',
                  title: 'Enabled Command',
                  category: 'PaletteDisabledNav',
                  execute: enabledExecute,
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));

    const searchInput = screen.getByLabelText('Command Palette Search');
    fireEvent.change(searchInput, { target: { value: 'palettedisablednav' } });

    await waitFor(() => {
      const blockedButton = screen.getByRole('option', { name: /Blocked Command/ });
      const enabledButton = screen.getByRole('option', { name: /Enabled Command/ });
      expect(blockedButton).toHaveAttribute('aria-selected', 'false');
      expect(enabledButton).toHaveAttribute('aria-selected', 'true');
    });

    fireEvent.keyDown(searchInput, { key: 'ArrowDown' });
    expect(screen.getByRole('option', { name: /Enabled Command/ })).toHaveAttribute(
      'aria-selected',
      'true',
    );

    fireEvent.keyDown(searchInput, { key: 'Enter' });
    expect(enabledExecute).toHaveBeenCalledTimes(1);
  });

  it('命令面板支持 Escape 和 Tab 关闭', () => {
    render(
      <AppShell>
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    const searchInput = screen.getByLabelText('Command Palette Search');

    fireEvent.keyDown(searchInput, { key: 'Escape' });
    expect(screen.queryByLabelText('Command Palette Search')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    const reopenedSearchInput = screen.getByLabelText('Command Palette Search');
    fireEvent.keyDown(reopenedSearchInput, { key: 'Tab' });
    expect(screen.queryByLabelText('Command Palette Search')).not.toBeInTheDocument();
  });

  it('命令面板提供 listbox 语义和 active descendant', () => {
    render(
      <AppShell
        plugins={[
          defineEditorPlugin({
            id: 'plugin.palette.a11y',
            name: 'Palette A11y Plugin',
            contributes: {
              commands: [
                {
                  id: 'plugin.palette.a11y.run',
                  title: 'Accessible Command',
                  category: 'PaletteA11y',
                  execute: vi.fn(),
                },
              ],
            },
          }),
        ]}
      >
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
    const searchInput = screen.getByLabelText('Command Palette Search');
    fireEvent.change(searchInput, { target: { value: 'palettea11y' } });

    const listbox = screen.getByRole('listbox', { name: 'Command Palette Results' });
    const option = screen.getByRole('option', { name: /Accessible Command/ });

    expect(screen.getByRole('dialog', { name: 'Command Palette' })).toBeInTheDocument();
    expect(listbox).toBeInTheDocument();
    expect(option).toHaveAttribute('id', 'command-palette-option-plugin.palette.a11y.run');
    expect(searchInput).toHaveAttribute('aria-controls', 'command-palette-listbox');
    expect(searchInput).toHaveAttribute(
      'aria-activedescendant',
      'command-palette-option-plugin.palette.a11y.run',
    );
  });

  it('命令面板选中项变化时会滚动到可见区域', async () => {
    const scrollIntoView = vi.fn();
    const original = Element.prototype.scrollIntoView;
    Element.prototype.scrollIntoView = scrollIntoView;

    try {
      render(
        <AppShell
          plugins={[
            defineEditorPlugin({
              id: 'plugin.palette.scroll',
              name: 'Palette Scroll Plugin',
              contributes: {
                commands: [
                  {
                    id: 'plugin.palette.scroll.first',
                    title: 'Scroll First',
                    category: 'PaletteScroll',
                    execute: vi.fn(),
                  },
                  {
                    id: 'plugin.palette.scroll.second',
                    title: 'Scroll Second',
                    category: 'PaletteScroll',
                    execute: vi.fn(),
                  },
                ],
              },
            }),
          ]}
        >
          <div>Content</div>
        </AppShell>,
      );

      fireEvent.click(screen.getByRole('button', { name: /Open Command Palette|打开命令面板/ }));
      const searchInput = screen.getByLabelText('Command Palette Search');
      fireEvent.change(searchInput, { target: { value: 'palettescroll' } });

      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalled();
      });

      scrollIntoView.mockClear();
      fireEvent.keyDown(searchInput, { key: 'ArrowDown' });

      await waitFor(() => {
        expect(screen.getByRole('option', { name: /Scroll Second/ })).toHaveAttribute(
          'aria-selected',
          'true',
        );
      });
      expect(scrollIntoView).toHaveBeenCalled();
    } finally {
      Element.prototype.scrollIntoView = original;
    }
  });

  it('会让当前选中的画布节点启用 pointer 拖拽移动标记', async () => {
    const view = render(
      <AppShell selectedNodeSchemaId="node-1" selectedNodeTreeId="body:0">
        <div data-shenbi-node-id="node-1" data-shenbi-component-type="Button">
          Node Content
        </div>
      </AppShell>,
    );

    const selectedNode = screen.getByText('Node Content');
    await waitFor(() => {
      expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
      expect(selectedNode).not.toHaveAttribute('draggable');
    });

    view.rerender(
      <AppShell selectedNodeSchemaId={undefined} selectedNodeTreeId={undefined}>
        <div data-shenbi-node-id="node-1" data-shenbi-component-type="Button">
          Node Content
        </div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(selectedNode).not.toHaveAttribute('data-shenbi-selected-node-draggable');
    });
  });

  it('选中节点拖到兄弟节点后会触发画布移动回调', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'node-1') {
        return {
          top: 100,
          left: 100,
          right: 220,
          bottom: 140,
          width: 120,
          height: 40,
          x: 100,
          y: 100,
          toJSON: () => undefined,
        };
      }
      if (element.getAttribute('data-shenbi-node-id') === 'node-2') {
        return {
          top: 160,
          left: 100,
          right: 220,
          bottom: 200,
          width: 120,
          height: 40,
          x: 100,
          y: 160,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="node-1"
          selectedNodeTreeId="body.0"
          canCanvasDropInsideNode={() => false}
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <button type="button" data-shenbi-node-id="node-1" data-shenbi-component-type="Button">
            Node Content
          </button>
          <div data-shenbi-node-id="node-2" data-shenbi-component-type="Button">
            Target Content
          </div>
        </AppShell>,
      );

      const selectedNode = screen.getByText('Node Content');
      await waitFor(() => {
        expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
        expect(document.querySelector('.selection-overlay__selected')).not.toBeNull();
      });

      selectedNode.onpointerdown?.(
        createTestPointerEvent('pointerdown', {
          pointerId: 1,
          button: 0,
          clientX: 110,
          clientY: 110,
          target: selectedNode,
          currentTarget: selectedNode,
        }) as unknown as PointerEvent,
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 1,
          clientX: 110,
          clientY: 181,
        }),
      );
      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent('Button');
        expect(document.querySelector('.selection-overlay__selected')).toBeNull();
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent(
          'Drop after Button',
        );
      });
      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 1,
          clientX: 110,
          clientY: 181,
        }),
      );

      expect(onCanvasMoveSelectedNode).toHaveBeenCalledWith({
        placement: 'after',
        targetNodeSchemaId: 'node-2',
      });
      expect(document.querySelector('.canvas-drag-preview')).toBeNull();
      await waitFor(() => {
        expect(document.querySelector('.selection-overlay__selected')).not.toBeNull();
      });
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('拖拽到父子重叠区域时可通过候选项切换到父级落点', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'node-1') {
        return {
          top: 40,
          left: 100,
          right: 220,
          bottom: 80,
          width: 120,
          height: 40,
          x: 100,
          y: 40,
          toJSON: () => undefined,
        };
      }
      if (element.getAttribute('data-shenbi-node-id') === 'container-1') {
        return {
          top: 120,
          left: 100,
          right: 360,
          bottom: 240,
          width: 260,
          height: 120,
          x: 100,
          y: 120,
          toJSON: () => undefined,
        };
      }
      if (element.getAttribute('data-shenbi-node-id') === 'child-1') {
        return {
          top: 145,
          left: 130,
          right: 240,
          bottom: 185,
          width: 110,
          height: 40,
          x: 130,
          y: 145,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="node-1"
          selectedNodeTreeId="body.0"
          canCanvasDropInsideNode={() => true}
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <div data-shenbi-node-id="node-1" data-shenbi-component-type="Space">
            Drag Source
          </div>
          <div data-shenbi-node-id="container-1" data-shenbi-component-type="Container">
            <button type="button" data-shenbi-node-id="child-1" data-shenbi-component-type="Button">
              Nested Button
            </button>
          </div>
        </AppShell>,
      );

      const selectedNode = screen.getByText('Drag Source');
      await waitFor(() => {
        expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
      });

      selectedNode.onpointerdown?.(
        createTestPointerEvent('pointerdown', {
          pointerId: 3,
          button: 0,
          clientX: 110,
          clientY: 50,
          target: selectedNode,
          currentTarget: selectedNode,
        }) as unknown as PointerEvent,
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 3,
          clientX: 150,
          clientY: 165,
        }),
      );

      const parentCandidate = await screen.findByRole('button', { name: 'Inside Container' });
      expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent('Drop into Button');
      expect(screen.queryByRole('button', { name: 'Inside Button' })).toBeNull();
      fireEvent.pointerEnter(parentCandidate);
      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent(
          'Drop into Container',
        );
      });

      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 3,
          clientX: 150,
          clientY: 165,
        }),
      );

      expect(onCanvasMoveSelectedNode).toHaveBeenCalledWith({
        placement: 'inside',
        targetNodeSchemaId: 'container-1',
      });
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('拖拽父节点经过自身子节点时不会出现自身或后代候选', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'container-1') {
        return {
          top: 100,
          left: 100,
          right: 360,
          bottom: 220,
          width: 260,
          height: 120,
          x: 100,
          y: 100,
          toJSON: () => undefined,
        };
      }
      if (element.getAttribute('data-shenbi-node-id') === 'child-1') {
        return {
          top: 125,
          left: 130,
          right: 240,
          bottom: 165,
          width: 110,
          height: 40,
          x: 130,
          y: 125,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="container-1"
          selectedNodeTreeId="body.0"
          canCanvasDropInsideNode={() => true}
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <div data-shenbi-node-id="container-1" data-shenbi-component-type="Container">
            <button type="button" data-shenbi-node-id="child-1" data-shenbi-component-type="Button">
              Child Button
            </button>
          </div>
        </AppShell>,
      );

      const selectedNode = screen.getByText('Child Button').parentElement as HTMLElement;
      await waitFor(() => {
        expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
      });

      selectedNode.onpointerdown?.(
        createTestPointerEvent('pointerdown', {
          pointerId: 4,
          button: 0,
          clientX: 110,
          clientY: 110,
          target: selectedNode,
          currentTarget: selectedNode,
        }) as unknown as PointerEvent,
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 4,
          clientX: 150,
          clientY: 145,
        }),
      );

      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent('Container');
      });
      expect(document.querySelector('.canvas-drag-preview')).not.toHaveTextContent(
        'Drop at the page root',
      );
      expect(screen.queryByRole('button', { name: 'Inside Button' })).toBeNull();
      expect(screen.queryByRole('button', { name: 'Inside Container' })).toBeNull();

      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 4,
          clientX: 150,
          clientY: 145,
        }),
      );

      expect(onCanvasMoveSelectedNode).not.toHaveBeenCalled();
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('选中根层级节点拖到页面空白区域时不显示根节点落点且不执行移动', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'node-1') {
        return {
          top: 100,
          left: 100,
          right: 220,
          bottom: 140,
          width: 120,
          height: 40,
          x: 100,
          y: 100,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="node-1"
          selectedNodeTreeId="body.0"
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <button type="button" data-shenbi-node-id="node-1" data-shenbi-component-type="Button">
            Root Button
          </button>
        </AppShell>,
      );

      const selectedNode = screen.getByText('Root Button');
      await waitFor(() => {
        expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
      });

      selectedNode.onpointerdown?.(
        createTestPointerEvent('pointerdown', {
          pointerId: 5,
          button: 0,
          clientX: 110,
          clientY: 110,
          target: selectedNode,
          currentTarget: selectedNode,
        }) as unknown as PointerEvent,
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 5,
          clientX: 500,
          clientY: 500,
        }),
      );

      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent('Button');
      });
      expect(document.querySelector('.canvas-drag-preview')).not.toHaveTextContent(
        'Drop at the page root',
      );
      expect(document.querySelector('.canvas-drop-indicator')).toBeNull();

      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 5,
          clientX: 500,
          clientY: 500,
        }),
      );

      expect(onCanvasMoveSelectedNode).not.toHaveBeenCalled();
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('选中单节点 body 根组件拖到页面空白区域时不显示根节点落点且不执行移动', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'node-1') {
        return {
          top: 100,
          left: 100,
          right: 220,
          bottom: 140,
          width: 120,
          height: 40,
          x: 100,
          y: 100,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="node-1"
          selectedNodeTreeId="body"
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <div data-shenbi-node-id="node-1" data-shenbi-component-type="Container">
            Root Container
          </div>
        </AppShell>,
      );

      const selectedNode = screen.getByText('Root Container');
      await waitFor(() => {
        expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
      });

      selectedNode.onpointerdown?.(
        createTestPointerEvent('pointerdown', {
          pointerId: 6,
          button: 0,
          clientX: 110,
          clientY: 110,
          target: selectedNode,
          currentTarget: selectedNode,
        }) as unknown as PointerEvent,
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 6,
          clientX: 500,
          clientY: 500,
        }),
      );

      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent('Container');
      });
      expect(document.querySelector('.canvas-drag-preview')).not.toHaveTextContent(
        'Drop at the page root',
      );
      expect(document.querySelector('.canvas-drop-indicator')).toBeNull();

      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 6,
          clientX: 500,
          clientY: 500,
        }),
      );

      expect(onCanvasMoveSelectedNode).not.toHaveBeenCalled();
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('选中非根层级节点拖到页面空白区域时仍可移动到根节点', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'container-1') {
        return {
          top: 80,
          left: 80,
          right: 260,
          bottom: 170,
          width: 180,
          height: 90,
          x: 80,
          y: 80,
          toJSON: () => undefined,
        };
      }
      if (element.getAttribute('data-shenbi-node-id') === 'child-1') {
        return {
          top: 100,
          left: 100,
          right: 220,
          bottom: 140,
          width: 120,
          height: 40,
          x: 100,
          y: 100,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="child-1"
          selectedNodeTreeId="body.0.children.0.children.0"
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <div data-shenbi-node-id="container-1" data-shenbi-component-type="Container">
            <button type="button" data-shenbi-node-id="child-1" data-shenbi-component-type="Button">
              Child Button
            </button>
          </div>
        </AppShell>,
      );

      const selectedNode = screen.getByText('Child Button');
      await waitFor(() => {
        expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
      });

      selectedNode.onpointerdown?.(
        createTestPointerEvent('pointerdown', {
          pointerId: 7,
          button: 0,
          clientX: 110,
          clientY: 110,
          target: selectedNode,
          currentTarget: selectedNode,
        }) as unknown as PointerEvent,
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 7,
          clientX: 500,
          clientY: 500,
        }),
      );

      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent(
          'Drop at the page root',
        );
      });

      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 7,
          clientX: 500,
          clientY: 500,
        }),
      );

      expect(onCanvasMoveSelectedNode).toHaveBeenCalledWith({ placement: 'root' });
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('选中仅经过 Space 包裹的根区域节点拖到页面空白区域时不显示根节点落点且不执行移动', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'root-container') {
        return {
          top: 70,
          left: 70,
          right: 360,
          bottom: 180,
          width: 290,
          height: 110,
          x: 70,
          y: 70,
          toJSON: () => undefined,
        };
      }
      if (element.getAttribute('data-shenbi-node-id') === 'toolbar') {
        return {
          top: 90,
          left: 90,
          right: 320,
          bottom: 150,
          width: 230,
          height: 60,
          x: 90,
          y: 90,
          toJSON: () => undefined,
        };
      }
      if (element.getAttribute('data-shenbi-node-id') === 'button-1') {
        return {
          top: 100,
          left: 100,
          right: 220,
          bottom: 140,
          width: 120,
          height: 40,
          x: 100,
          y: 100,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="button-1"
          selectedNodeTreeId="body.0.children.2.children.2"
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <div data-shenbi-node-id="root-container" data-shenbi-component-type="Container">
            <div data-shenbi-node-id="toolbar" data-shenbi-component-type="Space">
              <button
                type="button"
                data-shenbi-node-id="button-1"
                data-shenbi-component-type="Button"
              >
                Toolbar Button
              </button>
            </div>
          </div>
        </AppShell>,
      );

      const selectedNode = screen.getByText('Toolbar Button');
      await waitFor(() => {
        expect(selectedNode).toHaveAttribute('data-shenbi-selected-node-draggable', 'true');
      });

      selectedNode.onpointerdown?.(
        createTestPointerEvent('pointerdown', {
          pointerId: 8,
          button: 0,
          clientX: 110,
          clientY: 110,
          target: selectedNode,
          currentTarget: selectedNode,
        }) as unknown as PointerEvent,
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 8,
          clientX: 500,
          clientY: 500,
        }),
      );

      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent('Button');
      });
      expect(document.querySelector('.canvas-drag-preview')).not.toHaveTextContent(
        'Drop at the page root',
      );
      expect(document.querySelector('.canvas-drop-indicator')).toBeNull();

      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 8,
          clientX: 500,
          clientY: 500,
        }),
      );

      expect(onCanvasMoveSelectedNode).not.toHaveBeenCalled();
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('从组件面板拖入新组件到页面空白区域时仍可插入根节点', async () => {
    const onCanvasInsertComponent = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell onCanvasInsertComponent={onCanvasInsertComponent}>
          <div>Canvas Content</div>
        </AppShell>,
      );

      const canvas = document.querySelector('[data-shenbi-shortcut-area="canvas"]') as HTMLElement;
      const dataTransfer = createDataTransferMock();
      dataTransfer.setData(
        'application/x-shenbi-palette-item',
        JSON.stringify({ kind: 'component', type: 'Button', label: 'Button' }),
      );

      fireEvent.dragOver(canvas, {
        clientX: 500,
        clientY: 500,
        dataTransfer,
      });
      await waitFor(() => {
        expect(document.querySelector('.canvas-drop-indicator')).not.toBeNull();
      });
      fireEvent.drop(canvas, {
        clientX: 500,
        clientY: 500,
        dataTransfer,
      });

      expect(onCanvasInsertComponent).toHaveBeenCalledWith('Button', { placement: 'root' });
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('从组件栏 pointer 拖入新组件到页面空白区域时复用画布 root 落点', async () => {
    const onCanvasInsertComponent = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          tabs={[createPageTab()]}
          activeTabId="page-1"
          sidebarProps={{
            contracts: [createComponentContract()],
            onInsertComponent: vi.fn(),
          }}
          onCanvasInsertComponent={onCanvasInsertComponent}
        >
          <div>Canvas Content</div>
        </AppShell>,
      );

      const canvas = document.querySelector('[data-shenbi-shortcut-area="canvas"]') as HTMLElement;
      expect(canvas).not.toBeNull();
      const componentLabel = await screen.findByText('Button');

      fireEvent(
        componentLabel,
        createTestPointerEvent('pointerdown', {
          pointerId: 22,
          clientX: 10,
          clientY: 10,
          target: componentLabel,
        }),
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 22,
          clientX: 40,
          clientY: 40,
        }),
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 22,
          clientX: 500,
          clientY: 500,
        }),
      );

      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent('Button');
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent(
          'Drop at the page root',
        );
      });

      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 22,
          clientX: 500,
          clientY: 500,
        }),
      );

      expect(onCanvasInsertComponent).toHaveBeenCalledWith('Button', { placement: 'root' });
      expect(document.querySelector('.canvas-drag-preview')).toBeNull();
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it.each([
    { label: '空根容器', nested: false, targetNodeSchemaId: 'root-container' },
    { label: '根容器内的子容器', nested: true, targetNodeSchemaId: 'nested-container' },
  ])('选中根容器后可连续 pointer 拖入新组件到$label', async ({ nested, targetNodeSchemaId }) => {
    const onCanvasInsertComponent = vi.fn();
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const nodeId = this.getAttribute('data-shenbi-node-id');
      const inset = nodeId === 'nested-container' ? 200 : nodeId === 'root-container' ? 100 : 0;
      return {
        top: inset,
        left: inset,
        right: 1200 - inset,
        bottom: 1000 - inset,
        width: 1200 - inset * 2,
        height: 1000 - inset * 2,
        x: inset,
        y: inset,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          tabs={[createPageTab()]}
          activeTabId="page-1"
          selectedNodeSchemaId="root-container"
          selectedNodeTreeId="body.0"
          sidebarProps={{
            contracts: [createComponentContract()],
            onInsertComponent: vi.fn(),
          }}
          canCanvasDropInsideNode={() => true}
          onCanvasInsertComponent={onCanvasInsertComponent}
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <div data-shenbi-node-id="root-container" data-shenbi-component-type="Container">
            {nested ? (
              <div data-shenbi-node-id="nested-container" data-shenbi-component-type="Container" />
            ) : null}
          </div>
        </AppShell>,
      );

      const componentLabel = await screen.findByText('Button');
      fireEvent(
        componentLabel,
        createTestPointerEvent('pointerdown', {
          pointerId: 23,
          clientX: 10,
          clientY: 10,
          target: componentLabel,
        }),
      );
      // The first move starts the sidebar session; later moves exercise active dragging.
      for (const coordinate of [40, 400, 500]) {
        fireEvent(
          window,
          createTestPointerEvent('pointermove', {
            pointerId: 23,
            clientX: coordinate,
            clientY: coordinate,
          }),
        );
      }

      await waitFor(() => {
        expect(document.querySelector('.canvas-drag-preview')).toHaveTextContent(
          'Drop into Container',
        );
        expect(document.querySelector('.canvas-drop-indicator')).not.toBeNull();
      });
      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 23,
          clientX: 500,
          clientY: 500,
        }),
      );

      expect(onCanvasInsertComponent).toHaveBeenCalledExactlyOnceWith('Button', {
        placement: 'inside',
        targetNodeSchemaId,
      });
      expect(onCanvasMoveSelectedNode).not.toHaveBeenCalled();
      expect(document.querySelector('.canvas-drag-preview')).toBeNull();
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('选中节点内部交互控件不会启动组件拖拽', async () => {
    const onCanvasMoveSelectedNode = vi.fn();
    const originalGetBoundingClientRect = Element.prototype.getBoundingClientRect;
    Element.prototype.getBoundingClientRect = function getBoundingClientRect() {
      const element = this as Element;
      if (element.getAttribute('data-shenbi-node-id') === 'node-1') {
        return {
          top: 100,
          left: 100,
          right: 260,
          bottom: 160,
          width: 160,
          height: 60,
          x: 100,
          y: 100,
          toJSON: () => undefined,
        };
      }
      return {
        top: 0,
        left: 0,
        right: 1200,
        bottom: 1000,
        width: 1200,
        height: 1000,
        x: 0,
        y: 0,
        toJSON: () => undefined,
      };
    };

    try {
      render(
        <AppShell
          selectedNodeSchemaId="node-1"
          selectedNodeTreeId="body.0"
          onCanvasMoveSelectedNode={onCanvasMoveSelectedNode}
        >
          <div data-shenbi-node-id="node-1" data-shenbi-component-type="Container">
            <input aria-label="editable field" />
          </div>
        </AppShell>,
      );

      const input = screen.getByLabelText('editable field');
      fireEvent(
        input,
        createTestPointerEvent('pointerdown', {
          pointerId: 2,
          button: 0,
          clientX: 120,
          clientY: 120,
        }),
      );
      fireEvent(
        window,
        createTestPointerEvent('pointermove', {
          pointerId: 2,
          clientX: 120,
          clientY: 190,
        }),
      );
      fireEvent(
        window,
        createTestPointerEvent('pointerup', {
          pointerId: 2,
          clientX: 120,
          clientY: 190,
        }),
      );

      expect(onCanvasMoveSelectedNode).not.toHaveBeenCalled();
    } finally {
      Element.prototype.getBoundingClientRect = originalGetBoundingClientRect;
    }
  });

  it('会在选中框外层渲染通用 Action 条，并且点击不会误触发取消选中', async () => {
    const duplicateExecute = vi.fn();
    const onBreadcrumbSelect = vi.fn();
    render(
      <AppShell
        selectedNodeSchemaId="node-1"
        selectedNodeTreeId="body:0"
        canDuplicateSelectedNode
        canMoveSelectedNodeDown
        canDeleteSelectedNode
        onCanvasDeselectNode={vi.fn()}
        breadcrumbItems={[
          { id: 'body:0', label: 'Container' },
          { id: 'body:0.children:0', label: 'Button' },
        ]}
        onBreadcrumbSelect={onBreadcrumbSelect}
        pluginContext={{
          selection: {
            getSelectedNodeId: () => 'body:0',
          },
        }}
        plugins={[
          defineEditorPlugin({
            id: 'plugin.canvas-actions',
            name: 'Canvas Actions',
            contributes: {
              commands: [
                {
                  id: 'canvas.duplicateSelectedNode',
                  title: 'Duplicate',
                  execute: duplicateExecute,
                },
                {
                  id: 'canvas.moveSelectedNodeUp',
                  title: 'Move Up',
                  enabledWhen: 'canCanvasMoveSelectionUp',
                  execute: () => undefined,
                },
                {
                  id: 'canvas.moveSelectedNodeDown',
                  title: 'Move Down',
                  enabledWhen: 'canCanvasMoveSelectionDown',
                  execute: () => undefined,
                },
                {
                  id: 'canvas.deleteSelectedNode',
                  title: 'Delete',
                  enabledWhen: 'canCanvasDeleteSelection',
                  execute: () => undefined,
                },
              ],
            },
          }),
        ]}
      >
        <div data-shenbi-node-id="node-1" data-shenbi-component-type="Button">
          Node Content
        </div>
      </AppShell>,
    );

    const selectedNode = screen.getByText('Node Content');
    Object.defineProperty(selectedNode, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        top: 80,
        left: 120,
        right: 240,
        bottom: 132,
        width: 120,
        height: 52,
        x: 120,
        y: 80,
        toJSON: () => undefined,
      }),
    });

    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      expect(screen.getByRole('toolbar', { name: 'Selected node actions' })).toBeInTheDocument();
      expect(screen.getByLabelText('Drag to move')).toBeInTheDocument();
    });

    const selectedLabelButton = document.querySelector(
      '.selection-overlay__label-btn',
    ) as HTMLElement | null;
    expect(selectedLabelButton).not.toBeNull();
    fireEvent.mouseEnter(selectedLabelButton as HTMLElement);
    await waitFor(() => {
      expect(document.querySelector('.selection-overlay__dropdown-item')).toHaveTextContent(
        'Container',
      );
    });
    fireEvent.mouseEnter(screen.getByLabelText('Drag to move'));
    await waitFor(() => {
      expect(document.querySelector('.selection-overlay__dropdown-item')).toBeNull();
    });
    fireEvent.mouseEnter(selectedLabelButton as HTMLElement);
    await waitFor(() => {
      expect(document.querySelector('.selection-overlay__dropdown-item')).toHaveTextContent(
        'Container',
      );
    });
    const ancestorItem = document.querySelector('.selection-overlay__dropdown-item') as HTMLElement;
    fireEvent(
      ancestorItem,
      createTestPointerEvent('pointerdown', {
        pointerId: 9,
        clientX: 130,
        clientY: 120,
        target: ancestorItem,
        currentTarget: ancestorItem,
      }),
    );
    expect(onBreadcrumbSelect).toHaveBeenCalledWith('body:0');

    expect(screen.getByTitle('Move Up')).toBeDisabled();
    expect(screen.getByTitle('Move Down')).not.toBeDisabled();

    fireEvent.click(screen.getByTitle('Duplicate'));
    expect(duplicateExecute).toHaveBeenCalled();
  });

  it('会在选中框标签中展示字段绑定名称', async () => {
    render(
      <AppShell selectedNodeSchemaId="field-user-name">
        <div
          data-shenbi-node-id="field-user-name"
          data-shenbi-component-type="Form.Item"
          data-shenbi-binding-name="userName"
        >
          Field Content
        </div>
      </AppShell>,
    );

    const selectedNode = screen.getByText('Field Content');
    Object.defineProperty(selectedNode, 'getBoundingClientRect', {
      configurable: true,
      value: () => ({
        top: 80,
        left: 120,
        right: 300,
        bottom: 132,
        width: 180,
        height: 52,
        x: 120,
        y: 80,
        toJSON: () => undefined,
      }),
    });

    fireEvent(window, new Event('resize'));

    await waitFor(() => {
      expect(screen.getByText('Form.Item')).toBeInTheDocument();
      expect(screen.getByText('userName')).toBeInTheDocument();
    });
  });

  it('虚拟覆盖层选中时会隐藏节点级 Action 条', async () => {
    const rootElement = document.createElement('div');
    const columnElement = document.createElement('div');
    columnElement.setAttribute('data-shenbi-node-id', '__TABLE_COLUMN_table-1_0');
    columnElement.setAttribute('data-shenbi-component-type', 'Table.Column');
    columnElement.setAttribute('data-shenbi-binding-name', 'attendanceType');
    rootElement.appendChild(columnElement);
    document.body.appendChild(rootElement);

    try {
      render(
        <SelectionOverlay
          surface={
            {
              mode: 'direct',
              hostElement: rootElement,
              rootElement,
              ownerWindow: window,
              ownerDocument: document,
              findNodeElement: (nodeId: string) =>
                nodeId === '__TABLE_COLUMN_table-1_0' ? columnElement : null,
              getRelativeRect: () => ({
                top: 80,
                left: 120,
                width: 180,
                height: 52,
              }),
              elementFromPoint: () => columnElement,
            } as CanvasSurfaceHandle
          }
          selectedNodeSchemaId="table-1"
          selectedOverlayNodeSchemaId="__TABLE_COLUMN_table-1_0"
          actions={[
            {
              id: 'copy',
              title: 'Copy',
              icon: null,
              onRun: vi.fn(),
            },
          ]}
        />,
      );

      await waitFor(() => {
        expect(screen.getByText('Table.Column')).toBeInTheDocument();
        expect(screen.getByText('attendanceType')).toBeInTheDocument();
      });
      expect(screen.queryByRole('toolbar', { name: 'Selected node actions' })).toBeNull();
      expect(screen.queryByTitle('Copy')).toBeNull();
    } finally {
      document.body.removeChild(rootElement);
    }
  });

  it('Table.Body 虚拟覆盖层会显示独立标签', async () => {
    const rootElement = document.createElement('div');
    const bodyElement = document.createElement('div');
    bodyElement.setAttribute('data-shenbi-node-id', '__TABLE_BODY_table-1_0');
    bodyElement.setAttribute('data-shenbi-component-type', 'Table.Body');
    bodyElement.setAttribute('data-shenbi-binding-name', 'attendanceType');
    rootElement.appendChild(bodyElement);
    document.body.appendChild(rootElement);

    try {
      render(
        <SelectionOverlay
          surface={
            {
              mode: 'direct',
              hostElement: rootElement,
              rootElement,
              ownerWindow: window,
              ownerDocument: document,
              findNodeElement: (nodeId: string) =>
                nodeId === '__TABLE_BODY_table-1_0' ? bodyElement : null,
              getRelativeRect: () => ({
                top: 80,
                left: 120,
                width: 180,
                height: 52,
              }),
              elementFromPoint: () => bodyElement,
            } as CanvasSurfaceHandle
          }
          selectedNodeSchemaId="table-1"
          selectedOverlayNodeSchemaId="__TABLE_BODY_table-1_0"
        />,
      );

      await waitFor(() => {
        expect(screen.getByText('Table.Body')).toBeInTheDocument();
        expect(screen.getByText('attendanceType')).toBeInTheDocument();
      });
    } finally {
      document.body.removeChild(rootElement);
    }
  });

  it('Descriptions.Item 虚拟覆盖层会使用整格矩形并保留字段标签', async () => {
    const rootElement = document.createElement('div');
    const contentCell = document.createElement('td');
    contentCell.className = 'ant-descriptions-item-content';
    const contentMarker = document.createElement('span');
    contentMarker.setAttribute('data-shenbi-node-id', '__DESCRIPTIONS_CONTENT_item-applicant');
    contentMarker.setAttribute('data-shenbi-select-node-id', 'item-applicant');
    contentMarker.setAttribute('data-shenbi-component-type', 'Descriptions.Item.Content');
    contentMarker.setAttribute('data-shenbi-binding-name', 'applicant');
    contentMarker.setAttribute('data-shenbi-overlay-cell', 'descriptions-cell');
    contentCell.appendChild(contentMarker);
    rootElement.appendChild(contentCell);
    document.body.appendChild(rootElement);

    const getRelativeRect = vi.fn((element: Element) =>
      element === contentCell
        ? {
            top: 80,
            left: 120,
            width: 300,
            height: 52,
          }
        : {
            top: 96,
            left: 148,
            width: 32,
            height: 16,
          },
    );

    try {
      render(
        <SelectionOverlay
          surface={
            {
              mode: 'direct',
              hostElement: rootElement,
              rootElement,
              ownerWindow: window,
              ownerDocument: document,
              findNodeElement: (nodeId: string) =>
                nodeId === '__DESCRIPTIONS_CONTENT_item-applicant' ? contentMarker : null,
              getRelativeRect,
              elementFromPoint: () => contentMarker,
            } as CanvasSurfaceHandle
          }
          selectedNodeSchemaId="item-applicant"
          selectedOverlayNodeSchemaId="__DESCRIPTIONS_CONTENT_item-applicant"
        />,
      );

      await waitFor(() => {
        expect(screen.getByText('Descriptions.Item.Content')).toBeInTheDocument();
        expect(screen.getByText('applicant')).toBeInTheDocument();
      });
      const selectedOverlay = document.querySelector(
        '.selection-overlay__selected',
      ) as HTMLElement | null;
      expect(selectedOverlay?.style.top).toBe('80px');
      expect(selectedOverlay?.style.left).toBe('120px');
      expect(selectedOverlay?.style.width).toBe('300px');
      expect(selectedOverlay?.style.height).toBe('52px');
      expect(getRelativeRect).toHaveBeenCalledWith(contentCell);
    } finally {
      document.body.removeChild(rootElement);
    }
  });

  it('会渲染画布浮动工具栏和缩放 HUD', () => {
    render(
      <AppShell>
        <div>Canvas Content</div>
      </AppShell>,
    );

    expect(screen.getByRole('toolbar', { name: 'Canvas tools' })).toBeInTheDocument();
    expect(screen.getByTitle('Selection Tool (V)')).toBeInTheDocument();
    expect(screen.getByTitle('Hand Tool (H)')).toBeInTheDocument();
    expect(screen.getByLabelText('Canvas zoom controls')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '100%' })).toBeInTheDocument();
  });

  it('支持通过快捷键切换画布工具模式', () => {
    render(
      <AppShell>
        <div>Canvas Content</div>
      </AppShell>,
    );

    const canvas = document.querySelector('[data-shenbi-shortcut-area="canvas"]');
    expect(canvas).not.toBeNull();
    canvas?.focus?.();

    const selectButton = screen.getByTitle('Selection Tool (V)');
    const panButton = screen.getByTitle('Hand Tool (H)');
    expect(selectButton.className).toContain('canvas-chrome-button--active');

    fireEvent.keyDown(canvas as Element, { key: 'H' });
    expect(panButton.className).toContain('canvas-chrome-button--active');

    fireEvent.keyDown(canvas as Element, { key: 'V' });
    expect(selectButton.className).toContain('canvas-chrome-button--active');
  });

  it('手型模式下点击页面节点不会触发选中', () => {
    const onCanvasSelectNode = vi.fn();
    render(
      <AppShell onCanvasSelectNode={onCanvasSelectNode}>
        <div data-shenbi-node-id="node-1">Canvas Node</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByTitle('Hand Tool (H)'));
    fireEvent.click(screen.getByText('Canvas Node'));

    expect(onCanvasSelectNode).not.toHaveBeenCalled();
  });

  it('手型模式下画布会切换为抓手光标语义', async () => {
    render(
      <AppShell>
        <div>Canvas Content</div>
      </AppShell>,
    );

    const canvas = document.querySelector(
      '[data-shenbi-shortcut-area="canvas"]',
    ) as HTMLElement | null;
    expect(canvas).not.toBeNull();
    expect(canvas?.className).toContain('cursor-default');

    await act(async () => {
      fireEvent.click(screen.getByTitle('Hand Tool (H)'));
    });
    await waitFor(() => {
      expect(screen.getByTitle('Hand Tool (H)').className).toContain(
        'canvas-chrome-button--active',
      );
    });
    expect(canvas?.className).toContain('cursor-grab');
  });

  it('按下空格会阻止浏览器默认滚动行为', () => {
    render(
      <AppShell>
        <div>Canvas Content</div>
      </AppShell>,
    );

    const event = new KeyboardEvent('keydown', {
      code: 'Space',
      key: ' ',
      bubbles: true,
      cancelable: true,
    });

    const prevented = !document.dispatchEvent(event);
    expect(prevented || event.defaultPrevented).toBe(true);
  });

  it('会在缩放 HUD 中展示固定缩放选项，并在没有选中节点时禁用聚焦按钮', () => {
    render(
      <AppShell>
        <div>Canvas Content</div>
      </AppShell>,
    );

    const focusButton = screen.getByTitle('Focus Selected Node (Shift+3)');
    expect(focusButton).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '100%' }));
    expect(screen.getByRole('menu', { name: 'Zoom presets' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '25%' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Fit' })).toBeInTheDocument();
  });
});

function TestCanvasRenderer({
  fileId,
  onMount,
  onUnmount,
}: {
  fileId: string;
  onMount: (fileId: string) => void;
  onUnmount: (fileId: string) => void;
}) {
  React.useEffect(() => {
    onMount(fileId);
    return () => {
      onUnmount(fileId);
    };
  }, [fileId, onMount, onUnmount]);

  return <div data-testid="test-canvas-renderer">{fileId}</div>;
}
