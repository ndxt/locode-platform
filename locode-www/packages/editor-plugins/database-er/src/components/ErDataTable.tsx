import { erText, useErLocale } from '../i18n';
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { Table } from 'antd';
import type { TableProps } from 'antd';

type ColumnWidthMap = Record<string, number>;
type ErTableColumn<RecordType extends object> = NonNullable<
  TableProps<RecordType>['columns']
>[number];

export interface ErDataTableProps<RecordType extends object> extends TableProps<RecordType> {
  resizableColumns?: boolean;
  minColumnWidth?: number;
  onColumnWidthsChange?: (widths: ColumnWidthMap) => void;
}

interface ResizeState {
  columnKey: string;
  minWidth: number;
  startWidth: number;
  startX: number;
}

interface HeaderCellProps extends React.ThHTMLAttributes<HTMLTableCellElement> {
  isResizable?: boolean;
  onResizeStart?: (event: React.MouseEvent<HTMLDivElement>) => void;
  resizeLabel?: string;
}

const ResizableHeaderCell = React.forwardRef<HTMLTableCellElement, HeaderCellProps>(
  function ResizableHeaderCell(
    { children, className, isResizable, onResizeStart, resizeLabel, ...restProps },
    ref,
  ) {
    return (
      <th
        ref={ref}
        className={[className, isResizable ? 'er-data-table__header-cell--resizable' : '']
          .filter(Boolean)
          .join(' ')}
        {...restProps}
      >
        {children}
        {isResizable ? (
          <div
            className="er-data-table__resize-handle"
            role="separator"
            aria-label={resizeLabel ?? erText('ui.resizeColumn')}
            onMouseDown={onResizeStart}
          >
            <span className="er-data-table__resize-handle-line" />
          </div>
        ) : null}
      </th>
    );
  },
);

function resolveColumnKey<RecordType extends object>(
  column: ErTableColumn<RecordType>,
  index: number,
  parentKey = '',
) {
  if (typeof column !== 'object' || column === null) {
    return `${parentKey}col-${index}`;
  }

  if ('key' in column && column.key !== undefined && column.key !== null) {
    return String(column.key);
  }

  if ('dataIndex' in column && column.dataIndex !== undefined && column.dataIndex !== null) {
    return Array.isArray(column.dataIndex) ? column.dataIndex.join('.') : String(column.dataIndex);
  }

  return parentKey ? `${parentKey}.${index}` : `col-${index}`;
}

function columnTitleText(title: unknown): string {
  if (typeof title === 'string' || typeof title === 'number') return String(title);
  if (Array.isArray(title)) return title.map(columnTitleText).filter(Boolean).join(' ');
  if (React.isValidElement<{ children?: React.ReactNode }>(title))
    return columnTitleText(title.props.children);
  return '';
}

function collectColumnWidths<RecordType extends object>(
  columns: readonly ErTableColumn<RecordType>[],
  parentKey = '',
  nextWidths: ColumnWidthMap = {},
) {
  columns.forEach((column, index) => {
    if (typeof column !== 'object' || column === null) {
      return;
    }

    const columnKey = resolveColumnKey(column, index, parentKey);
    if ('children' in column && Array.isArray(column.children) && column.children.length > 0) {
      collectColumnWidths(
        column.children as readonly ErTableColumn<RecordType>[],
        columnKey,
        nextWidths,
      );
      return;
    }

    if (typeof column.width === 'number') {
      nextWidths[columnKey] = column.width;
    }
  });

  return nextWidths;
}

function syncColumnWidths<RecordType extends object>(
  previousWidths: ColumnWidthMap,
  columns: readonly ErTableColumn<RecordType>[],
) {
  const nextDefaults = collectColumnWidths(columns);
  const nextKeys = Object.keys(nextDefaults);
  let changed = nextKeys.length !== Object.keys(previousWidths).length;

  const merged: ColumnWidthMap = {};
  nextKeys.forEach((columnKey) => {
    const width = previousWidths[columnKey] ?? nextDefaults[columnKey];
    if (width === undefined) {
      return;
    }
    merged[columnKey] = width;
    if (previousWidths[columnKey] !== width) {
      changed = true;
    }
  });

  return changed ? merged : previousWidths;
}

function mapColumnsWithResize<RecordType extends object>(
  columns: readonly ErTableColumn<RecordType>[],
  columnWidths: ColumnWidthMap,
  minColumnWidth: number,
  parentKey: string,
  onResizeStart: (
    columnKey: string,
    width: number,
  ) => (event: React.MouseEvent<HTMLDivElement>) => void,
): NonNullable<TableProps<RecordType>['columns']> {
  return columns.map((column, index) => {
    if (typeof column !== 'object' || column === null) {
      return column;
    }

    const columnKey = resolveColumnKey(column, index, parentKey);
    if ('children' in column && Array.isArray(column.children) && column.children.length > 0) {
      return {
        ...column,
        children: mapColumnsWithResize(
          column.children as readonly ErTableColumn<RecordType>[],
          columnWidths,
          minColumnWidth,
          columnKey,
          onResizeStart,
        ),
      };
    }

    const resolvedWidth = columnWidths[columnKey] ?? column.width;
    const isResizable = typeof resolvedWidth === 'number' && resolvedWidth >= minColumnWidth;
    const nextColumn = {
      ...column,
      ...(resolvedWidth !== undefined ? { width: resolvedWidth } : {}),
    };

    const originalOnHeaderCell =
      typeof column.onHeaderCell === 'function' ? column.onHeaderCell : undefined;

    return {
      ...nextColumn,
      onHeaderCell: (columnConfig: ErTableColumn<RecordType>) => {
        const nextHeaderCellProps = {
          ...(originalOnHeaderCell ? originalOnHeaderCell(columnConfig as never) : {}),
          ...(isResizable
            ? {
                isResizable: true,
                onResizeStart: onResizeStart(columnKey, resolvedWidth),
                resizeLabel: erText('ui.resizeColumn2', {
                  value1: columnTitleText(column.title) || columnKey,
                }),
              }
            : {}),
        };
        return nextHeaderCellProps;
      },
    };
  }) as NonNullable<TableProps<RecordType>['columns']>;
}

export function ErDataTable<RecordType extends object>({
  columns,
  components,
  minColumnWidth = 72,
  onColumnWidthsChange,
  resizableColumns = true,
  size = 'small',
  ...tableProps
}: ErDataTableProps<RecordType>) {
  useErLocale();
  const resizeStateRef = useRef<ResizeState | null>(null);
  const [columnWidths, setColumnWidths] = useState<ColumnWidthMap>(() =>
    collectColumnWidths(columns ?? []),
  );

  useEffect(() => {
    setColumnWidths((previousWidths) => syncColumnWidths(previousWidths, columns ?? []));
  }, [columns]);

  useEffect(() => {
    const handleMouseMove = (event: MouseEvent) => {
      const resizeState = resizeStateRef.current;
      if (!resizeState) {
        return;
      }

      const nextClientX = Number.isFinite(event.clientX) ? event.clientX : resizeState.startX;
      const delta = nextClientX - resizeState.startX;
      const nextWidth = Math.max(resizeState.minWidth, resizeState.startWidth + delta);
      if (!Number.isFinite(nextWidth)) {
        return;
      }
      setColumnWidths((previousWidths) => {
        if (previousWidths[resizeState.columnKey] === nextWidth) {
          return previousWidths;
        }
        const nextWidths = {
          ...previousWidths,
          [resizeState.columnKey]: nextWidth,
        };
        onColumnWidthsChange?.(nextWidths);
        return nextWidths;
      });
    };

    const handleMouseUp = () => {
      resizeStateRef.current = null;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [onColumnWidthsChange]);

  const handleResizeStart = useMemo(
    () => (columnKey: string, width: number) => (event: React.MouseEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      resizeStateRef.current = {
        columnKey,
        minWidth: minColumnWidth,
        startWidth: width,
        startX: Number.isFinite(event.clientX) ? event.clientX : 0,
      };
      document.body.style.cursor = 'col-resize';
      document.body.style.userSelect = 'none';
    },
    [minColumnWidth],
  );

  const mergedColumns = useMemo(() => {
    if (!columns || !resizableColumns) {
      return columns;
    }
    return mapColumnsWithResize(columns, columnWidths, minColumnWidth, '', handleResizeStart);
  }, [columnWidths, columns, handleResizeStart, minColumnWidth, resizableColumns]);

  const mergedComponents = useMemo(() => {
    if (!resizableColumns) {
      return components;
    }

    return {
      ...components,
      header: {
        ...components?.header,
        cell: ResizableHeaderCell,
      },
    };
  }, [components, resizableColumns]);

  return (
    <Table<RecordType>
      {...tableProps}
      {...(mergedColumns ? { columns: mergedColumns } : {})}
      {...(mergedComponents ? { components: mergedComponents } : {})}
      size={size}
    />
  );
}
