import React from 'react';
import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import type { FlowCanvasNode, FlowInstanceNodeRecord } from '../types';
import { InstanceProgressContent } from './InstanceProgressContent';

afterEach(cleanup);

const node: FlowCanvasNode = {
  id: 'receipt',
  position: { x: 0, y: 0 },
  data: { nodeType: 'commonly', label: '窗口收件', properties: { nodeName: '窗口收件' } },
};

function record(
  id: string,
  createTime: FlowInstanceNodeRecord['createTime'],
  description?: string,
): FlowInstanceNodeRecord {
  return {
    nodeInstId: id,
    nodeId: node.id,
    nodeState: 'C',
    createTime,
    lastUpdateTime: '2026-10-12 16:11:50',
    lastUpdateUserName: '同一办理人',
    nodeOptDesc: description,
  };
}

describe('instance progress handling history', () => {
  it('renders branch execution with the shared layout and clearly labeled related time', () => {
    const branch = { ...node, data: { ...node.data, nodeType: 'branch' as const } };
    const records = [1, 2].map((count) => ({
      ...record(`source-${count}`, `2026-10-12 16:0${count}:00`, '上报说明'),
      nodeInstId: undefined,
      branchExecution: {
        transitionName: count === 1 ? '同意' : '不同意',
        targetNodeName: count === 1 ? '窗口收件' : '市局上报',
      },
    }));
    const { container } = render(<InstanceProgressContent node={branch} records={records} />);
    expect(screen.getByRole('heading', { name: '第 1 次执行' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: '第 2 次执行' })).toBeTruthy();
    expect(screen.getByText('同意')).toBeTruthy();
    expect(screen.getByText('不同意')).toBeTruthy();
    expect(screen.getByText('市局上报')).toBeTruthy();
    expect(screen.getAllByText('执行时间：')).toHaveLength(2);
    expect(screen.getAllByText('执行说明：')).toHaveLength(2);
    expect(screen.queryByText('关联办理人：')).toBeNull();
    expect(screen.queryByText('同一办理人')).toBeNull();
    expect(screen.queryByText('办理时间：')).toBeNull();
    expect(container.querySelectorAll('.flow-progress-panel__record')).toHaveLength(2);
  });
  it('numbers repeated handling by creation time and shows each description without changing input', () => {
    const records = [
      record('second', '2026-10-12 16:08:35', '第二轮：退回重办后窗口完成'),
      record('first', '2026-10-12 15:42:26', '窗口收件节点提交'),
    ];
    const before = structuredClone(records);
    const { container } = render(<InstanceProgressContent node={node} records={records} />);
    const entries = container.querySelectorAll<HTMLElement>('.flow-progress-panel__record');
    expect(entries).toHaveLength(2);
    expect(within(entries[0]!).getByRole('heading', { name: /^第 1 次办理/ })).toBeTruthy();
    expect(within(entries[0]!).queryByText('first')).toBeNull();
    expect(within(entries[0]!).getByText('窗口收件节点提交')).toBeTruthy();
    expect(within(entries[1]!).getByRole('heading', { name: /^第 2 次办理/ })).toBeTruthy();
    expect(within(entries[1]!).queryByText('second')).toBeNull();
    expect(within(entries[1]!).getByText('第二轮：退回重办后窗口完成')).toBeTruthy();
    expect(screen.getAllByText('完成')).toHaveLength(2);
    expect(screen.getAllByText('同一办理人')).toHaveLength(2);
    expect(records).toEqual(before);
    expect(screen.queryByText('节点实例 ID：')).toBeNull();
  });

  it('sorts Date and numeric times and keeps missing or invalid times at the end in their original order', () => {
    const records = [
      record('missing', undefined, 'missing notes'),
      record('late', new Date('2026-10-12T16:08:35'), 'late notes'),
      record('invalid', 'unknown', 'invalid notes'),
      record('early', new Date('2026-10-12T15:42:26').getTime(), 'early notes'),
    ];
    const { container } = render(<InstanceProgressContent node={node} records={records} />);
    const entries = Array.from(
      container.querySelectorAll<HTMLElement>('.flow-progress-panel__record'),
    );
    const notes = entries.map(
      (entry) => entry.querySelector('.flow-progress-panel__record-description')?.textContent,
    );
    expect(notes).toEqual(['early notes', 'late notes', 'missing notes', 'invalid notes']);
  });

  it('does not show an empty description row when handling notes are absent or blank', () => {
    render(
      <InstanceProgressContent
        node={node}
        records={[
          record('first', '2026-10-12 15:42:26'),
          record('second', '2026-10-12 16:08:35', '  '),
        ]}
      />,
    );
    expect(screen.queryByText('办理说明：')).toBeNull();
    expect(screen.getByRole('heading', { name: /^第 1 次办理/ })).toBeTruthy();
    expect(screen.getByRole('heading', { name: /^第 2 次办理/ })).toBeTruthy();
  });
});
