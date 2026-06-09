import { App, Select } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import type {
  AdminUserOption,
  AdminUsersBlockProps,
} from '../types';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function unwrapPayload(value: unknown): unknown {
  if (isRecord(value) && Object.prototype.hasOwnProperty.call(value, 'code')) {
    return value.data;
  }
  return value;
}

function extractRows(value: unknown): Record<string, unknown>[] {
  const payload = unwrapPayload(value);
  if (Array.isArray(payload)) return payload.filter(isRecord);
  if (!isRecord(payload)) return [];
  for (const key of ['rows', 'objList', 'list', 'records', 'data']) {
    const rows = payload[key];
    if (Array.isArray(rows)) return rows.filter(isRecord);
  }
  return [];
}

function pickString(record: Record<string, unknown> | undefined, key: string): string {
  const value = record?.[key];
  return typeof value === 'string'
    ? value
    : value === undefined || value === null
      ? ''
      : String(value);
}

function normalizeUsers(value: unknown): AdminUserOption[] {
  return extractRows(value)
    .map((row): AdminUserOption | undefined => {
      const userCode = pickString(row, 'userCode').trim();
      if (!userCode) return undefined;
      const userName = pickString(row, 'userName').trim() || userCode;
      const loginName = pickString(row, 'loginName').trim();
      const label = `${userName}（${loginName || userCode}）`;
      return {
        value: userCode,
        label,
        raw: row,
      };
    })
    .filter((option): option is AdminUserOption => Boolean(option));
}

export function AdminUsersBlock({
  pluginContext,
  pageModule,
  value,
  onChange,
  disabledValues = [],
  placeholder = '请选择用户',
  onOpenChange,
  ...props
}: AdminUsersBlockProps) {
  const { message } = App.useApp();
  const [options, setOptions] = useState<AdminUserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const loadedRef = useRef(false);
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');

  valueRef.current = value ?? '';

  const loadUsers = useCallback(async () => {
    if (loadingRef.current || loadedRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const result = await invokeAdminHostAction(
        pluginContext,
        pageModule,
        'listUserOptions',
        {
          page: { pageNo: 1, pageSize: -1 },
        },
      );
      if (!result.ok) {
        void message.warning(result.reason ?? '用户列表读取失败。');
        return;
      }
      const nextOptions = normalizeUsers(result.data);
      const currentValue = valueRef.current.trim();
      if (currentValue && !nextOptions.some((item) => item.value === currentValue)) {
        nextOptions.unshift({
          value: currentValue,
          label: currentValue,
        });
      }
      setOptions(nextOptions);
      loadedRef.current = true;
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [message, pageModule, pluginContext]);

  useEffect(() => {
    if (value) {
      void loadUsers();
    }
  }, [loadUsers, value]);

  const mergedOptions = useMemo(() => {
    const disabledValueSet = new Set(disabledValues.map((item) => item.trim()).filter(Boolean));
    const currentValue = value?.trim();
    const nextOptions = options.map((item) =>
      disabledValueSet.has(item.value)
        ? { ...item, disabled: true }
        : item,
    );
    if (!currentValue) {
      return nextOptions;
    }
    if (nextOptions.some((item) => item.value === currentValue)) {
      return nextOptions;
    }
    return [
      {
        value: currentValue,
        label: currentValue,
        disabled: disabledValueSet.has(currentValue),
      },
      ...nextOptions,
    ];
  }, [disabledValues, options, value]);

  return (
    <Select<string>
      allowClear
      showSearch
      size="small"
      optionFilterProp="label"
      popupMatchSelectWidth={false}
      placeholder={placeholder}
      value={value ?? null}
      options={mergedOptions}
      loading={loading}
      onOpenChange={(open) => {
        if (open) {
          void loadUsers();
        }
        onOpenChange?.(open);
      }}
      onChange={(nextValue) => {
        onChange?.(String(nextValue ?? ''));
      }}
      {...props}
    />
  );
}
