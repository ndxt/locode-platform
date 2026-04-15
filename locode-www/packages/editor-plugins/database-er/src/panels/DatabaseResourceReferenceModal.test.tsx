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
  it('renders selectable cards and enables save only after picking resources', () => {
    const onSelectionChange = vi.fn();
    const baseProps = {
      open: true,
      items: [
        {
          serviceId: 'svc-2',
          serviceName: '共享 MySQL',
          serviceUrl: 'jdbc:mysql://db.local:3306/demo',
          dbtype: 'postgresql' as const,
          databaseTypeLabel: 'MySQL',
          host: 'db.local',
          port: '3306',
          instanceName: 'demo',
        },
      ],
      onSelectionChange,
      onCancel: () => {},
      onSubmit: vi.fn(async () => undefined),
      onViewDetail: vi.fn(),
      onCreate: () => {},
    };

    const { rerender } = render(
      <DatabaseResourceReferenceModal {...baseProps} selectedServiceIds={[]} />,
    );

    expect(screen.getByRole('button', { name: '关联资源' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '新增资源' })).toHaveClass('ant-btn-primary');
    expect(screen.getByText('共享 MySQL')).toBeInTheDocument();
    expect(screen.getByText('db.local')).toBeInTheDocument();
    expect(screen.getByText('demo')).toBeInTheDocument();
    expect(screen.getByLabelText('MySQL')).toBeInTheDocument();
    expect(screen.getByLabelText('MySQL')).toHaveStyle({
      color: 'rgb(0, 117, 143)',
      backgroundColor: 'rgb(231, 243, 247)',
    });
    expect(screen.getByRole('button', { name: '查看信息' })).toHaveClass(
      'database-resource-reference-modal__detail-button',
    );
    expect(screen.getByRole('button', { name: '选择资源 共享 MySQL' })).toHaveClass(
      'database-resource-reference-modal__card',
    );

    fireEvent.click(screen.getByRole('button', { name: '选择资源 共享 MySQL' }));

    expect(onSelectionChange).toHaveBeenCalledWith(['svc-2']);

    rerender(<DatabaseResourceReferenceModal {...baseProps} selectedServiceIds={['svc-2']} />);

    expect(screen.getByRole('button', { name: '选择资源 共享 MySQL' })).toHaveClass(
      'database-resource-reference-modal__card--selected',
    );
  });

  it('delegates resource detail viewing without toggling the card selection', () => {
    const onViewDetail = vi.fn();
    const onSelectionChange = vi.fn();

    render(
      <DatabaseResourceReferenceModal
        open
        items={[
          {
            serviceId: 'svc-1',
            serviceName: '共享 Oracle',
            serviceUrl: 'jdbc:oracle:thin:@//10.0.0.8:1521/ORCLPDB1',
            databaseTypeLabel: 'Oracle',
            resolvedDbtype: 'oracle',
            host: '10.0.0.8',
            port: '1521',
            instanceName: 'ORCLPDB1',
          },
        ]}
        selectedServiceIds={[]}
        onSelectionChange={onSelectionChange}
        onCancel={() => {}}
        onSubmit={vi.fn(async () => undefined)}
        onViewDetail={onViewDetail}
        onCreate={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '查看信息' }));

    expect(onViewDetail).toHaveBeenCalledWith(
      expect.objectContaining({
        serviceId: 'svc-1',
        serviceName: '共享 Oracle',
      }),
    );
    expect(onSelectionChange).not.toHaveBeenCalled();
  });

  it('shows the empty state action when there are no referenceable resources', () => {
    const onCreate = vi.fn();

    render(
      <DatabaseResourceReferenceModal
        open
        items={[]}
        selectedServiceIds={[]}
        onSelectionChange={() => {}}
        onCancel={() => {}}
        onSubmit={vi.fn(async () => undefined)}
        onViewDetail={vi.fn()}
        onCreate={onCreate}
      />,
    );

    fireEvent.click(screen.getAllByRole('button', { name: '新增资源' })[0]!);

    expect(onCreate).toHaveBeenCalled();
    expect(screen.getByText('当前没有可引用的数据库资源')).toBeInTheDocument();
  });
});
