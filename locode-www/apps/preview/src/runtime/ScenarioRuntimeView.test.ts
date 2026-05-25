import { describe, expect, it } from 'vitest';
import { normalizeAntdTableProps } from './antdTableProps';

describe('normalizeAntdTableProps', () => {
  it('将 pagination.showTotal=true 转为 AntD 可调用函数', () => {
    const props = normalizeAntdTableProps({
      pagination: {
        current: 1,
        pageSize: 20,
        total: 156,
        showTotal: true,
      },
    });

    expect(typeof props.pagination.showTotal).toBe('function');
    expect(props.pagination.showTotal(156)).toBe('共 156 条');
  });

  it('移除 pagination.showTotal=false，避免传入非函数值', () => {
    const props = normalizeAntdTableProps({
      pagination: {
        current: 1,
        showTotal: false,
      },
    });

    expect('showTotal' in props.pagination).toBe(false);
  });
});
