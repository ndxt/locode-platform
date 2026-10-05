import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import '@shenbi/locode-runtime-components/dropdown-scrollbars.css';
import './im/style.css';
import { useAntdLocale } from '@shenbi/i18n';
import { applyLocodeFavicon } from '@shenbi/editor-ui';
import { App } from './App';
import { bootstrapWorkspaceLocale } from './bootstrap-locale';
import { useWorkbenchAntdTheme } from './useWorkbenchAntdTheme';
import { resolveLocodeShellWorkspaceId } from '../../locode-shell/src/locode/context';

applyLocodeFavicon();

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element not found');
}

const rootContainer = container;

function Root() {
  const antdLocale = useAntdLocale();
  const antdTheme = useWorkbenchAntdTheme();

  return (
    <StrictMode>
      <ConfigProvider locale={antdLocale ?? zhCN} theme={antdTheme}>
        <App />
      </ConfigProvider>
    </StrictMode>
  );
}

async function start() {
  try {
    await bootstrapWorkspaceLocale(resolveLocodeShellWorkspaceId(window.location.search));
  } catch {
    // Fall back to browser locale if workspace preferences are unavailable.
  }

  createRoot(rootContainer).render(<Root />);
}

void start();
