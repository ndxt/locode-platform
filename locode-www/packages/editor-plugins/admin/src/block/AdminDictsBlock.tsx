import { App, Select, type SelectProps } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import type { AdminPageModule } from '../types';

interface AdminDictsBlockProps extends Omit<
  SelectProps<string>,
  'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
> {
  pluginContext: PluginContext;
  catalogCode: string;
  topUnit?: string | undefined;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

interface AdminDictionaryOption {
  value: string;
  label: string;
  disabled?: boolean;
}

const TENANT_PREFIX_DICT_CODES = new Set(['UT', 'DT', 'RT', 'ST', 'PR', 'RL']);
const DICTIONARY_OPTIONS_CACHE_TTL_MS = 5 * 60 * 1000;

type DictionaryOptionsCacheEntry = {
  expiresAt: number;
  options?: AdminDictionaryOption[] | undefined;
  promise?: Promise<AdminDictionaryOption[]> | undefined;
};

type CurrentTopUnitCacheEntry = {
  expiresAt: number;
  topUnit?: string | undefined;
  promise?: Promise<string> | undefined;
};

const dictionaryOptionsCache = new Map<string, DictionaryOptionsCacheEntry>();
const currentTopUnitCache = new Map<string, CurrentTopUnitCacheEntry>();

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

function getPluginContextCacheKey(pluginContext: PluginContext): string {
  const contextRecord = pluginContext as unknown as Record<string, unknown>;
  const candidates = [
    contextRecord.hostNamespace,
    contextRecord.namespace,
    contextRecord.pluginId,
    contextRecord.id,
  ];
  return (
    candidates
      .map((item) => (typeof item === 'string' ? item.trim() : ''))
      .filter(Boolean)
      .join(':') || 'default'
  );
}

function getDictionaryOptionsCacheKey(pluginContext: PluginContext, catalogCode: string): string {
  return `${getPluginContextCacheKey(pluginContext)}::${catalogCode}`;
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

async function loadCurrentTopUnit(
  pluginContext: PluginContext,
  pageModule: AdminPageModule,
): Promise<string> {
  const cacheKey = getPluginContextCacheKey(pluginContext);
  const now = Date.now();
  const cachedEntry = currentTopUnitCache.get(cacheKey);
  if (cachedEntry?.topUnit && cachedEntry.expiresAt > now) {
    return cachedEntry.topUnit;
  }

  let topUnitPromise = cachedEntry?.promise;
  if (!topUnitPromise) {
    topUnitPromise = invokeAdminHostAction(pluginContext, pageModule, 'getCurrentTenant')
      .then((result) => {
        if (!result.ok) {
          throw new Error(result.reason ?? '当前租户读取失败。');
        }
        const payload = unwrapPayload(result.data);
        const topUnit = isRecord(payload) ? pickString(payload, 'topUnit').trim() : '';
        if (!topUnit) {
          throw new Error('当前租户编码为空，无法读取租户字典。');
        }
        return topUnit;
      })
      .catch((error) => {
        currentTopUnitCache.delete(cacheKey);
        throw error;
      });
    currentTopUnitCache.set(cacheKey, {
      expiresAt: now + DICTIONARY_OPTIONS_CACHE_TTL_MS,
      promise: topUnitPromise,
    });
  }

  const topUnit = await topUnitPromise;
  currentTopUnitCache.set(cacheKey, {
    expiresAt: Date.now() + DICTIONARY_OPTIONS_CACHE_TTL_MS,
    topUnit,
  });
  return topUnit;
}

export function AdminDictsBlock({
  pluginContext,
  catalogCode,
  topUnit,
  value,
  onChange,
  disabledValues = [],
  placeholder = '请选择',
  onOpenChange,
  ...props
}: AdminDictsBlockProps) {
  const { message } = App.useApp();
  const [options, setOptions] = useState<AdminDictionaryOption[]>([]);
  const [loading, setLoading] = useState(false);
  const pageModule = useMemo(
    () => getAdminPageModule('admin.resource.dictionary') as AdminPageModule | undefined,
    [],
  );
  const currentTenantPageModule = useMemo(
    () => getAdminPageModule('admin.tenant.current') as AdminPageModule | undefined,
    [],
  );
  const loadedKeyRef = useRef('');
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');
  const normalizedCatalogCode = useMemo(() => catalogCode.trim(), [catalogCode]);
  const normalizedTopUnit = useMemo(() => topUnit?.trim() ?? '', [topUnit]);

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
        if (!normalizedTopUnit && !currentTenantPageModule) {
          throw new Error('当前租户模块不可用，无法读取租户字典。');
        }
        const currentTopUnit =
          normalizedTopUnit ||
          (await loadCurrentTopUnit(pluginContext, currentTenantPageModule as AdminPageModule));
        effectiveCatalogCode = `${currentTopUnit}-${normalizedCatalogCode}`;
      }
      if (loadedKeyRef.current === effectiveCatalogCode) {
        return;
      }

      cacheKey = getDictionaryOptionsCacheKey(pluginContext, effectiveCatalogCode);
      const now = Date.now();
      const cachedEntry = dictionaryOptionsCache.get(cacheKey);
      if (cachedEntry?.options && cachedEntry.expiresAt > now) {
        setOptions(mergeCurrentValueOption(cachedEntry.options, valueRef.current));
        loadedKeyRef.current = effectiveCatalogCode;
        return;
      }

      let optionPromise = cachedEntry?.promise;
      if (!optionPromise) {
        optionPromise = invokeAdminHostAction(pluginContext, pageModule, 'detail', {
          catalogCode: effectiveCatalogCode,
        }).then((result) => {
          if (!result.ok) {
            throw new Error(result.reason ?? '字典选项读取失败。');
          }
          return normalizeOptions(result.data);
        });
        dictionaryOptionsCache.set(cacheKey, {
          expiresAt: now + DICTIONARY_OPTIONS_CACHE_TTL_MS,
          promise: optionPromise,
        });
      }
      const cachedOptions = await optionPromise;
      dictionaryOptionsCache.set(cacheKey, {
        expiresAt: Date.now() + DICTIONARY_OPTIONS_CACHE_TTL_MS,
        options: cachedOptions,
      });
      setOptions(mergeCurrentValueOption(cachedOptions, valueRef.current));
      loadedKeyRef.current = effectiveCatalogCode;
    } catch (error) {
      if (cacheKey) {
        dictionaryOptionsCache.delete(cacheKey);
      }
      void message.warning(error instanceof Error ? error.message : '字典选项读取失败。');
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [
    currentTenantPageModule,
    message,
    normalizedCatalogCode,
    normalizedTopUnit,
    pageModule,
    pluginContext,
  ]);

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
