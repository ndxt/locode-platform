import { App, Select, type SelectProps } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import type { AdminPageModule } from '../types';

interface AdminDictionaryBlockProps
  extends Omit<
    SelectProps<string>,
    'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
  > {
  pluginContext: PluginContext;
  catalogCode: string;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

interface AdminDictionaryOption {
  value: string;
  label: string;
  disabled?: boolean;
}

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

export function AdminDictionaryBlock({
  pluginContext,
  catalogCode,
  value,
  onChange,
  disabledValues = [],
  placeholder = '请选择',
  onOpenChange,
  ...props
}: AdminDictionaryBlockProps) {
  const { message } = App.useApp();
  const [options, setOptions] = useState<AdminDictionaryOption[]>([]);
  const [loading, setLoading] = useState(false);
  const pageModule = useMemo(
    () => getAdminPageModule('admin.resource.dictionary') as AdminPageModule | undefined,
    [],
  );
  const loadedKeyRef = useRef('');
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');

  valueRef.current = value ?? '';

  const loadOptions = useCallback(async () => {
    if (!pageModule || !catalogCode || loadingRef.current || loadedKeyRef.current === catalogCode) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'detail', {
        catalogCode,
      });
      if (!result.ok) {
        void message.warning(result.reason ?? '字典选项读取失败。');
        return;
      }
      const nextOptions = normalizeOptions(result.data);
      const currentValue = valueRef.current.trim();
      if (currentValue && !nextOptions.some((item) => item.value === currentValue)) {
        nextOptions.unshift({
          value: currentValue,
          label: currentValue,
        });
      }
      setOptions(nextOptions);
      loadedKeyRef.current = catalogCode;
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [catalogCode, message, pageModule, pluginContext]);

  useEffect(() => {
    loadedKeyRef.current = '';
    setOptions([]);
  }, [catalogCode, pluginContext]);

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
      value={value ?? null}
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
