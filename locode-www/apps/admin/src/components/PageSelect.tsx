import { Select } from 'antd';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { appApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, PageSelectProps } from './types';

const EMPTY_DISABLED: unknown[] = [];

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
}

function hasSelectValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== '';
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

export default function PageSelect({
  topUnit,
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  value,
  loading: propsLoading,
  onOpenChange,
  ...props
}: PageSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const [loadedKey, setLoadedKey] = useState('');
  const disabledKey = useMemo(
    () => disabledOption.map((item) => String(item)).join('\u0001'),
    [disabledOption],
  );
  const requestKey = `${resolvedTopUnit}::${disabledKey}`;

  const loadOptions = useCallback(async () => {
    if (!resolvedTopUnit) {
      setOptions([]);
      setLoadedKey(requestKey);
      return;
    }

    if (loading || loadedKey === requestKey) return;

    const disabledValues = disabledKey ? disabledKey.split('\u0001') : [];

    setLoading(true);
    try {
      const response = await appApi.list({ topUnit: resolvedTopUnit });
      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      if (payload?.code === 0) {
        setOptions(
          (payload.data?.objList ?? []).map((item) => ({
            ...item,
            label: String(item.appName ?? item.applicationId ?? ''),
            value: String(item.applicationId ?? ''),
            disabled: hasValue(disabledValues, item.applicationId),
          })),
        );
      }
      setLoadedKey(requestKey);
    } finally {
      setLoading(false);
    }
  }, [disabledKey, loadedKey, loading, requestKey, resolvedTopUnit]);

  useEffect(() => {
    setOptions([]);
    setLoadedKey('');
  }, [requestKey]);

  useEffect(() => {
    if (readonly || hasSelectValue(value)) {
      void loadOptions();
    }
  }, [loadOptions, readonly, value]);

  const text = useMemo(() => optionText(options, value), [options, value]);

  if (readonly) return <span>{text}</span>;

  return (
    <Select
      allowClear
      showSearch
      optionFilterProp="label"
      popupMatchSelectWidth={false}
      {...props}
      loading={Boolean(propsLoading) || loading}
      value={value}
      onOpenChange={(open) => {
        if (open) void loadOptions();
        onOpenChange?.(open);
      }}
      options={options}
    />
  );
}
