import * as Icons from '@ant-design/icons';
import { Select, Space } from 'antd';
import { useMemo, useState, type ComponentType, type MouseEvent } from 'react';
import type { IconSelectProps } from './types';

const iconNames = Object.keys(Icons).filter((key) => key.endsWith('Outlined'));
const iconOptions = iconNames.map((name) => ({ label: name, value: name }));

function getIcon(name: unknown) {
  return (Icons as unknown as Record<string, ComponentType<any>>)[String(name ?? '')];
}

export default function IconSelect({
  readonly = false,
  value,
  onChange,
  onSelect,
  ...props
}: IconSelectProps) {
  const [open, setOpen] = useState(false);
  const [keyword, setKeyword] = useState('');
  const [internalValue, setInternalValue] = useState(value);
  const selectedValue = value ?? internalValue;
  const SelectedIcon = getIcon(selectedValue);
  const filteredIcons = useMemo(
    () => iconNames.filter((name) => name.toLowerCase().includes(keyword.toLowerCase())),
    [keyword],
  );

  const selectIcon = (name: string): void => {
    const option = { label: name, value: name };
    setInternalValue(name);
    setOpen(false);
    onChange?.(name, option as any);
    onSelect?.(name, option as any);
  };

  if (readonly) {
    return (
      <Space>
        {SelectedIcon ? <SelectedIcon /> : null}
        {String(selectedValue ?? '')}
      </Space>
    );
  }

  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      open={open}
      popupMatchSelectWidth={false}
      suffixIcon={SelectedIcon ? <SelectedIcon className="icon_select__suffix" /> : undefined}
      {...props}
      value={selectedValue}
      options={iconOptions}
      onOpenChange={setOpen}
      onSearch={setKeyword}
      onChange={(nextValue, option) => {
        setInternalValue(nextValue);
        onChange?.(nextValue, option);
      }}
      popupRender={() => (
        <div className="icon_select">
          {filteredIcons.map((name) => {
            const Icon = getIcon(name);
            return Icon ? (
              <Icon
                key={name}
                className={name === selectedValue ? 'on' : ''}
                title={name}
                onMouseDown={(event: MouseEvent) => event.preventDefault()}
                onClick={() => selectIcon(name)}
              />
            ) : null;
          })}
        </div>
      )}
    />
  );
}
