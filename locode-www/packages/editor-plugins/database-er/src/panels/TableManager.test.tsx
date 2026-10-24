import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TableManager } from './TableManager';
import type { DisplayTableNode, TableNode } from '../types';
import { DatabaseEditSession, DatabaseEditSessions } from '../edit-sessions';
import { collectDraftTableDefinitionIssues, DATABASE_FIELD_TYPES } from '@shenbi/schema';
import { tableIdentityKey } from '../table-identity';

if (!Element.prototype.scrollIntoView) {
  Element.prototype.scrollIntoView = vi.fn();
}

if (!globalThis.IntersectionObserver) {
  globalThis.IntersectionObserver = class IntersectionObserverMock {
    readonly root = null;
    readonly rootMargin = '0px';
    readonly thresholds = [];

    disconnect() {}
    observe() {}
    takeRecords() {
      return [];
    }
    unobserve() {}
  };
}

describe('TableManager', () => {
  it('retains incomplete unsaved structure diagnostics across panel unmount and clears after discard', async () => {
    const sessions = new DatabaseEditSessions(
      () => new Set(['file']),
      () => {},
    );
    const session = sessions.acquire('file', 'db', 'T');
    const node: TableNode = {
      id: 't',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'T',
        resourceId: 'db',
        columns: [{ name: 'ID', type: 'long', isPrimaryKey: true }],
      },
    };
    const display = withCompareKinds({
      ...node,
      data: {
        ...node.data,
        columns: node.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
        })),
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    } as DisplayTableNode);
    const props = {
      documentNode: node,
      displayNode: display,
      editSession: session,
      onUpdateColumns: () => {},
      onUpdateTableName: () => {},
    };
    const view = render(<TableManager {...props} />);
    fireEvent.click(screen.getByRole('button', { name: '新增字段' }));
    const input = screen.getByDisplayValue('NEW_COLUMN');
    fireEvent.change(input, { target: { value: '' } });
    fireEvent.keyDown(input, { key: 'Enter' });
    const key = tableIdentityKey('db', 'T');
    await waitFor(() =>
      expect(
        collectDraftTableDefinitionIssues({ columns: sessions.getDraftEdits('file').get(key) }),
      ).toContainEqual({ code: 'missing_column_name', columnIndex: 1 }),
    );
    view.unmount();
    expect(session.structurePending).toBe(true);
    expect(
      collectDraftTableDefinitionIssues({ columns: sessions.getDraftEdits('file').get(key) }),
    ).toContainEqual({ code: 'missing_column_name', columnIndex: 1 });
    render(<TableManager {...props} />);
    fireEvent.click(
      within(screen.getByRole('row', { name: '2 string 100 NULL' })).getAllByRole('gridcell')[0]!,
    );
    fireEvent.click(screen.getByRole('button', { name: '撤销', exact: true }));
    await waitFor(() => expect(sessions.getDraftEdits('file').size).toBe(0));
  });
  it('opens the existing publish preview from DDL and requires saved structure first', async () => {
    const node: TableNode = {
      id: 'ddl',
      type: 'table',
      position: { x: 0, y: 0 },
      data: { tableName: 'T', columns: [{ name: 'AMOUNT', type: 'money', fieldType: 'money' }] },
    };
    const display: DisplayTableNode = {
      ...node,
      data: {
        ...node.data,
        columns: node.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'different',
          displayStatus: 'local_only',
          compareKind: 'draft_only',
        })),
        schemaStatus: 'different',
        displayStatus: 'different',
        compareKind: 'different',
        statusOrigin: 'both',
      },
    };
    const preview = vi.fn();
    render(
      <TableManager
        documentNode={node}
        displayNode={display}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
        onPublishTable={preview}
        canPublishTable
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'DDL' }));
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '查看发布预览' }));
    expect(preview).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('tab', { name: '表结构' }));
    fireEvent.click(screen.getByRole('button', { name: '新增字段' }));
    await screen.findByDisplayValue('NEW_COLUMN');
    fireEvent.click(screen.getByRole('tab', { name: 'DDL' }));
    expect(screen.getByRole('button', { name: '查看发布预览' })).toBeDisabled();
    expect(
      screen.getByText('表结构或属性有未保存修改，请先保存，再查看对应的 SQL。'),
    ).toBeInTheDocument();
    expect(preview).toHaveBeenCalledTimes(1);
  });

  it('explains a published table without pending SQL using the saved design response', async () => {
    const node: TableNode = {
      id: 'ddl-empty',
      type: 'table',
      position: { x: 0, y: 0 },
      data: { tableName: 'T', columns: [{ name: 'ID', type: 'long' }] },
    };
    const display = withCompareKinds({
      ...node,
      data: {
        ...node.data,
        columns: node.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
        })),
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    } as DisplayTableNode);
    const preview = vi.fn();
    const readDdl = vi.fn(async () => ({
      createSql: 'CREATE TABLE T (ID BIGINT);',
      publishSql: [],
    }));
    render(
      <TableManager
        documentNode={node}
        displayNode={display}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
        onPublishTable={preview}
        onReadTableDdl={readDdl}
        publishDisabledReason="当前没有待发布 SQL。"
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: 'DDL' }));
    await screen.findByText('CREATE TABLE T (ID BIGINT);');
    fireEvent.click(screen.getByRole('tab', { name: '发布 SQL' }));
    expect(screen.getByText('无发布 SQL，本次无需执行 DDL。')).toBeInTheDocument();
    expect(readDdl).toHaveBeenCalledOnce();
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '查看发布预览' })).toBeDisabled();
    expect(preview).not.toHaveBeenCalled();
  });
  it.each(DATABASE_FIELD_TYPES)(
    'saves newly selected %s using its exact logical type code',
    async (fieldType) => {
      const documentNode: TableNode = {
        id: 'new-type',
        type: 'table',
        position: { x: 0, y: 0 },
        data: { tableName: 'TYPES', draftFingerprint: 'opened', columns: [] },
      };
      const displayNode: DisplayTableNode = {
        ...documentNode,
        data: {
          ...documentNode.data,
          schemaStatus: 'different',
          displayStatus: 'local_only',
          compareKind: 'draft_only',
          statusOrigin: 'both',
        },
      };
      const save = vi.fn();
      render(
        <TableManager
          documentNode={documentNode}
          displayNode={displayNode}
          onUpdateColumns={() => {}}
          onUpdateTableName={() => {}}
          onSaveColumns={save}
        />,
      );
      fireEvent.click(screen.getByRole('button', { name: '新增字段' }));
      await screen.findByDisplayValue('NEW_COLUMN');
      fireEvent.click(screen.getByText('string').closest('[role="gridcell"]')!);
      const select = await screen.findByRole('combobox');
      expect(
        within(select)
          .getAllByRole('option')
          .map((option) => option.getAttribute('value')),
      ).toEqual(DATABASE_FIELD_TYPES);
      fireEvent.change(select, { target: { value: fieldType } });
      fireEvent.click(screen.getByRole('button', { name: '保存' }));
      await waitFor(() =>
        expect(save).toHaveBeenCalledWith(
          'new-type',
          [expect.objectContaining({ fieldType, type: fieldType })],
          'opened',
        ),
      );
      const column = save.mock.calls[0]![1][0];
      expect(column.autoIncrement).toBe(fieldType === 'identity');
      if (fieldType === 'identity') {
        expect(column.isPrimaryKey).toBe(false);
        expect(column.notNull).toBe(true);
      }
      if (fieldType === 'money') expect(column).toMatchObject({ length: 24, scale: 4 });
      if (fieldType === 'fileId' || fieldType === 'enum')
        expect(column).toMatchObject({ length: 64 });
      if (
        ['date', 'timestamp', 'text', 'bytes', 'file', 'object', 'float', 'double'].includes(
          fieldType,
        )
      ) {
        expect(column).not.toHaveProperty('length');
        expect(column).not.toHaveProperty('scale');
      }
    },
  );

  it('identity keeps an independent primary key choice and intrinsic non-null state', async () => {
    const documentNode: TableNode = {
      id: 'identity-non-primary',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'IDENTITY_TEST',
        draftFingerprint: 'opened',
        columns: [{ name: 'SEQUENCE', type: 'identity', fieldType: 'identity' }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        ...documentNode.data,
        columns: documentNode.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'different',
          displayStatus: 'local_only',
          compareKind: 'draft_only',
        })),
        schemaStatus: 'different',
        displayStatus: 'local_only',
        compareKind: 'draft_only',
        statusOrigin: 'both',
      },
    };
    const save = vi.fn();
    render(
      <TableManager
        documentNode={documentNode}
        displayNode={displayNode}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
        onSaveColumns={save}
      />,
    );
    const row = screen.getByText('SEQUENCE').closest('[role="row"]')! as HTMLElement;
    const [primaryKey, notNull, autoIncrement] = within(row).getAllByRole('checkbox');
    expect(primaryKey).toBeEnabled();
    expect(primaryKey).not.toBeChecked();
    expect(notNull).toBeChecked();
    expect(notNull).toBeDisabled();
    expect(autoIncrement).toBeChecked();
    fireEvent.click(primaryKey!);
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]![1]).toEqual([
      expect.objectContaining({ fieldType: 'identity', autoIncrement: true, notNull: true }),
    ]);
    expect(save.mock.calls[0]![1][0].isPrimaryKey).toBe(true);
  });

  it('saves editable decimal precision and retains existing fixed-type column data', async () => {
    const columns = [
      { name: 'AMOUNT', type: 'decimal', fieldType: 'decimal', length: 18, scale: 2 },
      {
        name: 'OLD_DATE',
        type: 'TIMESTAMP',
        fieldType: 'datetime',
        length: 26,
        scale: 6,
        defaultValue: 'CURRENT_TIMESTAMP',
      },
      { name: 'OLD_BYTES', type: 'VARBINARY', fieldType: 'bytes', length: 1024 },
    ];
    const documentNode: TableNode = {
      id: 'decimal',
      type: 'table',
      position: { x: 0, y: 0 },
      data: { tableName: 'TYPES', columns },
    };
    const displayNode = withCompareKinds({
      ...documentNode,
      data: {
        ...documentNode.data,
        columns: columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
        })),
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    } as DisplayTableNode);
    const save = vi.fn();
    render(
      <TableManager
        documentNode={documentNode}
        displayNode={displayNode}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
        onSaveColumns={save}
      />,
    );
    fireEvent.click(screen.getByText('18').closest('[role="gridcell"]')!);
    const lengthInput = await screen.findByDisplayValue('18');
    fireEvent.change(lengthInput, { target: { value: '20' } });
    fireEvent.keyDown(lengthInput, { key: 'Enter' });
    const amountRow = screen.getByText('AMOUNT').closest('[role="row"]')!;
    fireEvent.click(
      within(amountRow as HTMLElement)
        .getByText('2')
        .closest('[role="gridcell"]')!,
    );
    const scaleInput = await screen.findByDisplayValue('2');
    fireEvent.change(scaleInput, { target: { value: '5' } });
    fireEvent.keyDown(scaleInput, { key: 'Enter' });
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save.mock.calls[0]![1]).toEqual([
      expect.objectContaining({ name: 'AMOUNT', fieldType: 'decimal', length: 20, scale: 5 }),
      expect.objectContaining({
        name: 'OLD_DATE',
        fieldType: 'datetime',
        length: 26,
        scale: 6,
        defaultValue: 'CURRENT_TIMESTAMP',
      }),
      expect.objectContaining({ name: 'OLD_BYTES', fieldType: 'bytes', length: 1024 }),
    ]);
  });
  it('rejects an old shared draft buffer from a second file without losing its edits', async () => {
    const sessions = new DatabaseEditSessions(
      () => new Set(['file-a', 'file-b']),
      () => {},
    );
    let currentFingerprint = 'opened';
    const save = vi.fn(async (_id: string, _columns: unknown, expectedFingerprint: string) => {
      if (expectedFingerprint !== currentFingerprint)
        throw new Error('草稿已被其他文件修改，请重新读取');
      currentFingerprint = 'saved-a';
      return currentFingerprint;
    });
    const node: TableNode = {
      id: 'shared-draft',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        resourceId: 'db',
        tableName: 'SHARED',
        draftFingerprint: 'opened',
        columns: [{ name: 'ID', type: 'BIGINT' }],
      },
    };
    const display = withCompareKinds({
      ...node,
      data: {
        ...node.data,
        columns: node.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
        })),
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    } as DisplayTableNode);
    const props = {
      documentNode: node,
      displayNode: display,
      onUpdateColumns: () => {},
      onUpdateTableName: () => {},
      onSaveColumns: save,
    };
    const renderBoth = (source = node) => (
      <>
        <div data-testid="file-a">
          <TableManager
            {...props}
            documentNode={source}
            editSession={sessions.acquire('file-a', 'db', 'SHARED')}
          />
        </div>
        <div data-testid="file-b">
          <TableManager
            {...props}
            documentNode={source}
            editSession={sessions.acquire('file-b', 'db', 'SHARED')}
          />
        </div>
      </>
    );
    const view = render(renderBoth());
    const a = within(screen.getByTestId('file-a'));
    const b = within(screen.getByTestId('file-b'));
    fireEvent.click(a.getByRole('button', { name: '新增字段' }));
    fireEvent.click(b.getByRole('button', { name: '新增字段' }));
    fireEvent.click(a.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(a.getByRole('button', { name: '保存' })).toBeDisabled());
    view.rerender(
      renderBoth({
        ...node,
        data: {
          ...node.data,
          draftFingerprint: currentFingerprint,
          columns: [...node.data.columns, { name: 'FROM_A', type: 'VARCHAR(32)' }],
        },
      }),
    );
    fireEvent.click(b.getByRole('button', { name: '保存' }));
    expect(await b.findByText('草稿已被其他文件修改，请重新读取')).toBeInTheDocument();
    expect(save.mock.calls.map((call) => call[2])).toEqual(['opened', 'opened']);
    expect(b.getByDisplayValue('NEW_COLUMN')).toBeInTheDocument();
    expect(b.getByRole('button', { name: '保存' })).toBeEnabled();
    expect(currentFingerprint).toBe('saved-a');
  });
  it('rehydrates structure rows when a rename changes the edit session but retains the node and columns', () => {
    const makeNode = (name: string): TableNode => ({
      id: 'stable-draft-node',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: name,
        resourceId: 'db',
        columns: [
          { name: 'ID', type: 'BIGINT' },
          { name: 'VERSION', type: 'INT' },
        ],
      },
    });
    const makeDisplay = (node: TableNode): DisplayTableNode => ({
      ...node,
      data: {
        ...node.data,
        columns: node.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'different',
          displayStatus: 'local_only',
          compareKind: 'draft_only',
        })),
        schemaStatus: 'different',
        displayStatus: 'local_only',
        compareKind: 'draft_only',
        statusOrigin: 'metadata',
        publishStatus: 'N',
      },
    });
    const before = makeNode('OLD');
    const after = makeNode('RENAMED');
    const sessionBefore = new DatabaseEditSession(
      () => true,
      () => {},
      () => {},
    );
    const sessionAfter = new DatabaseEditSession(
      () => true,
      () => {},
      () => {},
    );
    const props = { onUpdateColumns: () => {}, onUpdateTableName: () => {} };
    const view = render(
      <TableManager
        {...props}
        editSession={sessionBefore}
        documentNode={before}
        displayNode={makeDisplay(before)}
      />,
    );
    expect(screen.getByText('VERSION')).toBeInTheDocument();
    view.rerender(
      <TableManager
        {...props}
        editSession={sessionAfter}
        documentNode={after}
        displayNode={makeDisplay(after)}
      />,
    );
    expect(screen.getByText('VERSION')).toBeInTheDocument();
    expect(
      sessionAfter.get<Array<{ name: string }>>('structureRows')?.map((column) => column.name),
    ).toEqual(['ID', 'VERSION']);
  });

  it('keeps saved draft members visible during a projected compare refresh and respects a genuinely empty draft', async () => {
    let documentNode: TableNode = {
      id: 'refresh-draft',
      type: 'table',
      position: { x: 0, y: 0 },
      data: { tableName: 'SAMPLE', resourceId: 'db', columns: [{ name: 'ID', type: 'BIGINT' }] },
    };
    const display = (projected: boolean): DisplayTableNode => ({
      ...documentNode,
      data: {
        ...documentNode.data,
        columns: documentNode.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'different',
          displayStatus: 'local_only',
          compareKind: 'draft_only',
          isProjected: projected,
        })),
        schemaStatus: 'different',
        displayStatus: 'local_only',
        compareKind: 'draft_only',
        statusOrigin: 'metadata',
        publishStatus: 'N',
      },
    });
    const onSave = vi.fn(async (_id, columns) => {
      documentNode = { ...documentNode, data: { ...documentNode.data, columns } };
    });
    const props = {
      onUpdateColumns: () => {},
      onUpdateTableName: () => {},
      onSaveColumns: onSave,
    };
    const view = render(
      <TableManager {...props} documentNode={documentNode} displayNode={display(false)} />,
    );
    fireEvent.click(screen.getByRole('button', { name: '新增字段' }));
    expect(await screen.findByDisplayValue('NEW_COLUMN')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '保存' })).toBeDisabled());
    view.rerender(
      <TableManager {...props} documentNode={documentNode} displayNode={display(true)} />,
    );
    expect(screen.getByText('ID')).toBeInTheDocument();
    expect(screen.getByText('NEW_COLUMN')).toBeInTheDocument();
    const projection = display(true);
    documentNode = { ...documentNode, data: { ...documentNode.data, columns: [] } };
    view.rerender(<TableManager {...props} documentNode={documentNode} displayNode={projection} />);
    expect(screen.queryByText('NEW_COLUMN')).not.toBeInTheDocument();
    expect(screen.queryByText('ID')).not.toBeInTheDocument();
  });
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

  it('places properties first and retains its edits while switching from the default structure tab', async () => {
    const documentNode: TableNode = {
      id: 'table-properties',
      type: 'table',
      position: { x: 0, y: 0 },
      data: { tableName: 'ORDERS', columns: [] },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        ...documentNode.data,
        columns: [],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        compareKind: 'synced',
        statusOrigin: 'both',
        writeOptLog: 'T',
      },
    };
    const save = vi.fn(async () => undefined);
    render(
      <TableManager
        documentNode={documentNode}
        displayNode={displayNode}
        onSaveProperties={save}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );
    expect(screen.getAllByRole('tab')[0]).toHaveTextContent('属性');
    expect(screen.getByRole('tab', { name: '表结构' })).toHaveAttribute('aria-selected', 'true');
    fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    expect(screen.getByRole('checkbox', { name: '操作日志' })).toBeChecked();
    fireEvent.change(screen.getByLabelText('中文名'), { target: { value: '订单MiXeD' } });
    fireEvent.click(screen.getByRole('tab', { name: '表结构' }));
    fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    expect(screen.getByLabelText('中文名')).toHaveValue('订单MiXeD');
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByRole('button', { name: '保存属性' }));
    await waitFor(() =>
      expect(save).toHaveBeenCalledExactlyOnceWith(
        expect.objectContaining({
          tableName: 'ORDERS',
          tableLabelName: '订单MiXeD',
          writeOptLog: 'T',
        }),
        '',
      ),
    );
  });

  it('renders persisted columns and ignores projected display rows', () => {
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
            label: '客户编码',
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

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByRole('columnheader', { name: /中文名/ })).toBeInTheDocument();
    expect(screen.getByText('客户编码')).toBeInTheDocument();
    expect(screen.queryByText('状态')).not.toBeInTheDocument();
    expect(screen.queryByText('REMOTE_ONLY')).not.toBeInTheDocument();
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
        onUpdateColumns={onUpdateColumns}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.queryByRole('button', { name: '添加字段' })).not.toBeInTheDocument();
    expect(screen.queryByText('状态')).not.toBeInTheDocument();
    expect(container.querySelector('.ant-btn-dangerous')).toBeNull();
    expect(onUpdateColumns).not.toHaveBeenCalled();
  });

  function createMissingSharedDraftProps() {
    const documentNode: TableNode = {
      id: 'missing-shared-draft',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        resourceId: 'db',
        tableName: 'MISSING_DRAFT',
        tableLabelName: '文件快照',
        columns: [{ name: 'ID', type: 'long', fieldType: 'long', label: '文件字段' }],
      },
    };
    const displayNode = withCompareKinds({
      ...documentNode,
      data: {
        ...documentNode.data,
        columns: documentNode.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'different',
          displayStatus: 'local_only',
        })),
        schemaStatus: 'different',
        displayStatus: 'local_only',
        statusOrigin: 'local',
      },
    } as DisplayTableNode);
    return {
      documentNode,
      displayNode,
      onUpdateColumns: vi.fn(),
      onUpdateTableName: vi.fn(),
      onSaveColumns: vi.fn(async () => undefined),
      onSaveProperties: vi.fn(async () => undefined),
      onConfigureMetadataColumn: vi.fn(async () => undefined),
      metadataColumns: documentNode.data.columns,
      canEditTableIdentity: true,
    };
  }

  it('keeps missing shared drafts read-only while exposing both explicit recovery actions', () => {
    const props = createMissingSharedDraftProps();
    const onRemove = vi.fn();
    const onCreate = vi.fn();
    render(
      <TableManager
        {...props}
        readOnly
        missingDraftActions={{ creating: false, disabled: false, onRemove, onCreate }}
      />,
    );

    expect(
      screen.getByText('共享草稿不存在，当前表仅可查看。创建草稿后才能修改。'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '新增字段' })).not.toBeInTheDocument();
    const labelCell = within(screen.getByRole('grid'))
      .getByText('文件字段')
      .closest('[role="gridcell"]')!;
    expect(labelCell).toHaveClass('er-table-drawer__rdg-cell--readonly');
    fireEvent.click(labelCell);
    expect(screen.queryByDisplayValue('文件字段')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '配置字段 ID' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '配置字段 ID' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    for (const label of ['表名', '中文名', '逻辑删除标识', '更新版本标识', '描述']) {
      expect(screen.getByLabelText(label)).toBeDisabled();
    }
    expect(screen.getByRole('checkbox', { name: '操作日志' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '保存属性' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '保存属性' }));
    fireEvent.click(screen.getByRole('button', { name: '移除当前文件引用' }));
    fireEvent.click(screen.getByRole('button', { name: '创建共享草稿' }));
    expect(onRemove).toHaveBeenCalledTimes(1);
    expect(onCreate).toHaveBeenCalledTimes(1);
    expect(props.onUpdateColumns).not.toHaveBeenCalled();
    expect(props.onSaveColumns).not.toHaveBeenCalled();
    expect(props.onSaveProperties).not.toHaveBeenCalled();
    expect(props.onConfigureMetadataColumn).not.toHaveBeenCalled();
  });

  it('blocks missing shared draft recovery while busy and enables edits after creation', async () => {
    const props = createMissingSharedDraftProps();
    const onRemove = vi.fn();
    const onCreate = vi.fn();
    const actions = { creating: false, disabled: false, onRemove, onCreate };
    const view = render(<TableManager {...props} readOnly missingDraftActions={actions} />);
    fireEvent.click(screen.getByRole('button', { name: '创建共享草稿' }));
    expect(onCreate).toHaveBeenCalledTimes(1);

    view.rerender(
      <TableManager {...props} readOnly missingDraftActions={{ ...actions, creating: true }} />,
    );
    expect(screen.getByRole('button', { name: '移除当前文件引用' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: '移除当前文件引用' }));
    fireEvent.click(screen.getByRole('button', { name: /创建共享草稿/ }));
    expect(onRemove).not.toHaveBeenCalled();
    expect(onCreate).toHaveBeenCalledTimes(1);

    const createdNode: TableNode = {
      ...props.documentNode,
      data: {
        ...props.documentNode.data,
        draftTableId: 'created-draft',
        draftFingerprint: 'created-fingerprint',
      },
    };
    view.rerender(
      <TableManager
        {...props}
        documentNode={createdNode}
        displayNode={{
          ...props.displayNode,
          data: {
            ...props.displayNode.data,
            draftTableId: createdNode.data.draftTableId,
            draftFingerprint: createdNode.data.draftFingerprint,
          },
        }}
        readOnly={false}
      />,
    );
    expect(screen.queryByRole('button', { name: '创建共享草稿' })).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('tab', { name: '属性' }));
    expect(screen.getByLabelText('中文名')).toBeEnabled();
    fireEvent.change(screen.getByLabelText('中文名'), { target: { value: '已创建草稿' } });
    fireEvent.click(screen.getByRole('button', { name: '保存属性' }));
    await waitFor(() =>
      expect(props.onSaveProperties).toHaveBeenCalledWith(
        expect.objectContaining({ tableLabelName: '已创建草稿' }),
        'created-fingerprint',
      ),
    );

    fireEvent.click(screen.getByRole('tab', { name: '表结构' }));
    fireEvent.click(screen.getByRole('button', { name: '新增字段' }));
    await screen.findByDisplayValue('NEW_COLUMN');
    fireEvent.click(screen.getByRole('button', { name: '保存' }));
    await waitFor(() =>
      expect(props.onSaveColumns).toHaveBeenCalledWith(
        'missing-shared-draft',
        expect.arrayContaining([expect.objectContaining({ name: 'NEW_COLUMN' })]),
        'created-fingerprint',
      ),
    );
  });

  it('prevents an already open metadata configuration from saving a missing shared draft', async () => {
    const props = createMissingSharedDraftProps();
    const view = render(<TableManager {...props} />);
    fireEvent.click(screen.getByRole('button', { name: '配置字段 ID' }));
    const dialog = await screen.findByRole('dialog');
    fireEvent.change(within(dialog).getByLabelText('中文名'), {
      target: { value: '尚未提交的配置' },
    });

    view.rerender(
      <TableManager
        {...props}
        readOnly
        missingDraftActions={{
          creating: false,
          disabled: false,
          onRemove: vi.fn(),
          onCreate: vi.fn(),
        }}
      />,
    );
    expect(screen.getByRole('button', { name: '配置字段 ID' })).toBeDisabled();
    fireEvent.click(within(dialog).getByRole('button', { name: '保存配置' }));
    await waitFor(() => expect(dialog).not.toBeVisible());
    expect(props.onConfigureMetadataColumn).not.toHaveBeenCalled();
    expect(props.onSaveProperties).not.toHaveBeenCalled();
    expect(props.onSaveColumns).not.toHaveBeenCalled();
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
            label: '用户编码',
            schemaStatus: 'physical_only',
            displayStatus: 'out_of_sync',
          },
        ],
        schemaStatus: 'physical_only',
        displayStatus: 'out_of_sync',
        statusOrigin: 'physical',
        structureStatus: 'physical_only',
        physicalDriftStatus: 'physical_only',
        draftMetadataStatus: 'unknown',
      },
    };
    const onSyncMetadata = vi.fn();

    render(
      <TableManager
        documentNode={null}
        displayNode={withCompareKinds(displayNode)}
        showMetadataSyncAction
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
        onSyncMetadata={onSyncMetadata}
      />,
    );

    expect(screen.queryByText('表数据')).not.toBeInTheDocument();
    expect(screen.queryByText('DDL')).not.toBeInTheDocument();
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
            label: '用户编码',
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
        onTableDataPageChange={onTableDataPageChange}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    fireEvent.click(screen.getByText('表数据'));

    expect(screen.queryByText('数据预览')).not.toBeInTheDocument();
    expect(screen.queryByText('SQL查询')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '刷新数据' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /USER_CODE/i })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: /user_name/ })).toBeInTheDocument();
    expect(screen.getByText('U0001')).toBeInTheDocument();
    expect(screen.getByText('张三')).toBeInTheDocument();
  });

  it('keeps the remote data filter and page when switching to structure or DDL and back', async () => {
    const documentNode: TableNode = {
      id: 'table-data-preserved',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [
          { name: 'USER_CODE', propertyName: 'userCode', type: 'VARCHAR', isPrimaryKey: true },
        ],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        ...documentNode.data,
        schemaStatus: 'synced',
        displayStatus: 'synced',
        compareKind: 'synced',
        statusOrigin: 'both',
        columns: documentNode.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
          compareKind: 'synced',
        })),
      },
    };
    const onQueryChange = vi.fn();
    function DataHost() {
      const [active, setActive] = React.useState(false);
      const [query, setQuery] = React.useState({
        pageNo: 1,
        pageSize: 20,
        filters: {} as Record<string, unknown>,
      });
      return (
        <TableManager
          documentNode={documentNode}
          displayNode={displayNode}
          metadataColumns={documentNode.data.columns}
          tableDataMode="remote"
          hasRemoteTableDataSource
          tableDataResult={
            active
              ? {
                  rows: [{ userCode: 'U0001' }],
                  pageNo: query.pageNo,
                  pageSize: query.pageSize,
                  total: 65,
                }
              : null
          }
          tableDataActions={{
            onQueryChange: (next) => {
              onQueryChange(next);
              setQuery(next);
            },
          }}
          onTableDataTabActiveChange={setActive}
          onUpdateColumns={() => {}}
          onUpdateTableName={() => {}}
        />
      );
    }
    render(<DataHost />);
    fireEvent.click(screen.getByRole('tab', { name: '表数据' }));
    fireEvent.click(await screen.findByRole('button', { name: '筛选记录' }));
    fireEvent.change(screen.getByLabelText('筛选字段'), { target: { value: 'userCode' } });
    fireEvent.change(screen.getByLabelText('筛选条件'), { target: { value: 'like' } });
    fireEvent.change(screen.getByLabelText('筛选值'), { target: { value: 'U00%' } });
    fireEvent.click(screen.getByRole('button', { name: '应用筛选' }));
    await waitFor(() => expect(onQueryChange).toHaveBeenCalledOnce());
    fireEvent.click(screen.getByTitle('2'));
    await waitFor(() =>
      expect(onQueryChange).toHaveBeenLastCalledWith({
        pageNo: 2,
        pageSize: 20,
        filters: { userCode_lk: 'U00%' },
      }),
    );

    for (const tab of ['表结构', 'DDL']) {
      fireEvent.click(screen.getByRole('tab', { name: tab }));
      await waitFor(() =>
        expect(screen.queryByRole('button', { name: '筛选记录' })).not.toBeInTheDocument(),
      );
      fireEvent.click(screen.getByRole('tab', { name: '表数据' }));
      expect(await screen.findByLabelText('筛选字段')).toHaveValue('userCode');
      expect(screen.getByLabelText('筛选条件')).toHaveValue('like');
      expect(screen.getByLabelText('筛选值')).toHaveValue('U00%');
      expect(screen.getByTitle('2')).toHaveClass('ant-pagination-item-active');
    }
    expect(onQueryChange).toHaveBeenCalledTimes(2);
  });

  it('keeps data drafts mounted when metadata becomes temporarily unavailable', async () => {
    const node: TableNode = {
      id: 'data-recovery',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [
          { name: 'id', type: 'VARCHAR', isPrimaryKey: true },
          { name: 'name', type: 'VARCHAR' },
        ],
      },
    };
    const display: DisplayTableNode = {
      ...node,
      data: {
        ...node.data,
        schemaStatus: 'synced',
        displayStatus: 'synced',
        compareKind: 'synced',
        statusOrigin: 'both',
        columns: node.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
          compareKind: 'synced',
        })),
      },
    };
    const onUpdate = vi.fn().mockResolvedValue(undefined);
    const make = (available: boolean) => (
      <TableManager
        documentNode={node}
        displayNode={display}
        tableDataMode="remote"
        hasRemoteTableDataSource={available}
        metadataColumns={node.data.columns}
        tableDataResult={
          available ? { rows: [{ id: '1', name: '原值' }], pageNo: 1, pageSize: 20 } : null
        }
        tableDataUnavailableReason={available ? undefined : '元数据读取失败'}
        tableDataActions={{ onUpdate }}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />
    );
    const view = render(make(true));
    fireEvent.click(screen.getByRole('tab', { name: '表数据' }));
    fireEvent.click(await screen.findByRole('button', { name: '编辑记录' }));
    fireEvent.change(screen.getByLabelText('name 值'), { target: { value: '保留的修改' } });
    fireEvent.keyDown(screen.getByLabelText('name 值'), { key: 'Enter' });
    view.rerender(make(false));
    expect(screen.getByText('保留的修改')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存修改' })).toBeDisabled();
    view.rerender(make(true));
    fireEvent.click(screen.getByRole('button', { name: '保存修改' }));
    await waitFor(() => expect(onUpdate).toHaveBeenCalledWith({ id: '1' }, { name: '保留的修改' }));
  });

  it('splits mixed type text into type length and scale columns', () => {
    const documentNode: TableNode = {
      id: 'table-decimal-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'STOCK',
        columns: [
          {
            name: 'TOTAL_PRICE',
            type: 'DECIMAL(18,4)',
            label: '总价',
            defaultValue: '',
          },
        ],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'STOCK',
        columns: [
          {
            name: 'TOTAL_PRICE',
            type: 'DECIMAL(18,4)',
            label: '总价',
            defaultValue: '',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByRole('columnheader', { name: '类型' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '长度' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '精度' })).toBeInTheDocument();
    expect(screen.getByRole('columnheader', { name: '默认值' })).toBeInTheDocument();
    expect(screen.getByText('decimal')).toBeInTheDocument();
    expect(screen.getByText('18')).toBeInTheDocument();
    expect(screen.getByText('4')).toBeInTheDocument();
    expect(screen.getByText('NULL')).toBeInTheDocument();
  });

  it('marks unsupported length and scale cells as disabled by field type', () => {
    const documentNode: TableNode = {
      id: 'table-sizing-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'SIZING_RULES',
        columns: [
          {
            name: 'USER_NAME',
            type: 'VARCHAR(100)',
            fieldType: 'string',
            length: 100,
            scale: 0,
            label: '用户姓名',
          },
          {
            name: 'AMOUNT',
            type: 'DOUBLE(18,4)',
            fieldType: 'double',
            length: 18,
            scale: 4,
            label: '金额',
          },
          {
            name: 'CREATE_TIME',
            type: 'DATETIME',
            fieldType: 'datetime',
            length: 0,
            scale: 0,
            label: '创建时间',
          },
        ],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'SIZING_RULES',
        columns: documentNode.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
        })),
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };

    const { container } = render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        fieldTypeLabels={{ string: '字符串', double: '双精度浮点型', datetime: '日期时间型' }}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByText('100')).not.toHaveClass('er-table-drawer__cell-text--disabled');
    expect(screen.getByText('18')).toHaveClass('er-table-drawer__cell-text--disabled');
    expect(screen.getByText('4')).toHaveClass('er-table-drawer__cell-text--disabled');
    expect(screen.getByText('100').closest('[role="gridcell"]')).not.toHaveClass(
      'er-table-drawer__rdg-cell--readonly',
    );
    expect(screen.getByText('18').closest('[role="gridcell"]')).toHaveClass(
      'er-table-drawer__rdg-cell--readonly',
    );
    expect(screen.getByText('4').closest('[role="gridcell"]')).toHaveClass(
      'er-table-drawer__rdg-cell--readonly',
    );
    expect(screen.queryByText('0')).not.toBeInTheDocument();
    expect(
      [...container.querySelectorAll('.er-table-drawer__cell-text--disabled')].filter(
        (cell) => cell.textContent === '',
      ).length,
    ).toBeGreaterThanOrEqual(3);
  });

  it('selects a field row from the row header and supports delete and undo', () => {
    const documentNode: TableNode = {
      id: 'table-edit-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'GOODS',
        columns: [{ name: 'id', type: 'long', fieldType: 'long', isPrimaryKey: true }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'GOODS',
        columns: [
          {
            name: 'id',
            type: 'long',
            fieldType: 'long',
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

    const { container } = render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.queryByRole('button', { name: '删除字段' })).not.toBeInTheDocument();

    const rowIndexCell = [...container.querySelectorAll('.er-table-drawer__rdg-index-cell')].find(
      (cell) => cell.textContent === '1',
    );
    expect(rowIndexCell).toBeTruthy();
    fireEvent.click(rowIndexCell as HTMLElement);
    expect(container.querySelector('.er-table-drawer__row--selected')).not.toBeNull();

    fireEvent.click(screen.getByRole('button', { name: '删除选中字段' }));
    expect(screen.getByText('id')).toBeInTheDocument();
    expect(screen.getByText('id').closest('.er-table-drawer__row')).toHaveClass(
      'er-table-drawer__row--edit-deleted',
    );
    expect(screen.getByRole('button', { name: '删除选中字段' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '撤销' }));
    expect(screen.getByText('id')).toBeInTheDocument();
    expect(screen.getByText('id').closest('.er-table-drawer__row')).not.toHaveClass(
      'er-table-drawer__row--edit-deleted',
    );
    expect(screen.getByRole('button', { name: '撤销' })).toBeDisabled();
  });

  it('keeps column names read-only', () => {
    const documentNode: TableNode = {
      id: 'table-name-readonly-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [{ name: 'user_name', type: 'string', fieldType: 'string', label: '用户姓名' }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'user_name',
            type: 'string',
            fieldType: 'string',
            label: '用户姓名',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };

    const { container } = render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    const nameCell = screen.getByText('user_name').closest('[role="gridcell"]');
    expect(nameCell).toBeTruthy();
    expect(nameCell).toHaveClass('er-table-drawer__rdg-cell--readonly');
    fireEvent.click(nameCell as HTMLElement);
    expect(
      container.querySelector('.er-table-drawer__rdg input:not([type="checkbox"])'),
    ).toBeNull();
  });

  it('selects the new row and starts editing its name after adding a column', async () => {
    const documentNode: TableNode = {
      id: 'table-add-focus-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [{ name: 'user_name', type: 'string', fieldType: 'string', label: '用户姓名' }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'user_name',
            type: 'string',
            fieldType: 'string',
            label: '用户姓名',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '新增字段' }));

    const nameInput = await screen.findByDisplayValue('NEW_COLUMN');
    expect(nameInput).toHaveFocus();
    expect(nameInput.closest('.er-table-drawer__row')).toHaveClass(
      'er-table-drawer__row--selected',
    );
    expect(nameInput.closest('[role="gridcell"]')).not.toHaveClass(
      'er-table-drawer__rdg-cell--readonly',
    );
    fireEvent.change(nameInput, { target: { value: 'item_Code' } });
    expect(screen.getByDisplayValue('ITEM_CODE')).toBeInTheDocument();
  });

  it('clears row and cell focus when clicking outside the structure grid', async () => {
    const documentNode: TableNode = {
      id: 'table-focus-clear-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [{ name: 'user_name', type: 'string', fieldType: 'string', label: '用户姓名' }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'user_name',
            type: 'string',
            fieldType: 'string',
            label: '用户姓名',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };

    const { container } = render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    const rowIndexCell = [...container.querySelectorAll('.er-table-drawer__rdg-index-cell')].find(
      (cell) => cell.textContent === '1',
    );
    expect(rowIndexCell).toBeTruthy();
    fireEvent.click(rowIndexCell as HTMLElement);
    expect(container.querySelector('.er-table-drawer__row--selected')).not.toBeNull();

    const labelCell = screen.getByText('用户姓名').closest('[role="gridcell"]');
    expect(labelCell).toBeTruthy();
    fireEvent.click(labelCell as HTMLElement);
    await waitFor(() =>
      expect(
        container.querySelector('.er-table-drawer__rdg input:not([type="checkbox"])'),
      ).not.toBeNull(),
    );

    fireEvent.pointerDown(screen.getByLabelText('表结构操作区'));

    await waitFor(() => {
      expect(container.querySelector('.er-table-drawer__row--selected')).toBeNull();
      expect(
        container.querySelector('.er-table-drawer__rdg input:not([type="checkbox"])'),
      ).toBeNull();
    });
  });

  it('buffers structure edits until save is clicked', async () => {
    const documentNode: TableNode = {
      id: 'table-save-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'GOODS',
        columns: [{ name: 'id', type: 'long', fieldType: 'long', isPrimaryKey: true }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'GOODS',
        columns: [
          {
            name: 'id',
            type: 'long',
            fieldType: 'long',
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
    const onUpdateColumns = vi.fn();
    const onSaveColumns = vi.fn().mockResolvedValue(undefined);
    const onEditStateChange = vi.fn();

    const { rerender } = render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        fieldTypeLabels={{ string: '字符串', long: '长整型' }}
        onUpdateColumns={onUpdateColumns}
        onSaveColumns={onSaveColumns}
        onEditStateChange={onEditStateChange}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: '保存' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: '新增字段' }));
    expect(await screen.findByDisplayValue('NEW_COLUMN')).toBeInTheDocument();
    expect(onEditStateChange).toHaveBeenLastCalledWith({ dirty: true, saving: false });
    rerender(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(structuredClone(displayNode))}
        fieldTypeLabels={{ string: '字符串', long: '长整型' }}
        onUpdateColumns={onUpdateColumns}
        onSaveColumns={onSaveColumns}
        onEditStateChange={onEditStateChange}
        onUpdateTableName={() => {}}
      />,
    );
    expect(screen.getByDisplayValue('NEW_COLUMN')).toBeInTheDocument();

    expect(onUpdateColumns).not.toHaveBeenCalled();

    await waitFor(() => expect(screen.getByRole('button', { name: '保存' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(onSaveColumns).toHaveBeenCalledWith(
        'table-save-1',
        expect.arrayContaining([
          expect.objectContaining({
            name: 'NEW_COLUMN',
            fieldType: 'string',
            length: 100,
            isPrimaryKey: false,
            notNull: false,
            autoIncrement: false,
          }),
        ]),
        '',
      ),
    );
    expect(onUpdateColumns).not.toHaveBeenCalled();
    await waitFor(() =>
      expect(onEditStateChange).toHaveBeenLastCalledWith({ dirty: false, saving: false }),
    );
  });

  it('saves deleted rows by excluding them and keeps publish diff visible after save', async () => {
    const documentNode: TableNode = {
      id: 'table-delete-save-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'GOODS',
        columns: [
          { name: 'id', type: 'long', fieldType: 'long', isPrimaryKey: true },
          { name: 'goods_code', type: 'string', fieldType: 'string', length: 100 },
        ],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'GOODS',
        columns: documentNode.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
        })),
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
        structureStatus: 'synced',
        draftMetadataStatus: 'matched',
        physicalDriftStatus: 'matched',
        publishStatus: 'S',
      },
    };
    const onSaveColumns = vi.fn().mockResolvedValue(undefined);
    const onPublishTable = vi.fn().mockResolvedValue(undefined);

    const { container } = render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onSaveColumns={onSaveColumns}
        onPublishTable={onPublishTable}
        canPublishTable
        onUpdateTableName={() => {}}
      />,
    );

    const rowIndexCell = [...container.querySelectorAll('.er-table-drawer__rdg-index-cell')].find(
      (cell) => cell.textContent === '1',
    );
    expect(rowIndexCell).toBeTruthy();
    fireEvent.click(rowIndexCell as HTMLElement);
    fireEvent.click(screen.getByRole('button', { name: '删除选中字段' }));

    expect(screen.getByTitle('草稿拟删除字段。')).toBeInTheDocument();

    expect(screen.getByRole('button', { name: '保存' })).toBeEnabled();
    expect(screen.getByRole('button', { name: '发布' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '发布' })).toHaveAttribute(
      'title',
      '请先保存草稿改动',
    );

    fireEvent.click(screen.getByRole('button', { name: '保存' }));

    await waitFor(() =>
      expect(onSaveColumns).toHaveBeenCalledWith(
        'table-delete-save-1',
        expect.arrayContaining([expect.objectContaining({ name: 'GOODS_CODE' })]),
        '',
      ),
    );
    expect(onSaveColumns.mock.calls[0]?.[1]).not.toEqual(
      expect.arrayContaining([expect.objectContaining({ name: 'id' })]),
    );

    await waitFor(() => expect(screen.getByRole('button', { name: '保存' })).toBeDisabled());
    expect(screen.getByText('id')).toBeInTheDocument();
    expect(screen.getByText('id').closest('.er-table-drawer__row')).toHaveClass(
      'er-table-drawer__row--display-deleted_intent',
    );
    expect(screen.getByText('id').closest('.er-table-drawer__row')).not.toHaveClass(
      'er-table-drawer__row--edit-deleted',
    );
    expect(screen.getByTitle('草稿拟删除字段。')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '发布' })).toBeEnabled();

    fireEvent.click(screen.getByRole('button', { name: '发布' }));
    await waitFor(() => expect(onPublishTable).toHaveBeenCalledTimes(1));
  });

  it('highlights persisted changed structure cells', () => {
    const documentNode: TableNode = {
      id: 'table-changed-cells-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [{ name: 'user_name', type: 'string', fieldType: 'string', label: '用户姓名' }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'user_name',
            type: 'string',
            fieldType: 'string',
            label: '用户姓名',
            schemaStatus: 'different',
            displayStatus: 'different',
            changedFields: ['label'],
          },
        ],
        schemaStatus: 'different',
        displayStatus: 'different',
        statusOrigin: 'both',
      },
    };

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByText('用户姓名').closest('[role="gridcell"]')).toHaveClass(
      'er-table-drawer__rdg-cell--changed',
    );
    expect(screen.getByText('user_name').closest('[role="gridcell"]')).not.toHaveClass(
      'er-table-drawer__rdg-cell--changed',
    );
  });

  it('warns when a string default value looks like an unquoted SQL literal', () => {
    const documentNode: TableNode = {
      id: 'table-default-warning-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'status',
            type: 'string',
            fieldType: 'string',
            label: '状态',
            defaultValue: 'active',
          },
          {
            name: 'level',
            type: 'string',
            fieldType: 'string',
            label: '等级',
            defaultValue: "'ready'",
          },
          {
            name: 'score',
            type: 'double',
            fieldType: 'double',
            label: '分数',
            defaultValue: '0',
          },
        ],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'USERS',
        columns: documentNode.data.columns.map((column) => ({
          ...column,
          schemaStatus: 'synced',
          displayStatus: 'synced',
        })),
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    };

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByText('active')).toHaveAttribute(
      'title',
      "字符串默认值按 SQL 表达式发布；普通文本请写成 'abc'。",
    );
    expect(screen.getByText('active')).toHaveClass('er-table-drawer__cell-text--default-warning');
    expect(screen.getByText('active').closest('[role="gridcell"]')).toHaveClass(
      'er-table-drawer__rdg-cell--default-warning',
    );
    expect(screen.getByText("'ready'").closest('[role="gridcell"]')).not.toHaveClass(
      'er-table-drawer__rdg-cell--default-warning',
    );
    expect(
      screen
        .getAllByText('0')
        .every(
          (cell) =>
            !cell
              .closest('[role="gridcell"]')
              ?.classList.contains('er-table-drawer__rdg-cell--default-warning'),
        ),
    ).toBe(true);
  });

  it('keeps structure actions visible for editable diff tables with metadata sync available', () => {
    const documentNode: TableNode = {
      id: 'table-sync-actions-1',
      type: 'table',
      position: { x: 0, y: 0 },
      data: {
        tableName: 'USERS',
        columns: [{ name: 'work_age', type: 'double', fieldType: 'double', label: '工龄' }],
      },
    };
    const displayNode: DisplayTableNode = {
      ...documentNode,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'work_age',
            type: 'double',
            fieldType: 'double',
            label: '工龄',
            defaultValue: '0',
            schemaStatus: 'different',
            displayStatus: 'different',
            changedFields: ['defaultValue'],
          },
        ],
        schemaStatus: 'different',
        displayStatus: 'different',
        physicalDriftStatus: 'different',
        statusOrigin: 'both',
      },
    };

    render(
      <TableManager
        documentNode={documentNode}
        displayNode={withCompareKinds(displayNode)}
        showMetadataSyncAction
        onSyncMetadata={() => {}}
        onUpdateColumns={() => {}}
        onUpdateTableName={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: '新增字段' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '保存' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '发布' })).toBeInTheDocument();
  });
});
