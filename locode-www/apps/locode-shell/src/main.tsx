import 'antd/dist/reset.css';
import '@shenbi/locode-runtime-components/dropdown-scrollbars.css';
import { applyLocodeFavicon } from '@shenbi/editor-ui';
import { bootstrapWorkspaceLocale } from '../../preview/src/bootstrap-locale';
import { Root } from './Root';
import { resolveLocodeShellWorkspaceId } from './locode/context';
import {
  invalidateShellRootBootstrap,
  bootstrapShellRoot,
  type ShellRootBootstrapState,
} from './root-bootstrap';
applyLocodeFavicon();

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element not found');
}

const bootstrapState: ShellRootBootstrapState = import.meta.hot?.data.shellRoot ?? {
  generation: 0,
};

if (import.meta.hot) {
  import.meta.hot.data.shellRoot = bootstrapState;
  import.meta.hot.dispose(() => invalidateShellRootBootstrap(bootstrapState));
  import.meta.hot.accept();
}

void bootstrapShellRoot(
  bootstrapState,
  container,
  () => bootstrapWorkspaceLocale(resolveLocodeShellWorkspaceId(window.location.search)),
  <Root />,
);
