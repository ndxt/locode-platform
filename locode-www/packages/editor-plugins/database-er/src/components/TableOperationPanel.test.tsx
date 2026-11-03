import {
  cleanup,
  configure,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from '@testing-library/react';
import { afterAll, afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TableOperationPanel } from './TableOperationPanel';
import {
  buildTableOperationRows,
  type TableOperationRow,
  type TableOperationService,
} from '../table-operations';
import { compareDatabaseSchemas, computePhysicalDrift } from '../compare';
import { getTableStructureStatusLabel } from '../table-structure-status';
import type {
  DatabaseERDocument,
  DatabaseSchemaBundle,
  DatabaseTablePublishReceipt,
} from '../types';

const rows: TableOperationRow[] = ['orders', 'outside', 'already'].map((tableName) => ({
  key: tableName,
  tableName,
  tableId: `draft-${tableName}`,
  label: `中文 ${tableName}`,
  pendingDraft: tableName !== 'already',
  structureStatus: tableName === 'already' ? 'synced' : 'draft_changed',
  status: tableName === 'already' ? '已一致' : '草稿有变更',
  publicationStatus: tableName === 'already' ? 'S' : 'W',
  pendingRebuild: false,
  eligible: tableName !== 'already',
  reason: tableName === 'already' ? '没有待发布变更' : '',
}));
const syncRows = rows.map((row) => ({
  ...row,
  structureStatus:
    row.key === 'orders'
      ? ('db_meta_different' as const)
      : row.key === 'outside'
        ? ('metadata_missing' as const)
        : row.structureStatus,
}));
function host(): TableOperationService {
  return {
    assertReady: vi.fn(),
    read: vi.fn(async () => rows),
    preview: vi.fn(async () => ({ fingerprint: 'reviewed', sql: [] })),
    write: vi.fn(),
    accept: vi.fn(),
  };
}
afterEach(cleanup);
// Ant Design's dialog/table rendering can exceed the default 1s on shared build machines.
// Keep the interaction assertions; allow async renders to finish before failing them.
beforeAll(() => configure({ asyncUtilTimeout: 10000 }));
afterAll(() => configure({ asyncUtilTimeout: 1000 }));

describe('TableOperationPanel', () => {
  it('defaults only real compared metadata repair categories and uses the legend status labels', () => {
    const tables = ['NO_META', 'DRIFTED', 'SYNCED', 'CHANGED', 'UNCHECKED', 'DB_ONLY'].map(
      (tableName) => ({
        id: tableName,
        tableName,
        tableType: 'T',
        position: { x: 0, y: 0 },
        columns: [{ name: 'ID', type: 'INT', isPrimaryKey: true }],
      }),
    );
    const metadata = {
      id: 'db',
      name: 'db',
      tables: tables.filter((table) => !['NO_META', 'DB_ONLY'].includes(table.tableName)),
    };
    const physical = {
      id: 'db',
      name: 'db',
      tables: tables.map((table) => ({
        ...table,
        ...(table.tableName === 'UNCHECKED' ? { readStatus: 'incomplete' as const } : {}),
        columns:
          table.tableName === 'DRIFTED'
            ? [...table.columns, { name: 'EXTERNAL_FIELD', type: 'INT' }]
            : table.columns,
      })),
    };
    const document: DatabaseERDocument = {
      id: 'design',
      name: 'design',
      groups: [],
      edges: [],
      nodes: tables.map((table) => ({
        id: `node-${table.id}`,
        type: 'table',
        position: table.position,
        data: table,
      })),
    };
    const comparison = compareDatabaseSchemas(document, metadata, {
      draftSnapshot: {
        id: 'db',
        name: 'db',
        source: 'shared',
        tables: tables
          .filter((table) => table.tableName !== 'DB_ONLY')
          .map((table) => ({
            ...table,
            id: `draft-${table.id}`,
            columns:
              table.tableName === 'CHANGED'
                ? [...table.columns, { name: 'DRAFT_FIELD', type: 'INT' }]
                : table.columns,
          })),
      },
      physicalDrift: computePhysicalDrift(metadata, physical),
    });
    const candidates = buildTableOperationRows(comparison, 'sync');
    const service = host();
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={candidates}
        service={service}
        onClose={vi.fn()}
      />,
    );
    for (const [tableName, status] of [
      ['NO_META', 'metadata_missing'],
      ['DRIFTED', 'db_meta_different'],
    ] as const) {
      const checkbox = screen.getByRole('checkbox', { name: `选择表 ${tableName}` });
      expect(checkbox).toBeChecked();
      expect(
        within(checkbox.closest('tr')!).getByText(getTableStructureStatusLabel(status)),
      ).toBeInTheDocument();
    }
    expect(screen.getByRole('checkbox', { name: '选择表 SYNCED' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '选择表 CHANGED' })).not.toBeChecked();
    expect(screen.getByRole('checkbox', { name: '选择表 UNCHECKED' })).not.toBeChecked();
    expect(screen.queryByRole('checkbox', { name: '选择表 DB_ONLY' })).not.toBeInTheDocument();
    expect(service.read).not.toHaveBeenCalled();
  });

  it('preselects an explicitly requested table even outside the default repair categories', () => {
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={rows}
        initialTableKey="orders"
        service={host()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: '操作范围' })).toHaveValue('selected');
    expect(screen.getByRole('checkbox', { name: '选择表 orders' })).toBeChecked();
    expect(screen.getByRole('button', { name: '确认反向工程（1）' })).toBeDisabled();
  });

  it('accepts the written table result without a final scan and preserves other rows', async () => {
    const service = host();
    service.write = vi.fn(async () => ({}) as DatabaseSchemaBundle);
    service.accept = vi.fn(() => [{ ...syncRows[0]!, completed: true, structureStatus: 'synced' }]);
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={syncRows}
        initialTableKey="orders"
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: '已了解：按物理结构更新元数据，保留草稿正文' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '确认反向工程（1）' }));
    await screen.findByText('成功 1 · 跳过 0 · 失败 0 · 待核实 0');
    expect(service.read).not.toHaveBeenCalled();
    expect(screen.getByRole('checkbox', { name: '选择表 orders' })).not.toBeChecked();
    fireEvent.change(screen.getByRole('combobox', { name: '操作范围' }), {
      target: { value: 'view' },
    });
    expect(screen.getByRole('checkbox', { name: '选择表 outside' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: '选择表 orders' })).not.toBeChecked();
  });

  it('refreshes only the current scope rather than every row received from the host', async () => {
    const service = host();
    service.read = vi.fn(async () => [syncRows[0]!]);
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={syncRows}
        viewKeys={['orders']}
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '刷新状态' }));
    await waitFor(() => expect(service.read).toHaveBeenCalledExactlyOnceWith([syncRows[0]!]));
    expect(screen.queryByRole('checkbox', { name: '选择表 outside' })).toBeNull();
  });

  it('shows the actual publication check error without claiming a pending schema change', () => {
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={[
          {
            ...rows[0]!,
            structureStatus: 'synced',
            publishStatusCheckError: '联合主键顺序无法读取：ORDERS',
          },
        ]}
        service={host()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('发布状态未核实')).toBeInTheDocument();
    expect(screen.getByText('联合主键顺序无法读取：ORDERS')).toBeInTheDocument();
    expect(screen.queryByText('待发布更新')).not.toBeInTheDocument();
  });
  it('keeps the structure status separate from publication progress', () => {
    const drifted: TableOperationRow = {
      ...rows[0]!,
      structureStatus: 'db_meta_different',
      status: '库与元数据不一致',
      publicationStatus: 'S',
      eligible: false,
      reason: '请先处理物理表与元数据差异',
    };
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={[drifted]}
        service={host()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('库与元数据不一致')).toHaveAttribute(
      'title',
      '数据库与元数据的物理结构不一致，请先核对并处理。',
    );
    expect(screen.getByRole('columnheader', { name: '发布标记/进度' })).toBeInTheDocument();
    expect(screen.getByText('已发布')).toBeInTheDocument();
    expect(screen.queryByText('已一致')).not.toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: '选择表 orders' })).toBeDisabled();
  });

  it('continues to show a missing database table after it is marked for rebuild', () => {
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={[
          {
            ...rows[0]!,
            structureStatus: 'db_missing',
            status: '数据库表缺失',
            publicationStatus: 'N',
            pendingRebuild: true,
          },
        ]}
        service={host()}
        onClose={vi.fn()}
      />,
    );

    expect(screen.getByText('数据库表缺失')).toBeInTheDocument();
    expect(screen.getByText('待重建')).toBeInTheDocument();
    expect(screen.queryByText('草稿新增')).not.toBeInTheDocument();
  });

  it('uses one publish dialog with tabs and preserves table previews while publishing relations', async () => {
    const service = host();
    const relation = {
      key: 'edge',
      edge: {
        id: 'edge',
        type: 'relation',
        source: 'P',
        target: 'C',
        data: { metadataRelationId: 'existing-relation' },
      },
      resourceId: 'db',
      relationName: '明细',
      parentTableName: 'P',
      childTableName: 'C',
      parentTableId: 'p',
      childTableId: 'c',
      relationDetail: { ID: 'P_ID' },
    };
    const published = vi.fn();
    const publish = vi.fn(async () => ({
      relationId: 'existing-relation',
      relationName: '明细',
      parentTableId: 'p',
      childTableId: 'c',
      relationDetail: { ID: 'P_ID' },
    }));
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={rows}
        service={service}
        onClose={vi.fn()}
        relationPublish={{ rows: [relation], onPublish: publish, onPublished: published }}
      />,
    );
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: '预览变更（2）' }));
    await screen.findByRole('button', { name: '确认发布（2）' }, { timeout: 5000 });
    fireEvent.click(screen.getByRole('tab', { name: '发布关联' }));
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    await waitFor(() =>
      expect(published).toHaveBeenCalledWith(
        'edge',
        expect.objectContaining({ relationId: 'existing-relation' }),
      ),
    );
    expect(publish).toHaveBeenCalledWith(relation);
    fireEvent.click(screen.getByRole('tab', { name: '发布表' }));
    expect(screen.getByRole('button', { name: '确认发布（2）' })).toBeEnabled();
    expect(service.write).not.toHaveBeenCalled();
    expect(service.preview).toHaveBeenCalledTimes(2);
  }, 60000);

  it('blocks tab switches and dialog close while a relation is publishing', async () => {
    let finish!: (value: import('../types').MetadataRelationSnapshot) => void;
    const pending = new Promise<import('../types').MetadataRelationSnapshot>((resolve) => {
      finish = resolve;
    });
    const relation = {
      key: 'edge',
      edge: { id: 'edge', type: 'relation', source: 'P', target: 'C' },
      resourceId: 'db',
      relationName: '明细',
      parentTableName: 'P',
      childTableName: 'C',
      parentTableId: 'p',
      childTableId: 'c',
      relationDetail: { ID: 'P_ID' },
    };
    const onClose = vi.fn();
    const publish = vi.fn(() => pending);
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={rows}
        service={host()}
        onClose={onClose}
        relationPublish={{ rows: [relation], onPublish: publish, onPublished: vi.fn() }}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: '发布关联' }));
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    expect(publish).toHaveBeenCalledOnce();
    expect(screen.getByRole('tab', { name: '发布表' })).toHaveAttribute('aria-disabled', 'true');
    fireEvent.click(screen.getByRole('tab', { name: '发布表' }));
    expect(screen.getByRole('tab', { name: '发布关联' })).toHaveAttribute('aria-selected', 'true');
    expect(screen.getByRole('button', { name: /关\s*闭/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /关\s*闭/ }));
    expect(onClose).not.toHaveBeenCalled();
    finish({
      relationId: 'metadata-edge',
      relationName: '明细',
      parentTableId: 'p',
      childTableId: 'c',
      relationDetail: { ID: 'P_ID' },
    });
    await waitFor(() => expect(screen.getByRole('button', { name: /关\s*闭/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /关\s*闭/ }));
    expect(onClose).toHaveBeenCalledOnce();
  });

  it('defaults to current group across databases and excludes tables outside the group', () => {
    const scopedRows = [
      { ...syncRows[0]!, key: 'db-a::ORDERS', resourceId: 'db-a' },
      { ...syncRows[0]!, key: 'db-b::ORDERS', resourceId: 'db-b' },
      { ...syncRows[1]!, key: 'db-a::OUTSIDE', resourceId: 'db-a' },
    ];
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="混合分组"
        initialRows={scopedRows}
        viewKeys={['db-a::ORDERS', 'db-b::ORDERS']}
        service={host()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('combobox', { name: '操作范围' })).toHaveValue('view');
    expect(screen.getAllByRole('checkbox', { name: '选择表 orders' })).toHaveLength(2);
    expect(screen.queryByRole('checkbox', { name: '选择表 outside' })).toBeNull();
    expect(screen.getByRole('button', { name: '确认反向工程（2）' })).toBeDisabled();
  });

  it('loads live physical tables from application resources in an empty group and reloads on switching', async () => {
    const service = host();
    service.readDatabase = vi.fn(async (resourceId) => [
      { ...rows[0]!, key: `${resourceId}::ORDERS`, resourceId, associate: true },
    ]);
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="空分组"
        initialRows={[]}
        viewKeys={[]}
        resources={[
          { serviceId: 'db-a', serviceName: '数据库 A' },
          { serviceId: 'db-b', serviceName: '数据库 B' },
        ]}
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByRole('combobox', { name: '操作范围' }), {
      target: { value: 'database' },
    });
    await screen.findByRole('checkbox', { name: '选择表 orders' });
    expect(screen.getByRole('checkbox', { name: '选择表 orders' })).not.toBeChecked();
    expect(service.readDatabase).toHaveBeenCalledWith('db-a');
    expect(service.read).not.toHaveBeenCalled();
    expect(screen.getByRole('option', { name: '数据库 B' })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: '刷新状态' }));
    await waitFor(() => expect(service.readDatabase).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByRole('combobox', { name: '目标数据库' })).toBeEnabled());
    fireEvent.change(screen.getByRole('combobox', { name: '目标数据库' }), {
      target: { value: 'db-b' },
    });
    await waitFor(() => expect(service.readDatabase).toHaveBeenLastCalledWith('db-b'));
    expect(await screen.findByRole('button', { name: '确认反向工程（0）' })).toBeDisabled();
    fireEvent.change(screen.getByRole('combobox', { name: '操作范围' }), {
      target: { value: 'view' },
    });
    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: '选择表 orders' })).toBeNull(),
    );
  });

  it('reports live JDBC failures without displaying stale physical tables', async () => {
    const service = host();
    service.readDatabase = vi.fn(async () => {
      throw new Error('数据库连接失败');
    });
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="设计"
        initialRows={rows}
        resources={[{ serviceId: 'db-a', serviceName: '数据库 A' }]}
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByRole('combobox', { name: '操作范围' }), {
      target: { value: 'database' },
    });
    expect(await screen.findByText('数据库连接失败')).toBeTruthy();
    expect(screen.queryByRole('checkbox', { name: '选择表 orders' })).toBeNull();
  });
  it('selects the resource pending tables and preserves hidden selections when searching', async () => {
    const service = host();
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={rows}
        service={service}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: '预览变更（2）' })).toBeEnabled();
    expect(screen.getByRole('checkbox', { name: '选择表 already' })).toBeDisabled();
    fireEvent.change(screen.getByRole('textbox', { name: '搜索批量操作表' }), {
      target: { value: 'orders' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '选择表 orders' }));
    expect(screen.getByRole('button', { name: '预览变更（1）' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: '选择全部待发布表' }));
    fireEvent.click(screen.getByRole('button', { name: '预览变更（2）' }));
    await screen.findByRole('button', { name: '确认发布（2）' }, { timeout: 5000 });
    expect(service.preview).toHaveBeenCalledTimes(2);
    fireEvent.click(screen.getByRole('button', { name: '清空选择' }));
    expect(screen.queryByLabelText('发布 SQL 预览')).toBeNull();
    expect(screen.getByRole('button', { name: '预览变更（0）' })).toBeDisabled();
  });

  it('continues after the first SQL failure, shows its receipt, and retries only that failure', async () => {
    const service = host();
    const state = rows.map((r) => ({ ...r }));
    let rejectOrders = true;
    const receipt: DatabaseTablePublishReceipt = {
      status: 'failed',
      resourceId: 'target-database',
      draftTableId: 'draft-orders',
      attemptId: 'publication-attempt-1',
      errors: [
        'Column "SYSDATE" not found; SQL statement:\nALTER TABLE orders ADD CREATED_AT TIMESTAMP DEFAULT sysdate',
      ],
      executed: ['CREATE TABLE orders (ID INTEGER)'],
      remaining: ['ALTER TABLE orders ADD CREATED_AT TIMESTAMP DEFAULT sysdate'],
    };
    service.read = vi.fn(async () => state);
    service.write = vi.fn(async (row) => {
      if (row.key === 'orders' && rejectOrders)
        throw Object.assign(new Error('发布失败！'), {
          status: 1,
          publicationReceipt: receipt,
        });
      Object.assign(state.find((r) => r.key === row.key)!, {
        eligible: false,
        status: '已一致',
        structureStatus: 'synced',
        publicationStatus: 'S',
        completed: true,
        reason: '没有待发布变更',
      });
      return {} as DatabaseSchemaBundle;
    });
    service.accept = vi.fn(() => state);
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={rows}
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '预览变更（2）' }));
    const confirm = await screen.findByRole('button', { name: '确认发布（2）' }, { timeout: 5000 });
    fireEvent.click(confirm);
    fireEvent.click(confirm);
    await waitFor(() =>
      expect(screen.getByText('成功 1 · 跳过 0 · 失败 1 · 待核实 0')).toBeTruthy(),
    );
    expect(service.write).toHaveBeenCalledTimes(2);
    expect(service.write).toHaveBeenNthCalledWith(2, expect.objectContaining({ key: 'outside' }), {
      fingerprint: 'reviewed',
      sql: [],
    });
    expect(screen.getByText('Column "SYSDATE" not found; SQL statement:')).toBeVisible();
    expect(screen.queryByText('发布失败！')).not.toBeInTheDocument();
    fireEvent.click(screen.getByText('查看执行详情'));
    expect(screen.getByText('target-database')).toBeVisible();
    expect(screen.getByText('draft-orders')).toBeVisible();
    expect(screen.getByText('publication-attempt-1')).toBeVisible();
    expect(screen.getByLabelText('数据库错误详情').textContent).toContain(receipt.errors[0]!);
    fireEvent.click(screen.getByText('已执行 SQL（1）'));
    expect(screen.getByText(receipt.executed[0]!)).toBeVisible();
    fireEvent.click(screen.getByText('未完成 SQL（1）'));
    expect(screen.getByText(receipt.remaining[0]!)).toBeVisible();
    rejectOrders = false;
    fireEvent.click(screen.getByRole('button', { name: '仅重试失败项（1）' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认发布（1）' }));
    await waitFor(() =>
      expect(screen.getByText('成功 2 · 跳过 0 · 失败 0 · 待核实 0')).toBeTruthy(),
    );
    expect(service.write).toHaveBeenCalledTimes(3);
    expect(service.write).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'orders' }), {
      fingerprint: 'reviewed',
      sql: [],
    });
  });

  it('continues after an unknown publication and keeps only that table out of retries', async () => {
    const service = host();
    const state = rows.map((row) => ({ ...row }));
    service.read = vi.fn(async () => state);
    service.write = vi.fn(async (row) => {
      if (row.key !== 'orders') {
        Object.assign(state.find((candidate) => candidate.key === row.key)!, {
          eligible: false,
          completed: true,
        });
        return;
      }
      throw Object.assign(new Error('请求超时，发布结果未知'), {
        publicationReceipt: {
          status: 'unknown',
          resourceId: 'target-database',
          draftTableId: 'draft-orders',
          attemptId: 'publication-unknown',
          errors: ['连接中断，正在核对发布结果'],
          executed: [],
          remaining: ['CREATE TABLE orders (ID INTEGER)'],
        } satisfies DatabaseTablePublishReceipt,
      });
    });
    render(
      <TableOperationPanel
        operation="publish"
        resourceName="测试库"
        initialRows={rows}
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: '预览变更（2）' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认发布（2）' }));
    await screen.findByText('成功 1 · 跳过 0 · 失败 0 · 待核实 1');
    expect(service.write).toHaveBeenCalledTimes(2);
    expect(service.write).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'outside' }), {
      fingerprint: 'reviewed',
      sql: [],
    });
    expect(screen.getByRole('checkbox', { name: '选择表 orders' })).toBeDisabled();
    expect(screen.queryByRole('button', { name: /仅重试失败项/ })).not.toBeInTheDocument();
    expect(
      screen.getByText('待核实的表暂不重试，其余表继续发布。请刷新状态核对这些表的实际结果。'),
    ).toBeVisible();
    fireEvent.click(screen.getByText('查看执行详情'));
    expect(
      screen.getByText(
        '以下为服务器已记录的执行信息，不能据此判断未记录的 SQL 没有执行；请刷新状态核对。',
      ),
    ).toBeVisible();
    fireEvent.click(screen.getByText('查看执行详情'));
    fireEvent.click(screen.getByRole('button', { name: '刷新状态' }));
    await waitFor(() => expect(screen.getByRole('button', { name: '刷新状态' })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: '选择全部待发布表' }));
    expect(screen.getByRole('button', { name: '预览变更（0）' })).toBeDisabled();
    expect(service.write).toHaveBeenCalledTimes(2);
    Object.assign(state[0]!, { eligible: false, completed: true });
    fireEvent.click(screen.getByRole('button', { name: '刷新状态' }));
    expect(await screen.findByText('已核实服务端操作成功')).toBeVisible();
    expect(screen.getByText('连接中断，正在核对发布结果')).not.toBeVisible();
    expect(service.write).toHaveBeenCalledTimes(2);
  });

  it('still stops reverse engineering after a definite failure', async () => {
    const service = host();
    service.write = vi.fn(async () => {
      throw Object.assign(new Error('禁止读取该数据库'), { status: 403 });
    });
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={syncRows}
        service={service}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(
      screen.getByRole('checkbox', { name: '已了解：按物理结构更新元数据，保留草稿正文' }),
    );
    fireEvent.click(screen.getByRole('button', { name: '确认反向工程（2）' }));
    await screen.findByText('成功 0 · 跳过 0 · 失败 1 · 待核实 0');
    expect(service.write).toHaveBeenCalledOnce();
  });

  it('requires the reverse-engineering notice that preserves drafts and clears consent when selection changes', () => {
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={syncRows}
        service={host()}
        onClose={vi.fn()}
      />,
    );
    const confirm = screen.getByRole('button', { name: '确认反向工程（2）' });
    expect(confirm).toBeDisabled();
    fireEvent.click(
      screen.getByRole('checkbox', {
        name: '已了解：按物理结构更新元数据，保留草稿正文',
      }),
    );
    expect(confirm).toBeEnabled();
    fireEvent.click(screen.getByRole('checkbox', { name: '选择表 orders' }));
    expect(screen.getByRole('button', { name: '确认反向工程（1）' })).toBeDisabled();
  });
});
