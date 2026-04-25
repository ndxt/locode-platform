import { TreeSelect } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { orgApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import { buildTree, disabledSubs } from '@/utils';
import type { UnitSelectProps } from './types';

const EMPTY_DISABLED: unknown[] = [];

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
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
  ...props
}: UnitSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [treeData, setTreeData] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    if (!resolvedTopUnit) {
      setTreeData([]);
      return;
    }

    orgApi.listUnit({ topUnit: resolvedTopUnit, pageSize: -1 }).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: { objList?: Array<Record<string, unknown>> } }
        | undefined;
      const rows = payload?.code === 0 ? [...(payload.data?.objList ?? [])] : [];
      if (disabledOption.length) {
        disabledSubs(rows, {
          pid: disabledOption,
          key: 'unitCode',
          parentKey: 'parentUnit',
          cb: (item) => {
            if (!item.disabled) {
              item.disabled = hasValue(disabledOption, item.unitCode);
            }
          },
        });
      }
      setTreeData(buildTree(rows, { key: 'unitCode', parentKey: 'parentUnit' }));
    });
  }, [disabledOption, resolvedTopUnit]);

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
      value={value}
      treeData={treeData}
    />
  );
}
