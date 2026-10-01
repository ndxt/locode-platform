import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { RelationPublishPanel } from './RelationPublishPanel';
import type { RelationPublishRow } from '../relation-properties';

const row = (key: string): RelationPublishRow => ({
  key,
  edge: { id: key, type: 'relation', source: 'P', target: 'C' },
  resourceId: 'db',
  relationName: key,
  parentTableName: 'P',
  childTableName: 'C',
  parentTableId: 'p',
  childTableId: 'c',
  relationDetail: { ID: 'P_ID' },
});
describe('relationship publication', () => {
  it('stops at a failed relation and retries remaining rows without resending successful ones', async () => {
    let fail = true;
    const publish = vi.fn(async (item: RelationPublishRow) => {
      if (item.key === 'second' && fail) {
        fail = false;
        throw new Error('写入失败');
      }
      return {
        relationId: `meta-${item.key}`,
        relationName: item.relationName,
        parentTableId: 'p',
        childTableId: 'c',
        relationDetail: item.relationDetail,
      };
    });
    const published = vi.fn();
    render(
      <RelationPublishPanel
        rows={[row('first'), row('second'), row('third')]}
        onPublish={publish}
        onPublished={published}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    await waitFor(() => expect(screen.getByText('写入失败')).toBeInTheDocument());
    expect(publish.mock.calls.map(([item]) => item.key)).toEqual(['first', 'second']);
    expect(published).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /发布关联信息/ })).not.toHaveClass(
        'ant-btn-loading',
      ),
    );
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    await waitFor(() => expect(published).toHaveBeenCalledTimes(3));
    expect(publish.mock.calls.map(([item]) => item.key)).toEqual([
      'first',
      'second',
      'second',
      'third',
    ]);
    expect(screen.getByRole('button', { name: /发布关联信息/ })).toBeDisabled();
  });
});
