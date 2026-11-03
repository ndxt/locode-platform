// Production file-tree routing, document creation and ER UI over an isolated HTTP VFS.
import { useMemo, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { createEditor, TabManager, type VirtualFileSystemAdapter } from '@shenbi/editor-core';
import { FileExplorer } from '@shenbi/editor-plugin-files';
import type { CanvasRendererRenderContext, PluginContext } from '@shenbi/editor-plugin-api';
import type { PageSchema } from '@shenbi/schema';
import { useWorkspaceHost } from '../../../packages/editor-ui/src/hooks/useWorkspaceHost';
import { DatabaseGroupPanel } from '../../../packages/editor-plugins/database-er/src/panels/DatabaseGroupPanel';
import {
  createLocodeTableDesignDocumentEntry,
  openLocodeDatabaseResourceDraft,
  type LocodeDatabaseCommandContext,
} from '../../locode-shell/src/locode/database-resource-host';
import { createLocodeDatabaseResourceApi } from '../../locode-shell/src/locode/database-resources';
import type { LocodeApiClient } from '../../locode-shell/src/locode/client';
import { ErConsoleFixture } from './er-console-fixture';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';

const projectId = 'isolated-table-design-creation';
const emptyPage = (): PageSchema => ({ id: 'empty', name: 'empty', body: [] });
async function http(path: string, options?: { method?: string; body?: unknown }) {
  const response = await fetch(`/__er_create__/${path}`, {
    method: options?.method ?? 'GET',
    headers: { 'Content-Type': 'application/json' },
    ...(options?.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
  });
  if (!response.ok) throw new Error(await response.text());
  return response.json();
}
const vfs = {
  initialize: async () => {},
  listTree: () => http('nodes'),
  getNode: (_project: string, id: string) => http(`nodes/${id}`),
  getNodeByPath: async () => undefined,
  readFile: (_project: string, id: string) => http(`files/${id}`),
  createFile: (
    _project: string,
    parentId: string | null,
    name: string,
    docType: string,
    content: unknown,
  ) => http('files', { method: 'POST', body: { parentId, name, docType, content } }),
} as unknown as VirtualFileSystemAdapter;
const tabManager = new TabManager();
const editor = createEditor({ projectId, vfs, tabManager });
const api = createLocodeDatabaseResourceApi({
  request: (path: string, options?: { method?: string; body?: unknown }) =>
    http(`api${path}`, options),
} as unknown as LocodeApiClient);
const notifications = { warning: () => {}, error: () => {}, success: () => {} };

function Fixture() {
  const [notice, setNotice] = useState('');
  const [calls, setCalls] = useState<string[]>([]);
  const commandContext = useRef<LocodeDatabaseCommandContext>({ applicationId: projectId });
  const hostCommands = useMemo(
    () => ({
      has: (id: string) => id === 'locode.database.createTableDesignDocument',
      execute: async (id: string, payload?: unknown): Promise<unknown> => {
        setCalls((previous) => [...previous, id]);
        if (id === 'locode.database.createTableDesignDocument')
          return createLocodeTableDesignDocumentEntry(
            commandContext.current,
            payload as { docName: string; parentId?: string | null },
          );
        if (id === 'locode.database.openResourceDraft')
          return openLocodeDatabaseResourceDraft(
            commandContext.current,
            api,
            payload as { fileId: string },
          );
        if (id === 'locode.database.listFieldTypeLabels') return {};
        return editor.commands.execute(id, payload);
      },
    }),
    [],
  );
  const workspace = useWorkspaceHost({
    appMode: 'shell',
    activeProjectId: projectId,
    activeScenarioSnapshot: { schema: emptyPage(), isDirty: false, canUndo: false, canRedo: false },
    fileEditor: editor,
    shellSnapshot: { schema: emptyPage(), isDirty: false, canUndo: false, canRedo: false },
    tabManager,
    vfs,
    createEmptySchema: emptyPage,
    messages: {
      promptEnterFileName: '文件名',
      promptConfirmClose: '关闭文件？',
      toolbarUntitled: '未命名',
      generationLockReasonFallback: '只读',
      statusNoActiveFile: '未打开文件',
      statusUnsavedShort: '未保存',
      statusSavingShort: '保存中',
      statusAutoSaved: '已保存',
      statusSavedShort: '已保存',
    },
    notifications: { ...notifications, error: setNotice, warning: setNotice },
    hostCommands,
  });
  commandContext.current = {
    applicationId: projectId,
    ...(workspace.filesystemService ? { filesystem: workspace.filesystemService } : {}),
    openTab: async (fileId) => {
      await editor.commands.execute('tab.open', { fileId });
    },
  };
  const active = workspace.tabSnapshot.tabs.find(
    (tab) => tab.fileId === workspace.tabSnapshot.activeTabId,
  );
  const pluginContext = useMemo(
    () =>
      ({
        commands: hostCommands,
        storage: { filesystem: workspace.filesystemService },
        notifications: { ...notifications, error: setNotice, warning: setNotice },
      }) as unknown as PluginContext,
    [hostCommands, workspace.filesystemService],
  );
  const content = active && editor.sessions.getSession(active.fileId)?.workingContent;
  const context = useMemo(
    () =>
      active && content
        ? ({
            file: { id: active.fileId, name: active.fileName, type: 'tableDesign' },
            content,
            environment: { pluginContext },
            surface: {},
            canvasHost: { selection: {}, editing: {}, overlay: {}, interaction: {} },
            document: {
              markDirty: () => {},
              replaceDocument: () => {},
              reportUndoRedoState: () => {},
              onSaveRequest: () => () => {},
              onUndoRequest: () => () => {},
              onRedoRequest: () => () => {},
            },
          } as unknown as CanvasRendererRenderContext)
        : undefined,
    [active?.fileId, active?.fileName, content, pluginContext],
  );
  return (
    <ConfigProvider locale={zhCN}>
      <output data-testid="er-create-calls" hidden>
        {JSON.stringify(calls)}
      </output>
      <div role="status">{notice}</div>
      <div style={{ height: '96vh', display: 'flex' }}>
        <div style={{ width: 280 }}>
          <FileExplorer
            tree={workspace.fsTree}
            activeFileId={active?.fileId}
            onCreateFile={workspace.handleCreateFile}
            onCreateDirectory={workspace.handleCreateDirectory}
            onOpenFile={workspace.handleOpenFileFromTree}
            onDeleteNode={workspace.handleDeleteNode}
            onRenameNode={workspace.handleRenameNode}
            onRefresh={workspace.refreshFsTree}
          />
        </div>
        {context && (
          <>
            <div style={{ width: 220 }}>
              <DatabaseGroupPanel
                context={{
                  file: context.file,
                  selection: {},
                  commands: {},
                  environment: context.environment,
                }}
              />
            </div>
            <div style={{ flex: 1, minWidth: 0 }}>
              <ErConsoleFixture context={context} />
            </div>
          </>
        )}
      </div>
    </ConfigProvider>
  );
}
document.documentElement.classList.add('theme-light');
createRoot(document.getElementById('root')!).render(<Fixture />);
