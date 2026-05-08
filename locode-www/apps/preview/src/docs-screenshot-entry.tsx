import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import { useAntdLocale } from '@shenbi/i18n';
import { PreviewShellApp } from './App';
import { bootstrapWorkspaceLocale } from './bootstrap-locale';
import type { LocodeApplicationListItem } from '../../locode-shell/src/locode/application';

const DOCS_SCREENSHOT_WORKSPACE_ID = 'shenbi-docs-screenshots';
const DOCS_SCREENSHOT_BACKEND_APPLICATIONS_KEY = 'shenbi-docs-screenshot-backend-applications';

function getProjectId(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('id')?.trim() || 'local-docs-page-designer';
}

function getBackendApplications(): LocodeApplicationListItem[] {
  const raw = window.localStorage.getItem(DOCS_SCREENSHOT_BACKEND_APPLICATIONS_KEY);
  if (!raw) {
    return [];
  }
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function Root() {
  const antdLocale = useAntdLocale();
  const projectId = getProjectId();
  const backendApplications = getBackendApplications();

  return (
    <StrictMode>
      <ConfigProvider locale={antdLocale ?? zhCN}>
        <PreviewShellApp
          workspaceId={DOCS_SCREENSHOT_WORKSPACE_ID}
          projectId={projectId}
          urlProjectIdOverride={projectId}
          title="文档截图演示项目"
          userName="Dev docs"
          documentsUrl="/documents/"
          backendApplications={backendApplications}
        />
      </ConfigProvider>
    </StrictMode>
  );
}

async function start() {
  const container = document.getElementById('root');
  if (!container) {
    throw new Error('Root element not found');
  }

  try {
    await bootstrapWorkspaceLocale(DOCS_SCREENSHOT_WORKSPACE_ID);
  } catch {
    // Fall back to browser locale if workspace preferences are unavailable.
  }

  createRoot(container).render(<Root />);
}

void start();
