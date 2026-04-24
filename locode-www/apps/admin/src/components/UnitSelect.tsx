import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { orgApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, UnitSelectProps } from './types';

export default function UnitSelect({
  topUnit,
  readonly = false,
  disabledOption = [],
  value,
  ...props
}: UnitSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);

  useEffect(() => {
    if (!resolvedTopUnit) return;
    orgApi.listUnit({ topUnit: resolvedTopUnit, pageSize: -1 }).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      if (payload?.code === 0) {
        setOptions(
          (payload.data?.objList ?? []).map((item) => ({
            label: String(item.unitName ?? item.unitCode ?? ''),
            value: String(item.unitCode ?? ''),
            disabled: disabledOption.includes(item.unitCode),
          })),
        );
      }
    });
  }, [disabledOption, resolvedTopUnit]);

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
