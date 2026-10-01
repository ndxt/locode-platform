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
  it('marks committed refresh failures as uncertain and does not resend them', async () => {
    const publish = vi.fn(async () => {
      throw Object.assign(new Error('刷新失败'), { committed: true });
    });
    render(
      <RelationPublishPanel
        rows={[row('first')]}
        onPublish={publish}
        onPublished={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    expect(await screen.findByText(/已提交，待核对/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /发布关联信息/ })).toBeDisabled();
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    expect(publish).toHaveBeenCalledOnce();
  });

  it('does not apply a late publication or submit remaining rows after unmount', async () => {
    let finish!: (value: import('../types').MetadataRelationSnapshot) => void;
    const publish = vi.fn(
      () =>
        new Promise<import('../types').MetadataRelationSnapshot>((resolve) => {
          finish = resolve;
        }),
    );
    const published = vi.fn();
    const busy = vi.fn();
    const { unmount } = render(
      <RelationPublishPanel
        rows={[row('first'), row('second')]}
        onPublish={publish}
        onPublished={published}
        onBusyChange={busy}
        onClose={vi.fn()}
      />,
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: /发布关联信息/ }));
    expect(busy).toHaveBeenCalledWith(true);
    unmount();
    finish({
      relationId: 'late-meta',
      relationName: 'first',
      parentTableId: 'p',
      childTableId: 'c',
      relationDetail: { ID: 'P_ID' },
    });
    await waitFor(() => expect(publish).toHaveBeenCalledOnce());
    expect(published).not.toHaveBeenCalled();
    expect(busy).not.toHaveBeenCalledWith(false);
  });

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
