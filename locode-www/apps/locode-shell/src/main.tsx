import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import { useAntdLocale } from '@shenbi/i18n';
import { bootstrapWorkspaceLocale } from '../../preview/src/bootstrap-locale';
import { App } from './App';

const LOCODE_SHELL_WORKSPACE_ID = 'shenbi-locode-shell';
const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element not found');
}

function Root() {
  const antdLocale = useAntdLocale();

  return (
    <StrictMode>
      <ConfigProvider locale={antdLocale ?? zhCN}>
        <App />
      </ConfigProvider>
    </StrictMode>
  );
}

async function start() {
  try {
    await bootstrapWorkspaceLocale(LOCODE_SHELL_WORKSPACE_ID);
  } catch {
    // Fall back to browser locale if workspace preferences are unavailable.
  }

  createRoot(container as HTMLElement).render(<Root />);
}

void start();
