import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErDataTable } from './ErDataTable';

describe('ErDataTable', () => {
  it('extracts readable resize labels from bilingual column titles', () => {
    render(
      <ErDataTable
        columns={[
          {
            title: (
              <span>
                <span>姓名</span>
                <code>NAME</code>
              </span>
            ),
            key: 'name',
            width: 180,
          },
        ]}
        dataSource={[]}
        pagination={false}
      />,
    );
    expect(screen.getByRole('separator', { name: '调整列宽：姓名 NAME' })).toBeInTheDocument();
  });
  it('renders resize handles for numeric-width columns', () => {
    render(
      <ErDataTable
        columns={[
          { title: '名称', dataIndex: 'name', key: 'name', width: 180 },
          { title: '类型', dataIndex: 'type', key: 'type', width: 140 },
        ]}
        dataSource={[{ key: '1', name: 'user_code', type: 'string(100)' }]}
        pagination={false}
      />,
    );

    expect(screen.getByRole('separator', { name: '调整列宽：名称' })).toBeInTheDocument();
    expect(screen.getByRole('separator', { name: '调整列宽：类型' })).toBeInTheDocument();
  });

  it('reports updated column widths while resizing', () => {
    const onColumnWidthsChange = vi.fn();

    render(
      <ErDataTable
        columns={[
          { title: '名称', dataIndex: 'name', key: 'name', width: 180 },
          { title: '类型', dataIndex: 'type', key: 'type', width: 140 },
        ]}
        dataSource={[{ key: '1', name: 'user_code', type: 'string(100)' }]}
        pagination={false}
        onColumnWidthsChange={onColumnWidthsChange}
      />,
    );

    const handle = screen.getByRole('separator', { name: '调整列宽：名称' });
    fireEvent.mouseDown(handle, { clientX: 100 });
    fireEvent.mouseMove(window, { clientX: 148 });
    fireEvent.mouseUp(window);

    expect(onColumnWidthsChange).toHaveBeenCalled();
    expect(onColumnWidthsChange).toHaveBeenLastCalledWith(
      expect.objectContaining({
        name: 228,
      }),
    );
  });
});
