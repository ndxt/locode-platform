import { useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import { ConfigProvider } from 'antd';
import zhCN from 'antd/locale/zh_CN';
import { AgentChatView } from '@shenbi/locode-runtime-components';
import ApplicationIm from '../../../applications/src/im/ApplicationIm';

function Fixture() {
  const [page, setPage] = useState(1);
  const [applicationId, setApplicationId] = useState('app');
  const [currentUserCode, setUser] = useState('me');
  const [topUnit, setTenant] = useState('tenant');
  const [mounted, setMounted] = useState(true);
  const [clicks, setClicks] = useState(0);
  return (
    <ConfigProvider locale={zhCN}>
      <main
        style={{ padding: 16, '--locode-floating-right-bottom-offset': '68px' } as CSSProperties}
      >
        <h1>业务页面 {page}</h1>
        <button onClick={() => setPage((value) => value + 1)}>切换业务页面</button>
        <button onClick={() => setApplicationId((value) => value + '-next')}>切换应用</button>
        <button onClick={() => setUser((value) => value + '-next')}>切换账号</button>
        <button onClick={() => setTenant((value) => value + '-next')}>切换租户</button>
        <button onClick={() => setMounted((value) => !value)}>切换 IM 挂载</button>
        <button
          style={{ position: 'fixed', right: 60, top: 380 }}
          onClick={() => setClicks((value) => value + 1)}
        >
          业务操作 {clicks}
        </button>
        <AgentChatView
          displayMode="floating"
          messages={[]}
          input=""
          onInputChange={() => {}}
          onSubmit={() => {}}
        />
        {mounted && (
          <ApplicationIm
            key={`${currentUserCode}:${topUnit}`}
            applicationId={applicationId}
            currentUserCode={currentUserCode}
            topUnit={topUnit}
          />
        )}
      </main>
    </ConfigProvider>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
