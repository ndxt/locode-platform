import { TreeSelect } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { moduleApi } from '@/api';
import { buildTree } from '@/utils';
import type { ModuleSelectProps } from './types';

export default function ModuleSelect({
  appInfo = {},
  applicationId,
  useAll = false,
  readonly = false,
  disabledOption = [],
  value,
  ...props
}: ModuleSelectProps) {
  const appId = applicationId || String(appInfo.applicationId ?? '');
  const [treeData, setTreeData] = useState<Array<Record<string, unknown>>>([]);

  useEffect(() => {
    if (!appId) return;
    moduleApi.list(appId).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: Array<Record<string, unknown>> }
        | undefined;
      if (payload?.code === 0) {
        const rows = (payload.data ?? []).map((item) => ({
          ...item,
          key: item.moduleId,
          value: item.moduleId,
          title: item.moduleName,
          disabled: disabledOption.includes(item.moduleId),
        }));
        const tree = buildTree(rows, { key: 'moduleId', parentKey: 'preModuleId' });
        setTreeData(
          useAll
            ? [{ value: appId, title: String(appInfo.appName ?? '全部'), children: tree }]
            : tree,
        );
      }
    });
  }, [appId, appInfo.appName, disabledOption, useAll]);

  const label = useMemo(() => {
    const stack = [...treeData];
    while (stack.length) {
      const item = stack.shift();
      if (String(item?.value) === String(value)) return item?.title;
      if (Array.isArray(item?.children)) stack.push(...item.children);
    }
    return value;
  }, [treeData, value]);

  if (readonly) return <span>{String(label ?? '')}</span>;

  return (
    <TreeSelect
      allowClear
      showSearch
      treeDefaultExpandAll
      treeNodeFilterProp="title"
      {...props}
      value={value}
      treeData={treeData}
    />
  );
}
