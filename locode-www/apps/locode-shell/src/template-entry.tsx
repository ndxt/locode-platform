import './locode/secure-context';
import 'antd/dist/reset.css';
import '@shenbi/locode-runtime-components/dropdown-scrollbars.css';
import { App, ConfigProvider } from 'antd';
import { StrictMode, useEffect } from 'react';
import { useAntdLocale, useCurrentLocale } from '@shenbi/i18n';
import { applyLocodeFavicon } from '../../../packages/editor-ui/src/assets/branding';
import { bootstrapWorkspaceLocale } from '../../preview/src/bootstrap-locale';
import { resolveLocodeShellWorkspaceId } from './locode/context';
import {
  bootstrapShellRoot,
  invalidateShellRootBootstrap,
  type ShellRootBootstrapState,
} from './root-bootstrap';
import { TemplateCenterPage } from './TemplateCenterPage';

function TemplateRoot() {
  const locale = useCurrentLocale();
  const antdLocale = useAntdLocale();
  useEffect(() => {
    document.documentElement.lang = locale;
  }, [locale]);

  return (
    <StrictMode>
      <ConfigProvider locale={antdLocale}>
        <App>
          <TemplateCenterPage />
        </App>
      </ConfigProvider>
    </StrictMode>
  );
}

applyLocodeFavicon();
const container = document.getElementById('root');
if (!container) throw new Error('Root element not found');

const bootstrapState: ShellRootBootstrapState = import.meta.hot?.data.templateRoot ?? {
  generation: 0,
};
if (import.meta.hot) {
  import.meta.hot.data.templateRoot = bootstrapState;
  import.meta.hot.dispose(() => invalidateShellRootBootstrap(bootstrapState));
  import.meta.hot.accept();
}

void bootstrapShellRoot(
  bootstrapState,
  container,
  () => bootstrapWorkspaceLocale(resolveLocodeShellWorkspaceId()),
  <TemplateRoot />,
);
