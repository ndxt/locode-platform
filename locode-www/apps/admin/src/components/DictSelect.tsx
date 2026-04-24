import { Select } from 'antd';
import { useMemo } from 'react';
import { useStore } from '@/store';
import type { CommonSelectOption, DictSelectProps } from './types';

function optionText(options: CommonSelectOption[], value: unknown): string {
  const item = options.find((next) => String(next.value) === String(value));
  return String(item?.label ?? value ?? '');
}

export default function DictSelect({
  catalogCode = '',
  readonly = false,
  disabledOption = [],
  options,
  value,
  ...props
}: DictSelectProps) {
  const dict = useStore((state) => state.dict);
  const computedOptions = useMemo<CommonSelectOption[]>(
    () =>
      options ??
      (dict[catalogCode] ?? []).map((item) => ({
        label: item.dataValue,
        value: item.dataCode as string | number,
        color: item.color,
        disabled: disabledOption.includes(item.dataCode),
      })),
    [catalogCode, dict, disabledOption, options],
  );

  if (readonly) return <span>{optionText(computedOptions, value)}</span>;

  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      {...props}
      value={value}
      options={computedOptions}
    />
  );
}
