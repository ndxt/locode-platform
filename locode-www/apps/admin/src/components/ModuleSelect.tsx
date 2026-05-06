import * as Icons from '@ant-design/icons';
import { TreeSelect } from 'antd';
import { useEffect, useMemo, useState, type ComponentType, type ReactNode } from 'react';
import { moduleApi } from '@/api';
import { buildTree, disabledSubs } from '@/utils';
import type { ModuleSelectProps } from './types';

const EMPTY_DISABLED: unknown[] = [];

type ModuleTreeNode = Record<string, unknown> & {
  moduleId?: unknown;
  moduleName?: unknown;
  iconUri?: unknown;
  children?: ModuleTreeNode[];
};

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
}

function findNode(treeData: ModuleTreeNode[], value: unknown): ModuleTreeNode | null {
  const stack = [...treeData];
  while (stack.length) {
    const item = stack.shift();
    if (String(item?.moduleId) === String(value)) {
      return item ?? null;
    }
    if (Array.isArray(item?.children)) {
      stack.push(...item.children);
    }
  }
  return null;
}

function renderModuleLabel(item: ModuleTreeNode | null | undefined): ReactNode {
  const iconUri = String(item?.iconUri ?? '');
  const Icon = iconUri
    ? (Icons as unknown as Record<string, ComponentType<Record<string, unknown>>>)[iconUri]
    : null;
  const text = String(item?.moduleName ?? '');
  if (!Icon) return text;
  return (
    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
      <Icon />
      <span>{text}</span>
    </span>
  );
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
  const [treeData, setTreeData] = useState<ModuleTreeNode[]>([]);
  const disabledKey = useMemo(
    () => disabledOption.map((item) => String(item)).join('\u0001'),
    [disabledOption],
  );

  useEffect(() => {
    if (!appId) {
      setTreeData([]);
      return;
    }

    const disabledValues = disabledKey ? disabledKey.split('\u0001') : [];

    moduleApi.list(appId).then((response) => {
      const payload = response?.data as
        | { code?: number; data?: Array<Record<string, unknown>> }
        | undefined;
      const rows = payload?.code === 0 ? [...(payload.data ?? [])] : [];
      if (disabledValues.length) {
        disabledSubs(rows, {
          pid: disabledValues,
          key: 'moduleId',
          parentKey: 'preModuleId',
          cb: (item) => {
            if (!item.disabled) {
              item.disabled = hasValue(disabledValues, item.moduleId);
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

      const children = buildTree(filteredRows, { key: 'moduleId', parentKey: 'preModuleId' }) as ModuleTreeNode[];
      setTreeData([
        {
          moduleId: appId,
          moduleName: appName,
          disabled: hasValue(disabledValues, appId),
          children,
        },
      ]);
    });
  }, [appId, appName, disabledKey, useAll]);

  const selectedNode = useMemo(() => findNode(treeData, value), [treeData, value]);

  if (readonly) return <span>{renderModuleLabel(selectedNode) || String(value ?? '')}</span>;

  return (
    <TreeSelect
      showSearch
      treeDefaultExpandAll
      treeNodeFilterProp="moduleName"
      fieldNames={{ value: 'moduleId', label: 'moduleName' }}
      treeTitleRender={(nodeData) => renderModuleLabel(nodeData as ModuleTreeNode)}
      styles={{ popup: { root: { minWidth: 300, maxHeight: 300, overflow: 'auto' } } }}
      {...props}
      value={value}
      treeData={treeData}
    />
  );
}