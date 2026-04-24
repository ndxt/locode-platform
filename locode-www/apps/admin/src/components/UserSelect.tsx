import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { groupApi, userApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, UserSelectProps } from './types';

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

export default function UserSelect({
  topUnit,
  groupId = '',
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  onResult,
  value,
  ...props
}: UserSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);

  useEffect(() => {
    if (!resolvedTopUnit) {
      setOptions([]);
      onResult?.([]);
      return;
    }

    const params = { topUnit: resolvedTopUnit, pageSize: -1 };
    const request = groupId ? groupApi.list({ ...params, groupId }) : userApi.list(params);

    request.then((response) => {
      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      const rows = payload?.code === 0 ? (payload.data?.objList ?? []) : [];
      const nextRows: Array<Record<string, unknown>> = rows.map((item) => ({
        ...item,
        label: `${String(item.userName ?? '')}（${String(item.loginName ?? '')}）`,
        disabled: hasValue(disabledOption, item.userCode),
      }));
      onResult?.(nextRows);
      setOptions(
        nextRows.map((item) => ({
          ...item,
          label: String(item.label ?? item.userCode ?? ''),
          value: String(item.userCode ?? ''),
          disabled: Boolean(item.disabled),
        })),
      );
    });
  }, [disabledOption, groupId, onResult, resolvedTopUnit]);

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
