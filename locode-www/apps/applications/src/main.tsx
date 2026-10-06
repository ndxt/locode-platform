import { createRoot } from 'react-dom/client';
import { HashRouter } from 'react-router-dom';
import 'antd/dist/reset.css';
import '@shenbi/locode-runtime-components/dropdown-scrollbars.css';
import 'antd-mobile/es/global';
import './styles.css';
import { App } from './App';
import { ApplicationsLocaleProvider, bootstrapApplicationsLocale } from './locale';

const container = document.getElementById('root');

if (!container) {
  throw new Error('Root element not found');
}

void bootstrapApplicationsLocale().then(() => {
  createRoot(container).render(
    <ApplicationsLocaleProvider>
      <HashRouter>
        <App />
      </HashRouter>
    </ApplicationsLocaleProvider>,
  );
});
