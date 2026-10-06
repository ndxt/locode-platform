import { adminText, useAdminLocale } from '../i18n';
import type { TablePaginationConfig } from 'antd';
import { useMemo, type ReactNode } from 'react';
import type { AdminPaginatedBlockProps } from '../types';

const DEFAULT_PAGE_SIZE_OPTIONS = ['10', '20', '50'];

export function AdminPaginatedBlock({
  paginationState,
  total,
  onPageChange,
  children,
}: AdminPaginatedBlockProps) {
  const locale = useAdminLocale();
  const pagination = useMemo<TablePaginationConfig>(
    () => ({
      current: paginationState.current,
      pageSize: paginationState.pageSize ?? 20,
      total,
      showSizeChanger: true,
      pageSizeOptions: DEFAULT_PAGE_SIZE_OPTIONS,
      showTotal: (count, range) =>
        adminText('paginationTotal', { start: range[0], end: range[1], count: count }),
      onChange: (current, pageSize) => {
        onPageChange({
          current,
          pageSize,
        });
      },
    }),
    [locale, onPageChange, paginationState.current, paginationState.pageSize, total],
  );

  return <div className="admin-paginated-block">{children(pagination)}</div>;
}
