// Real shell and plugins, with fixture-only data and execution (no business service writes).
import { useMemo, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider, theme } from 'antd';
import { BugPlay, Folder } from 'lucide-react';
import { AppShell } from '@shenbi/editor-ui';
import type { TabState, FSTreeNode } from '@shenbi/editor-core';
import type { PluginContext, EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { createIssuesPlugin } from '@shenbi/editor-plugin-issues';
import { createTestCenterInstance, type TestCaseDraft } from '@shenbi/editor-plugin-test-center';
import { createApplicationMapPlugin } from '@shenbi/editor-plugin-application-map';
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
      activePrimaryPanelId: 'application-map',
      activityBarOrder: ['sitemap', 'debug', 'mcp-activity', 'issues.activity'],
      sidebarSize: 256,
    }),
  );
const tree: FSTreeNode[] = [
  { id: 'page-1', type: 'file', fileType: 'page', name: '项目列表', path: '/项目列表.page.json' },
  { id: 'api-1', type: 'file', fileType: 'api', name: '项目查询', path: '/项目查询.api.json' },
  { id: 'api-2', type: 'file', fileType: 'api', name: '项目筛选项', path: '/项目筛选项.api.json' },
];
const cases: TestCaseDraft[] = [1, 2].map((n) => ({
  caseId: `case-${n}`,
  name: `查询验收 ${n}`,
  targetFileId: 'api-1',
  targetFileType: 'api',
  enabled: true,
  source: 'manual',
  tags: [],
  content: { kind: 'api', method: 'GET', executionMode: 'remoteDebug', expected: { status: 200 } },
}));
const docs: Record<string, Record<string, unknown>> = {
  'api-1': { id: 'api-1', type: 'api-gateway', nodes: [], edges: [], tests: cases },
  'api-2': { id: 'api-2', type: 'api-gateway', nodes: [], edges: [], tests: [] },
  'page-1': {
    id: 'page-1',
    name: '项目列表',
    body: { id: 'root', component: 'Container' },
    tests: [],
  },
};
const initialTab: TabState = {
  kind: 'workbench',
  fileId: 'workbench:test-center:api-1',
  fileName: '项目查询 · 用例',
  viewId: 'test-center',
  instanceId: 'api-1',
  isDirty: false,
  params: {
    targetFileId: 'api-1',
    targetFileType: 'api',
    targetName: '项目查询',
    targetPath: '/项目查询.api.json',
  },
};
const instance = createTestCenterInstance({ embeddedInPanel: 'issues' });
const issues = createIssuesPlugin({
  relatedViewIds: ['test-center'],
  secondarySection: {
    id: 'test-center',
    label: '测试中心',
    icon: <BugPlay size={14} />,
    render: instance.renderSidebar,
  },
});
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
const plugins = [
  createApplicationMapPlugin({ showWorkbench: false }),
  instance.plugin,
  issues,
  files,
];

function Fixture() {
  const [tabs, setTabs] = useState<TabState[]>([initialTab]);
  const [activeTabId, setActiveTabId] = useState(initialTab.fileId);
  const context = useMemo<PluginContext>(
    () => ({
      backend: {
        applicationId: workspaceId,
        userCode: 'tester',
        request: (async (path: string, options?: { method?: string; body?: unknown }) => {
          if (path.endsWith('/counts')) return { openCount: 2, closedCount: 1, totalCount: 3 };
          if (path.endsWith('/capabilities')) return { userCode: 'tester', canCreate: false };
          if (path.endsWith('/issues')) return { objList: [], pageDesc: { totalRows: 0 } };
          if (path.startsWith('/dde/info/draft/'))
            return { schemaProps: { gatewayEditorDocument: docs[path.split('/').pop()!] } };
          if (path.startsWith('/page/info/draft/')) return { pageDefine: docs['page-1'] };
          if (path.includes('testStats'))
            return {
              version: 1,
              targets: {
                'api-1': { total: 2, enabled: 2, passed: 0, failed: 0, skipped: 0, notRun: 2 },
              },
            };
          if (path === '/dde/info/draft' && options?.body) return options.body;
          return [];
        }) as never,
      },
      filesystem: {
        createFile: async () => {
          throw new Error('Fixture is read-only');
        },
        deleteFile: async () => {
          throw new Error('Fixture is read-only');
        },
        listTree: async () => tree,
        readFile: async (id) => docs[id]!,
        writeFile: async (id, content) => {
          docs[id] = content as Record<string, unknown>;
        },
        executeFile: async () =>
          (await fetch('/__sidebar_fixture__/execute', { method: 'POST' })).json(),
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
