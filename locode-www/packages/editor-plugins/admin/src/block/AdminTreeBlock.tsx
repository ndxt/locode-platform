import { adminText, useAdminLocale } from '../i18n';
import { Table, Tree } from 'antd';
import type { TreeProps } from 'antd';
import type { AdminTreeBlockProps } from '../types';

export function AdminTreeBlock<Row extends object>({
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
}: AdminTreeBlockProps<Row>) {
  const locale = useAdminLocale();
  const rootClassName = className ? `admin-tree-block ${className}` : 'admin-tree-block';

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
        locale={{
          emptyText: loading ? adminText('loading') : !treeData.length ? adminText('emptyDataMessage') : null,
        }}
      />
      {!loading && treeData.length > 0 ? (
        <div className="admin-tree-block__tree">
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
