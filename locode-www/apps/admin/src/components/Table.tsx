import { CaretDownOutlined, CaretRightOutlined } from '@ant-design/icons';
import { Table as AntTable } from 'antd';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useState } from 'react';
import type { TableRef } from './types';

function setKey(list: any[]): Record<string, unknown>[] {
  return (list ?? []).map((item, index) => ({
    ...item,
    key: item?.key ?? index + 1,
    index: index + 1,
  }));
}

const Table = forwardRef<TableRef, any>(function Table(
  {
    columns = [],
    loading: loadingProp,
    query,
    data = null,
    pagination: paginationProp,
    selection = null,
    useOrder = true,
    banOperation = false,

    expandedRowRender,
    ...restProps
  },
  ref,
) {
  const [loading, setLoading] = useState(false);
  const [dataSource, setDataSource] = useState<Record<string, unknown>[]>([]);
  const [params, setParams] = useState<Record<string, unknown>>({});
  const [selectedRowKeys, setSelectedRowKeys] = useState<Array<string | number>>([]);
  const [expandedRowKeys, setExpandedRowKeys] = useState<Array<string | number>>([]);
  const [sortState, setSortState] = useState<{ sort: string; order: string }>({ sort: '', order: '' });
  const [pagination, setPagination] = useState({
    current: 1,
    pageSize: 20,
    total: 0,
    showTotal: (total: number) => `总共 ${total} 条`,
  });

  const computedColumns = useMemo(() => {
    let cols = [...(columns as any[])];

    if (useOrder && cols.length) {
      const hasOrder = cols.some((item) => item?.dataIndex === 'index');
      if (!hasOrder) {
        cols.unshift({ title: '', dataIndex: 'index', width: 40, align: 'center' });
      }
    }

    if (banOperation) {
      cols = cols.filter((item) => item?.dataIndex !== 'operation');
    }

    return cols;
  }, [banOperation, columns, useOrder]);

  const reload = async (
    nextParams?: Record<string, unknown>,
    page?: { current?: number; pageSize?: number },
    sort?: { sort?: string; order?: string },
  ): Promise<Record<string, unknown>[]> => {
    setLoading(true);
    setSelectedRowKeys([]);
    setExpandedRowKeys([]);

    if (Array.isArray(data)) {
      const list = setKey(data);
      setDataSource(list);
      setLoading(false);
      return list;
    }

    const queryParams = nextParams ?? params;
    const current = page?.current ?? pagination.current;
    const pageSize = page?.pageSize ?? pagination.pageSize;
    const querySort = sort ?? sortState;

    setParams(queryParams);
    setSortState({ sort: querySort.sort ?? '', order: querySort.order ?? '' });

    if (typeof query !== 'function') {
      setLoading(false);
      return [];
    }

    const response = await query({
      ...queryParams,
      pageNo: current,
      pageSize,
      sort: querySort.sort ?? '',
      order: querySort.order ?? '',
    });

    const payload = response?.data ?? response;
    const code = payload?.code;
    const rawData = payload?.data;

    if (code === 0) {
      const list = Array.isArray(rawData)
        ? rawData
        : Array.isArray(rawData?.objList)
          ? rawData.objList
          : [];

      const dataRows = setKey(list as any[]);
      setDataSource(dataRows);

      const total = rawData?.pageDesc?.totalRows ?? dataRows.length;
      setPagination((prev) => ({ ...prev, current, pageSize, total }));

      if ((selection as any)?.type === 'radio' && dataRows.length) {
        const firstKey = dataRows[0]?.key as string | number;
        setSelectedRowKeys([firstKey]);
      }

      setLoading(false);
      return dataRows;
    }

    setLoading(false);
    return [];
  };

  useImperativeHandle(ref, () => ({ reload }), [data, params, pagination.current, pagination.pageSize, query, selection, sortState]);

  useEffect(() => {
    if (Array.isArray(data)) {
      setDataSource(setKey(data));
    }
  }, [data]);

  const rowSelection = selection
    ? { ...(selection as object), selectedRowKeys, onChange: (keys: Array<string | number>) => setSelectedRowKeys(keys) }
    : undefined;

  const expandable: any = {
    expandedRowKeys,
    onExpand: (expanded: boolean, record: any) => {
      const key = record?.key as string | number;
      setExpandedRowKeys((prev) => {
        if (expanded) {
          return record?.children === undefined ? [key] : [...prev, key];
        }
        return prev.filter((item) => item !== key);
      });
    },
    expandIcon: ({ expanded, onExpand, record }: any) => (
      <span onClick={(event) => onExpand(record, event)} style={{ cursor: 'pointer' }}>
        {expanded ? <CaretDownOutlined /> : <CaretRightOutlined />}
      </span>
    ),
  };

  if (typeof expandedRowRender === 'function') {
    expandable.expandedRowRender = (record: Record<string, unknown>) => expandedRowRender(record);
  }

  return (
    <AntTable
      {...restProps}
      size="small"
      loading={loadingProp ?? loading}
      columns={computedColumns as any[]}
      dataSource={dataSource}
      pagination={(paginationProp ?? pagination) as any}
      rowSelection={rowSelection as any}
      expandable={expandable}
      scroll={{ y: 520 }}
      onChange={(nextPagination: any, _filters: any, sorter: any) => {
        const sort = sorter?.field ? String(sorter.field) : '';
        const order = sorter?.order ? String(sorter.order).replace('end', '') : '';
        void reload(undefined, { current: nextPagination?.current, pageSize: nextPagination?.pageSize }, { sort, order });
      }}
      onRow={(record: any) => ({
        onClick: () => {
          if ((selection as any)?.type === 'radio') {
            setSelectedRowKeys([record.key as string | number]);
          }
        },
      })}
    />
  );
});

export default Table;
