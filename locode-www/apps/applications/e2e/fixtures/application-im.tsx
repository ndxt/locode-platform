import { useState } from 'react';
import { createRoot } from 'react-dom/client';
import { MemoryRouter } from 'react-router-dom';
import { AgentChatView } from '@shenbi/locode-runtime-components';
import { readApplicationImConfig, type ApplicationImPlacement } from '@shenbi/im/config';
import { ApplicationRuntimeLayout } from '../../src/runtime/application_pages/ApplicationRuntimeLayout';

function Fixture() {
  const [page, setPage] = useState(1);
  const [applicationId, setApplicationId] = useState('app');
  const [currentUserCode, setUser] = useState('me');
  const [topUnit, setTenant] = useState('tenant');
  const [mounted, setMounted] = useState(true);
  const [clicks, setClicks] = useState(0);
  const [placement, setPlacement] = useState<ApplicationImPlacement>(
    () =>
      readApplicationImConfig({
        im: { placement: new URLSearchParams(location.search).get('placement') },
      }).placement,
  );
  return (
    <MemoryRouter>
      <ApplicationRuntimeLayout
        user={{ userCode: currentUserCode, displayName: '测试用户', loginName: 'me', raw: {} }}
        onLogout={async () => setMounted(false)}
        applicationId={applicationId}
        applicationName="即时通讯入口回归应用"
        topUnit={topUnit}
        imEnabled={mounted}
        imPlacement={placement}
      >
        <h1>业务页面 {page}</h1>
        <button
          style={{ position: 'fixed', left: 12, top: 56, zIndex: 90 }}
          onClick={() => setPage((value) => value + 1)}
        >
          切换业务页面
        </button>
        <button onClick={() => setApplicationId((value) => value + '-next')}>切换应用</button>
        <button onClick={() => setUser((value) => value + '-next')}>切换账号</button>
        <button onClick={() => setTenant((value) => value + '-next')}>切换租户</button>
        <button onClick={() => setMounted((value) => !value)}>切换 IM 挂载</button>
        <label>
          入口位置
          <select
            aria-label="入口位置"
            value={placement}
            onChange={(event) => setPlacement(event.target.value as ApplicationImPlacement)}
          >
            <option value="right-bottom">右下角</option>
            <option value="left-bottom">左下角</option>
            <option value="header">顶部栏</option>
          </select>
        </label>
        <button
          style={{ position: 'fixed', right: 60, top: 380 }}
          onClick={() => setClicks((value) => value + 1)}
        >
          业务操作 {clicks}
        </button>
        <AgentChatView
          displayMode="floating"
          position={placement === 'left-bottom' ? 'left-bottom' : 'right-bottom'}
          messages={[]}
          input=""
          onInputChange={() => {}}
          onSubmit={() => {}}
        />
      </ApplicationRuntimeLayout>
    </MemoryRouter>
  );
}

createRoot(document.getElementById('root')!).render(<Fixture />);
