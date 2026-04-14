import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { DatabaseResourceCreateModal } from './DatabaseResourceCreateModal';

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

async function selectDatabaseType(label: string) {
  const selector = document.body.querySelector('.ant-select-selector');
  if (!selector) {
    throw new Error('Database type selector not found');
  }
  fireEvent.mouseDown(selector);
  fireEvent.click(await screen.findByText(label));
}

describe('DatabaseResourceCreateModal', () => {
  it('keeps backend-only fields off the main path and stays single-page', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onCreateAndBind={vi.fn(async () => undefined)}
      />,
    );

    expect(screen.queryByText('资源编码')).not.toBeInTheDocument();
    expect(screen.queryByText('连接串')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '上一步' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '下一步' })).not.toBeInTheDocument();
    expect(screen.getByText('基础信息')).toBeInTheDocument();
    expect(screen.getByText('连接信息')).toBeInTheDocument();
    expect(screen.getByText('主机')).toBeInTheDocument();
    expect(screen.getByText('数据库名')).toBeInTheDocument();
    expect(screen.queryByText('JDBC 连接')).not.toBeInTheDocument();
  });

  it('renders type-specific fields and forces unsupported types into advanced mode', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onCreateAndBind={vi.fn(async () => undefined)}
      />,
    );

    await selectDatabaseType('Oracle');
    expect(await screen.findByText('服务名')).toBeInTheDocument();
    expect(screen.queryByText('数据库名')).not.toBeInTheDocument();

    await selectDatabaseType('ClickHouse');
    expect(await screen.findByText('JDBC 连接')).toBeInTheDocument();
    expect(screen.queryByText('主机')).not.toBeInTheDocument();
  });

  it('enables actions after the single-page form is valid and uses the advanced override', async () => {
    const onTestConnection = vi.fn(async () => undefined);

    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={onTestConnection}
        onCreateAndBind={vi.fn(async () => undefined)}
      />,
    );

    expect(screen.getByRole('button', { name: '测试连接' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '创建并绑定' })).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('例如：本地 PostgreSQL'), {
      target: { value: '本地 MySQL' },
    });
    fireEvent.change(screen.getByPlaceholderText('127.0.0.1'), {
      target: { value: 'db.local' },
    });
    fireEvent.change(screen.getByPlaceholderText('例如：demo'), {
      target: { value: 'demo' },
    });
    fireEvent.change(screen.getByPlaceholderText('数据库账号'), {
      target: { value: 'root' },
    });
    fireEvent.change(screen.getByPlaceholderText('数据库密码'), {
      target: { value: 'secret' },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '测试连接' })).toBeEnabled();
      expect(screen.getByRole('button', { name: '创建并绑定' })).toBeEnabled();
    });

    fireEvent.click(screen.getByRole('button', { name: /展开高级模式/ }));
    fireEvent.change(await screen.findByPlaceholderText('jdbc:vendor://host:port/database'), {
      target: { value: 'jdbc:mysql://db.local:3307/demo?useSSL=false' },
    });

    fireEvent.click(screen.getByRole('button', { name: '测试连接' }));

    await waitFor(() =>
      expect(onTestConnection).toHaveBeenCalledWith({
        serviceName: '本地 MySQL',
        serviceUrl: 'jdbc:mysql://db.local:3307/demo?useSSL=false',
        username: 'root',
        password: 'secret',
        dbtype: 'mysql',
      }),
    );
    expect(onTestConnection.mock.calls[0]?.[0]).not.toHaveProperty('serviceId');
  });
});
