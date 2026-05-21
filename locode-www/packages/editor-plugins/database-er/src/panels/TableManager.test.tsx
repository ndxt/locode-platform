import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TableManager } from './TableManager';
import type { DisplayTableNode, TableNode } from '../types';

describe('TableManager', () => {
  function inferCompareKind(item: {
    schemaStatus?: string;
    displayStatus?: string;
    physicalDriftStatus?: string;
  }) {
    if (item.physicalDriftStatus === 'metadata_missing_in_physical') {
      return 'physical_missing';
    }
    if (item.displayStatus === 'deleted_intent') {
      return 'delete_intent';
    }
    if (item.displayStatus === 'local_only') {
      return 'draft_only';
    }
    if (item.schemaStatus === 'synced' || item.schemaStatus === 'different') {
      return item.schemaStatus;
    }
    if (item.schemaStatus === 'physical_only') {
      return 'physical_only';
    }
    return 'metadata_only';
  }

  function withCompareKinds(displayNode: DisplayTableNode): DisplayTableNode {
    const data = displayNode.data as any;
    return {
      ...displayNode,
      data: {
        ...data,
        compareKind: data.compareKind ?? inferCompareKind(data),
        columns: data.columns.map((column: any) => ({
          ...column,
          compareKind: column.compareKind ?? inferCompareKind(column),
        })),
      },
    };
  }

  it('adds columns from the persisted node only and ignores projected display rows', () => {
    const documentNode: TableNode = {
      id: 'table-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'CUSTOMER',
        columns: [{ name: 'CUSTOMER_ID', type: 'INT', isPrimaryKey: true }],
      },
    };

    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'CUSTOMER',
        tableLabelName: '客户表',
        columns: [
          {
            name: 'CUSTOMER_ID',
            type: 'INT',
            fieldLabelName: '客户编码',
            isPrimaryKey: true,
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
          {
            name: 'REMOTE_ONLY',
            type: 'VARCHAR(20)',
            schemaStatus: 'metadata_only',
            displayStatus: 'out_of_sync',
            isProjected: true,
          },
        ],
        schemaStatus: 'different',
        displayStatus: 'different',
        statusOrigin: 'both',
      },
    };

    const onUpdateColumns = vi.fn();

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onClose={() => {}}
        onUpdateColumns={onUpdateColumns}
        onUpdateTableName={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '添加字段' }));

    expect(screen.getByText('客户表')).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /中文名/ })).toBeInTheDocument();
    expect(screen.getByDisplayValue('客户编码')).toBeInTheDocument();
    expect(screen.queryByText('状态')).not.toBeInTheDocument();
    expect(onUpdateColumns).toHaveBeenCalledTimes(1);
    expect(onUpdateColumns).toHaveBeenCalledWith('table-1', [
      { name: 'CUSTOMER_ID', type: 'INT', isPrimaryKey: true },
      { name: 'NEW_FIELD', type: 'VARCHAR(50)', syncState: 'added' },
    ]);
  });

  it('keeps remote-only tables readonly even when the panel is open', () => {
    const displayNode: DisplayTableNode = {
      id: '__remote_projection__orders',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'ORDERS',
        columns: [
          {
            name: 'ORDER_ID',
            type: 'INT',
            isPrimaryKey: true,
            schemaStatus: 'metadata_only',
            displayStatus: 'out_of_sync',
            isProjected: true,
          },
        ],
        schemaStatus: 'metadata_only',
        displayStatus: 'out_of_sync',
        statusOrigin: 'metadata',
        isRemoteProjection: true,
        isReadonly: true,
      },
    };

    const onUpdateColumns = vi.fn();

    const { container } = render(
      <TableManager
        documentNode={null}
        displayNode={withCompareKinds(displayNode)}
        readOnly
        onClose={() => {}}
        onUpdateColumns={onUpdateColumns}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.queryByRole('button', { name: '添加字段' })).not.toBeInTheDocument();
    expect(screen.queryByText('状态')).not.toBeInTheDocument();
    expect(container.querySelector('.ant-btn-dangerous')).toBeNull();
    expect(onUpdateColumns).not.toHaveBeenCalled();
  });

  it('shows a sync-only structure view for locode metadata sync targets', () => {
    const displayNode: DisplayTableNode = {
      id: 'table-sync-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        tableLabelName: '用户表',
        columns: [
          {
            name: 'USER_CODE',
            type: 'string(100)',
            fieldLabelName: '用户编码',
            schemaStatus: 'physical_only',
            displayStatus: 'out_of_sync',
          },
        ],
        schemaStatus: 'physical_only',
        displayStatus: 'out_of_sync',
        statusOrigin: 'physical',
      },
    };
    const onSyncMetadata = vi.fn();

    render(
      <TableManager
        documentNode={null}
        displayNode={withCompareKinds(displayNode)}
        showMetadataSyncAction
        onClose={() => {}}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
        onSyncMetadata={onSyncMetadata}
      />,
    );

    expect(screen.queryByText('数据')).not.toBeInTheDocument();
    expect(screen.queryByText('建表语句')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '添加字段' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: /同\s*步/ })).toBeInTheDocument();
    expect(screen.queryByDisplayValue('用户编码')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /同\s*步/ }));
    expect(onSyncMetadata).toHaveBeenCalledTimes(1);
  });

  it('renders remote metadata table data in the data tab', () => {
    const documentNode: TableNode = {
      id: 'table-data-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [{ name: 'USER_CODE', type: 'string(100)', isPrimaryKey: true }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'USERS',
        tableLabelName: '用户表',
        columns: [
          {
            name: 'USER_CODE',
            type: 'string(100)',
            fieldLabelName: '用户编码',
            isPrimaryKey: true,
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };
    const onRefreshTableData = vi.fn();
    const onTableDataPageChange = vi.fn();

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        tableDataMode="remote"
        tableDataResult={{
          rows: [
            {
              user_code: 'U0001',
              user_name: '张三',
            },
          ],
          pageNo: 1,
          pageSize: 20,
          total: 1,
        }}
        hasRemoteTableDataSource
        onRefreshTableData={onRefreshTableData}
        onTableDataPageChange={onTableDataPageChange}
        onClose={() => {}}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    fireEvent.click(screen.getByText('数据'));

    expect(screen.getByText('数据预览')).toBeInTheDocument();
    expect(screen.queryByText('SQL查询')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '刷新' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /user_code/ })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /user_name/ })).toBeInTheDocument();
    expect(screen.getByText('U0001')).toBeInTheDocument();
    expect(screen.getByText('张三')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: '刷新' }));
    expect(onRefreshTableData).toHaveBeenCalledTimes(1);
  });
});
