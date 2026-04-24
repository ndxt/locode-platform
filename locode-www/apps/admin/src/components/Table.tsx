import { CaretDownOutlined, CaretRightOutlined } from '@ant-design/icons';
import { Table as AntTable } from 'antd';
import {
  Children,
  cloneElement,
  forwardRef,
  isValidElement,
  useEffect,
  useImperativeHandle,
  useMemo,
  useState,
  type ReactElement,
  type ReactNode,
} from 'react';
import type { SmartTableProps, TableChildProps, TableRef, TableRow } from './types';

function normalizeChildKey(key: string): string {
  return key.replace(/^\.\$/, '').replace(/^\./, '');
}

function withKey(list: TableRow[]): TableRow[] {
  return (list ?? []).map((item, index) => ({
    ...item,
    key: item.key ?? index + 1,
    index: index + 1,
  }));
}

function readRows(response: unknown): { list: TableRow[]; total: number } {
  const payload = (response as { data?: unknown })?.data ?? response;
  const body = (payload as { code?: number; data?: unknown })?.data;
  if ((payload as { code?: number })?.code !== 0) return { list: [], total: 0 };

  if (Array.isArray(body)) {
    return { list: body as TableRow[], total: body.length };
  }

  const list = Array.isArray((body as any)?.objList) ? (body as any).objList : [];
  const total = Number((body as any)?.pageDesc?.totalRows ?? list.length);
  return { list, total };
}

function useChildrenMap(children: ReactNode) {
  return useMemo(() => {
    const keyed = new Map<string, ReactNode>();
    const ordered: Array<{ key?: string; node: ReactNode }> = [];

    Children.toArray(children).forEach((child) => {
      if (isValidElement(child) && child.key !== null) {
        const key = normalizeChildKey(String(child.key));
        keyed.set(key, child);
        ordered.push({ key, node: child });
      } else {
        ordered.push({ node: child });
      }
    });

    return { keyed, ordered };
  }, [children]);
}

function renderChild(child: ReactNode, props: TableChildProps): ReactNode {
  if (isValidElement(child)) {
    return cloneElement(child as ReactElement<any>, props);
  }
  return child;
}

const Table = forwardRef<TableRef, SmartTableProps>(function Table(
  {
    columns = [],
    loading: loadingProp,
    query,
    data = null,
    pagination: paginationProp,
    selection = null,
    useOrder = true,
    banOperation = false,
    children,
    expandedRowRender,
    expandable: expandableProp,
    className,
    scroll,
    ...restProps
  },
  ref,
) {
  const childMap = useChildrenMap(children);
  const [loading, setLoading] = useState(false);
  const [dataSource, setDataSource] = useState<TableRow[]>([]);
  const [params, setParams] = useState<TableRow>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [expandedRowKeys, setExpandedRowKeys] = useState<Array<string | number>>([]);
  const [sortState, setSortState] = useState({ sort: '', order: '' });
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 20,
    total: 0,
    showTotal: (total: number) => `总共 ${total} 条`,
  });

  const computedColumns = useMemo(() => {
    const usedChildKeys = new Set<string>();
    const nextColumns = [...columns];

    if (useOrder && nextColumns.length && !nextColumns.some((item) => item.dataIndex === 'index')) {
      nextColumns.unshift({ title: '', dataIndex: 'index', width: 40, align: 'center' });
    }

    const mappedColumns = nextColumns
      .filter((item) => !banOperation || item.dataIndex !== 'operation')
      .map((item) => {
        const dataIndex = String(item.dataIndex ?? '');
        const child = childMap.keyed.get(dataIndex);
        if (!child) return item;

        usedChildKeys.add(dataIndex);
        return {
          ...item,
          render: (value: unknown, row: TableRow, index: number) =>
            renderChild(child, { value, row, record: row, index }),
        };
      });

    childMap.ordered.forEach(({ key, node }) => {
      if (!key || usedChildKeys.has(key) || (banOperation && key === 'operation')) return;
      mappedColumns.push({
        title: '',
        dataIndex: key,
        render: (value: unknown, row: TableRow, index: number) =>
          renderChild(node, { value, row, record: row, index }),
      });
    });

    return mappedColumns;
  }, [banOperation, childMap, columns, useOrder]);
  const tableClassName = ['table_container', className].filter(Boolean).join(' ');

  const reload = async (
    nextParams?: TableRow,
    page?: { current?: number; pageSize?: number },
    sort?: { sort?: string; order?: string },
  ): Promise<TableRow[]> => {
    setLoading(true);
    setSelectedRowKeys([]);
    setExpandedRowKeys([]);

    if (Array.isArray(data)) {
      const list = withKey(data);
      setDataSource(list);
      setLoading(false);
      return list;
    }

    const queryParams = nextParams ?? params;
    const pageNo = page?.current ?? pagination.current;
    const pageSize = page?.pageSize ?? pagination.pageSize;
    const nextSort = sort ?? sortState;

    setParams(queryParams);
    setSortState({ sort: nextSort.sort ?? '', order: nextSort.order ?? '' });

    if (!query) {
      setLoading(false);
      return [];
    }

    const response = await query({
      ...queryParams,
      pageNo,
      pageSize,
      sort: nextSort.sort ?? '',
      order: nextSort.order ?? '',
    });
    const { list, total } = readRows(response);
    const rows = withKey(list);

    setDataSource(rows);
    setPagination((prev) => ({ ...prev, current: pageNo, pageSize, total }));

    if (selection?.type === 'radio' && rows.length) {
      setSelectedRowKeys([rows[0]?.key as string | number]);
    }

    setLoading(false);
    return rows;
  };

  useImperativeHandle(ref, () => ({ reload }), [
    data,
    params,
    pagination,
    query,
    selection,
    sortState,
  ]);

  useEffect(() => {
    if (Array.isArray(data)) {
      setDataSource(withKey(data));
    }
  }, [data]);

  const rowSelection = selection
    ? {
        ...selection,
        selectedRowKeys,
        onChange: (keys: Array<string | number>, rows: TableRow[]) => {
          setSelectedRowKeys(keys);
          (
            selection.onChange as
              | ((keys: Array<string | number>, rows: TableRow[]) => void)
              | undefined
          )?.(keys, rows);
        },
      }
    : undefined;

  return (
    <AntTable
      {...restProps}
      className={tableClassName}
      size="small"
      loading={loadingProp ?? loading}
      columns={computedColumns as any[]}
      dataSource={dataSource}
      pagination={(paginationProp ?? pagination) as any}
      rowSelection={rowSelection as any}
      expandable={{
        ...((expandableProp as Record<string, unknown> | undefined) ?? {}),
        showExpandColumn:
          (expandableProp as any)?.showExpandColumn ?? Boolean(expandedRowRender || expandableProp),
        expandedRowKeys,
        ...(expandedRowRender ? { expandedRowRender: expandedRowRender as any } : {}),
        onExpand: (expanded, record) => {
          const key = record.key as string | number;
          setExpandedRowKeys((prev) =>
            expanded
              ? record.children === undefined
                ? [key]
                : [...prev, key]
              : prev.filter((item) => item !== key),
          );
          (expandableProp as any)?.onExpand?.(expanded, record);
        },
        expandIcon:
          (expandableProp as any)?.expandIcon ??
          (expandedRowRender
            ? ({ expanded, onExpand, record }) => (
                <span onClick={(event) => onExpand(record, event)} style={{ cursor: 'pointer' }}>
                  {expanded ? <CaretDownOutlined /> : <CaretRightOutlined />}
                </span>
              )
            : () => null),
      }}
      scroll={scroll ?? { y: '100%' }}
      onChange={(nextPagination: any, _filters: any, sorter: any) => {
        const sort = sorter?.field ? String(sorter.field) : '';
        const order = sorter?.order ? String(sorter.order).replace('end', '') : '';
        void reload(
          undefined,
          { current: nextPagination?.current, pageSize: nextPagination?.pageSize },
          { sort, order },
        );
      }}
      onRow={(record) => ({
        onClick: () => {
          if (selection?.type === 'radio') {
            setSelectedRowKeys([record.key as string | number]);
          }
        },
      })}
    />
  );
});

export default Table;
