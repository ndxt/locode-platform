import { TreeSelect as AntTreeSelect } from 'antd';
import type { SmartTreeSelectProps } from './types';

function hasValue(list: unknown[], value: unknown): boolean {
  return list.some((item) => String(item) === String(value));
}

function setDisabled(treeData: any[], disabledOption: unknown[]): any[] {
  if (!disabledOption.length) return treeData;

  return treeData.map((item) => ({
    ...item,
    disabled: item.disabled || hasValue(disabledOption, item.value ?? item.key),
    children: Array.isArray(item.children)
      ? setDisabled(item.children, disabledOption)
      : item.children,
  }));
}

export default function TreeSelect({
  options,
  treeData,
  disabledOption = [],
  ...props
}: SmartTreeSelectProps) {
  const nextTreeData = setDisabled(
    (treeData ?? options ?? []) as any[],
    disabledOption as unknown[],
  );

  return (
    <AntTreeSelect
      allowClear
      showSearch
      treeDefaultExpandAll
      treeNodeFilterProp="label"
      styles={{ popup: { root: { maxHeight: 300, overflow: 'auto' } } }}
      {...props}
      treeData={nextTreeData}
    />
  );
}
