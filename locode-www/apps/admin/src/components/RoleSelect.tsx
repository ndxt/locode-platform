import { TreeSelect } from 'antd';
import { useEffect, useMemo, useState } from 'react';
import { powerApi } from '@/api';
import { resolveUserInfo, useStore } from '@/store';
import type { RoleSelectProps } from './types';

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
    if (String(item?.roleCode) === String(value)) {
      return String(item?.roleName ?? value ?? '');
    }
    if (Array.isArray(item?.children)) {
      stack.push(...item.children);
    }
  }
  return String(value ?? '');
}

export default function RoleSelect({
  topUnit,
  applicationId,
  readonly = false,
  disabledOption = EMPTY_DISABLED,
  banDefault = false,
  value,
  ...props
}: RoleSelectProps) {
  const userInfo = useStore((state) => state.userInfo);
  const resolvedTopUnit = topUnit || String(resolveUserInfo(userInfo).topUnit ?? '');
  const [treeData, setTreeData] = useState<Array<Record<string, unknown>>>([]);
  const disabledKey = useMemo(
    () => disabledOption.map((item) => String(item)).join('\u0001'),
    [disabledOption],
  );

  useEffect(() => {
    if (!resolvedTopUnit && !applicationId) {
      setTreeData([]);
      return;
    }

    const disabledValues = disabledKey ? disabledKey.split('\u0001') : [];
    const request = applicationId
      ? powerApi.listAppRole({ topUnit: resolvedTopUnit, applicationId })
      : powerApi.listRole({ topUnit: resolvedTopUnit }, banDefault);

    request.then((response) => {
      const payload = response?.data as
        | { code?: number; data?: Array<Record<string, unknown>> }
        | undefined;
      const rows =
        payload?.code === 0
          ? (payload.data ?? []).map((item) => ({
              ...item,
              disabled: hasValue(disabledValues, item.roleCode),
            }))
          : [];
      setTreeData([
        {
          roleCode: applicationId || 'GD',
          roleName: applicationId ? '应用角色' : '租户角色',
          disabled: true,
          children: rows,
        },
      ]);
    });
  }, [applicationId, banDefault, disabledKey, resolvedTopUnit]);

  const text = useMemo(() => findLabel(treeData, value), [treeData, value]);

  if (readonly) return <span>{text}</span>;

  return (
    <TreeSelect
      allowClear
      showSearch
      treeDefaultExpandAll
      treeNodeFilterProp="roleName"
      fieldNames={{ value: 'roleCode', label: 'roleName' }}
      popupMatchSelectWidth={false}
      {...props}
      value={value}
      treeData={treeData}
    />
  );
}
