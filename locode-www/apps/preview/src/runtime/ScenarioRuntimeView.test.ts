import { describe, expect, it } from 'vitest';
import { normalizeAntdTableProps } from './antdTableProps';

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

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

    expect(isRecord(props.pagination)).toBe(true);
    if (!isRecord(props.pagination)) {
      throw new Error('pagination should be an object');
    }
    const showTotal = props.pagination.showTotal;
    expect(typeof showTotal).toBe('function');
    if (typeof showTotal !== 'function') {
      throw new Error('showTotal should be callable');
    }
    expect(showTotal(156)).toBe('共 156 条');
  });

  it('移除 pagination.showTotal=false，避免传入非函数值', () => {
    const props = normalizeAntdTableProps({
      pagination: {
        current: 1,
        showTotal: false,
      },
    });

    expect(isRecord(props.pagination)).toBe(true);
    if (!isRecord(props.pagination)) {
      throw new Error('pagination should be an object');
    }
    expect('showTotal' in props.pagination).toBe(false);
  });
});
