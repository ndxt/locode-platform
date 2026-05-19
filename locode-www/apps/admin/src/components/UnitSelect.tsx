import { TreeSelect } from 'antd';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { orgApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import { buildTree, disabledSubs } from '@/utils';
import type { UnitSelectProps } from './types';

const EMPTY_DISABLED: unknown[] = [];

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
}

function hasSelectValue(value: unknown): boolean {
  if (Array.isArray(value)) return value.length > 0;
  return value !== undefined && value !== null && value !== '';
}

function findLabel(treeData: Array<Record<string, any>>, value: unknown): string {
  if (Array.isArray(value)) {
    return value
      .map((item) => findLabel(treeData, item))
      .filter(Boolean)
      .join('，');
  }

  const stack = [...treeData];
  while (stack.length) {
    const item = stack.shift();
    if (String(item?.unitCode) === String(value)) {
      return String(item?.unitName ?? value ?? '');
    }
    if (Array.isArray(item?.children)) {
      stack.push(...item.children);
    }
  }
  return String(value ?? '');
}

export default function UnitSelect({
  topUnit,
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  value,
  loading: propsLoading,
  onOpenChange,
  ...props
}: UnitSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [treeData, setTreeData] = useState<Array<Record<string, unknown>>>([]);
  const [loading, setLoading] = useState(false);
  const aliveRef = useRef(true);
  const loadingRef = useRef(false);
  const loadedKeyRef = useRef('');
  const disabledKey = useMemo(
    () => disabledOption.map((item) => String(item)).join('\u0001'),
    [disabledOption],
  );
  const requestKey = `${resolvedTopUnit}::${disabledKey}`;

  useEffect(() => {
    return () => {
      aliveRef.current = false;
    };
  }, []);

  const loadOptions = useCallback(async () => {
    if (!resolvedTopUnit) {
      setTreeData([]);
      loadedKeyRef.current = requestKey;
      return;
    }

    if (loadingRef.current || loadedKeyRef.current === requestKey) return;

    const disabledValues = disabledKey ? disabledKey.split('\u0001') : [];

    loadingRef.current = true;
    setLoading(true);
    try {
      const response = await orgApi.listUnit({ topUnit: resolvedTopUnit, pageSize: -1 });
      if (!aliveRef.current) return;

      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      const rows = payload?.code === 0 ? [...(payload.data?.objList ?? [])] : [];
      if (disabledValues.length) {
        disabledSubs(rows, {
          pid: disabledValues,
          key: 'unitCode',
          parentKey: 'parentUnit',
          cb: (item) => {
            if (!item.disabled) {
              item.disabled = hasValue(disabledValues, item.unitCode);
            }
          },
        });
      }
      setTreeData(buildTree(rows, { key: 'unitCode', parentKey: 'parentUnit' }));
      loadedKeyRef.current = requestKey;
    } finally {
      loadingRef.current = false;
      if (aliveRef.current) {
        setLoading(false);
      }
    }
  }, [disabledKey, requestKey, resolvedTopUnit]);

  useEffect(() => {
    setTreeData([]);
    loadedKeyRef.current = '';
  }, [requestKey]);

  useEffect(() => {
    if (readonly || hasSelectValue(value)) {
      void loadOptions();
    }
  }, [loadOptions, readonly, value]);

  const text = useMemo(() => findLabel(treeData, value), [treeData, value]);

  if (readonly) return <span>{text}</span>;

  return (
    <TreeSelect
      allowClear
      showSearch
      treeDefaultExpandAll
      treeNodeFilterProp="unitName"
      fieldNames={{ value: 'unitCode', label: 'unitName' }}
      styles={{ popup: { root: { minWidth: 300, maxHeight: 300, overflow: 'auto' } } }}
      {...props}
      loading={Boolean(propsLoading) || loading}
      value={value}
      onOpenChange={(open) => {
        if (open) void loadOptions();
        onOpenChange?.(open);
      }}
      treeData={treeData}
    />
  );
}
