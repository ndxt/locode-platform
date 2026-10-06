import { adminText, useAdminLocale } from '../i18n';
import { GripVertical } from 'lucide-react';
import type { CSSProperties, DragEvent, ReactNode } from 'react';
import { useCallback, useMemo, useRef, useState } from 'react';
import type {
  AdminTableTreeBlockProps,
  AdminTableTreeColumn,
  AdminTableTreeDragHandleProps,
  AdminTableTreeDropPosition,
  AdminTableTreeIndentProps,
  AdminTableTreeRow,
} from '../types';

function cx(...names: Array<string | false | null | undefined>): string {
  return names.filter(Boolean).join(' ');
}

function sortRecords<T>(
  records: T[],
  getKey: (record: T) => string,
  getSortValue: (record: T) => number,
): T[] {
  return [...records].sort(
    (first, second) =>
      Number(getSortValue(first) ?? 0) - Number(getSortValue(second) ?? 0) ||
      getKey(first).localeCompare(getKey(second)),
  );
}

function buildTableTreeRows<T>(
  records: T[],
  isTree: boolean,
  getKey: (record: T) => string,
  getParentKey: (record: T) => string,
  getSortValue: (record: T) => number,
): AdminTableTreeRow<T>[] {
  const sorted = sortRecords(records, getKey, getSortValue);
  if (!isTree) {
    return sorted.map((record, index) => ({
      record,
      depth: 0,
      displayOrder: index + 1,
    }));
  }

  const availableKeys = new Set(sorted.map(getKey).filter(Boolean));
  const childrenByParent = new Map<string, T[]>();
  const roots: T[] = [];

  for (const record of sorted) {
    const parentKey = getParentKey(record).trim();
    if (!parentKey || !availableKeys.has(parentKey)) {
      roots.push(record);
      continue;
    }
    childrenByParent.set(parentKey, [...(childrenByParent.get(parentKey) ?? []), record]);
  }

  const rows: AdminTableTreeRow<T>[] = [];
  const visit = (record: T, depth: number) => {
    rows.push({ record, depth, displayOrder: rows.length + 1 });
    for (const child of childrenByParent.get(getKey(record)) ?? []) {
      visit(child, depth + 1);
    }
  };
  roots.forEach((record) => visit(record, 0));
  return rows;
}

function getDropPosition(
  event: DragEvent<HTMLElement>,
  isTree: boolean,
): AdminTableTreeDropPosition {
  const rect = event.currentTarget.getBoundingClientRect();
  const height = rect.height || 1;
  const offsetY = event.clientY - rect.top;
  if (!isTree) {
    return offsetY < height / 2 ? 'before' : 'after';
  }
  if (offsetY < height * 0.28) return 'before';
  if (offsetY > height * 0.72) return 'after';
  return 'inside';
}

function wouldCreateCycle<T>(
  sourceKey: string,
  nextParentKey: string,
  records: T[],
  getKey: (record: T) => string,
  getParentKey: (record: T) => string,
): boolean {
  if (!nextParentKey) return false;
  if (sourceKey === nextParentKey) return true;

  const recordByKey = new Map(records.map((record) => [getKey(record), record] as const));
  let current = recordByKey.get(nextParentKey);
  while (current) {
    const parentKey = getParentKey(current).trim();
    if (!parentKey) return false;
    if (parentKey === sourceKey) return true;
    current = recordByKey.get(parentKey);
  }
  return false;
}

function getColumnKey<T>(column: AdminTableTreeColumn<T>, index: number): string {
  return String(column.key ?? column.dataIndex ?? index);
}

function getColumnTitle<T>(column: AdminTableTreeColumn<T>): ReactNode {
  return typeof column.title === 'function' ? null : column.title;
}

function getGridTemplate<T>(columns: AdminTableTreeColumn<T>[]): string {
  return columns
    .map((column) => {
      if (typeof column.width === 'number') {
        return `${column.width}px`;
      }
      if (typeof column.width === 'string') {
        return column.width;
      }
      return 'minmax(0, 1fr)';
    })
    .join(' ');
}

function getCellValue<T>(column: AdminTableTreeColumn<T>, row: AdminTableTreeRow<T>): unknown {
  const dataIndex = column.dataIndex;
  if (!dataIndex) return undefined;
  const path = Array.isArray(dataIndex) ? dataIndex : [dataIndex];
  return path.reduce<unknown>((value, key) => {
    if (value && typeof value === 'object') {
      return (value as Record<string, unknown>)[String(key)];
    }
    return undefined;
  }, row);
}

function renderCell<T>(
  column: AdminTableTreeColumn<T>,
  row: AdminTableTreeRow<T>,
  rowIndex: number,
): ReactNode {
  const value = getCellValue(column, row);
  if (column.render) {
    return column.render(value, row, rowIndex) as ReactNode;
  }
  return value === null || value === undefined || value === '' ? '-' : String(value);
}

function getCellClassName<T>(column: AdminTableTreeColumn<T>): string {
  return cx(
    'admin-table-tree-block__cell',
    column.className,
    column.ellipsis ? 'admin-table-tree-block__cell--ellipsis' : '',
    column.align ? `admin-table-tree-block__cell--${column.align}` : '',
  );
}

export function AdminTableTreeBlock<T>({
  className,
  columns,
  dataSource,
  disabled = false,
  emptyText = adminText('none'),
  getKey,
  getParentKey,
  getSortValue,
  isTree = false,
  loading = false,
  onInvalidDrop,
  onReorder,
  scroll = { y: '100%' },
  setParentKey,
  setSortValue,
}: AdminTableTreeBlockProps<T>) {
  const locale = useAdminLocale();
  const [draggingKey, setDraggingKey] = useState('');
  const [dragTarget, setDragTarget] = useState<{
    key: string;
    position: AdminTableTreeDropPosition;
  } | null>(null);
  const draggingKeyRef = useRef('');

  const gridTemplateColumns = useMemo(() => getGridTemplate(columns), [locale, columns]);
  const bodyStyle = useMemo<CSSProperties>(
    () => ({
      maxHeight: scroll?.y,
    }),
    [locale, scroll?.y],
  );

  const tableRows = useMemo(
    () => buildTableTreeRows(dataSource, isTree, getKey, getParentKey, getSortValue),
    [locale, dataSource, getKey, getParentKey, getSortValue, isTree],
  );

  const clearDragState = useCallback(() => {
    draggingKeyRef.current = '';
    setDraggingKey('');
    setDragTarget(null);
  }, []);

  const reorderRecords = useCallback(
    (targetRecord: T, position: AdminTableTreeDropPosition) => {
      const sourceKey = draggingKeyRef.current || draggingKey;
      const targetKey = getKey(targetRecord);
      if (!sourceKey || sourceKey === targetKey || disabled) {
        return;
      }

      const sourceRecord = dataSource.find((record) => getKey(record) === sourceKey);
      if (!sourceRecord) {
        return;
      }

      const nextParentKey =
        isTree && position === 'inside'
          ? targetKey
          : isTree
            ? getParentKey(targetRecord).trim()
            : '';
      if (isTree && wouldCreateCycle(sourceKey, nextParentKey, dataSource, getKey, getParentKey)) {
        onInvalidDrop?.('cycle');
        return;
      }

      const recordsWithoutSource = dataSource.filter((record) => getKey(record) !== sourceKey);
      const targetSiblings = sortRecords(
        recordsWithoutSource.filter((record) => getParentKey(record).trim() === nextParentKey),
        getKey,
        getSortValue,
      );
      const targetIndex = targetSiblings.findIndex((record) => getKey(record) === targetKey);
      const insertIndex =
        position === 'inside'
          ? targetSiblings.length
          : Math.max(0, targetIndex + (position === 'after' ? 1 : 0));

      if (position !== 'inside' && targetIndex < 0) {
        return;
      }

      const previousParentKey = isTree ? getParentKey(sourceRecord).trim() : '';
      const nextSourceRecord = setParentKey(sourceRecord, nextParentKey);
      const orderedTargetSiblings = [...targetSiblings];
      orderedTargetSiblings.splice(insertIndex, 0, nextSourceRecord);

      const nextOrderByKey = new Map<string, number>();
      const collectSiblingOrders = (parentKey: string) => {
        sortRecords(
          recordsWithoutSource.filter((record) => getParentKey(record).trim() === parentKey),
          getKey,
          getSortValue,
        ).forEach((record, index) => {
          nextOrderByKey.set(getKey(record), index + 1);
        });
      };

      if (previousParentKey !== nextParentKey) {
        collectSiblingOrders(previousParentKey);
      }
      orderedTargetSiblings.forEach((record, index) => {
        nextOrderByKey.set(getKey(record), index + 1);
      });

      const nextRecords = dataSource.map((record) => {
        const key = getKey(record);
        const nextSortValue = nextOrderByKey.get(key);
        if (key === sourceKey) {
          return setSortValue(setParentKey(record, nextParentKey), nextSortValue ?? 1);
        }
        return nextSortValue ? setSortValue(record, nextSortValue) : record;
      });

      void onReorder?.(nextRecords);
    },
    [
      dataSource,
      disabled,
      draggingKey,
      getKey,
      getParentKey,
      getSortValue,
      isTree,
      onInvalidDrop,
      onReorder,
      setParentKey,
      setSortValue,
    ],
  );

  return (
    <div className={cx('admin-table-tree-block', className)}>
      <div className="admin-table-tree-block__head" style={{ gridTemplateColumns }} role="row">
        {columns.map((column, index) => (
          <span
            key={getColumnKey(column, index)}
            className={getCellClassName(column)}
            role="columnheader"
          >
            {getColumnTitle(column)}
          </span>
        ))}
      </div>
      <div className="admin-table-tree-block__body" style={bodyStyle}>
        {loading ? (
          <div className="admin-table-tree-block__empty">{adminText('loading')}</div>
        ) : null}
        {!loading && tableRows.length === 0 ? (
          <div className="admin-table-tree-block__empty">{emptyText}</div>
        ) : null}
        {!loading
          ? tableRows.map((row, rowIndex) => {
              const key = getKey(row.record);
              const rowClassName = cx(
                'admin-table-tree-block__row',
                draggingKey === key && 'admin-table-tree-block__row--dragging',
                dragTarget?.key === key
                  ? `admin-table-tree-block__row--drop-${dragTarget.position}`
                  : '',
              );
              return (
                <div
                  key={key}
                  className={rowClassName}
                  style={{ gridTemplateColumns }}
                  draggable={!disabled}
                  role="row"
                  onDragStart={(event) => {
                    if (disabled) {
                      event.preventDefault();
                      return;
                    }
                    draggingKeyRef.current = key;
                    setDraggingKey(key);
                    event.dataTransfer.effectAllowed = 'move';
                    event.dataTransfer.setData('text/plain', key);
                  }}
                  onDragOver={(event) => {
                    if (disabled || !draggingKeyRef.current || draggingKeyRef.current === key) {
                      return;
                    }
                    event.preventDefault();
                    const position = getDropPosition(event, isTree);
                    setDragTarget({ key, position });
                    event.dataTransfer.dropEffect = 'move';
                  }}
                  onDragLeave={() => {
                    if (dragTarget?.key === key) {
                      setDragTarget(null);
                    }
                  }}
                  onDrop={(event) => {
                    event.preventDefault();
                    const position =
                      dragTarget?.key === key
                        ? dragTarget.position
                        : getDropPosition(event, isTree);
                    reorderRecords(row.record, position);
                    clearDragState();
                  }}
                  onDragEnd={clearDragState}
                >
                  {columns.map((column, columnIndex) => (
                    <span
                      key={getColumnKey(column, columnIndex)}
                      className={getCellClassName(column)}
                      role="cell"
                    >
                      {renderCell(column, row, rowIndex)}
                    </span>
                  ))}
                </div>
              );
            })
          : null}
      </div>
    </div>
  );
}

export function AdminTableTreeDragHandle({ depth = 0 }: AdminTableTreeDragHandleProps) {
  const locale = useAdminLocale();
  return (
    <span className="admin-table-tree-block__drag-handle" style={{ paddingLeft: depth * 18 }}>
      <GripVertical size={14} />
    </span>
  );
}

export function AdminTableTreeIndent({ children, depth }: AdminTableTreeIndentProps) {
  const locale = useAdminLocale();
  return (
    <span className="admin-table-tree-block__indent" style={{ paddingLeft: depth * 18 }}>
      {children}
    </span>
  );
}
