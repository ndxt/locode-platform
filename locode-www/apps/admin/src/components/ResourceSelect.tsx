import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { serviceApi } from '@/api';
import type { CommonSelectOption, ResourceSelectProps } from './types';

export default function ResourceSelect({
  sourceType,
  readonly = false,
  disabledOption = [],
  value,
  ...props
}: ResourceSelectProps) {
  const [options, setOptions] = useState<CommonSelectOption[]>([]);

  useEffect(() => {
    serviceApi.list({ serviceType: sourceType, pageSize: -1 }).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      if (payload?.code === 0) {
        setOptions(
          (payload.data?.objList ?? []).map((item) => ({
            label: String(item.serviceName ?? item.serviceId ?? ''),
            value: String(item.serviceId ?? ''),
            disabled: disabledOption.includes(item.serviceId),
            more: item,
          })),
        );
      }
    });
  }, [disabledOption, sourceType]);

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
