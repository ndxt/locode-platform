// 非安全上下文（HTTP + 局域网 IP）crypto.randomUUID 降级，必须先于其他模块执行
import '../../locode-shell/src/locode/secure-context';
import { createRoot } from 'react-dom/client';
import { createBrowserRouter, RouterProvider } from 'react-router-dom';
import 'antd/dist/reset.css';
import '@shenbi/locode-runtime-components/dropdown-scrollbars.css';
import 'antd-mobile/es/global';
import './styles.css';
import { App, consumeRuntimeAuthHandoff } from './App';
import { runtimePublicBase } from './runtime/entry-path';
import {
  ApplicationsLocaleProvider,
  bootstrapApplicationsLocale,
  configureApplicationsAntdStaticMethods,
} from './locale';
import { waitForNativeShellSession } from './shell-session';

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element not found');
}

consumeRuntimeAuthHandoff();

void waitForNativeShellSession()
  .then(() => bootstrapApplicationsLocale())
  .then(() => {
    configureApplicationsAntdStaticMethods();
    createRoot(container).render(
      <ApplicationsLocaleProvider>
        <RouterProvider
          router={createBrowserRouter([{ path: '*', element: <App /> }], {
            basename: runtimePublicBase(),
          })}
        />
      </ApplicationsLocaleProvider>,
    );
  });
