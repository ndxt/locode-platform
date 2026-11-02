import React from 'react';
import { readFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fireEvent, render, screen } from '@testing-library/react';
import { ReactFlowProvider } from '@xyflow/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { TableNode } from './TableNode';

const erStyles = readFileSync(
  resolve(dirname(fileURLToPath(import.meta.url)), '../styles/er.css'),
  'utf8',
);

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
  it.each(['theme-light', 'theme-dark'])(
    'keeps missing-table and drift palettes distinct across status surfaces in %s',
    (theme) => {
      const previousTheme = document.documentElement.className;
      const style = document.createElement('style');
      style.textContent = erStyles;
      document.head.append(style);
      document.documentElement.className = theme;
      const surfaces = ['er-canvas', 'er-design-details', 'er-table-operations'].map(
        (className) => {
          const surface = document.createElement('div');
          surface.className = className;
          document.body.append(surface);
          return surface;
        },
      );
      try {
        const palettes = surfaces.map((surface) => {
          const computed = getComputedStyle(surface);
          const missingBackground = computed
            .getPropertyValue('--er-status-db-missing-header-bg')
            .trim();
          const missingText = computed.getPropertyValue('--er-status-db-missing-text').trim();
          expect(missingBackground).not.toBe('');
          expect(missingText).not.toBe('');
          expect(missingBackground).not.toBe(
            computed.getPropertyValue('--er-status-deleted-intent-header-bg').trim(),
          );
          expect(missingText).not.toBe(
            computed.getPropertyValue('--er-status-deleted-intent-text').trim(),
          );
          return { missingBackground, missingText };
        });
        expect(palettes[1]).toEqual(palettes[0]);
        expect(palettes[2]).toEqual(palettes[0]);
      } finally {
        surfaces.forEach((surface) => surface.remove());
        style.remove();
        document.documentElement.className = previousTheme;
      }
    },
  );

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
        structureStatus:
          data.structureStatus ??
          (data.physicalDriftStatus === 'metadata_missing_in_physical'
            ? 'db_missing'
            : data.physicalDriftStatus === 'physical_only'
              ? 'physical_only'
              : data.physicalDriftStatus === 'different'
                ? 'db_meta_different'
                : 'synced'),
        draftMetadataStatus: data.draftMetadataStatus ?? 'matched',
        physicalDriftStatus: data.physicalDriftStatus ?? 'matched',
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

  it.each(['theme-light', 'theme-dark'])(
    'preserves draft-deletion styling inside a purple missing table in %s',
    (theme) => {
      const previousTheme = document.documentElement.className;
      document.documentElement.className = theme;
      const style = document.createElement('style');
      style.textContent = erStyles;
      document.head.append(style);
      const deletedColumn = {
        name: 'OLD_CODE',
        type: 'VARCHAR',
        schemaStatus: 'metadata_only',
        displayStatus: 'deleted_intent',
        compareKind: 'metadata_only',
        isForeignKey: true,
      };
      const missing = renderTableNode({
        id: 'missing-with-deletion',
        selected: false,
        data: {
          tableName: 'MISSING_WITH_DELETION',
          columns: [
            deletedColumn,
            { name: 'ID', type: 'BIGINT', schemaStatus: 'synced', displayStatus: 'synced' },
          ],
          schemaStatus: 'different',
          displayStatus: 'different',
          structureStatus: 'db_missing',
          draftMetadataStatus: 'different',
          physicalDriftStatus: 'metadata_missing_in_physical',
        },
      } as Parameters<typeof TableNode>[0]);
      const regular = renderTableNode({
        id: 'regular-deletion',
        selected: false,
        data: {
          tableName: 'REGULAR_DELETION',
          columns: [{ ...deletedColumn, isForeignKey: false }],
          schemaStatus: 'different',
          displayStatus: 'different',
          structureStatus: 'draft_changed',
          draftMetadataStatus: 'different',
          physicalDriftStatus: 'matched',
        },
      } as Parameters<typeof TableNode>[0]);
      missing.container.classList.add('er-canvas');
      regular.container.classList.add('er-canvas');
      try {
        const missingDeletedText = screen.getByTestId(
          'column-title-missing-with-deletion-OLD_CODE',
        );
        const regularDeletedText = screen.getByTestId('column-title-regular-deletion-OLD_CODE');
        const normalText = screen.getByTestId('column-title-missing-with-deletion-ID');
        const rowBackground = (element: HTMLElement) =>
          getComputedStyle(element.closest('.er-table-node__row')!).background;
        const fieldColor = (element: HTMLElement) =>
          getComputedStyle(element.querySelector('.er-table-node__col-name')!).color;
        expect(rowBackground(missingDeletedText)).toBe(rowBackground(regularDeletedText));
        expect(rowBackground(missingDeletedText)).not.toBe(rowBackground(normalText));
        expect(fieldColor(missingDeletedText)).not.toBe(fieldColor(normalText));
        expect(
          getComputedStyle(missingDeletedText.querySelector('.er-table-node__col-name')!)
            .textDecorationColor,
        ).toBe(
          getComputedStyle(regularDeletedText.querySelector('.er-table-node__col-name')!)
            .textDecorationColor,
        );
        expect(
          getComputedStyle(missing.container.querySelector('.er-table-node__header')!).background,
        ).not.toBe(
          getComputedStyle(regular.container.querySelector('.er-table-node__header')!).background,
        );
        expect(missingDeletedText.getAttribute('title')).toContain('草稿拟删除字段。');
        expect(screen.getByLabelText('MISSING_WITH_DELETION')).toHaveAttribute(
          'aria-description',
          expect.stringContaining('数据库表缺失'),
        );
      } finally {
        missing.unmount();
        regular.unmount();
        style.remove();
        document.documentElement.className = previousTheme;
      }
    },
  );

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
      '表名：SECOND_SHEET\n中文名：第二张\n注释：表结构说明\n已一致\n草稿、元数据与数据库的可比较结构一致，无待发布变化。\n草稿↔元数据：一致\n数据库↔元数据：一致',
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

    expect(screen.getByLabelText('OIL_SHELF')).toHaveClass('er-table-node--relation-highlighted');
    expect(screen.getByText('warehouseId').closest('.er-table-node__row')).toHaveClass(
      'er-table-node__row--relation-highlighted',
    );
    expect(screen.getByText('shelfCode').closest('.er-table-node__row')).not.toHaveClass(
      'er-table-node__row--relation-highlighted',
    );
  });

  it('keeps physical-only tables visible without a single-table metadata sync action', () => {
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

    expect(screen.getByLabelText('AI_LOG')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '同步到元数据' })).not.toBeInTheDocument();
    expect(onSyncMetadata).not.toHaveBeenCalled();
  });

  it('allows metadata repair for a real draft with missing metadata', () => {
    const onSyncMetadata = vi.fn();
    renderTableNode({
      id: 'draft-metadata-missing',
      selected: false,
      data: {
        tableName: 'DRAFTED_ORDERS',
        columns: [],
        schemaStatus: 'physical_only',
        displayStatus: 'out_of_sync',
        statusOrigin: 'physical',
        structureStatus: 'metadata_missing',
        hasDraftTable: true,
        physicalDriftStatus: 'physical_only',
        onSyncMetadata,
      },
    } as Parameters<typeof TableNode>[0]);
    fireEvent.click(screen.getByRole('button', { name: '同步到元数据' }));
    expect(onSyncMetadata).toHaveBeenCalledOnce();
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

  it('renders physical-missing tables without a real draft with sync action only', () => {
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
    // 文档或元数据投影不能替代可用于发布的真实草稿。
    expect(screen.getByRole('button', { name: '同步到元数据' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '发布修改' })).not.toBeInTheDocument();
  });

  it.each([
    ['N', '发布表'],
    ['W', '发布修改'],
    ['S', '发布该表'],
    [undefined, '发布该表'],
  ] as const)(
    'offers direct missing-table publication for real draft marker %s without a rebuild flag',
    (publishStatus, actionLabel) => {
      const onPushTable = vi.fn();
      renderTableNode({
        id: 'missing-with-draft',
        selected: false,
        data: {
          tableName: 'MISSING_WITH_DRAFT',
          columns: [],
          structureStatus: 'db_missing',
          compareKind: 'physical_missing',
          physicalDriftStatus: 'metadata_missing_in_physical',
          hasDraftTable: true,
          pendingRebuild: false,
          publishStatus,
          onPushTable,
        },
      } as Parameters<typeof TableNode>[0]);

      fireEvent.click(screen.getByRole('button', { name: actionLabel }));
      expect(onPushTable).toHaveBeenCalledTimes(1);
    },
  );

  it('shows database drift even when the draft comparison is synced and publication flag is S', () => {
    const { container } = renderTableNode({
      id: 'drifted',
      selected: false,
      data: {
        tableName: 'DRIFTED',
        columns: [],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        compareKind: 'synced',
        structureStatus: 'db_meta_different',
        draftMetadataStatus: 'matched',
        physicalDriftStatus: 'different',
        publishStatus: 'S',
        onSyncMetadata: vi.fn(),
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByLabelText('DRIFTED')).toHaveAttribute(
      'aria-description',
      expect.stringContaining('库与元数据不一致'),
    );
    expect(container.querySelector('.er-table-node--structure-db_meta_different')).not.toBeNull();
    expect(container.querySelector('.er-table-node--structure-synced')).toBeNull();
    expect(screen.getByRole('button', { name: '同步到元数据' })).toBeInTheDocument();
    expect(screen.getByTestId('table-title-drifted').getAttribute('title')).toContain(
      '草稿↔元数据：一致\n数据库↔元数据：物理结构不同\n发布标记/进度：已发布',
    );
  });

  it('keeps an unverified table neutral and does not offer publication', () => {
    const { container } = renderTableNode({
      id: 'unverified',
      selected: false,
      data: {
        tableName: 'UNVERIFIED',
        columns: [],
        schemaStatus: 'synced',
        displayStatus: 'synced',
        compareKind: 'synced',
        structureStatus: 'unverified',
        draftMetadataStatus: 'unknown',
        physicalDriftStatus: 'unknown',
        publishStatus: 'W',
        hasDraftTable: true,
        onPushTable: vi.fn(),
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByLabelText('UNVERIFIED')).toHaveAttribute(
      'aria-description',
      expect.stringContaining('未核验'),
    );
    expect(container.querySelector('.er-table-node--structure-unverified')).not.toBeNull();
    expect(screen.queryByRole('button', { name: '发布修改' })).not.toBeInTheDocument();
    expect(screen.getByTestId('table-title-unverified').getAttribute('title')).toContain(
      '草稿↔元数据：无法确认\n数据库↔元数据：无法确认',
    );
  });

  it('describes a saved draft column deletion as intent while the table is a draft change', () => {
    renderTableNode({
      id: 'draft-delete',
      selected: false,
      data: {
        tableName: 'GOODS',
        columns: [
          {
            name: 'OLD_CODE',
            type: 'VARCHAR',
            schemaStatus: 'metadata_only',
            displayStatus: 'deleted_intent',
            compareKind: 'metadata_only',
          },
        ],
        schemaStatus: 'different',
        displayStatus: 'different',
        compareKind: 'different',
        structureStatus: 'draft_changed',
        draftMetadataStatus: 'different',
        physicalDriftStatus: 'matched',
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByLabelText('GOODS')).toHaveAttribute(
      'aria-description',
      expect.stringContaining('草稿有变更'),
    );
    const field = screen.getByTestId('column-title-draft-delete-OLD_CODE');
    expect(field.getAttribute('title')).toContain('草稿拟删除字段。');
    expect(field.closest('.er-table-node__row')).toHaveClass(
      'er-table-node__row--display-deleted_intent',
    );
    expect(screen.getByTestId('table-title-draft-delete').getAttribute('title')).not.toContain(
      '数据库表缺失',
    );
  });

  it('does not describe metadata columns as deletions when the entire draft is absent', () => {
    renderTableNode({
      id: 'no-draft',
      selected: false,
      data: {
        tableName: 'EXISTING',
        columns: [
          {
            name: 'ID',
            type: 'BIGINT',
            schemaStatus: 'metadata_only',
            displayStatus: 'out_of_sync',
            compareKind: 'metadata_only',
          },
        ],
        schemaStatus: 'metadata_only',
        displayStatus: 'out_of_sync',
        compareKind: 'metadata_only',
        structureStatus: 'no_draft',
        draftMetadataStatus: 'metadata_only',
        physicalDriftStatus: 'matched',
      },
    } as Parameters<typeof TableNode>[0]);

    expect(screen.getByLabelText('EXISTING')).toHaveAttribute(
      'aria-description',
      expect.stringContaining('无草稿'),
    );
    expect(screen.getByTestId('table-title-no-draft').getAttribute('title')).toContain(
      '草稿↔元数据：草稿不存在\n数据库↔元数据：一致',
    );
    const field = screen.getByTestId('column-title-no-draft-ID');
    expect(field.getAttribute('title')).not.toContain('拟删除');
    expect(field.closest('.er-table-node__row')).not.toHaveClass(
      'er-table-node__row--display-deleted_intent',
    );
  });
});
