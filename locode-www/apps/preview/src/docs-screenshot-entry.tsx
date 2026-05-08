import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import { useAntdLocale } from '@shenbi/i18n';
import { PreviewShellApp } from './App';
import { bootstrapWorkspaceLocale } from './bootstrap-locale';

const DOCS_SCREENSHOT_WORKSPACE_ID = 'shenbi-docs-screenshots';

function getProjectId(): string {
  const params = new URLSearchParams(window.location.search);
  return params.get('id')?.trim() || 'local-docs-page-designer';
}

function Root() {
  const antdLocale = useAntdLocale();
  const projectId = getProjectId();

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
