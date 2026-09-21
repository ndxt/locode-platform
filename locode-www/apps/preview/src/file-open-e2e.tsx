// Production core, tabs and file explorer with network-controlled fixture documents.
import React, { useEffect, useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, theme } from 'antd';
import { FolderOpen } from 'lucide-react';
import {
  createEditor,
  TabManager,
  isFileTabUnavailable,
  type FSTreeNode,
  type VirtualFileSystemAdapter,
} from '@shenbi/editor-core';
import { AppShell } from '@shenbi/editor-ui';
import { FileExplorer } from '@shenbi/editor-plugin-files';
import { defineEditorPlugin, type PluginContext } from '@shenbi/editor-plugin-api';
import { waitForFileOpenPaint } from './utils/wait-for-file-open-paint';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';

const dark = new URLSearchParams(location.search).get('theme') === 'dark';
const workspaceId = `file-open-e2e-${dark ? 'dark' : 'light'}`;
localStorage.setItem(
  `shenbi:workspace:${workspaceId}:preferences:workbench`,
  JSON.stringify({ theme: dark ? 'dark' : 'light', locale: 'zh-CN' }),
);
localStorage.setItem(
  `shenbi:workspace:${workspaceId}:layout:workbench`,
  JSON.stringify({ activePrimaryPanelId: 'files', sidebarSize: 240, showInspector: false }),
);
const initialTree: FSTreeNode[] = [
  { id: 'page', name: '订单列表', type: 'file', fileType: 'page', path: '/orders.page.json' },
  { id: 'other', name: '订单详情', type: 'file', fileType: 'page', path: '/detail.page.json' },
  ...(['G', 'P', 'U', 'D'] as const).map((method) => ({
    id: method,
    name: `接口 ${method}`,
    type: 'file' as const,
    fileType: 'api' as const,
    apiTaskType: method,
    path: `/${method}.api.json`,
  })),
];
const tabManager = new TabManager();
const vfs = {
  getNode: async (_project: string, id: string) => initialTree.find((node) => node.id === id),
  readFile: async (_project: string, id: string) => {
    const response = await fetch(`/__file_open__/${id}`);
    if (!response.ok) throw new Error('网络不可用，请重试');
    return response.json();
  },
} as unknown as VirtualFileSystemAdapter;
const editor = createEditor({
  tabManager,
  vfs,
  projectId: workspaceId,
  beforeFileLoad: waitForFileOpenPaint,
});
const run = (id: string, args?: unknown) =>
  editor.commands.execute(id, args).catch(() => undefined);

function Explorer() {
  const [tabs, setTabs] = useState(tabManager.getSnapshot());
  const [tree, setTree] = useState(initialTree);
  useEffect(() => tabManager.subscribe(setTabs), []);
  return (
    <FileExplorer
      tree={tree}
      activeFileId={tabs.activeTabId}
      onOpenFile={(fileId, node) => {
        void run('tab.open', { ...node, fileId, preview: false });
      }}
      onRenameNode={(id, name) => {
        initialTree.find((node) => node.id === id)!.name = name;
        setTree([...initialTree]);
        tabManager.updateTab(id, { fileName: name });
      }}
      onCreateFile={() => {}}
      onCreateDirectory={() => {}}
      onDeleteNode={() => {}}
      onRefresh={() => {}}
    />
  );
}
const plugins = [
  defineEditorPlugin({
    id: 'fixture.files',
    name: 'Files',
    contributes: {
      activityBarItems: [
        {
          id: 'files',
          label: '文件',
          icon: FolderOpen,
          target: { type: 'panel', panelId: 'files' },
          active: true,
        },
      ],
      primaryPanels: [{ id: 'files', label: '文件', render: () => <Explorer /> }],
      canvasRenderers: [
        {
          id: 'fixture.document',
          fileTypes: ['page', 'api'],
          render: ({ file }) => (
            <div
              data-testid="loaded-document"
              style={{ padding: 32, color: 'var(--text-primary)' }}
            >
              <h2>{file.name}</h2>
              <pre>
                {JSON.stringify(editor.sessions.getSession(file.id!)?.workingContent, null, 2)}
              </pre>
            </div>
          ),
        },
      ],
    },
  }),
];
function Fixture() {
  const [tabs, setTabs] = useState(tabManager.getSnapshot());
  useEffect(() => tabManager.subscribe(setTabs), []);
  const context = useMemo(
    () =>
      ({ commands: { execute: (id: string, args?: unknown) => run(id, args) } }) as PluginContext,
    [],
  );
  const active = tabs.tabs.find((tab) => tab.fileId === tabs.activeTabId);
  return (
    <ConfigProvider theme={{ algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
      <div style={{ height: '100vh' }}>
        <AppShell
          children={null}
          workspaceId={workspaceId}
          tabs={tabs.tabs}
          activeTabId={tabs.activeTabId}
          plugins={plugins}
          pluginContext={context}
          getRendererContent={(id) => editor.sessions.getSession(id)?.workingContent}
          onActivateTab={(fileId) => void run('tab.activate', { fileId })}
          onCloseTab={(fileId) => void run('tab.close', { fileId })}
          toolbarExtra={
            <button disabled={!active || isFileTabUnavailable(active)} aria-label="保存草稿">
              保存草稿
            </button>
          }
        />
      </div>
    </ConfigProvider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
