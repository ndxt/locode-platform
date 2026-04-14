import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { DatabaseResourceReferenceModal } from './DatabaseResourceReferenceModal';
import type { DatabaseResourceSummary } from '../types';

const resources: DatabaseResourceSummary[] = [
  {
    serviceId: 'svc-1',
    serviceName: 'AI日志',
    dbtype: 'mysql',
    serviceDesc: '日志分析库',
    serviceUrl:
      'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false',
  },
  {
    serviceId: 'svc-2',
    serviceName: '测试数据库',
    dbtype: 'oracle',
    serviceDesc: '联调用例',
    serviceUrl: 'jdbc:oracle:thin:@//10.0.0.8:1521/ORCLPDB1',
  },
];

function getPanel(title: string): HTMLElement {
  const panel = screen.getByText(title).closest('.db-ref-modal__panel');
  if (!panel) {
    throw new Error(`Panel not found for ${title}`);
  }
  return panel as HTMLElement;
}

describe('DatabaseResourceReferenceModal', () => {
  it('renders transfer panels and updates the detail area with the focused resource', () => {
    render(
      <DatabaseResourceReferenceModal
        open
        resources={resources}
        onCancel={() => {}}
        onBind={vi.fn(async () => ({ successes: [], failures: [] }))}
      />,
    );

    expect(screen.getByText('可引用资源')).toBeInTheDocument();
    expect(screen.getByText('已选择')).toBeInTheDocument();

    const detail = screen.getByRole('group', { name: '资源详情' });
    expect(within(detail).getByText('数据库地址')).toBeInTheDocument();
    expect(within(detail).getByText('端口')).toBeInTheDocument();
    expect(within(detail).getByText('实例名')).toBeInTheDocument();
    expect(within(detail).getByText('AI日志')).toBeInTheDocument();
    expect(within(detail).getByText('192.168.137.63')).toBeInTheDocument();
    expect(within(detail).getByText('30308')).toBeInTheDocument();
    expect(within(detail).getByText('ai')).toBeInTheDocument();

    fireEvent.click(screen.getByText('测试数据库'));

    expect(within(detail).getByText('测试数据库')).toBeInTheDocument();
    expect(within(detail).getByText('10.0.0.8')).toBeInTheDocument();
    expect(within(detail).getByText('1521')).toBeInTheDocument();
    expect(within(detail).getByText('ORCLPDB1')).toBeInTheDocument();
  });

  it('keeps checked source resources across filtering and submits in chosen order', async () => {
    const onBind = vi.fn(async (selected: DatabaseResourceSummary[]) => ({
      successes: selected,
      failures: [],
    }));
    const onCancel = vi.fn();

    render(
      <DatabaseResourceReferenceModal
        open
        resources={resources}
        onCancel={onCancel}
        onBind={onBind}
      />,
    );

    const addButton = screen.getByRole('button', { name: '加入所选' });
    expect(addButton).toBeDisabled();

    fireEvent.click(screen.getByRole('checkbox', { name: '选择资源 测试数据库' }));

    fireEvent.change(screen.getByPlaceholderText('搜索名称或地址'), {
      target: { value: 'AI日志' },
    });
    fireEvent.click(screen.getByRole('checkbox', { name: '选择资源 AI日志' }));

    expect(addButton).toBeEnabled();
    fireEvent.click(addButton);

    const targetPanel = getPanel('已选择');
    await waitFor(() => {
      expect(within(targetPanel).getByText('测试数据库')).toBeInTheDocument();
      expect(within(targetPanel).getByText('AI日志')).toBeInTheDocument();
    });

    const targetNames = Array.from(
      targetPanel.querySelectorAll('.db-ref-modal__row-name'),
    ).map((element) => element.textContent);
    expect(targetNames).toEqual(['测试数据库', 'AI日志']);

    fireEvent.click(screen.getByRole('button', { name: '引用 2 个资源' }));

    await waitFor(() => expect(onBind).toHaveBeenCalledTimes(1));
    expect(onBind.mock.calls[0]?.[0]).toEqual([resources[1], resources[0]]);
    expect(onBind.mock.calls[0]?.[1]).toEqual({
      onProgress: expect.any(Function),
    });
    await waitFor(() => expect(onCancel).toHaveBeenCalled());
  });

  it('keeps failed resources in the target panel after a partial bind result', async () => {
    const onBind = vi.fn(async () => ({
      successes: [resources[0]!],
      failures: [
        {
          resource: resources[1]!,
          message: '连接不可用',
        },
      ],
    }));

    render(
      <DatabaseResourceReferenceModal
        open
        resources={resources}
        onCancel={() => {}}
        onBind={onBind}
      />,
    );

    fireEvent.click(screen.getByRole('checkbox', { name: '选择资源 AI日志' }));
    fireEvent.click(screen.getByRole('checkbox', { name: '选择资源 测试数据库' }));
    fireEvent.click(screen.getByRole('button', { name: '加入所选' }));
    fireEvent.click(screen.getByRole('button', { name: '引用 2 个资源' }));

    await waitFor(() => {
      expect(screen.getAllByText('连接不可用')).toHaveLength(2);
      expect(screen.getByText('已引用 1 个资源，1 个失败。')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '引用 1 个资源' })).toBeEnabled();
    });

    const sourcePanel = getPanel('可引用资源');
    const targetPanel = getPanel('已选择');
    expect(within(targetPanel).getByText('测试数据库')).toBeInTheDocument();
    expect(within(targetPanel).queryByText('AI日志')).not.toBeInTheDocument();
    expect(within(sourcePanel).queryByText('AI日志')).not.toBeInTheDocument();

    const detail = screen.getByRole('group', { name: '资源详情' });
    expect(within(detail).getByText('测试数据库')).toBeInTheDocument();
    expect(within(detail).getByText('ORCLPDB1')).toBeInTheDocument();
    expect(within(detail).getByText('连接不可用')).toBeInTheDocument();
  });
});
