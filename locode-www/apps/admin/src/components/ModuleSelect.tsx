import { TreeSelect } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { moduleApi } from '@/api';
import { buildTree, disabledSubs } from '@/utils';
import type { ModuleSelectProps } from './types';

const EMPTY_DISABLED: unknown[] = [];

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
}

function findLabel(treeData: Array<Record<string, any>>, value: unknown): string {
  const stack = [...treeData];
  while (stack.length) {
    const item = stack.shift();
    if (String(item?.moduleId) === String(value)) {
      return String(item?.moduleName ?? value ?? '');
    }
    if (Array.isArray(item?.children)) {
      stack.push(...item.children);
    }
  }
  return String(value ?? '');
}

export default function ModuleSelect({
  appInfo = {},
  applicationId,
  useAll = false,
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  value,
  ...props
}: ModuleSelectProps) {
  const appId = applicationId || String(appInfo.applicationId ?? '');
  const appName = String(appInfo.appName ?? '全部');
  const [treeData, setTreeData] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    if (!appId) {
      setTreeData([]);
      return;
    }

    moduleApi.list(appId).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: Array<Record<string, unknown>> }
        | undefined;
      const rows = payload?.code === 0 ? [...(payload.data ?? [])] : [];
      if (disabledOption.length) {
        disabledSubs(rows, {
          pid: disabledOption,
          key: 'moduleId',
          parentKey: 'preModuleId',
          cb: (item) => {
            if (!item.disabled) {
              item.disabled = hasValue(disabledOption, item.moduleId);
            }
          },
        });
      }

      const filteredRows = useAll
        ? rows.reduce<Array<Record<string, unknown>>>((result, item) => {
            if (['A', 'C'].includes(String(item.moduleType))) {
              result.unshift(item);
            } else {
              result.push(item);
            }
            return result;
          }, [])
        : rows.filter((item) => !['A', 'C'].includes(String(item.moduleType)));

      setTreeData([
        {
          moduleId: appId,
          moduleName: appName,
          disabled: hasValue(disabledOption, appId),
          children: buildTree(filteredRows, { key: 'moduleId', parentKey: 'preModuleId' }),
        },
      ]);
    });
  }, [appId, appName, disabledOption, useAll]);

  const text = useMemo(() => findLabel(treeData, value), [treeData, value]);

  if (readonly) return <span>{text}</span>;

  return (
    <TreeSelect
      showSearch
      treeDefaultExpandAll
      treeNodeFilterProp="moduleName"
      fieldNames={{ value: 'moduleId', label: 'moduleName' }}
      styles={{ popup: { root: { minWidth: 300, maxHeight: 300, overflow: 'auto' } } }}
      {...props}
      value={value}
      treeData={treeData}
    />
  );
}
