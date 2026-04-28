import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { dictApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, DictListSelectProps } from './types';

const EMPTY_DISABLED: unknown[] = [];

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
}

function optionText(options: CommonSelectOption[], value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => optionText(options, item))
      .filter(Boolean)
      .join('，');
  }

  const item = options.find((next) => String(next.value) === String(value));
  return String(item?.label ?? value ?? '');
}

export default function DictListSelect({
  topUnit,
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  value,
  ...props
}: DictListSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);
  const disabledKey = useMemo(
    () => disabledOption.map((item) => String(item)).join('\u0001'),
    [disabledOption],
  );

  useEffect(() => {
    if (!resolvedTopUnit) {
      setOptions([]);
      return;
    }

    const disabledValues = disabledKey ? disabledKey.split('\u0001') : [];

    dictApi.list({ topUnit: resolvedTopUnit, pageSize: -1 }).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      const rows = payload?.code === 0 ? (payload.data?.objList ?? []) : [];
      setOptions(
        rows.map((item) => ({
          ...item,
          label: String(item.catalogName ?? item.catalogCode ?? ''),
          value: String(item.catalogCode ?? ''),
          disabled: hasValue(disabledValues, item.catalogCode),
        })),
      );
    });
  }, [disabledKey, resolvedTopUnit]);

  const text = useMemo(() => optionText(options, value), [options, value]);

  if (readonly) return <span>{text}</span>;

  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      popupMatchSelectWidth={false}
      {...props}
      value={value}
      options={options}
    />
  );
}
