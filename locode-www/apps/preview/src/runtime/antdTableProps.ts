import type { ReactNode } from 'react';

type TableRuntimeProps = Record<string, unknown>;
type TablePaginationProps = Record<string, unknown> & {
  showTotal?: unknown;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

export function normalizeAntdTableProps(props: TableRuntimeProps): TableRuntimeProps {
  if (!isRecord(props?.pagination)) {
    return props;
  }

  const nextPagination: TablePaginationProps = { ...props.pagination };
  if (nextPagination.showTotal === true) {
    nextPagination.showTotal = (total: number): ReactNode => `共 ${total} 条`;
  } else if (nextPagination.showTotal === false) {
    delete nextPagination.showTotal;
  }

  return {
    ...props,
    pagination: nextPagination,
  };
}
