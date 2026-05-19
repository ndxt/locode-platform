import { Select } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { groupApi, userApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { CommonSelectOption, UserSelectProps } from './types';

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

export default function UserSelect({
  topUnit,
  groupId = '',
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  onResult,
  value,
  loading: propsLoading,
  onOpenChange,
  ...props
}: UserSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [options, setOptions] = useState<CommonSelectOption[]>([]);
  const [loading, setLoading] = useState(false);
  const aliveRef = useRef(true);
  const loadingRef = useRef(false);
  const loadedKeyRef = useRef('');
  const onResultRef = useRef(onResult);
  const disabledKey = useMemo(
    () => disabledOption.map((item) => String(item)).join('\u0001'),
    [disabledOption],
  );
  const requestKey = `${resolvedTopUnit}::${groupId}::${disabledKey}`;
  const hasResultHandler = Boolean(onResult);

  useEffect(() => {
    onResultRef.current = onResult;
  }, [onResult]);

  useEffect(() => {
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadOptions = useCallback(async () => {
    if (!resolvedTopUnit) {
      setOptions([]);
      loadedKeyRef.current = requestKey;
      onResultRef.current?.([]);
      return;
    }

    if (loadingRef.current || loadedKeyRef.current === requestKey) return;

    const disabledValues = disabledKey ? disabledKey.split('\u0001') : [];
    const params = { topUnit: resolvedTopUnit, pageSize: -1 };
    const request = groupId ? groupApi.list({ ...params, groupId }) : userApi.list(params);

    loadingRef.current = true;
    setLoading(true);
    try {
      const response = await request;
      if (!aliveRef.current) return;

      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      const rows = payload?.code === 0 ? (payload.data?.objList ?? []) : [];
      const nextRows: Array<Record<string, unknown>> = rows.map((item) => ({
        ...item,
        label: `${String(item.userName ?? '')}（${String(item.loginName ?? '')}）`,
        disabled: hasValue(disabledValues, item.userCode),
      }));
      onResultRef.current?.(nextRows);
      setOptions(
        nextRows.map((item) => ({
          ...item,
          label: String(item.label ?? item.userCode ?? ''),
          value: String(item.userCode ?? ''),
          disabled: Boolean(item.disabled),
        })),
      );
      loadedKeyRef.current = requestKey;
    } finally {
      loadingRef.current = false;
      if (aliveRef.current) {
        setLoading(false);
      }
    }
  }, [disabledKey, groupId, requestKey, resolvedTopUnit]);

  useEffect(() => {
    setOptions([]);
    loadedKeyRef.current = '';
  }, [requestKey]);

  useEffect(() => {
    if (hasResultHandler || readonly || hasSelectValue(value)) {
      void loadOptions();
    }
  }, [hasResultHandler, loadOptions, readonly, value]);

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
