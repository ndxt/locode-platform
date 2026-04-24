import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { ruleApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, RuleSelectProps } from './types';

export default function RuleSelect({
  topUnit,
  readonly = false,
  disabledOption = [],
  value,
  ...props
}: RuleSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);

  useEffect(() => {
    ruleApi.listAll({ topUnit: resolvedTopUnit }).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: Array<Record<string, unknown>> }
        | undefined;
      if (payload?.code === 0) {
        setOptions(
          (payload.data ?? []).map((item) => ({
            label: String(item.ruleName ?? item.ruleId ?? ''),
            value: String(item.ruleId ?? ''),
            disabled: disabledOption.includes(item.ruleId),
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
