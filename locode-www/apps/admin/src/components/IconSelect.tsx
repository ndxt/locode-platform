import * as Icons from '@ant-design/icons';
import { Select, Space } from 'antd';
import type { IconSelectProps } from './types';

const iconOptions = [
  'ApiOutlined',
  'AppstoreOutlined',
  'BarsOutlined',
  'DatabaseOutlined',
  'DeploymentUnitOutlined',
  'ExperimentOutlined',
  'FileOutlined',
  'FolderOutlined',
  'HomeOutlined',
  'SettingOutlined',
  'UserOutlined',
].map((name) => ({ label: name, value: name }));

export default function IconSelect({ readonly = false, value, ...props }: IconSelectProps) {
  const Icon = (Icons as Record<string, any>)[String(value ?? '')];

  if (readonly) {
    return (
      <Space>
        {Icon ? <Icon /> : null}
        {String(value ?? '')}
      </Space>
    );
  }

  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      {...props}
      value={value}
      options={iconOptions}
      optionRender={(option) => {
        const OptionIcon = (Icons as Record<string, any>)[String(option.value ?? '')];
        return (
          <Space>
            {OptionIcon ? <OptionIcon /> : null}
            {option.label}
          </Space>
        );
      }}
    />
  );
}
