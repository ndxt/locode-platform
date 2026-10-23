// Real shell and task navigation with fixture-only data.
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, theme } from 'antd';
import { Folder } from 'lucide-react';
import { AppShell } from '@shenbi/editor-ui';
import type { TabState, FSTreeNode } from '@shenbi/editor-core';
import type { PluginContext, EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { createIssuesPlugin } from '@shenbi/editor-plugin-issues';
import { FileExplorer } from '@shenbi/editor-plugin-files';
import { ResourcePublicationBadge } from './components/ResourcePublication';
import type { ResourcePublicationTarget } from '../../locode-shell/src/locode/resource-publication';
import 'antd/dist/reset.css';
import '../../../packages/editor-ui/src/styles/editor-ui.css';

const params = new URLSearchParams(location.search);
const dark = params.get('theme') === 'dark';
const workspaceId = `issues-sidebar-e2e-${params.get('workspace') ?? 'one'}`;
document.documentElement.classList.add(dark ? 'theme-dark' : 'theme-light');
localStorage.setItem(
  `shenbi:workspace:${workspaceId}:preferences:workbench`,
  JSON.stringify({ theme: dark ? 'dark' : 'light', locale: 'zh-CN' }),
);
const layoutKey = `shenbi:workspace:${workspaceId}:layout:workbench`;
if (!localStorage.getItem(layoutKey))
  localStorage.setItem(
    layoutKey,
    JSON.stringify({
      activePrimaryPanelId: 'fixture.files',
      activityBarOrder: ['files', 'issues.activity'],
      sidebarSize: 256,
    }),
  );
const tree: FSTreeNode[] = [
  { id: 'page-1', type: 'file', fileType: 'page', name: '项目列表', path: '/项目列表.page.json' },
  { id: 'api-1', type: 'file', fileType: 'api', name: '项目查询', path: '/项目查询.api.json' },
  { id: 'api-2', type: 'file', fileType: 'api', name: '项目筛选项', path: '/项目筛选项.api.json' },
];
const initialTab: TabState = {
  kind: 'workbench',
  fileId: 'workbench:issues.list',
  fileName: '任务列表',
  viewId: 'issues.list',
  isDirty: false,
};
const issues = createIssuesPlugin();
const noop = () => {};
const files: EditorPluginManifest = {
  id: 'fixture.files',
  name: '文件',
  version: '1',
  contributes: {
    activityBarItems: [
      {
        id: 'files',
        label: '文件',
        icon: Folder,
        target: { type: 'panel', panelId: 'fixture.files' },
      },
    ],
    primaryPanels: [
      {
        id: 'fixture.files',
        label: '文件',
        render: () => (
          <FileExplorer
            tree={tree}
            activeFileId={undefined}
            readOnly
            onRefresh={noop}
            onCreateFile={noop}
            onCreateDirectory={noop}
            onDeleteNode={noop}
            onRenameNode={noop}
            onOpenFile={noop}
            renderNodeMeta={(node) => (
              <ResourcePublicationBadge
                compact
                dirty={node.id === 'api-2'}
                target={
                  {
                    fileId: node.id,
                    resourceId: node.id,
                    name: node.name,
                    fileType: node.fileType,
                    syncStatus: 'clean',
                    relatedFileIds: [node.id],
                    status: { status: 'published' },
                  } as ResourcePublicationTarget
                }
              />
            )}
          />
        ),
      },
    ],
  },
};
const plugins = [issues, files];

function Fixture() {
  const [tabs, setTabs] = useState<TabState[]>([initialTab]);
  const [activeTabId, setActiveTabId] = useState(initialTab.fileId);
  const context = useMemo<PluginContext>(
    () => ({
      backend: {
        applicationId: workspaceId,
        userCode: 'tester',
        request: (async (path: string) => {
          if (path.endsWith('/counts')) return { openCount: 2, closedCount: 1, totalCount: 3 };
          if (path.endsWith('/capabilities')) return { userCode: 'tester', canCreate: false };
          if (path.endsWith('/issues')) return { objList: [], pageDesc: { totalRows: 0 } };
          return [];
        }) as never,
      },
      commands: {
        execute: async (command, payload) => {
          if (command !== 'workbench.openView') return;
          const p = payload as {
            viewId: string;
            instanceId?: string;
            label?: string;
            params?: Record<string, unknown>;
          };
          const id = `workbench:${p.viewId}${p.instanceId ? `:${p.instanceId}` : ''}`;
          const tab = {
            kind: 'workbench',
            fileId: id,
            fileName: p.label ?? p.viewId,
            viewId: p.viewId,
            isDirty: false,
            ...(p.instanceId ? { instanceId: p.instanceId } : {}),
            ...(p.params ? { params: p.params } : {}),
          } as TabState;
          setTabs((current) =>
            current.some((item) => item.fileId === id) ? current : [...current, tab],
          );
          setActiveTabId(id);
        },
      },
    }),
    [],
  );
  return (
    <ConfigProvider theme={{ algorithm: dark ? theme.darkAlgorithm : theme.defaultAlgorithm }}>
      <div style={{ height: '100vh' }}>
        <AppShell
          workspaceId={workspaceId}
          tabs={tabs}
          activeTabId={activeTabId}
          plugins={plugins}
          pluginContext={context}
          onActivateTab={setActiveTabId}
        >
          <div>请选择文件</div>
        </AppShell>
      </div>
    </ConfigProvider>
  );
}
createRoot(document.getElementById('root')!).render(<Fixture />);
