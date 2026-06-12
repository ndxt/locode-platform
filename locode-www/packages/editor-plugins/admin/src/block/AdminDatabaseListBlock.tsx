import { App, Select, type SelectProps } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import { createAdminLocalCache, getAdminPluginContextCacheKey } from '../admin-utils';
import type { AdminPageModule } from '../types';

interface AdminDatabaseListBlockProps
  extends Omit<
    SelectProps<string>,
    'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
  > {
  pluginContext: PluginContext;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

interface AdminDatabaseOption {
  value: string;
  label: string;
  disabled?: boolean;
  raw?: Record<string, unknown> | undefined;
}

const databaseOptionsCache = createAdminLocalCache<AdminDatabaseOption[]>();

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

function buildLabel(serviceId: string, serviceName: string): string {
  if (!serviceName) return serviceId;
  return serviceName === serviceId ? serviceName : `${serviceName}（${serviceId}）`;
}

function normalizeOptions(value: unknown): AdminDatabaseOption[] {
  return extractRows(value)
    .map((row): AdminDatabaseOption | undefined => {
      const serviceId = pickString(row, 'serviceId').trim() || pickString(row, 'resourceId').trim();
      if (!serviceId) return undefined;
      const serviceName = pickString(row, 'serviceName').trim();
      return {
        value: serviceId,
        label: buildLabel(serviceId, serviceName),
        raw: row,
      };
    })
    .filter((option): option is AdminDatabaseOption => Boolean(option));
}

function getDatabaseOptionsCacheKey(pluginContext: PluginContext): string {
  return `${getAdminPluginContextCacheKey(pluginContext)}::admin.resource.database`;
}

export function AdminDatabaseListBlock({
  pluginContext,
  value,
  onChange,
  disabledValues = [],
  placeholder = '请选择资源',
  onOpenChange,
  ...props
}: AdminDatabaseListBlockProps) {
  const { message } = App.useApp();
  const [options, setOptions] = useState<AdminDatabaseOption[]>([]);
  const [loading, setLoading] = useState(false);
  const pageModule = useMemo(
    () => getAdminPageModule('admin.resource.database') as AdminPageModule | undefined,
    [],
  );
  const loadedRef = useRef(false);
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');
  const cacheKey = useMemo(() => getDatabaseOptionsCacheKey(pluginContext), [pluginContext]);

  valueRef.current = value ?? '';

  const loadOptions = useCallback(async () => {
    if (!pageModule || loadingRef.current || loadedRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const cachedOptions = await databaseOptionsCache.getOrLoad(cacheKey, async () => {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'list', {
          page: { pageSize: -1 },
        });
        if (!result.ok) {
          throw new Error(result.reason ?? '资源列表读取失败。');
        }
        return normalizeOptions(result.data);
      });
      const currentValue = valueRef.current.trim();
      if (currentValue && !cachedOptions.some((item) => item.value === currentValue)) {
        setOptions([{ value: currentValue, label: currentValue }, ...cachedOptions]);
      } else {
        setOptions(cachedOptions);
      }
      loadedRef.current = true;
    } catch (error) {
      databaseOptionsCache.delete(cacheKey);
      void message.warning(error instanceof Error ? error.message : '资源列表读取失败。');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [cacheKey, message, pageModule, pluginContext]);

  useEffect(() => {
    loadedRef.current = false;
    setOptions([]);
  }, [pluginContext]);

  useEffect(() => {
    if (value) {
      void loadOptions();
    }
  }, [loadOptions, value]);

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
  }, [disabledValues, options, value]);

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
          void loadOptions();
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
