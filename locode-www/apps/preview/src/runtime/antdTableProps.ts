import type { ReactNode } from 'react';

type TableRuntimeProps = Record<string, unknown>;
type TablePaginationProps = Record<string, unknown> & {
  showTotal?: unknown;
};

const FULL_HEIGHT_TABLE_CLASS = 'shenbi-runtime-table-fill';

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function appendClassName(value: unknown, className: string): string {
  const current = typeof value === 'string' ? value.trim() : '';
  if (!current) return className;
  if (current.split(/\s+/).includes(className)) return current;
  return `${current} ${className}`;
}

function shouldUseFullHeightTable(props: TableRuntimeProps): boolean {
  const scroll = props.scroll;
  const style = props.style;
  if (!isRecord(scroll) || scroll.y === undefined) {
    return false;
  }
  const scrollY = scroll.y;
  const hasPercentageHeight =
    typeof scrollY === 'string' &&
    ['%', 'vh', 'dvh', 'svh', 'lvh'].some((unit) => scrollY.toLowerCase().includes(unit));
  if (!isRecord(style)) {
    return hasPercentageHeight;
  }
  return (
    style.height === '100%' ||
    style.flex !== undefined ||
    style.flexGrow !== undefined ||
    hasPercentageHeight
  );
}

export function normalizeAntdTableProps(props: TableRuntimeProps): TableRuntimeProps {
  let nextProps = props;

  if (isRecord(props?.pagination)) {
    const nextPagination: TablePaginationProps = { ...props.pagination };
    if (nextPagination.showTotal === true) {
      nextPagination.showTotal = (total: number): ReactNode => `共 ${total} 条`;
    } else if (nextPagination.showTotal === false) {
      delete nextPagination.showTotal;
    }

    nextProps = {
      ...nextProps,
      pagination: nextPagination,
    };
  }

  if (shouldUseFullHeightTable(nextProps)) {
    const style = isRecord(nextProps.style) ? nextProps.style : {};
    nextProps = {
      ...nextProps,
      className: appendClassName(nextProps.className, FULL_HEIGHT_TABLE_CLASS),
      style: {
        ...style,
        flex: '1 1 0%',
        height: style.height ?? '100%',
        minHeight: style.minHeight ?? 0,
        display: style.display ?? 'flex',
        flexDirection: style.flexDirection ?? 'column',
        overflow: style.overflow ?? 'hidden',
      },
    };
  }

  return nextProps;
}
