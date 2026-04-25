import { Tabs } from 'antd';
import { useEffect, useState } from 'react';
import { getCache, setCache } from '@/utils';
import DdeList from './dde';
import FlowList from './flow';
import PageList from './page';
import './style.less';
import type { DevelopMode } from '../types';

export default function AppDevelopPage() {
  const [active, setActive] = useState<DevelopMode>('page');

  useEffect(() => {
    const cache = getCache<{ modeTab?: string }>('appState') ?? {};
    setActive(
      ['page', 'dde', 'flow'].includes(String(cache.modeTab))
        ? (cache.modeTab as DevelopMode)
        : 'page',
    );
  }, []);

  const renderActive = () => {
    if (active === 'dde') return <DdeList />;
    if (active === 'flow') return <FlowList />;
    return <PageList />;
  };

  return (
    <div className="app_develop_page panel_div">
      <Tabs
        activeKey={active}
        items={[
          { key: 'page', label: '页面' },
          { key: 'dde', label: '接口' },
          { key: 'flow', label: '流程' },
        ]}
        onChange={(key) => {
          setActive(key as DevelopMode);
          setCache('appState', { modeTab: key });
        }}
      />
      {renderActive()}
    </div>
  );
}
