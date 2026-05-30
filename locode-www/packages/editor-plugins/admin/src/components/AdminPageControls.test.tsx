import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { AdminPageActionBar } from './AdminPageActionBar';
import { AdminPageQueryPanel } from './AdminPageQueryPanel';

describe('Admin page controls', () => {
  it('renders query fields and emits search/reset actions', () => {
    const onChange = vi.fn();
    const onSearch = vi.fn();
    const onReset = vi.fn();

    render(
      <AdminPageQueryPanel
        fields={[
          { key: 'keyword', label: '关键词', type: 'text', placeholder: '搜索' },
          {
            key: 'status',
            label: '状态',
            type: 'select',
            options: [
              { label: '全部', value: '' },
              { label: '资源治理', value: '资源治理' },
            ],
          },
        ]}
        values={{}}
        loading={false}
        onChange={onChange}
        onSearch={onSearch}
        onReset={onReset}
      />,
    );

    fireEvent.change(screen.getByPlaceholderText('搜索'), { target: { value: '字典' } });
    fireEvent.change(screen.getByLabelText('状态'), { target: { value: '资源治理' } });
    fireEvent.click(screen.getByRole('button', { name: '查询' }));
    fireEvent.click(screen.getByRole('button', { name: '重置' }));

    expect(onChange).toHaveBeenCalledWith('keyword', '字典');
    expect(onChange).toHaveBeenCalledWith('status', '资源治理');
    expect(onSearch).toHaveBeenCalledTimes(1);
    expect(onReset).toHaveBeenCalledTimes(1);
  });

  it('renders toolbar actions from admin page layout', () => {
    const onAction = vi.fn();

    render(
      <AdminPageActionBar
        actions={[
          { action: 'create', label: '新增', variant: 'primary' },
          { action: 'export', label: '导出' },
        ]}
        loading={false}
        onAction={onAction}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: '新增' }));
    fireEvent.click(screen.getByRole('button', { name: '导出' }));

    expect(onAction).toHaveBeenCalledWith('create');
    expect(onAction).toHaveBeenCalledWith('export');
  });
});
