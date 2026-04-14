import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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

function getResourceCard(name: string): HTMLElement {
  const heading = screen.getByText(name);
  const card = heading.closest('[role="button"]');
  if (!card) {
    throw new Error(`Resource card not found for ${name}`);
  }
  return card as HTMLElement;
}

describe('DatabaseResourceReferenceModal', () => {
  it('renders the key connection fields for each resource card', () => {
    render(
      <DatabaseResourceReferenceModal
        open
        resources={resources}
        onCancel={() => {}}
        onBind={vi.fn(async () => ({ successes: [], failures: [] }))}
      />,
    );

    expect(screen.getAllByText('数据库地址')).toHaveLength(2);
    expect(screen.getAllByText('端口')).toHaveLength(2);
    expect(screen.getAllByText('实例名')).toHaveLength(2);
    expect(screen.getByText('192.168.137.63')).toBeInTheDocument();
    expect(screen.getByText('30308')).toBeInTheDocument();
    expect(screen.getByText('ai')).toBeInTheDocument();
    expect(screen.getByText('10.0.0.8')).toBeInTheDocument();
    expect(screen.getByText('1521')).toBeInTheDocument();
    expect(screen.getByText('ORCLPDB1')).toBeInTheDocument();
  });

  it('keeps selections while filtering and submits them in list order', async () => {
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

    expect(screen.getByRole('button', { name: '引用所选资源' })).toBeDisabled();
    fireEvent.click(getResourceCard('测试数据库'));
    fireEvent.click(getResourceCard('AI日志'));
    expect(screen.getByRole('button', { name: '引用所选 2 个' })).toBeEnabled();

    fireEvent.change(screen.getByPlaceholderText('搜索连接名称、资源编码或 JDBC 地址'), {
      target: { value: 'AI日志' },
    });
    expect(screen.getByRole('button', { name: '引用所选 2 个' })).toBeEnabled();

    fireEvent.change(screen.getByPlaceholderText('搜索连接名称、资源编码或 JDBC 地址'), {
      target: { value: '' },
    });

    fireEvent.click(screen.getByRole('button', { name: '引用所选 2 个' }));

    await waitFor(() => expect(onBind).toHaveBeenCalledTimes(1));
    expect(onBind.mock.calls[0]?.[0]).toEqual([resources[0], resources[1]]);
    expect(onBind.mock.calls[0]?.[1]).toEqual({
      onProgress: expect.any(Function),
    });
    await waitFor(() => expect(onCancel).toHaveBeenCalled());
  });

  it('keeps failed resources selected after a partial bind result', async () => {
    const onBind = vi.fn(async () => ({
      successes: [resources[0]!],
      failures: [
        {
          resource: resources[1]!,
          message: '连接不可用',
        },
      ],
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

    fireEvent.click(getResourceCard('AI日志'));
    fireEvent.click(getResourceCard('测试数据库'));
    fireEvent.click(screen.getByRole('button', { name: '引用所选 2 个' }));

    await waitFor(() => {
      expect(screen.getByText('连接不可用')).toBeInTheDocument();
      expect(screen.getByText('已引用 1 个资源，1 个失败，请修正后重试。')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '引用所选 1 个' })).toBeEnabled();
    });
    expect(onCancel).not.toHaveBeenCalled();
    expect(screen.queryByText('AI日志')).not.toBeInTheDocument();
    expect(getResourceCard('测试数据库')).toHaveAttribute('aria-pressed', 'true');
  });
});
