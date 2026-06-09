import { App, Select, type SelectProps } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { getAdminPageModule } from '../admin-page-modules';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import type { AdminPageModule } from '../types';

interface AdminRolesBlockProps
  extends Omit<
    SelectProps<string>,
    'options' | 'value' | 'onChange' | 'loading' | 'showSearch' | 'optionFilterProp'
  > {
  pluginContext: PluginContext;
  value?: string | undefined;
  onChange?: ((value: string) => void) | undefined;
  disabledValues?: string[] | undefined;
}

interface AdminRoleRow {
  roleCode: string;
  roleName: string;
  raw: Record<string, unknown>;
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

function normalizeRoles(value: unknown): AdminRoleRow[] {
  return extractRows(value)
    .map((row): AdminRoleRow | undefined => {
      const roleCode = pickString(row, 'roleCode').trim();
      if (!roleCode) return undefined;
      const roleName = pickString(row, 'roleName').trim() || roleCode;
      return {
        roleCode,
        roleName,
        raw: row,
      };
    })
    .filter((row): row is AdminRoleRow => Boolean(row));
}

function buildLabel(roleCode: string, roleName: string): string {
  if (!roleName) return roleCode;
  return roleName === roleCode ? roleName : `${roleName}（${roleCode}）`;
}

export function AdminRolesBlock({
  pluginContext,
  value,
  onChange,
  disabledValues = [],
  placeholder = '请选择角色',
  onOpenChange,
  ...props
}: AdminRolesBlockProps) {
  const { message } = App.useApp();
  const [options, setOptions] = useState<Array<{ value: string; label: string; disabled?: boolean }>>(
    [],
  );
  const [loading, setLoading] = useState(false);
  const pageModule = useMemo(
    () => getAdminPageModule('admin.application.authorization') as AdminPageModule | undefined,
    [],
  );
  const loadedRef = useRef(false);
  const loadingRef = useRef(false);
  const valueRef = useRef(value ?? '');

  valueRef.current = value ?? '';

  const loadOptions = useCallback(async () => {
    if (!pageModule || loadingRef.current || loadedRef.current) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const result = await invokeAdminHostAction(pluginContext, pageModule, 'list', {
        page: { pageNo: 1, pageSize: -1 },
      });
      if (!result.ok) {
        void message.warning(result.reason ?? '角色列表读取失败。');
        return;
      }
      const nextOptions = normalizeRoles(result.data).map((item) => ({
        value: item.roleCode,
        label: buildLabel(item.roleCode, item.roleName),
      }));
      const currentValue = valueRef.current.trim();
      if (currentValue && !nextOptions.some((item) => item.value === currentValue)) {
        nextOptions.unshift({ value: currentValue, label: currentValue });
      }
      setOptions(nextOptions);
      loadedRef.current = true;
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [message, pageModule, pluginContext]);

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
      size="small"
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
