import { Tabs } from 'antd';
import { useEffect, useState } from 'react';
import { getCache, setCache } from '@/utils';
import DdeList from './dde';
import PageList from './page';
import './style.less';

export default function AppDevelopPage() {
  const [active, setActive] = useState('page');

  useEffect(() => {
    const cache = getCache<{ modeTab?: string }>('appState') ?? {};
    setActive(cache.modeTab === 'dde' ? 'dde' : 'page');
  }, []);

  return (
    <div className="app_develop_page panel_div">
      <Tabs
        activeKey={active}
        items={[
          { key: 'page', label: '页面' },
          { key: 'dde', label: '接口' },
        ]}
        onChange={(key) => {
          setActive(key);
          setCache('appState', { modeTab: key });
        }}
      />
      {active === 'page' ? <PageList /> : <DdeList />}
    </div>
  );
}
