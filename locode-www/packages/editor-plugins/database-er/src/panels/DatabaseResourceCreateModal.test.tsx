import React from 'react';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { DatabaseBrandIcon } from './DatabaseBrandIcon';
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

afterEach(() => {
  cleanup();
});

function getDatabaseTypeSelector() {
  const selector = document.body.querySelector('.ant-select-selector');
  if (!selector) {
    throw new Error('Database type selector not found');
  }

  return selector;
}

async function openDatabaseTypeDropdown() {
  const selector = getDatabaseTypeSelector();
  fireEvent.mouseDown(selector);
  await screen.findByText('PostgreSQL');

  return selector;
}

async function selectDatabaseType(label: string) {
  await openDatabaseTypeDropdown();
  fireEvent.click(await screen.findByText(label));
}

function getDatabaseTypeOption(label: string) {
  const textNode = screen.getByText(label);
  const optionLabel = textNode.closest('.database-resource-create-modal__type-option');
  if (!optionLabel) {
    throw new Error(`Database type option not found: ${label}`);
  }

  return optionLabel;
}

describe('DatabaseResourceCreateModal', () => {
  it('keeps backend-only fields off the main path and uses a single JDBC input', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    expect(screen.queryByText('资源编码')).not.toBeInTheDocument();
    expect(screen.queryByText('连接串')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '上一步' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '下一步' })).not.toBeInTheDocument();
    expect(screen.getByText('基础信息')).toBeInTheDocument();
    expect(screen.getByText('连接信息')).toBeInTheDocument();
    expect(screen.getByText('JDBC 连接')).toBeInTheDocument();
    expect(screen.getByText('连接配置')).toBeInTheDocument();
    expect(screen.queryByText('展开高级模式')).not.toBeInTheDocument();
    expect(
      screen.getByPlaceholderText('jdbc:mysql://127.0.0.1:3306/demo?useSSL=false'),
    ).toBeInTheDocument();
    expect(screen.getByDisplayValue('characterEncoding')).toBeInTheDocument();
    expect(screen.getByDisplayValue('useSSL')).toBeInTheDocument();
    expect(screen.getByDisplayValue('useUnicode')).toBeInTheDocument();
    expect(screen.getByDisplayValue('serverTimezone')).toBeInTheDocument();
  });

  it('shows database logos in type options and selected value', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    const selector = await openDatabaseTypeDropdown();

    expect(selector.querySelector('.database-resource-create-modal__type-logo')).not.toBeNull();
    expect(
      document.body.querySelectorAll(
        '.ant-select-dropdown .database-resource-create-modal__type-logo',
      ).length,
    ).toBeGreaterThanOrEqual(2);
    expect(screen.getByText('PostgreSQL')).toBeInTheDocument();
    for (const label of ['达梦 DM', '人大金仓 Kingbase', 'ClickHouse']) {
      expect(
        getDatabaseTypeOption(label).querySelector('img.database-sidebar__database-glyph'),
      ).not.toBeNull();
    }

    fireEvent.click(await screen.findByText('Oracle'));

    await waitFor(() => {
      expect(within(selector as HTMLElement).getByText('Oracle')).toBeInTheDocument();
      expect(selector.querySelector('.database-resource-create-modal__type-logo')).not.toBeNull();
    });
  });

  it('uses brand image assets for database types that previously fell back to generic glyphs', () => {
    render(
      <>
        {(['dm', 'kingbase', 'db2', 'access', 'gbase', 'shentong'] as const).map((dbtype) => (
          <DatabaseBrandIcon key={dbtype} dbtype={dbtype} />
        ))}
      </>,
    );

    expect(document.body.querySelectorAll('img.database-sidebar__database-glyph')).toHaveLength(6);
    expect(document.body.querySelector('svg.database-sidebar__database-glyph')).toBeNull();
  });

  it('renders type-specific structured fields and keeps unsupported types in jdbc-only mode', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    await selectDatabaseType('Oracle');
    expect(await screen.findByText('服务名')).toBeInTheDocument();
    expect(screen.queryByText('数据库名')).not.toBeInTheDocument();

    await selectDatabaseType('ClickHouse');
    expect(await screen.findByText('JDBC 连接')).toBeInTheDocument();
    expect(screen.queryByText('连接配置')).not.toBeInTheDocument();
    expect(screen.queryByText('主机')).not.toBeInTheDocument();
  });

  it('parses a pasted jdbc url and backfills host, database and params', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText('例如：本地 PostgreSQL'), {
      target: { value: '测试数据库' },
    });

    fireEvent.change(screen.getByPlaceholderText('jdbc:mysql://127.0.0.1:3306/demo?useSSL=false'), {
      target: {
        value:
          'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC',
      },
    });

    await waitFor(() => {
      expect(screen.getByDisplayValue('192.168.137.63')).toBeInTheDocument();
      expect(screen.getByDisplayValue('30308')).toBeInTheDocument();
      expect(screen.getByDisplayValue('ai')).toBeInTheDocument();
      expect(screen.getByDisplayValue('UTF-8')).toBeInTheDocument();
      expect(screen.getByDisplayValue('false')).toBeInTheDocument();
      expect(screen.getByDisplayValue('true')).toBeInTheDocument();
      expect(screen.getByDisplayValue('UTC')).toBeInTheDocument();
    });
  });

  it('uses the single jdbc field when running connection test', async () => {
    const onTestConnection = vi.fn(async () => undefined);

    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={onTestConnection}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    expect(screen.getByRole('button', { name: '测试连接' })).toBeDisabled();
    expect(screen.getByRole('button', { name: '创建并绑定' })).toBeDisabled();

    fireEvent.change(screen.getByPlaceholderText('例如：本地 PostgreSQL'), {
      target: { value: '本地 MySQL' },
    });
    fireEvent.change(screen.getByPlaceholderText('数据库账号'), {
      target: { value: 'root' },
    });
    fireEvent.change(screen.getByPlaceholderText('数据库密码'), {
      target: { value: 'secret' },
    });
    fireEvent.change(screen.getByPlaceholderText('jdbc:mysql://127.0.0.1:3306/demo?useSSL=false'), {
      target: { value: 'jdbc:mysql://db.local:3307/demo?useSSL=false' },
    });

    await waitFor(() => {
      expect(screen.getByRole('button', { name: '测试连接' })).toBeEnabled();
      expect(screen.getByRole('button', { name: '创建并绑定' })).toBeEnabled();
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

  it('updates the single jdbc field when a mysql connection param is removed', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText('例如：本地 PostgreSQL'), {
      target: { value: '测试' },
    });
    fireEvent.change(screen.getByPlaceholderText('127.0.0.1'), {
      target: { value: '192.168.137.63' },
    });
    fireEvent.change(screen.getByPlaceholderText('3306'), {
      target: { value: '30308' },
    });
    fireEvent.change(screen.getByPlaceholderText('例如：demo'), {
      target: { value: 'ai' },
    });
    fireEvent.change(screen.getByPlaceholderText('数据库账号'), {
      target: { value: 'root' },
    });
    fireEvent.change(screen.getByPlaceholderText('数据库密码'), {
      target: { value: 'secret' },
    });

    await waitFor(() => {
      expect(
        screen.getAllByDisplayValue(
          'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false&useUnicode=true&serverTimezone=UTC',
        ),
      ).toHaveLength(1);
    });

    fireEvent.click(screen.getAllByRole('button', { name: '删除参数' })[1]!);

    await waitFor(() => {
      expect(
        screen.getByDisplayValue(
          'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useUnicode=true&serverTimezone=UTC',
        ),
      ).toBeInTheDocument();
    });
  });

  it('hydrates edit mode fields from an existing resource detail', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        mode="edit"
        initialResource={{
          serviceId: 'svc-1',
          serviceName: '测试数据库',
          dbtype: 'mysql',
          serviceDesc: '用于联调',
          username: 'root',
          password: 'secret',
          serviceUrl: 'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false',
        }}
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    await waitFor(() => {
      expect(screen.getByDisplayValue('测试数据库')).toBeInTheDocument();
      expect(screen.getByDisplayValue('用于联调')).toBeInTheDocument();
      expect(screen.getByDisplayValue('192.168.137.63')).toBeInTheDocument();
      expect(screen.getByDisplayValue('30308')).toBeInTheDocument();
      expect(screen.getByDisplayValue('ai')).toBeInTheDocument();
      expect(screen.getByDisplayValue('root')).toBeInTheDocument();
      expect(screen.getByDisplayValue('secret')).toBeInTheDocument();
      expect(screen.getByRole('button', { name: '保存变更' })).toBeInTheDocument();
    });
  });

  it('reuses the same form in view mode as a read-only resource detail dialog', async () => {
    render(
      <DatabaseResourceCreateModal
        open
        mode="view"
        title="资源信息 · 测试数据库"
        initialResource={{
          serviceId: 'svc-1',
          serviceName: '测试数据库',
          dbtype: 'mysql',
          serviceDesc: '用于联调',
          username: 'root',
          password: 'secret',
          serviceUrl: 'jdbc:mysql://192.168.137.63:30308/ai?characterEncoding=UTF-8&useSSL=false',
        }}
        viewActions={<button type="button">引用资源</button>}
        onCancel={() => {}}
      />,
    );

    await waitFor(() => {
      expect(screen.getByText('资源信息 · 测试数据库')).toBeInTheDocument();
      expect(screen.getByDisplayValue('测试数据库')).toBeDisabled();
      expect(screen.getByDisplayValue('192.168.137.63')).toBeDisabled();
      expect(screen.getByDisplayValue('30308')).toBeDisabled();
      expect(screen.getByDisplayValue('ai')).toBeDisabled();
      expect(screen.getByDisplayValue('root')).toBeDisabled();
      expect(screen.getByDisplayValue('••••••••')).toBeDisabled();
    });

    expect(screen.getByRole('button', { name: /关\s*闭/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: '引用资源' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '测试连接' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '保存变更' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '创建并绑定' })).not.toBeInTheDocument();
  });

  it('passes custom z-index to the modal wrapper', () => {
    render(
      <DatabaseResourceCreateModal
        open
        zIndex={1200}
        onCancel={() => {}}
        onTestConnection={vi.fn(async () => undefined)}
        onSubmit={vi.fn(async () => undefined)}
      />,
    );

    expect(document.body.querySelector('.ant-modal-wrap')).toHaveStyle({ zIndex: '1200' });
  });
});
