import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TableManager } from './TableManager';
import type { DisplayTableNode, TableNode } from '../types';

describe('TableManager', () => {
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
            schemaStatus: 'remote_only',
            displayStatus: 'remote_missing',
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
        displayNode={displayNode}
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
            schemaStatus: 'remote_only',
            displayStatus: 'remote_missing',
            isProjected: true,
          },
        ],
        schemaStatus: 'remote_only',
        displayStatus: 'remote_missing',
        statusOrigin: 'remote',
        isRemoteProjection: true,
        isReadonly: true,
      },
    };

    const onUpdateColumns = vi.fn();

    const { container } = render(
      <TableManager
        documentNode={null}
        displayNode={displayNode}
        readOnly
        onClose={() => {}}
        onUpdateColumns={onUpdateColumns}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: '添加字段' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '添加字段' }));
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
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };
    const onSyncMetadata = vi.fn();

    render(
      <TableManager
        documentNode={null}
        displayNode={displayNode}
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
});
