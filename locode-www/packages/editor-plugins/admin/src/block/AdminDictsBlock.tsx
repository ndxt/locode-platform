import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import { App, Select, type SelectProps } from 'antd';
import { DATABASE_FIELD_TYPE_OPTIONS } from '@shenbi/schema';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import { createAdminLocalCache, getAdminPluginContextCacheKey } from '../admin-utils';
import type { AdminDictsBlockProps, AdminDictionaryOption, AdminPageModule } from '../types';

const TENANT_PREFIX_DICT_CODES = new Set(['UT', 'DT', 'RT', 'ST', 'PR', 'RL']);

const dictionaryOptionsCache = createAdminLocalCache<AdminDictionaryOption[]>();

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
  for (const key of ['rows', 'objList', 'list', 'records', 'data', 'details', 'dataDictionaries']) {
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

function normalizeOptions(value: unknown): AdminDictionaryOption[] {
  return extractRows(value)
    .map((row): AdminDictionaryOption | undefined => {
      const optionValue =
        pickString(row, 'dataCode').trim() ||
        pickString(row, 'value').trim() ||
        pickString(row, 'code').trim() ||
        pickString(row, 'dictCode').trim();
      if (!optionValue) return undefined;
      const optionLabel =
        pickString(row, 'dataValue').trim() ||
        pickString(row, 'label').trim() ||
        pickString(row, 'name').trim() ||
        optionValue;
      return {
        value: optionValue,
        label: optionLabel,
      };
    })
    .filter((option): option is AdminDictionaryOption => Boolean(option));
}

function getDictionaryOptionsCacheKey(pluginContext: PluginContext, catalogCode: string): string {
  return `${getAdminPluginContextCacheKey(pluginContext)}::${catalogCode}`;
}

function mergeCurrentValueOption(
  options: AdminDictionaryOption[],
  value: string,
): AdminDictionaryOption[] {
  const currentValue = value.trim();
  if (!currentValue || options.some((item) => item.value === currentValue)) {
    return options;
  }
  return [
    {
      value: currentValue,
      label: currentValue,
    },
    ...options,
  ];
}

export function AdminDictsBlock({
  pluginContext,
  catalogCode,
  topUnit,
  value,
  onChange,
  disabledValues = [],
  placeholder = adminText('select'),
  onOpenChange,
  ...props
}: AdminDictsBlockProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [options, setOptions] = useState<AdminDictionaryOption[]>([]);
  const [loading, setLoading] = useState(false);
  const pageModule = useMemo(
    () => getAdminPageModule('admin.resource.dictionary') as AdminPageModule | undefined,
    [locale],
  );
  const loadedKeyRef = useRef('');
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');
  const normalizedCatalogCode = useMemo(() => catalogCode.trim(), [locale, catalogCode]);
  const normalizedTopUnit = topUnit?.trim() || pluginContext.backend?.topUnit?.trim() || '';

  valueRef.current = value ?? '';

  const loadOptions = useCallback(async () => {
    if (!pageModule || !normalizedCatalogCode || loadingRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    let cacheKey = '';
    try {
      let effectiveCatalogCode = normalizedCatalogCode;
      if (TENANT_PREFIX_DICT_CODES.has(normalizedCatalogCode)) {
        if (!normalizedTopUnit) {
          throw createDisplayError(() => adminText('theTenantCodeIsEmptyTenantDictionariesCannotBeLoaded'));
        }
        effectiveCatalogCode = `${normalizedTopUnit}-${normalizedCatalogCode}`;
      }
      if (loadedKeyRef.current === effectiveCatalogCode) {
        return;
      }

      cacheKey = getDictionaryOptionsCacheKey(pluginContext, effectiveCatalogCode);
      const cachedOptions = await dictionaryOptionsCache.getOrLoad(cacheKey, async () => {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'detail', {
          catalogCode: effectiveCatalogCode,
        });
        if (!result.ok) {
          throw createDisplayError(() => result.reason ?? adminText('failedToLoadDictionaryOptions'));
        }
        return normalizeOptions(result.data);
      });
      setOptions(
        normalizedCatalogCode === 'fieldType'
          ? cachedOptions
          : mergeCurrentValueOption(cachedOptions, valueRef.current),
      );
      loadedKeyRef.current = effectiveCatalogCode;
    } catch (error) {
      if (cacheKey) {
        dictionaryOptionsCache.delete(cacheKey);
      }
      void message.warning(
        error instanceof Error ? error.message : adminText('failedToLoadDictionaryOptions'),
      );
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [message, normalizedCatalogCode, normalizedTopUnit, pageModule, pluginContext]);

  useEffect(() => {
    loadedKeyRef.current = '';
    setOptions([]);
  }, [normalizedCatalogCode, normalizedTopUnit, pluginContext]);

  useEffect(() => {
    if (value) {
      void loadOptions();
    }
  }, [loadOptions, value]);

  const mergedOptions = useMemo(() => {
    const disabledValueSet = new Set(disabledValues.map((item) => item.trim()).filter(Boolean));
    const currentValue = value?.trim();
    const availableOptions =
      normalizedCatalogCode === 'fieldType'
        ? DATABASE_FIELD_TYPE_OPTIONS.map((item) => ({
            ...item,
            label: options.find((option) => option.value === item.value)?.label ?? item.label,
          }))
        : options;
    const nextOptions = availableOptions.map((item) =>
      disabledValueSet.has(item.value) ? { ...item, disabled: true } : item,
    );
    if (!currentValue) {
      return nextOptions;
    }
    if (normalizedCatalogCode === 'fieldType') return nextOptions;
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
  }, [locale, disabledValues, normalizedCatalogCode, options, value]);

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
