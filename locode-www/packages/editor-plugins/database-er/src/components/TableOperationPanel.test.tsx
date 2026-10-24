import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { TableOperationPanel } from './TableOperationPanel';
import type { TableOperationRow, TableOperationService } from '../table-operations';
import type { DatabaseSchemaBundle } from '../types';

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

describe('TableOperationPanel', () => {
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
    await screen.findByRole('button', { name: '确认发布（2）' });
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
  });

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
      { ...rows[0]!, key: 'db-a::ORDERS', resourceId: 'db-a' },
      { ...rows[0]!, key: 'db-b::ORDERS', resourceId: 'db-b' },
      { ...rows[1]!, key: 'db-a::OUTSIDE', resourceId: 'db-a' },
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
    expect(await screen.findByRole('button', { name: '确认反向工程（1）' })).toBeDisabled();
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

  it('stops after one rejection, prevents duplicate submission, and retries only failures after preview', async () => {
    const service = host();
    const state = rows.map((r) => ({ ...r }));
    let rejectOutside = true;
    service.read = vi.fn(async () => state);
    service.write = vi.fn(async (row) => {
      if (row.key === 'outside' && rejectOutside)
        throw Object.assign(new Error('校验失败'), { status: 400 });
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
    rejectOutside = false;
    fireEvent.click(screen.getByRole('button', { name: '仅重试失败项（1）' }));
    fireEvent.click(await screen.findByRole('button', { name: '确认发布（1）' }));
    await waitFor(() =>
      expect(screen.getByText('成功 2 · 跳过 0 · 失败 0 · 待核实 0')).toBeTruthy(),
    );
    expect(service.write).toHaveBeenCalledTimes(3);
    expect(service.write).toHaveBeenLastCalledWith(expect.objectContaining({ key: 'outside' }), {
      fingerprint: 'reviewed',
      sql: [],
    });
  });

  it('requires the reverse-engineering notice that preserves drafts and clears consent when selection changes', () => {
    render(
      <TableOperationPanel
        operation="sync"
        resourceName="测试库"
        initialRows={rows}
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
