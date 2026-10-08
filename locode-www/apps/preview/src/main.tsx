// 非安全上下文（HTTP + 局域网 IP）crypto.randomUUID 降级，必须先于其他模块执行
import '../../locode-shell/src/locode/secure-context';
import { previewText, usePreviewLocale } from './frontend-i18n';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import 'antd/dist/reset.css';
import '@shenbi/locode-runtime-components/dropdown-scrollbars.css';
import './im/style.css';
import { useAntdLocale, useCurrentLocale } from '@shenbi/i18n';
import { useEffect } from 'react';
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
  usePreviewLocale();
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

  createRoot(rootContainer).render(<Root />);
}

void start();
