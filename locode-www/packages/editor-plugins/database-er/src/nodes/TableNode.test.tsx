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
  function renderTableNode(nodeProps: Parameters<typeof TableNode>[0]) {
    return render(
      <ReactFlowProvider>
        <TableNode {...nodeProps} />
      </ReactFlowProvider>,
    );
  }

  it('renders inline table labels, field labels, and tooltips for comments', async () => {
    renderTableNode(
      {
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
              fieldLabelName: '整型字段',
              columnComment: '字段说明',
              notNull: true,
              schemaStatus: 'synced',
              displayStatus: 'synced',
            },
          ],
          schemaStatus: 'synced',
          displayStatus: 'synced',
          statusOrigin: 'both',
        },
      } as Parameters<typeof TableNode>[0],
    );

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

  it('keeps single-line rows when no field label is present', () => {
    const { container } = renderTableNode(
      {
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
      } as Parameters<typeof TableNode>[0],
    );

    expect(screen.queryByText('Label')).not.toBeInTheDocument();
    expect(screen.getByText('MEASURE').closest('.er-table-node__col-main')).not.toHaveClass(
      'er-table-node__col-main--stacked',
    );
    expect(container.querySelectorAll('.er-table-node__row-handle')).toHaveLength(2);
  });

  it('does not emit column hover changes while interaction is locked', () => {
    const onHoverColumn = vi.fn();
    renderTableNode(
      {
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
      } as Parameters<typeof TableNode>[0],
    );

    const row = screen.getByTestId('column-title-table-locked-LOCKED_FIELD').closest(
      '.er-table-node__row',
    );
    expect(row).not.toBeNull();
    fireEvent.mouseEnter(row!);
    fireEvent.mouseLeave(row!);

    expect(onHoverColumn).not.toHaveBeenCalled();
  });

  it('uses the selected state class and does not render the legacy edit button', () => {
    renderTableNode(
      {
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
        },
      } as Parameters<typeof TableNode>[0],
    );

    expect(screen.getByLabelText('ORDERS')).toHaveClass('er-table-node--selected');
    expect(screen.queryByRole('button', { name: '编辑表结构与数据' })).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: '查看差异' })).toBeInTheDocument();
  });
});
