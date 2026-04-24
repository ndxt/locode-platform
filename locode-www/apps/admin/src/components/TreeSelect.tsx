import { TreeSelect as AntTreeSelect } from 'antd';
import type { SmartTreeSelectProps } from './types';

export default function TreeSelect({ options, treeData, ...props }: SmartTreeSelectProps) {
  const nextTreeData = treeData ?? options ?? [];

  return (
    <AntTreeSelect
      allowClear
      showSearch
      treeDefaultExpandAll
      treeNodeFilterProp="label"
      {...props}
      treeData={nextTreeData}
    />
  );
}
