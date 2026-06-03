import type { TablePaginationConfig } from 'antd';
import { useMemo, type ReactNode } from 'react';
import type { AdminListPaginationState } from '../types';

const DEFAULT_PAGE_SIZE_OPTIONS = ['10', '20', '50'];

export interface AdminPaginatedBlockProps {
  paginationState: AdminListPaginationState;
  total: number;
  onPageChange: (pagination: AdminListPaginationState) => void;
  children: (pagination: TablePaginationConfig) => ReactNode;
}

export function AdminPaginatedBlock({
  paginationState,
  total,
  onPageChange,
  children,
}: AdminPaginatedBlockProps) {
  const pagination = useMemo<TablePaginationConfig>(
    () => ({
      current: paginationState.current,
      pageSize: paginationState.pageSize,
      total,
      showSizeChanger: true,
      pageSizeOptions: DEFAULT_PAGE_SIZE_OPTIONS,
      showTotal: (count, range) => `${range[0]}-${range[1]} / 共${count}条`,
      onChange: (current, pageSize) => {
        onPageChange({
          current,
          pageSize: pageSize ?? paginationState.pageSize,
        });
      },
    }),
    [onPageChange, paginationState.current, paginationState.pageSize, total],
  );

  return (
    <div className="admin-paginated-block">
      {children(pagination)}
    </div>
  );
}
