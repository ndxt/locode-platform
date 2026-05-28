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

  it('为带纵向滚动的全高表格补齐运行时 class 和高度样式', () => {
    const props = normalizeAntdTableProps({
      className: 'custom-table',
      scroll: { x: 'max-content', y: 'calc(100% - 56px)' },
      style: {
        width: '100%',
        flex: '1 1 auto',
        minHeight: 0,
      },
    });

    expect(props.className).toBe('custom-table shenbi-runtime-table-fill');
    expect(isRecord(props.style)).toBe(true);
    if (!isRecord(props.style)) {
      throw new Error('style should be an object');
    }
    expect(props.style.height).toBe('100%');
    expect(props.style.flex).toBe('1 1 0%');
    expect(props.style.display).toBe('flex');
    expect(props.style.flexDirection).toBe('column');
    expect(props.style.overflow).toBe('hidden');
  });

  it('旧 JSON 只有百分比纵向 scroll 时也补齐全高表格样式', () => {
    const props = normalizeAntdTableProps({
      scroll: { x: 'max-content', y: 'calc(100% - 56px)' },
    });

    expect(props.className).toBe('shenbi-runtime-table-fill');
    expect(isRecord(props.style)).toBe(true);
    if (!isRecord(props.style)) {
      throw new Error('style should be an object');
    }
    expect(props.style.height).toBe('100%');
    expect(props.style.flex).toBe('1 1 0%');
    expect(props.style.display).toBe('flex');
    expect(props.style.flexDirection).toBe('column');
    expect(props.style.overflow).toBe('hidden');
  });
});
