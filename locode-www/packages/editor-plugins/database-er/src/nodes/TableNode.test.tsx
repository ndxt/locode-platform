import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TableNode } from './TableNode';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe('TableNode', () => {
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

  function renderTableNode(nodeProps: Parameters<typeof TableNode>[0]) {
    const data = nodeProps.data as any;
    const props = {
      ...nodeProps,
      data: {
        ...data,
        compareKind: data.compareKind ?? inferCompareKind(data),
        columns: data.columns.map((column: any) => ({
          ...column,
          compareKind: column.compareKind ?? inferCompareKind(column),
        })),
      },
    } as Parameters<typeof TableNode>[0];

    return render(
      <ReactFlowProvider>
        <TableNode {...props} />
      </ReactFlowProvider>,
    );
  }

  it('renders inline table labels, field labels, and tooltips for comments', async () => {
    renderTableNode({
      id: 'table-1',
      selected: false,
      data: {
        tableName: 'SECOND_SHEET',
        tableLabelName: '第二张',
        tableComment: '表结构说明',
        columns: [
          {
            name: 'INTEGER_FIELD',
            type: 'integer(32)',
            label: '整型字段',
            comment: '字段说明',
            notNull: true,
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByText('SECOND_SHEET')).toBeInTheDocument();
    expect(screen.getByText('第二张')).toBeInTheDocument();
    expect(screen.getByText('整型字段')).toBeInTheDocument();
    expect(screen.getByText('NN')).toBeInTheDocument();
    expect(screen.getByTestId('table-title-table-1')).toHaveAttribute(
      'title',
      '表名：SECOND_SHEET\n中文名：第二张\n注释：表结构说明',
    );
    expect(screen.getByTestId('column-title-table-1-INTEGER_FIELD')).toHaveAttribute(
      'title',
      '字段：INTEGER_FIELD\nLabel：整型字段\n非空：是\n注释：字段说明',
    );
  });

  it('renders propertyName as the field display name without changing the internal column id', () => {
    renderTableNode({
      id: 'table-property',
      selected: false,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'user_code',
            displayName: 'userCode',
            type: '长整型',
            label: '用户编码',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByText('userCode')).toBeInTheDocument();
    expect(screen.queryByText('user_code')).not.toBeInTheDocument();
    expect(screen.getByTestId('column-title-table-property-user_code')).toHaveAttribute(
      'title',
      '字段：user_code\n属性名：userCode\nLabel：用户编码',
    );
  });

  it('keeps single-line rows when no field label is present', () => {
    const { container } = renderTableNode({
      id: 'table-2',
      selected: false,
      data: {
        tableName: 'TEST_IT',
        columns: [
          {
            name: 'MEASURE',
            type: 'string(32)',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.queryByText('Label')).not.toBeInTheDocument();
    expect(screen.getByText('MEASURE').closest('.er-table-node__col-main')).not.toHaveClass(
      'er-table-node__col-main--with-label',
    );
    expect(container.querySelectorAll('.er-table-node__row-handle')).toHaveLength(2);
  });

  it('does not emit column hover changes while interaction is locked', () => {
    const onHoverColumn = vi.fn();
    renderTableNode({
      id: 'table-locked',
      selected: false,
      data: {
        tableName: 'LOCKED_TABLE',
        columns: [
          {
            name: 'LOCKED_FIELD',
            type: 'VARCHAR(32)',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
        isInteractionLocked: true,
        onHoverColumn,
      },
    } as Parameters<typeof TableNode>[0]);

    const row = screen
      .getByTestId('column-title-table-locked-LOCKED_FIELD')
      .closest('.er-table-node__row');
    expect(row).not.toBeNull();
    fireEvent.mouseEnter(row!);
    fireEvent.mouseLeave(row!);

    expect(onHoverColumn).not.toHaveBeenCalled();
  });

  it('uses the selected state class and does not render header action buttons', () => {
    renderTableNode({
      id: 'table-3',
      selected: true,
      data: {
        tableName: 'ORDERS',
        columns: [
          {
            name: 'ORDER_ID',
            type: 'INT',
            schemaStatus: 'different',
            displayStatus: 'different',
          },
        ],
        schemaStatus: 'different',
        displayStatus: 'different',
        statusOrigin: 'both',
        onEditTable: vi.fn(),
        onDiffTable: vi.fn(),
        onPullTable: vi.fn(),
        onPushTable: vi.fn(),
        onSyncMetadata: vi.fn(),
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByLabelText('ORDERS')).toHaveClass('er-table-node--selected');
    expect(screen.queryByRole('button', { name: '编辑表结构与数据' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '查看差异' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '同步该表' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '发布表' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '发布修改' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '同步到元数据' })).not.toBeInTheDocument();
  });

  it('highlights relation nodes and mapped columns using normalized field names', () => {
    renderTableNode({
      id: 'table-shelf',
      selected: false,
      data: {
        tableName: 'OIL_SHELF',
        columns: [
          {
            name: 'warehouse_id',
            propertyName: 'warehouseId',
            displayName: 'warehouseId',
            type: 'BIGINT',
            label: '所属仓库',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
          {
            name: 'shelf_code',
            propertyName: 'shelfCode',
            displayName: 'shelfCode',
            type: 'VARCHAR(50)',
            schemaStatus: 'synced',
            displayStatus: 'synced',
          },
        ],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        statusOrigin: 'both',
        isRelationHighlighted: true,
        relationHighlightedColumnNames: ['warehouse_id'],
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByLabelText('OIL_SHELF')).toHaveClass(
      'er-table-node--relation-highlighted',
    );
    expect(screen.getByText('warehouseId').closest('.er-table-node__row')).toHaveClass(
      'er-table-node__row--relation-highlighted',
    );
    expect(screen.getByText('shelfCode').closest('.er-table-node__row')).not.toHaveClass(
      'er-table-node__row--relation-highlighted',
    );
  });

  it('renders the metadata sync action for physical-only tables', () => {
    const onSyncMetadata = vi.fn();
    renderTableNode({
      id: 'table-physical',
      selected: false,
      data: {
        tableName: 'AI_LOG',
        columns: [
          {
            name: 'ID',
            type: 'BIGINT',
            schemaStatus: 'physical_only',
            displayStatus: 'out_of_sync',
          },
        ],
        schemaStatus: 'physical_only',
        displayStatus: 'out_of_sync',
        statusOrigin: 'physical',
        physicalDriftStatus: 'physical_only',
        onSyncMetadata,
      },
    } as Parameters<typeof TableNode>[0]);

    fireEvent.click(screen.getByRole('button', { name: '同步到元数据' }));

    expect(onSyncMetadata).toHaveBeenCalledTimes(1);
  });

  it('renders the metadata sync action for physical and metadata column drift', () => {
    const onSyncMetadata = vi.fn();
    renderTableNode({
      id: 'table-different',
      selected: false,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'USER_CODE',
            type: 'BIGINT(19)|VARCHAR|VARCHAR',
            schemaStatus: 'different',
            displayStatus: 'different',
          },
        ],
        schemaStatus: 'different',
        displayStatus: 'different',
        statusOrigin: 'both',
        physicalDriftStatus: 'different',
        onSyncMetadata,
      },
    } as Parameters<typeof TableNode>[0]);

    fireEvent.click(screen.getByRole('button', { name: '同步到元数据' }));

    expect(onSyncMetadata).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['N', '发布表'],
    ['W', '发布修改'],
  ] as const)(
    'renders the publish action for publishStatus %s tables',
    (publishStatus, actionLabel) => {
      const onPushTable = vi.fn();
      renderTableNode({
        id: `table-publish-${publishStatus}`,
        selected: false,
        data: {
          tableName: 'USERS',
          columns: [
            {
              name: 'ID',
              type: 'BIGINT',
              schemaStatus: 'synced',
              displayStatus: 'synced',
            },
          ],
          schemaStatus: 'synced',
          displayStatus: 'synced',
          statusOrigin: 'both',
          publishStatus,
          onPushTable,
        },
      } as Parameters<typeof TableNode>[0]);

      fireEvent.click(screen.getByRole('button', { name: actionLabel }));

      expect(onPushTable).toHaveBeenCalledTimes(1);
    },
  );

  it.each(['S', undefined] as const)(
    'does not render the publish action for publishStatus %s tables',
    (publishStatus) => {
      renderTableNode({
        id: `table-publish-${publishStatus ?? 'empty'}`,
        selected: false,
        data: {
          tableName: 'USERS',
          columns: [
            {
              name: 'ID',
              type: 'BIGINT',
              schemaStatus: 'synced',
              displayStatus: 'synced',
            },
          ],
          schemaStatus: 'synced',
          displayStatus: 'synced',
          statusOrigin: 'both',
          ...(publishStatus ? { publishStatus } : {}),
          onPushTable: vi.fn(),
        },
      } as Parameters<typeof TableNode>[0]);

      expect(screen.queryByRole('button', { name: '发布表' })).not.toBeInTheDocument();
      expect(screen.queryByRole('button', { name: '发布修改' })).not.toBeInTheDocument();
    },
  );

  it.each(['metadata_only', 'different', 'synced'] as const)(
    'does not render the metadata sync action for %s tables',
    (schemaStatus) => {
      renderTableNode({
        id: `table-${schemaStatus}`,
        selected: false,
        data: {
          tableName: 'AI_LOG',
          columns: [
            {
              name: 'ID',
              type: 'BIGINT',
              schemaStatus,
              displayStatus: schemaStatus === 'synced' ? 'synced' : 'out_of_sync',
            },
          ],
          schemaStatus,
          displayStatus: schemaStatus === 'synced' ? 'synced' : 'out_of_sync',
          statusOrigin: schemaStatus === 'metadata_only' ? 'metadata' : 'both',
          onSyncMetadata: vi.fn(),
        },
      } as Parameters<typeof TableNode>[0]);

      expect(screen.queryByRole('button', { name: '同步到元数据' })).not.toBeInTheDocument();
    },
  );

  it('does not render the metadata sync action for draft-only local additions', () => {
    renderTableNode({
      id: 'table-local-only',
      selected: false,
      data: {
        tableName: 'META_NEW',
        columns: [
          {
            name: 'ID',
            type: '空|空|VARCHAR(32)',
            schemaStatus: 'physical_only',
            displayStatus: 'local_only',
          },
        ],
        schemaStatus: 'physical_only',
        displayStatus: 'local_only',
        statusOrigin: 'physical',
        onSyncMetadata: vi.fn(),
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.queryByRole('button', { name: '同步到元数据' })).not.toBeInTheDocument();
  });

  it('does not render the metadata sync action for draft-only table differences', () => {
    renderTableNode({
      id: 'table-draft-different',
      selected: false,
      data: {
        tableName: 'USERS',
        columns: [
          {
            name: 'USER_CODE',
            type: '空|VARCHAR|VARCHAR',
            schemaStatus: 'metadata_only',
            displayStatus: 'deleted_intent',
          },
        ],
        schemaStatus: 'different',
        displayStatus: 'different',
        statusOrigin: 'both',
        onSyncMetadata: vi.fn(),
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.queryByRole('button', { name: '同步到元数据' })).not.toBeInTheDocument();
  });

  it('renders physical-missing tables with sync action only until rebuild is marked', () => {
    renderTableNode({
      id: 'table-physical-missing',
      selected: false,
      data: {
        tableName: 'META_REMOVED',
        columns: [
          {
            name: 'ID',
            type: '空|VARCHAR|VARCHAR',
            schemaStatus: 'metadata_only',
            displayStatus: 'out_of_sync',
          },
        ],
        schemaStatus: 'metadata_only',
        displayStatus: 'out_of_sync',
        statusOrigin: 'metadata',
        physicalDriftStatus: 'metadata_missing_in_physical',
        publishStatus: 'W',
        onPushTable: vi.fn(),
        onSyncMetadata: vi.fn(),
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByLabelText('META_REMOVED')).toHaveClass('er-table-node--physical-missing');
    // 反向工程可先标记待重建；发布需等草稿被置回新建态（publishStatus=N）。
    expect(screen.getByRole('button', { name: '同步到元数据' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '发布修改' })).not.toBeInTheDocument();
  });
});
