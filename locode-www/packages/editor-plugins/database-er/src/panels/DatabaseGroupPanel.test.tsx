import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { createEmptyTableDesignContent, DEFAULT_TABLE_DESIGN_GROUP_ID } from '@shenbi/schema';
import {
  ALL_DATABASE_GROUP_ID,
  createEmptyDatabaseDocument,
  normalizeDatabaseDocument,
} from '../document';
import { serializeDesignDocument } from '../design-document-save';
import { useDatabaseErStore } from '../store';
import type { DatabaseERDocument } from '../types';
import { DatabaseGroupPanel } from './DatabaseGroupPanel';

const execute = vi.fn();

function createDocument(): DatabaseERDocument {
  const document: DatabaseERDocument = {
    ...createEmptyDatabaseDocument('文件一'),
    docId: 'doc-1',
    resources: [{ resourceId: 'db-1', resourceName: '数据库一' }],
    groups: [
      { id: 'group-a', name: '业务 A', order: 10 },
      { id: 'group-b', name: '业务 B', order: 20 },
    ],
    nodes: [
      {
        id: 'orders',
        type: 'table',
        position: { x: 11, y: 22 },
        data: {
          resourceId: 'db-1',
          tableName: 'ORDERS',
          draftTableId: 'shared-draft-1',
          metadataTableId: 'formal-1',
          columns: [{ name: 'ID', type: 'bigint', isPrimaryKey: true }],
          groupIds: ['group-a', 'group-b'],
        },
      },
      {
        id: 'items',
        type: 'table',
        position: { x: 333, y: 44 },
        data: {
          resourceId: 'db-1',
          tableName: 'ITEMS',
          draftTableId: 'shared-draft-2',
          columns: [{ name: 'ID', type: 'bigint' }],
          groupIds: ['group-a'],
        },
      },
    ],
    edges: [{ id: 'relation-1', source: 'orders', target: 'items', data: { relationType: '1:N' } }],
  };
  return { ...document, tableDesignSource: serializeDesignDocument(document) };
}

function createContext(fileId = 'file-1'): SidebarTabRenderContext {
  return {
    file: { id: fileId, name: '文件一', type: 'db' },
    selection: {},
    commands: {},
    environment: { pluginContext: { commands: { execute } } },
  };
}

function openAction(groupName: string, title: string) {
  const group = screen
    .getByRole('button', { name: groupName })
    .closest('.database-group-panel__group-item');
  fireEvent.click(within(group as HTMLElement).getByTitle(title));
}

beforeEach(() => {
  execute.mockReset();
  execute.mockResolvedValue({ synced: true });
  useDatabaseErStore.setState({
    activeDatabaseId: undefined,
    documentsByFileId: {},
    selectedGroupByFileId: {},
    compareResultsByFileId: {},
    comparePanelOpenByFileId: {},
    compareFiltersByFileId: {},
    focusedCompareTableByFileId: {},
  });
  useDatabaseErStore.getState().setDocument('file-1', createDocument());
});

afterEach(() => {
  cleanup();
  localStorage.removeItem('locode-maintenance:group-test:repair');
});

describe('DatabaseGroupPanel', () => {
  it('opens an empty new design on its real default group without loading structures', () => {
    const source = normalizeDatabaseDocument(
      createEmptyTableDesignContent({
        id: 'empty-design',
        name: '空设计',
        defaultGroupName: '默认分组',
      }),
    );
    useDatabaseErStore.getState().setDocument('empty-file', source);
    render(<DatabaseGroupPanel context={createContext('empty-file')} />);

    const group = screen.getByRole('button', { name: '默认分组', exact: true });
    expect(group.closest('.database-group-panel__group-item')).toHaveClass(
      'database-group-panel__group-item--active',
    );
    expect(screen.getByRole('button', { name: '全部表', exact: true })).toBeInTheDocument();
    expect(useDatabaseErStore.getState().selectedGroupByFileId['empty-file']).toBe(
      DEFAULT_TABLE_DESIGN_GROUP_ID,
    );
    expect(source.nodes).toEqual([]);
    expect(execute).not.toHaveBeenCalled();
  });

  it('shows labelled icon actions for every real group and keeps all as an overview without actions', () => {
    render(<DatabaseGroupPanel context={createContext()} />);
    for (const name of ['业务 A', '业务 B']) {
      const row = screen
        .getByRole('button', { name })
        .closest('.database-group-panel__group-item')!;
      expect(
        within(row as HTMLElement).getByRole('button', { name: `重命名分组「${name}」` }),
      ).toHaveAttribute('title', '重命名分组');
      expect(
        within(row as HTMLElement).getByRole('button', { name: `删除分组「${name}」` }),
      ).toHaveAttribute('title', '删除分组');
    }
    const overview = screen.getByRole('button', { name: '全部表', exact: true });
    expect(overview).toHaveAttribute(
      'title',
      '显示设计文件中的所有表和连线（包含其他分组及未分组的表）',
    );
    expect(overview.querySelector('.database-group-panel__group-actions')).toBeNull();
  });

  it('creates and renames groups through in-page dialogs and synchronizes the saved design format', async () => {
    const original = useDatabaseErStore.getState().documentsByFileId['file-1']!;
    const otherDocument = { ...original, id: 'other-file' };
    useDatabaseErStore.getState().setDocument('file-2', otherDocument);
    render(<DatabaseGroupPanel context={createContext()} />);

    fireEvent.click(screen.getByTitle('新增分组'));
    fireEvent.change(screen.getByRole('textbox', { name: '分组名称' }), {
      target: { value: '  MiXeD业务  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));

    await screen.findByRole('button', { name: 'MiXeD业务' });
    expect(execute).toHaveBeenCalledWith(
      'tab.syncState',
      expect.objectContaining({ fileId: 'file-1', isDirty: true }),
    );
    const savedContent = execute.mock.calls[0]![1].schema;
    expect(savedContent).toMatchObject({ type: 'database-er-module-table-design', version: 2 });
    const roundtrip = normalizeDatabaseDocument(savedContent);
    expect(roundtrip.groups.map((group) => group.name)).toEqual(['业务 A', '业务 B', 'MiXeD业务']);
    expect(roundtrip.groups[2]!.order).toBe(30);
    expect(useDatabaseErStore.getState().selectedGroupByFileId['file-1']).toBe(
      roundtrip.groups[2]!.id,
    );
    expect(roundtrip.nodes.map((node) => node.data.draftTableId)).toEqual([
      'shared-draft-1',
      'shared-draft-2',
    ]);
    expect(roundtrip.edges).toHaveLength(1);
    expect(roundtrip.nodes[0]!.data.groupIds).toEqual(['group-a', 'group-b']);
    expect(useDatabaseErStore.getState().documentsByFileId['file-2']).toBe(otherDocument);

    openAction('MiXeD业务', '重命名分组');
    fireEvent.change(screen.getByRole('textbox', { name: '分组名称' }), {
      target: { value: '重命名业务' },
    });
    fireEvent.keyDown(screen.getByRole('textbox', { name: '分组名称' }), {
      key: 'Enter',
      code: 'Enter',
    });
    await screen.findByRole('button', { name: '重命名业务' });
    const renamed = useDatabaseErStore.getState().documentsByFileId['file-1']!;
    expect(renamed.groups[2]!.id).toBe(roundtrip.groups[2]!.id);
    expect(useDatabaseErStore.getState().selectedGroupByFileId['file-1']).toBe(
      roundtrip.groups[2]!.id,
    );
    expect(renamed.nodes).toBe(original.nodes);
    expect(renamed.edges).toBe(original.edges);
    expect(original.groups).toHaveLength(2);
  });

  it('deletes only memberships, keeps tables and relations, and returns the deleted selection to all', async () => {
    const original = useDatabaseErStore.getState().documentsByFileId['file-1']!;
    useDatabaseErStore.getState().setSelectedGroup('file-1', 'group-a');
    render(<DatabaseGroupPanel context={createContext()} />);
    openAction('业务 A', '删除分组');
    expect(screen.getByText(/仅移除该分组的成员归属/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /^删\s*除$/ }));

    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId['file-1']!.groups).toHaveLength(1),
    );
    const next = useDatabaseErStore.getState().documentsByFileId['file-1']!;
    expect(next.nodes).toHaveLength(2);
    expect(next.nodes[0]!.data.groupIds).toEqual(['group-b']);
    expect(next.nodes[1]!.data.groupIds).toEqual([]);
    expect(next.nodes[0]!.data.columns).toBe(original.nodes[0]!.data.columns);
    expect(next.nodes[0]!.data.draftTableId).toBe('shared-draft-1');
    expect(next.edges).toBe(original.edges);
    expect(useDatabaseErStore.getState().selectedGroupByFileId['file-1']).toBe(
      ALL_DATABASE_GROUP_ID,
    );
    expect(
      normalizeDatabaseDocument(execute.mock.calls[0]![1].schema).nodes[0]!.data.groupIds,
    ).toEqual(['group-b']);
    expect(original.nodes[0]!.data.groupIds).toEqual(['group-a', 'group-b']);
  });

  it('keeps the current selection when deleting a different group and leaves cancellation unchanged', async () => {
    useDatabaseErStore.getState().setSelectedGroup('file-1', 'group-b');
    render(<DatabaseGroupPanel context={createContext()} />);
    openAction('业务 A', '删除分组');
    fireEvent.click(screen.getByRole('button', { name: /取\s*消/ }));
    expect(execute).not.toHaveBeenCalled();
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']!.groups).toHaveLength(2);

    openAction('业务 A', '删除分组');
    fireEvent.click(screen.getByRole('button', { name: /^删\s*除$/ }));
    await waitFor(() =>
      expect(useDatabaseErStore.getState().documentsByFileId['file-1']!.groups).toHaveLength(1),
    );
    expect(useDatabaseErStore.getState().selectedGroupByFileId['file-1']).toBe('group-b');
  });

  it('retains the document and input on sync failure, then allows a retry', async () => {
    const original = useDatabaseErStore.getState().documentsByFileId['file-1']!;
    execute.mockRejectedValueOnce(new Error('同步失败'));
    render(<DatabaseGroupPanel context={createContext()} />);
    openAction('业务 A', '重命名分组');
    fireEvent.change(screen.getByRole('textbox', { name: '分组名称' }), {
      target: { value: '修改名称' },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    await screen.findByRole('alert');
    expect(screen.getByRole('alert')).toHaveTextContent('同步失败');
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']).toBe(original);
    expect(screen.getByRole('textbox', { name: '分组名称' })).toHaveValue('修改名称');

    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    await screen.findByRole('button', { name: '修改名称' });
    expect(execute).toHaveBeenCalledTimes(2);
  });

  it('does not commit a closed-tab sync result and prevents repeated submission while saving', async () => {
    const original = useDatabaseErStore.getState().documentsByFileId['file-1']!;
    let resolve!: (result: { synced: boolean }) => void;
    execute.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    render(<DatabaseGroupPanel context={createContext()} />);
    fireEvent.click(screen.getByTitle('新增分组'));
    const input = screen.getByRole('textbox', { name: '分组名称' });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(execute).toHaveBeenCalledTimes(1);
    expect(input).toBeDisabled();
    expect(screen.getByRole('button', { name: /取\s*消/ })).toBeDisabled();

    await act(async () => {
      resolve({ synced: false });
    });
    expect(await screen.findByRole('alert')).toHaveTextContent('设计文件已关闭');
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']).toBe(original);
    expect(useDatabaseErStore.getState().selectedGroupByFileId['file-1']).toBe(
      ALL_DATABASE_GROUP_ID,
    );
  });

  it('honors the existing workspace protection before syncing and keeps the source unchanged', async () => {
    const original = {
      ...useDatabaseErStore.getState().documentsByFileId['file-1']!,
      protectionScope: 'group-test',
    };
    useDatabaseErStore.getState().setDocument('file-1', original);
    localStorage.setItem(
      'locode-maintenance:group-test:repair',
      JSON.stringify({ id: 'repair-1', files: ['file-1'] }),
    );
    render(<DatabaseGroupPanel context={createContext()} />);
    openAction('业务 A', '删除分组');
    fireEvent.click(screen.getByRole('button', { name: /^删\s*除$/ }));
    expect(await screen.findByRole('alert')).toHaveTextContent('该文件正在核对目录');
    expect(execute).not.toHaveBeenCalled();
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']).toBe(original);
  });

  it('does not resurrect a file removed while a successful sync result is pending', async () => {
    let resolve!: (result: { synced: boolean }) => void;
    execute.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    const { unmount } = render(<DatabaseGroupPanel context={createContext()} />);
    fireEvent.click(screen.getByTitle('新增分组'));
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    unmount();
    useDatabaseErStore.getState().removeDocument('file-1');

    await act(async () => {
      resolve({ synced: true });
    });
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']).toBeUndefined();
    expect(useDatabaseErStore.getState().selectedGroupByFileId['file-1']).toBeUndefined();
  });

  it('preserves newer nodes and relations while a group sync is pending and retries from that source', async () => {
    let resolve!: (result: { synced: boolean }) => void;
    execute.mockImplementationOnce(
      () =>
        new Promise((done) => {
          resolve = done;
        }),
    );
    render(<DatabaseGroupPanel context={createContext()} />);
    openAction('业务 A', '重命名分组');
    fireEvent.change(screen.getByRole('textbox', { name: '分组名称' }), {
      target: { value: '新名称' },
    });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));

    const original = useDatabaseErStore.getState().documentsByFileId['file-1']!;
    const latest = {
      ...original,
      nodes: original.nodes.map((node) => ({ ...node, position: { x: 100, y: 200 } })),
      edges: [],
    };
    act(() => useDatabaseErStore.getState().setDocument('file-1', latest));
    await act(async () => {
      resolve({ synced: true });
    });
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']).toBe(latest);
    expect(await screen.findByRole('alert')).toHaveTextContent('文件内容已更新');
    expect(screen.getByRole('textbox', { name: '分组名称' })).toHaveValue('新名称');

    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    await screen.findByRole('button', { name: '新名称' });
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']!.nodes).toBe(latest.nodes);
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']!.edges).toBe(latest.edges);
    const roundtrip = normalizeDatabaseDocument(execute.mock.calls[1]![1].schema);
    expect(roundtrip.nodes[0]!.position).toEqual({ x: 100, y: 200 });
    expect(roundtrip.edges).toEqual([]);
  });

  it.each(['success', 'failure'])(
    'ignores an old file %s response after switching to another file',
    async (outcome) => {
      let resolve!: (result: { synced: boolean }) => void;
      let reject!: (error: Error) => void;
      execute.mockImplementationOnce(
        () =>
          new Promise((done, fail) => {
            resolve = done;
            reject = fail;
          }),
      );
      const original = useDatabaseErStore.getState().documentsByFileId['file-1']!;
      const otherDocument = { ...original, id: 'other-file' };
      useDatabaseErStore.getState().setDocument('file-2', otherDocument);
      const { rerender } = render(<DatabaseGroupPanel context={createContext()} />);
      fireEvent.click(screen.getByTitle('新增分组'));
      fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
      rerender(<DatabaseGroupPanel context={createContext('file-2')} />);

      await act(async () => {
        if (outcome === 'success') resolve({ synced: true });
        else reject(new Error('旧文件同步失败'));
      });
      expect(useDatabaseErStore.getState().documentsByFileId['file-1']).toBe(original);
      expect(useDatabaseErStore.getState().documentsByFileId['file-2']).toBe(otherDocument);
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
      fireEvent.click(screen.getByTitle('新增分组'));
      expect(screen.getByRole('textbox', { name: '分组名称' })).toHaveValue('新分组');
      expect(screen.queryByRole('alert')).not.toBeInTheDocument();
    },
  );

  it('rejects a blank name and uses the latest document when the source updates while naming a group', async () => {
    render(<DatabaseGroupPanel context={createContext()} />);
    fireEvent.click(screen.getByTitle('新增分组'));
    const input = screen.getByRole('textbox', { name: '分组名称' });
    fireEvent.change(input, { target: { value: '   ' } });
    expect(screen.getByRole('button', { name: /确\s*定/ })).toBeDisabled();
    fireEvent.keyDown(input, { key: 'Enter', code: 'Enter' });
    expect(await screen.findByRole('alert')).toHaveTextContent('请输入分组名称');
    expect(execute).not.toHaveBeenCalled();

    const updated = {
      ...useDatabaseErStore.getState().documentsByFileId['file-1']!,
      name: '刷新后文件名',
    };
    act(() => useDatabaseErStore.getState().setDocument('file-1', updated));
    fireEvent.change(input, { target: { value: '新业务' } });
    fireEvent.click(screen.getByRole('button', { name: /确\s*定/ }));
    await screen.findByRole('button', { name: '新业务' });
    expect(useDatabaseErStore.getState().documentsByFileId['file-1']!.name).toBe('刷新后文件名');
    expect(normalizeDatabaseDocument(execute.mock.calls[0]![1].schema).name).toBe('刷新后文件名');
  });
});
