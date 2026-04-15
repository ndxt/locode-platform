import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DatabaseResourceReferenceModal } from './DatabaseResourceReferenceModal';

beforeAll(() => {
  Object.defineProperty(window, 'matchMedia', {
    writable: true,
    value: vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      onchange: null,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  });
});

describe('DatabaseResourceReferenceModal', () => {
  it('shows merged resources with selection state and only enables save after changes', () => {
    const onSelectionChange = vi.fn();

    render(
      <DatabaseResourceReferenceModal
        open
        items={[
          {
            serviceId: 'svc-1',
            serviceName: '已绑定 PostgreSQL',
            dbtype: 'postgresql',
            isBound: true,
          },
          {
            serviceId: 'svc-2',
            serviceName: '共享 MySQL',
            dbtype: 'mysql',
            isBound: false,
          },
        ]}
        initialSelectedServiceIds={['svc-1']}
        selectedServiceIds={['svc-1']}
        onSelectionChange={onSelectionChange}
        onCancel={() => {}}
        onSubmit={vi.fn(async () => undefined)}
        onViewDetail={vi.fn()}
        onCreate={() => {}}
      />,
    );

    expect(screen.getByRole('button', { name: '保存引用' })).toBeDisabled();
    expect(screen.getByText('已引用')).toBeInTheDocument();
    expect(screen.getByText('未引用')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '新增资源' })).toBeInTheDocument();

    fireEvent.click(screen.getByLabelText('选择资源 共享 MySQL'));

    expect(onSelectionChange).toHaveBeenCalledWith(['svc-1', 'svc-2']);
  });

  it('delegates resource detail viewing and create actions', () => {
    const onViewDetail = vi.fn();
    const onCreate = vi.fn();

    render(
      <DatabaseResourceReferenceModal
        open
        items={[
          {
            serviceId: 'svc-1',
            serviceName: '共享 MySQL',
            dbtype: 'mysql',
            isBound: false,
          },
        ]}
        initialSelectedServiceIds={[]}
        selectedServiceIds={[]}
        onSelectionChange={() => {}}
        onCancel={() => {}}
        onSubmit={vi.fn(async () => undefined)}
        onViewDetail={onViewDetail}
        onCreate={onCreate}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '查看信息' }));
    fireEvent.click(screen.getByRole('button', { name: '新增资源' }));

    expect(onViewDetail).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceId: 'svc-1',
        serviceName: '共享 MySQL',
      }),
    );
    expect(onCreate).toHaveBeenCalled();
  });
});
