import { Select } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { appApi, serviceApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, ResourceSelectProps } from './types';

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

export default function ResourceSelect({
  topUnit,
  applicationId = '',
  sourceType,
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  value,
  ...props
}: ResourceSelectProps) {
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
    const request = applicationId
      ? appApi.listServices({
          topUnit: resolvedTopUnit,
          applicationId,
          resourceType: 'D',
          pageSize: -1,
        })
      : serviceApi.list({ topUnit: resolvedTopUnit, serviceType: sourceType, pageSize: -1 });

    request.then((response) => {
      const payload = response?.data as
        | {
            code?: number;
            data?: Array<Record<string, unknown>> | { objList?: Array<Record<string, unknown>> };
          }
        | undefined;
      const data = payload?.code === 0 ? payload.data : [];
      const rows = Array.isArray(data) ? data : (data?.objList ?? []);
      setOptions(
        rows.map((item) => ({
          ...item,
          label: String(item.serviceName ?? item.serviceId ?? ''),
          value: String(item.serviceId ?? ''),
          disabled: hasValue(disabledValues, item.serviceId),
        })),
      );
    });
  }, [applicationId, disabledKey, resolvedTopUnit, sourceType]);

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
