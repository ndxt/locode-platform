import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import { IndexedDBFileSystemAdapter, type FileTabState } from '@shenbi/editor-core';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { createLocodeAgentPlugin } from '@shenbi/editor-plugin-agent';
import { AppShell, CodexMcpSetupButton, LocalWorkspacePersistenceAdapter } from '@shenbi/editor-ui';
import '@local/claude-code-agent-web-ui/styles.css';
import '../../../vendor/claude-lib/packages/locode-bridge/src/styles.css';
import './ai-auxiliary-panel-e2e.css';
import { personalModelsIntegration } from './features/personal-models/personal-models';

const DEFAULT_WORKSPACE_ID = 'ai-auxiliary-panel-e2e';

function readWorkspaceId(): string {
  const requested = new URLSearchParams(window.location.search).get('workspace')?.trim();
  return requested || DEFAULT_WORKSPACE_ID;
}

function createCanvasPlugin() {
  return defineEditorPlugin({
    id: 'preview.ai-auxiliary-panel-e2e-canvas',
    name: 'AI Auxiliary Panel E2E Canvas',
    contributes: {
      canvasRenderers: [
        {
          id: 'preview.ai-auxiliary-panel-e2e-canvas-renderer',
          docTypes: ['api'],
          render: () => (
            <main className="ai-auxiliary-panel-e2e__canvas" data-testid="workspace-canvas">
              <div className="ai-auxiliary-panel-e2e__canvas-card">
                <strong>Preview 工作区画布</strong>
                <span>浮动 AI Agents 后，画布应立即收回右侧宽度。</span>
              </div>
            </main>
          ),
        },
      ],
    },
  });
}

const canvasTab: FileTabState = {
  kind: 'file',
  fileId: 'ai-auxiliary-panel-e2e-canvas',
  filePath: '/ai-auxiliary-panel-e2e.api.json',
  docType: 'api',
  fileName: 'AI 浮窗验收画布',
  isDirty: false,
};

async function start(): Promise<void> {
  const container = document.getElementById('root');
  if (!container) throw new Error('Root element not found');

  const workspaceId = readWorkspaceId();
  const query = new URLSearchParams(window.location.search);
  const workspaceReady = query.get('ready') !== '0';
  const vfs = new IndexedDBFileSystemAdapter({ scopeKey: `e2e-${workspaceId}` });
  await vfs.initialize(workspaceId);

  const aiAgentsPlugin = createLocodeAgentPlugin({
    vfs,
    getProjectId: () => workspaceId,
    getProjectName: () => 'AI 浮窗验收项目',
    getLocodeContext: () => ({
      applicationId: workspaceId,
      topUnit: 'ai-auxiliary-panel-e2e-tenant',
      userCode: 'ai-auxiliary-panel-e2e-user',
    }),
    isWorkspaceReady: () => workspaceReady,
    ...(query.get('personal') === '1' ? { personalModels: personalModelsIntegration } : {}),
    headerTrailingActionSlot: (
      <CodexMcpSetupButton onClick={() => undefined} className="icon-button subtle-button" />
    ),
  });
  const persistenceAdapter = new LocalWorkspacePersistenceAdapter(window.localStorage);

  createRoot(container).render(
    <StrictMode>
      <ConfigProvider locale={zhCN}>
        <AppShell
          workspaceId={workspaceId}
          title="AI Agents 浮窗验收"
          tabs={[canvasTab]}
          activeTabId={canvasTab.fileId}
          plugins={[createCanvasPlugin(), aiAgentsPlugin]}
          persistenceAdapter={persistenceAdapter}
          getRendererContent={() => ({
            id: canvasTab.fileId,
            name: canvasTab.fileName,
            type: 'api-gateway',
            nodes: [],
            edges: [],
          })}
        >
          <div />
        </AppShell>
      </ConfigProvider>
    </StrictMode>,
  );
}

void start();
