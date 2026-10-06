import { StrictMode, useEffect } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import 'antd/dist/reset.css';
import '@shenbi/locode-runtime-components/dropdown-scrollbars.css';
import { useAntdLocale, useCurrentLocale } from '@shenbi/i18n';
import { applyLocodeFavicon } from '@shenbi/editor-ui';
import { bootstrapWorkspaceLocale } from '../../preview/src/bootstrap-locale';
import { useWorkbenchAntdTheme } from '../../preview/src/useWorkbenchAntdTheme';
import { App } from './App';
import { resolveLocodeShellWorkspaceId } from './locode/context';
applyLocodeFavicon();

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element not found');
}

function Root() {
  const antdLocale = useAntdLocale();
  const locale = useCurrentLocale();
  const antdTheme = useWorkbenchAntdTheme();

  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <StrictMode>
      <ConfigProvider locale={antdLocale} theme={antdTheme}>
        <App />
      </ConfigProvider>
    </StrictMode>
  );
}

async function start() {
  try {
    await bootstrapWorkspaceLocale(resolveLocodeShellWorkspaceId(window.location.search));
  } catch {
    // bootstrapWorkspaceLocale restores the default Chinese UI on read failure.
  }

  createRoot(container as HTMLElement).render(<Root />);
}

void start();
