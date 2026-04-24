import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { powerApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, RoleSelectProps } from './types';

export default function RoleSelect({
  topUnit,
  applicationId,
  readonly = false,
  disabledOption = [],
  banDefault = false,
  value,
  ...props
}: RoleSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);

  useEffect(() => {
    const request = applicationId
      ? powerApi.listAppRole({ applicationId })
      : powerApi.listRole({ topUnit: resolvedTopUnit }, banDefault);
    request.then((response) => {
      const payload = response?.data as
        | { code?: number; data?: Array<Record<string, unknown>> }
        | undefined;
      if (payload?.code === 0) {
        setOptions(
          (payload.data ?? []).map((item) => ({
            label: String(item.roleName ?? item.roleCode ?? ''),
            value: String(item.roleCode ?? ''),
            disabled: disabledOption.includes(item.roleCode),
          })),
        );
      }
    });
  }, [applicationId, banDefault, disabledOption, resolvedTopUnit]);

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
