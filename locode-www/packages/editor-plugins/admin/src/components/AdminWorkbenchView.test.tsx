import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AdminWorkbenchView } from './AdminWorkbenchView';

describe('AdminWorkbenchView', () => {
  it('renders authorization scope and invokes admin host command', async () => {
    const execute = vi.fn().mockResolvedValue({
      ok: true,
      reason: 'mocked boundary',
      data: {
        viewId: 'admin.application.authorization',
        title: '授权管理',
        description: '管理应用授权关系和授权范围',
        authorizationScope: 'application',
        hostNamespace: 'admin.application.authorization',
        columns: [
          { key: 'name', label: '名称' },
          { key: 'scope', label: '鉴权范围' },
        ],
        rows: [{ id: 'row-1', name: '授权样例', scope: '应用鉴权' }],
        total: 1,
        mock: true,
      },
    });

    render(
      <AdminWorkbenchView
        viewId="admin.application.authorization"
        pluginContext={{ commands: { execute } }}
        tab={{
          fileId: 'workbench:admin.application.authorization',
          fileName: '授权管理',
          viewId: 'admin.application.authorization',
        }}
      />,
    );

    expect(screen.getByText('应用鉴权')).toBeInTheDocument();
    expect(screen.getByText('授权管理待加载')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '模拟刷新' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('admin.invoke', {
        viewId: 'admin.application.authorization',
        action: 'list',
        authorizationScope: 'application',
      });
    });
    expect(await screen.findByText('宿主命令已接入')).toBeInTheDocument();
    expect(screen.getByText('mocked boundary')).toBeInTheDocument();
    expect(screen.getByText('授权样例')).toBeInTheDocument();
  });

  it('passes query values through admin.invoke params', async () => {
    const execute = vi.fn().mockResolvedValue({ ok: false, reason: 'query boundary' });

    render(
      <AdminWorkbenchView
        viewId="admin.resource.dictionary"
        pluginContext={{ commands: { execute } }}
        tab={{
          fileId: 'workbench:admin.resource.dictionary',
          fileName: '数据字典',
          viewId: 'admin.resource.dictionary',
        }}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText('按字典编码搜索'), { target: { value: 'SYS' } });
    fireEvent.change(screen.getByPlaceholderText('按字典名称搜索'), { target: { value: '状态' } });
    fireEvent.change(screen.getByLabelText('类别'), { target: { value: 'L' } });
    fireEvent.click(screen.getByRole('button', { name: '查询' }));

    await waitFor(() => {
      expect(execute).toHaveBeenCalledWith('admin.invoke', {
        viewId: 'admin.resource.dictionary',
        action: 'list',
        authorizationScope: 'admin',
        params: {
          query: {
            catalogCode: 'SYS',
            catalogName: '状态',
            catalogType: 'L',
          },
        },
      });
    });
  });
});
