import { Tabs, message } from 'antd';
import { useState } from 'react';
import { appApi } from '@/api';
import { useStore } from '@/store';
import DatabaseSetting from './database';
import DictSetting from './dict';
import I18nSetting from './i18n';
import InfoPanel from './info';
import RoleSetting from './role';
import RuleSetting from './rule';
import VersionSetting from './version';
import './style.less';
import type { DispensePayload } from '../types';

const tabs = [
  { key: 'info', label: '基本信息' },
  { key: 'database', label: '资源配置' },
  { key: 'dict', label: '字典配置' },
  { key: 'rule', label: '规则配置' },
  { key: 'role', label: '角色配置' },
  { key: 'i18n', label: '国际化' },
  { key: 'version', label: '版本控制' },
];

export default function AppSettingPage() {
  const appInfo = useStore((state) => state.appInfo);
  const [active, setActive] = useState('info');

  const dispense = async ({ resourceId, resourceType, reload }: DispensePayload): Promise<void> => {
    if (!resourceId) return;
    const response = await appApi.addDispense({
      applicationId: appInfo.applicationId,
      resourceId,
      resourceType,
    });
    const payload = response?.data as { code?: number; message?: string } | undefined;
    if (payload?.code === 0) {
      message.success('引入成功');
      await reload();
    }
  };

  return (
    <div className="app_setting_page panel_div">
      <Tabs activeKey={active} items={tabs} onChange={setActive} />
      {active === 'info' ? <InfoPanel /> : null}
      {active === 'database' ? (
        <DatabaseSetting onDispense={(payload) => void dispense(payload)} />
      ) : null}
      {active === 'dict' ? <DictSetting onDispense={(payload) => void dispense(payload)} /> : null}
      {active === 'rule' ? <RuleSetting onDispense={(payload) => void dispense(payload)} /> : null}
      {active === 'role' ? <RoleSetting /> : null}
      {active === 'i18n' ? <I18nSetting /> : null}
      {active === 'version' ? <VersionSetting /> : null}
    </div>
  );
}
