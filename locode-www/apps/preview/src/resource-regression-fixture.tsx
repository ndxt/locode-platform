import { createRoot } from 'react-dom/client';
import { useMemo, useRef, useState } from 'react';
import { App as AntdApp, ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import 'antd/dist/reset.css';
import '../../../packages/editor-plugins/dictionary/src/style.css';

import { getAdminPageModule } from '@shenbi/editor-plugin-admin';
import { ProjectResourcesView } from '../../../packages/editor-plugins/dictionary/src/components/ProjectResourcesView';
import { AdminDatabaseView } from '../../../packages/editor-plugins/admin/src/components/AdminDatabaseView';
import { createResourceRegressionContext } from './features/admin/resource-regression-harness';

document.documentElement.classList.add('theme-light');

// Separate development entry. No customer API or production route is used by this fixture.
function Fixture() {
  const globalView = new URLSearchParams(location.search).get('view') === 'global';
  const [tenant, setTenant] = useState('tenant');
  const [messages, setMessages] = useState<string[]>([]);
  const generation = useRef('9007199254740993');
  const f = useMemo(
    () =>
      createResourceRegressionContext({
        topUnit: tenant,
        capture: () => generation.current,
        notify: (message) => setMessages((previous) => [...previous, message]),
        onRefresh: () => setMessages((previous) => [...previous, '文件树已刷新']),
      }),
    [tenant],
  );
  return (
    <ConfigProvider locale={zhCN}>
      <AntdApp>
        <div
          style={{
            padding: 16,
            background: '#fff',
            color: '#0f172a',
            height: '100vh',
            display: 'flex',
            flexDirection: 'column',
          }}
        >
          <h2>本地资源回归验收（模拟后端）</h2>
          <button
            onClick={() => {
              generation.current = '9007199254740994';
            }}
          >
            切换项目版本
          </button>
          <button onClick={() => setTenant('other-tenant')}>切换租户</button>
          <div aria-label="操作结果">
            {messages.map((message, index) => (
              <p key={index}>{message}</p>
            ))}
          </div>
          <div style={{ flex: 1, minHeight: 0, position: 'relative' }}>
            {globalView ? (
              <AdminDatabaseView
                viewId="admin.resource.database"
                pageModule={getAdminPageModule('admin.resource.database')!}
                pluginContext={f.context}
                runtimeContext={f.runtimeContext}
              />
            ) : (
              <ProjectResourcesView context={f.context} />
            )}
          </div>
        </div>
      </AntdApp>
    </ConfigProvider>
  );
}
if (import.meta.env.DEV) createRoot(document.getElementById('root')!).render(<Fixture />);
