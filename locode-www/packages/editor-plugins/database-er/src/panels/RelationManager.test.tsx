import { fireEvent, render, screen } from '@testing-library/react';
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
        onClose={vi.fn()}
      />,
    );
    expect(screen.getByText('跨数据库关联以虚线显示，仅保存在设计文档中。')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '发布关联信息' })).not.toBeInTheDocument();
  });
});
