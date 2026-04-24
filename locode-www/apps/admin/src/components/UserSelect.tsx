import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { userApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, UserSelectProps } from './types';

export default function UserSelect({
  topUnit,
  readonly = false,
  disabledOption = [],
  onResult,
  value,
  ...props
}: UserSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);

  useEffect(() => {
    if (!resolvedTopUnit) return;
    userApi.list({ topUnit: resolvedTopUnit, pageSize: -1 }).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      const rows = payload?.code === 0 ? (payload.data?.objList ?? []) : [];
      onResult?.(rows);
      setOptions(
        rows.map((item) => ({
          label: `${String(item.userName ?? '')}（${String(item.loginName ?? item.userCode ?? '')}）`,
          value: String(item.userCode ?? ''),
          disabled: disabledOption.includes(item.userCode),
        })),
      );
    });
  }, [disabledOption, onResult, resolvedTopUnit]);

  const label = useMemo(
    () => options.find((item) => String(item.value) === String(value))?.label,
    [options, value],
  );

  if (readonly) return <span>{label ?? String(value ?? '')}</span>;

  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      {...props}
      value={value}
      options={options}
    />
  );
}
