import { Table, Tree } from 'antd';
import type { TableColumnsType, TreeProps } from 'antd';
import type { Key, ReactNode } from 'react';

type AdminTableTreeBlockProps<Row extends object> = {
  columns: TableColumnsType<Row>;
  treeData: Row[];
  rowKey: string;
  loading?: boolean | undefined;
  selectedKeys?: Key[] | undefined;
  draggable?: boolean | undefined;
  defaultExpandAll?: boolean | undefined;
  className?: string | undefined;
  onDrop?: TreeProps<Row>['onDrop'] | undefined;
  onSelect?: TreeProps<Row>['onSelect'] | undefined;
  titleRender: NonNullable<TreeProps<Row>['titleRender']>;
};

export function AdminTableTreeBlock<Row extends object>({
  columns,
  treeData,
  rowKey,
  loading = false,
  selectedKeys,
  draggable = false,
  defaultExpandAll = true,
  className,
  onDrop,
  onSelect,
  titleRender,
}: AdminTableTreeBlockProps<Row>) {
  const rootClassName = className
    ? `admin-table-tree-block ${className}`
    : 'admin-table-tree-block';

  return (
    <div className={rootClassName}>
      <Table<Row>
        className="admin-table--compact"
        size="small"
        rowKey={rowKey}
        loading={loading}
        columns={columns}
        dataSource={[]}
        pagination={false}
        tableLayout="fixed"
        locale={{ emptyText: loading ? '正在加载...' : !treeData.length ? '暂无数据。' : null }}
      />
      {!loading && treeData.length > 0 ? (
        <div className="admin-table-tree-block__tree">
          <Tree<Row>
            blockNode
            defaultExpandAll={defaultExpandAll}
            draggable={draggable}
            treeData={(treeData as TreeProps<Row>['treeData']) ?? []}
            titleRender={titleRender}
            {...(selectedKeys ? { selectedKeys } : {})}
            {...(onDrop ? { onDrop } : {})}
            {...(onSelect ? { onSelect } : {})}
          />
        </div>
      ) : null}
    </div>
  );
}
