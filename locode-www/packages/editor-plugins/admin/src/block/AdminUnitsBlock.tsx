import { createDisplayError } from '@shenbi/i18n/core';
import { adminText, useAdminLocale } from '../i18n';
import { App, TreeSelect, type TreeSelectProps } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { invokeAdminHostAction } from '../admin-host';
import { createAdminLocalCache, getAdminPluginContextCacheKey } from '../admin-utils';
import type { AdminUnitOption, AdminUnitRow, AdminUnitsBlockProps } from '../types';

const unitOptionsCache = createAdminLocalCache<AdminUnitRow[]>();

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

function getUnitOptionsCacheKey(
  pluginContext: AdminUnitsBlockProps['pluginContext'],
  pageModule: AdminUnitsBlockProps['pageModule'],
  topUnit?: string,
): string {
  return `${getAdminPluginContextCacheKey(pluginContext)}::${pageModule.hostNamespace}::${topUnit ?? ''}`;
}

function buildUnitLabel(unitCode: string, unitName: string): string {
  if (!unitName) return unitCode;
  return unitName === unitCode ? unitName : `${unitName}（${unitCode}）`;
}

function normalizeUnits(value: unknown): AdminUnitRow[] {
  return extractRows(value)
    .map((row): AdminUnitRow | undefined => {
      const unitCode = pickString(row, 'unitCode').trim();
      if (!unitCode) return undefined;
      const unitName = pickString(row, 'unitName').trim() || unitCode;
      const parentUnit =
        pickString(row, 'parentUnit').trim() ||
        pickString(row, 'parentUnitCode').trim() ||
        pickString(row, 'parentCode').trim();
      return {
        value: unitCode,
        label: buildUnitLabel(unitCode, unitName),
        unitCode,
        unitName,
        parentUnit,
        raw: row,
      };
    })
    .filter((option): option is AdminUnitRow => Boolean(option));
}

function buildUnitTree(rows: AdminUnitRow[], disabledValues: string[]): AdminUnitOption[] {
  const disabledSet = new Set(disabledValues.map((item) => item.trim()).filter(Boolean));
  const map = new Map<string, AdminUnitOption & { parentUnit: string }>();
  const childrenMap = new Map<string, string[]>();

  for (const row of rows) {
    map.set(row.value, {
      value: row.value,
      label: row.label,
      raw: row.raw,
      parentUnit: row.parentUnit,
      children: [],
    });
  }

  for (const row of rows) {
    if (!row.parentUnit || row.parentUnit === row.value || !map.has(row.parentUnit)) {
      continue;
    }
    const children = childrenMap.get(row.parentUnit) ?? [];
    children.push(row.value);
    childrenMap.set(row.parentUnit, children);
  }

  const visited = new Set<string>();
  const buildNode = (
    value: string,
    path = new Set<string>(),
    inheritedDisabled = false,
  ): AdminUnitOption | undefined => {
    const node = map.get(value);
    if (!node || path.has(value) || visited.has(value)) {
      return undefined;
    }
    visited.add(value);
    const nodeDisabled = inheritedDisabled || disabledSet.has(node.value);
    const nextPath = new Set(path);
    nextPath.add(value);
    const children = (childrenMap.get(value) ?? [])
      .map((childValue) => buildNode(childValue, nextPath, nodeDisabled))
      .filter((child): child is AdminUnitOption => Boolean(child));
    return {
      value: node.value,
      label: node.label,
      raw: node.raw,
      ...(nodeDisabled ? { disabled: true } : {}),
      ...(children.length > 0 ? { children } : {}),
    };
  };

  const roots: AdminUnitOption[] = [];

  for (const row of rows) {
    if (row.parentUnit && row.parentUnit !== row.value && map.has(row.parentUnit)) {
      continue;
    }
    if (visited.has(row.value)) {
      continue;
    }
    const node = buildNode(row.value);
    if (node) {
      roots.push(node);
    }
  }

  for (const value of map.keys()) {
    if (visited.has(value)) {
      continue;
    }
    const node = buildNode(value);
    if (node) {
      roots.push(node);
    }
  }

  return roots;
}

function containsValue(nodes: AdminUnitOption[], value: string): boolean {
  const stack = [...nodes];
  while (stack.length > 0) {
    const node = stack.shift();
    if (!node) continue;
    if (node.value === value) return true;
    if (Array.isArray(node.children)) {
      stack.unshift(...node.children);
    }
  }
  return false;
}

export function AdminUnitsBlock({
  pluginContext,
  pageModule,
  topUnit,
  value,
  onChange,
  multiple = false,
  disabledValues = [],
  placeholder = adminText('selectOrganizations'),
  onOpenChange,
  ...props
}: AdminUnitsBlockProps) {
  const locale = useAdminLocale();
  const { message } = App.useApp();
  const [rows, setRows] = useState<AdminUnitRow[]>([]);
  const [loading, setLoading] = useState(false);
  const loadedRef = useRef('');
  const loadingRef = useRef(false);
  const selectedValues = useMemo(
    () =>
      (Array.isArray(value) ? value : value ? [value] : [])
        .map((item) => item.trim())
        .filter(Boolean),
    [locale, value],
  );
  const treeSelectValue = multiple ? selectedValues : selectedValues[0];
  const disabledKey = useMemo(
    () =>
      [...disabledValues]
        .map((item) => item.trim())
        .filter(Boolean)
        .sort()
        .join('\u0001'),
    [locale, disabledValues],
  );
  const requestKey = useMemo(
    () => `${pageModule.hostNamespace}::${disabledKey}`,
    [locale, disabledKey, pageModule.hostNamespace],
  );
  const cacheKey = useMemo(
    () => getUnitOptionsCacheKey(pluginContext, pageModule, topUnit),
    [locale, pageModule, pluginContext, topUnit],
  );

  const loadUnits = useCallback(async () => {
    if (loadingRef.current || loadedRef.current === requestKey) {
      return;
    }
    loadingRef.current = true;
    setLoading(true);
    try {
      const cachedRows = await unitOptionsCache.getOrLoad(cacheKey, async () => {
        const result = await invokeAdminHostAction(pluginContext, pageModule, 'listUnitOptions', {
          page: { pageNo: 1, pageSize: -1 },
        });
        if (!result.ok) {
          throw createDisplayError(() => result.reason ?? adminText('failedToLoadOrganizations'));
        }
        return normalizeUnits(result.data);
      });
      setRows(cachedRows);
      loadedRef.current = requestKey;
    } catch (error) {
      void message.warning(
        error instanceof Error ? error.message : adminText('failedToLoadOrganizations'),
      );
    } finally {
      loadingRef.current = false;
      setLoading(false);
    }
  }, [cacheKey, message, pageModule, pluginContext, requestKey]);

  useEffect(() => {
    loadedRef.current = '';
    setRows([]);
  }, [pluginContext, requestKey]);

  useEffect(() => {
    if (selectedValues.length > 0) {
      void loadUnits();
    }
  }, [loadUnits, selectedValues.length]);

  const treeData = useMemo(() => {
    const disabledValueSet = new Set(disabledValues.map((item) => item.trim()).filter(Boolean));
    const nextTree = buildUnitTree(rows, disabledValues);
    for (const currentValue of selectedValues) {
      if (!containsValue(nextTree, currentValue)) {
        nextTree.unshift({
          value: currentValue,
          label: currentValue,
          disabled: disabledValueSet.has(currentValue),
        });
      }
    }
    return nextTree;
  }, [locale, disabledValues, rows, selectedValues]);

  return (
    <TreeSelect<string | string[]>
      allowClear
      showSearch
      multiple={multiple}
      treeCheckable={multiple}
      treeDefaultExpandAll
      treeNodeFilterProp="label"
      popupMatchSelectWidth={false}
      placeholder={placeholder}
      loading={loading}
      fieldNames={{ value: 'value', label: 'label', children: 'children' }}
      treeData={treeData as NonNullable<TreeSelectProps<string>['treeData']>}
      onOpenChange={(open) => {
        if (open) {
          void loadUnits();
        }
        onOpenChange?.(open);
      }}
      onChange={(nextValue) => {
        if (multiple) {
          onChange?.(
            (Array.isArray(nextValue) ? nextValue : [nextValue])
              .map((item) => String(item ?? '').trim())
              .filter(Boolean),
          );
          return;
        }
        onChange?.(String(nextValue ?? ''));
      }}
      {...(treeSelectValue !== undefined ? { value: treeSelectValue } : {})}
      {...props}
    />
  );
}
