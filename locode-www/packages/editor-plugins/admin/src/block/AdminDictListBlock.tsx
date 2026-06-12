import { App, Select, type SelectProps } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import { createAdminLocalCache, getAdminPluginContextCacheKey } from '../admin-utils';
import type { AdminPageModule } from '../types';

interface AdminDictListBlockProps
  extends Omit<
    SelectProps<string>,
    'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
  > {
  pluginContext: PluginContext;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

interface AdminDictListOption {
  value: string;
  label: string;
  disabled?: boolean;
  raw?: Record<string, unknown> | undefined;
}

const dictListOptionsCache = createAdminLocalCache<AdminDictListOption[]>();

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

function buildLabel(catalogCode: string, catalogName: string): string {
  if (!catalogName) return catalogCode;
  return catalogName === catalogCode ? catalogName : `${catalogName}（${catalogCode}）`;
}

function normalizeOptions(value: unknown): AdminDictListOption[] {
  return extractRows(value)
    .map((row): AdminDictListOption | undefined => {
      const catalogCode =
        pickString(row, 'catalogCode').trim() || pickString(row, 'resourceId').trim();
      if (!catalogCode) return undefined;
      const catalogName = pickString(row, 'catalogName').trim();
      return {
        value: catalogCode,
        label: buildLabel(catalogCode, catalogName),
        raw: row,
      };
    })
    .filter((option): option is AdminDictListOption => Boolean(option));
}

function getDictListOptionsCacheKey(pluginContext: PluginContext): string {
  return `${getAdminPluginContextCacheKey(pluginContext)}::admin.resource.dictionary`;
}

export function AdminDictListBlock({
  pluginContext,
  value,
  onChange,
  disabledValues = [],
  placeholder = '请选择字典',
  onOpenChange,
  ...props
}: AdminDictListBlockProps) {
  const { message } = App.useApp();
  const [options, setOptions] = useState<AdminDictListOption[]>([]);
  const [loading, setLoading] = useState(false);
  const pageModule = useMemo(
    () => getAdminPageModule('admin.resource.dictionary') as AdminPageModule | undefined,
    [],
  );
  const loadedRef = useRef(false);
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');
  const cacheKey = useMemo(() => getDictListOptionsCacheKey(pluginContext), [pluginContext]);

  valueRef.current = value ?? '';

  const loadOptions = useCallback(async () => {
    if (!pageModule || loadingRef.current || loadedRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const cachedOptions = await dictListOptionsCache.getOrLoad(cacheKey, async () => {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'list', {
          page: { pageSize: -1 },
        });
        if (!result.ok) {
          throw new Error(result.reason ?? '字典列表读取失败。');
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
      dictListOptionsCache.delete(cacheKey);
      void message.warning(error instanceof Error ? error.message : '字典列表读取失败。');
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
