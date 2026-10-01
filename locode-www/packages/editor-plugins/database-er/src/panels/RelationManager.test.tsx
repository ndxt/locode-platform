import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RelationManager } from './RelationManager';
import type { TableNode } from '../types';

const node = (id: string, resourceId: string): TableNode => ({
  id,
  type: 'table',
  position: { x: 0, y: 0 },
  data: { tableName: id, resourceId, columns: [{ name: 'ID', type: 'BIGINT' }] },
});
describe('relationship property drawer', () => {
  it('prevents a blind retry after a committed relation write whose refresh failed', async () => {
    const publish = vi.fn(async () => {
      throw Object.assign(new Error('元数据已写，刷新失败'), { committed: true });
    });
    render(
      <RelationManager
        edge={{
          id: 'edge',
          source: 'P',
          target: 'C',
          data: { relationName: '明细', relationDetail: { ID: 'ID' } },
        }}
        parent={node('P', 'db')}
        child={node('C', 'db')}
        onSave={vi.fn()}
        onPublish={publish}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    expect(await screen.findByText(/关联已提交，结果待核对/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /发布当前关联/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    fireEvent.click(screen.getByRole('button', { name: '保存关联属性' }));
    expect(screen.getByRole('button', { name: /发布当前关联/ })).toBeDisabled();
    expect(publish).toHaveBeenCalledOnce();
  });

  it('publishes saved properties only, preserves pending input and reports retryable errors', async () => {
    const edge = {
      id: 'edge',
      type: 'relation',
      source: 'P',
      target: 'C',
      data: {
        relationName: '原关联',
        relationDetail: { ID: 'ID' },
        metadataRelationId: 'existing-meta',
      },
    };
    const save = vi.fn();
    const publish = vi
      .fn()
      .mockRejectedValueOnce(new Error('没有发布权限'))
      .mockResolvedValue(undefined);
    const { rerender } = render(
      <RelationManager
        edge={edge}
        parent={node('P', 'db')}
        child={node('C', 'db')}
        onSave={save}
        onPublish={publish}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('关联名称'), { target: { value: '明细关联' } });
    expect(screen.getByRole('button', { name: /发布当前关联/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    expect(publish).not.toHaveBeenCalled();
    rerender(
      <RelationManager
        edge={{ ...edge, data: { ...edge.data, metadataRelationId: 'fresh-meta' } }}
        parent={node('P', 'db')}
        child={node('C', 'db')}
        onSave={save}
        onPublish={publish}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByLabelText('关联名称')).toHaveValue('明细关联');
    fireEvent.click(screen.getByRole('button', { name: '保存关联属性' }));
    expect(save).toHaveBeenCalledWith({ relationName: '明细关联', relationDetail: { ID: 'ID' } });
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    expect(await screen.findByText('没有发布权限')).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole('button', { name: /发布当前关联/ })).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    expect(await screen.findByText('关联已发布')).toBeInTheDocument();
    expect(publish).toHaveBeenCalledTimes(2);
  });

  it('locks edits, close and duplicate submission while publishing', async () => {
    let finish!: () => void;
    const publish = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          finish = resolve;
        }),
    );
    const close = vi.fn();
    render(
      <RelationManager
        edge={{
          id: 'edge',
          source: 'P',
          target: 'C',
          data: { relationName: '明细', relationDetail: { ID: 'ID' } },
        }}
        parent={node('P', 'db')}
        child={node('C', 'db')}
        onSave={vi.fn()}
        onPublish={publish}
        onClose={close}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    expect(publish).toHaveBeenCalledOnce();
    expect(screen.getByLabelText('关联名称')).toBeDisabled();
    expect(screen.getByRole('button', { name: '保存关联属性' })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /关闭/ }));
    expect(close).not.toHaveBeenCalled();
    finish();
    await waitFor(() => expect(screen.getByLabelText('关联名称')).toBeEnabled());
    fireEvent.click(screen.getByRole('button', { name: /关闭/ }));
    expect(close).toHaveBeenCalledOnce();
  });

  it('shows the current publish restriction and keeps read-only actions disabled', () => {
    const publish = vi.fn();
    render(
      <RelationManager
        edge={{ id: 'edge', source: 'P', target: 'C' }}
        parent={node('P', 'db')}
        child={node('C', 'db')}
        onSave={vi.fn()}
        onPublish={publish}
        publishDisabledReason="请先发布父表和子表"
        readOnly
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: /发布当前关联/ })).toBeDisabled();
    expect(screen.getByRole('button', { name: '保存关联属性' })).toBeDisabled();
    expect(screen.getByText('请先发布父表和子表')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /发布当前关联/ }));
    expect(publish).not.toHaveBeenCalled();
  });

  it('saves relation name and mappings through the document callback only', () => {
    const save = vi.fn();
    render(
      <RelationManager
        edge={{
          id: 'edge',
          type: 'relation',
          source: 'P',
          target: 'C',
          data: { relationName: '原关联', relationDetail: { ID: 'ID' } },
        }}
        parent={node('P', 'db')}
        child={node('C', 'db')}
        onSave={save}
        onClose={vi.fn()}
      />,
    );
    fireEvent.change(screen.getByLabelText('关联名称'), { target: { value: '明细关联' } });
    expect(save).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText('保存关联属性'));
    expect(save).toHaveBeenCalledExactlyOnceWith({
      relationName: '明细关联',
      relationDetail: { ID: 'ID' },
    });
    expect(screen.getByText(/同数据库关联以实线显示/)).toBeInTheDocument();
  });
  it('explains cross-database relationships without offering a metadata publish action', () => {
    render(
      <RelationManager
        edge={{ id: 'edge', type: 'relation', source: 'P', target: 'C' }}
        parent={node('P', 'db1')}
        child={node('C', 'db2')}
        onSave={vi.fn()}
        onPublish={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('跨数据库关联以虚线显示，仅保存在设计文档中。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /发布当前关联/ })).not.toBeInTheDocument();
  });
});
