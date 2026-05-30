import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AdminPageContentShell, isAdminPageListData } from './AdminPageContentShell';

describe('AdminPageContentShell', () => {
  it('renders empty state before host data is loaded', () => {
    render(
      <AdminPageContentShell
        state={{ kind: 'empty', title: '数据字典待加载', description: '等待请求' }}
      />,
    );

    expect(screen.getByText('数据字典待加载')).toBeInTheDocument();
    expect(screen.getByText('等待请求')).toBeInTheDocument();
  });

  it('renders list data returned by admin host command', () => {
    const data = {
      viewId: 'admin.resource.dictionary' as const,
      title: '数据字典',
      description: '后台级数据字典治理入口',
      authorizationScope: 'admin' as const,
      hostNamespace: 'admin.resource.dictionary',
      columns: [
        { key: 'name', label: '名称' },
        { key: 'scope', label: '鉴权范围' },
      ],
      rows: [{ id: 'row-1', name: '字典样例', scope: '后台鉴权' }],
      total: 1,
      mock: true,
    };

    expect(isAdminPageListData(data)).toBe(true);

    render(<AdminPageContentShell state={{ kind: 'list', data }} />);

    expect(screen.getByText('Mock 数据')).toBeInTheDocument();
    expect(screen.getByText('字典样例')).toBeInTheDocument();
    expect(screen.getByText('共 1 条')).toBeInTheDocument();
  });

  it('routes row actions back to the admin host action boundary', () => {
    const onRowAction = vi.fn();
    const data = {
      viewId: 'admin.resource.dictionary' as const,
      title: '数据字典',
      description: '后台级数据字典治理入口',
      authorizationScope: 'admin' as const,
      hostNamespace: 'admin.resource.dictionary',
      columns: [{ key: 'name', label: '名称' }],
      rows: [{ id: 'row-1', name: '字典样例' }],
      total: 1,
      mock: true,
    };

    render(
      <AdminPageContentShell
        state={{ kind: 'list', data }}
        rowActions={[{ action: 'delete', label: '删除', variant: 'danger' }]}
        onRowAction={onRowAction}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '删除' }));

    expect(onRowAction).toHaveBeenCalledWith('delete', { id: 'row-1', name: '字典样例' });
  });
});
