import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import { App, Select } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { createAdminLocalCache, getAdminPluginContextCacheKey } from '../admin-utils';
import type { AdminUserOption, AdminUsersBlockProps } from '../types';

const userOptionsCache = createAdminLocalCache<AdminUserOption[]>();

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

function getUserOptionsCacheKey(
  pluginContext: AdminUsersBlockProps['pluginContext'],
  pageModule: AdminUsersBlockProps['pageModule'],
  topUnit?: string,
): string {
  return `${getAdminPluginContextCacheKey(pluginContext)}::${pageModule.hostNamespace}::${topUnit ?? ''}`;
}

export function AdminUsersBlock({
  pluginContext,
  pageModule,
  topUnit,
  value,
  onChange,
  disabledValues = [],
  placeholder = adminText('selectUsers'),
  onOpenChange,
  invokeHostAction,
  ...props
}: AdminUsersBlockProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [options, setOptions] = useState<AdminUserOption[]>([]);
  const [loading, setLoading] = useState(false);
  const loadedRef = useRef('');
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');

  valueRef.current = value ?? '';

  const cacheKey = useMemo(
    () => getUserOptionsCacheKey(pluginContext, pageModule, topUnit),
    [locale, pageModule, pluginContext, topUnit],
  );

  const loadUsers = useCallback(async () => {
    if (loadingRef.current || loadedRef.current === cacheKey) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const nextOptions = await userOptionsCache.getOrLoad(cacheKey, async () => {
        const params = { page: { pageNo: 1, pageSize: -1 } };
        const result = invokeHostAction
          ? await invokeHostAction('listUserOptions', params)
          : await invokeAdminHostAction(pluginContext, pageModule, 'listUserOptions', params);
        if (!result.ok) {
          throw createDisplayError(() => result.reason ?? adminText('failedToLoadUsers'));
        }
        return normalizeUsers(result.data);
      });
      const currentValue = valueRef.current.trim();
      setOptions(
        currentValue && !nextOptions.some((item) => item.value === currentValue)
          ? [{ value: currentValue, label: currentValue }, ...nextOptions]
          : nextOptions,
      );
      loadedRef.current = cacheKey;
    } catch (error) {
      void message.warning(error instanceof Error ? error.message : adminText('failedToLoadUsers'));
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [cacheKey, invokeHostAction, message, pageModule, pluginContext]);

  useEffect(() => {
    loadedRef.current = '';
    setOptions([]);
  }, [cacheKey]);

  useEffect(() => {
    if (value) {
      void loadUsers();
    }
  }, [loadUsers, value]);

  const mergedOptions = useMemo(() => {
    const disabledValueSet = new Set(disabledValues.map((item) => item.trim()).filter(Boolean));
    const currentValue = value?.trim();
    const nextOptions = options.map((item) =>
      disabledValueSet.has(item.value) ? { ...item, disabled: true } : item,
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
  }, [locale, disabledValues, options, value]);

  return (
    <Select<string>
      allowClear
      showSearch
      optionFilterProp="label"
      popupMatchSelectWidth={false}
      placeholder={placeholder}
      value={value?.trim() ? value : null}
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
