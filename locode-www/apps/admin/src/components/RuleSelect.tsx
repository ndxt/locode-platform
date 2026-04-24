import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { ruleApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, RuleSelectProps } from './types';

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

export default function RuleSelect({
  topUnit,
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  value,
  ...props
}: RuleSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);

  useEffect(() => {
    if (!resolvedTopUnit) {
      setOptions([]);
      return;
    }

    ruleApi.listAll({ topUnit: resolvedTopUnit }).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: Array<Record<string, unknown>> }
        | undefined;
      if (payload?.code === 0) {
        setOptions(
          (payload.data ?? []).map((item) => ({
            ...item,
            label: String(item.ruleName ?? item.ruleId ?? ''),
            value: String(item.ruleId ?? ''),
            disabled: hasValue(disabledOption, item.ruleId),
          })),
        );
      }
    });
  }, [disabledOption, resolvedTopUnit]);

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
