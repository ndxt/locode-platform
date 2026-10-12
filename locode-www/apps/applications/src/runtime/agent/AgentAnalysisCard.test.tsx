import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AgentAnalysisView } from '@shenbi/schema';
import { AgentAnalysisCard } from './AgentAnalysisCard';

vi.mock('@ant-design/charts', () => ({
  Column: () => <div>Chart</div>,
  Line: () => <div>Chart</div>,
  Bar: () => <div>Chart</div>,
}));
beforeEach(() => {
  const computedStyle = window.getComputedStyle;
  vi.spyOn(window, 'getComputedStyle').mockImplementation((element) => computedStyle(element));
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({
      matches: false,
      addListener: vi.fn(),
      removeListener: vi.fn(),
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
  vi.stubGlobal(
    'ResizeObserver',
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});
const view: AgentAnalysisView = {
  id: 'analysis',
  chart: { kind: 'table', category: 'group', value: 'amount' },
  source: {
    optApiId: 'stats',
    definitionDigest: 'a'.repeat(64),
    title: '部门统计',
    description: '按查询条件统计',
    queriedAt: '2026-09-22T03:00:00Z',
    query: { fromDate: '2026-07-01' },
  },
  columns: [
    { field: 'group', label: '部门', description: '' },
    { field: 'amount', label: '数量', description: '' },
  ],
  rows: [{ group: '<script>alert(1)</script>', amount: 7.5 }],
  context: [
    { field: 'unit', label: '单位', value: '小时' },
    { field: 'truncated', label: '截断', value: true },
  ],
  returnedRows: 1,
  displayTruncated: false,
};

describe('analysis cards', () => {
  it('warns about source truncation independently of the display limit', () => {
    const warning =
      '接口已截断查询结果，图表和表格仅包含部分数据，不能作为全部结果，请缩小查询范围。';
    const { rerender } = render(<AgentAnalysisCard view={view} />);
    expect(screen.getByText(warning)).toBeVisible();
    expect(screen.queryByText(/当前仅展示前 200 行/)).not.toBeInTheDocument();
    rerender(<AgentAnalysisCard view={{ ...view, displayTruncated: true, returnedRows: 201 }} />);
    expect(screen.getByText(warning)).toBeVisible();
    expect(screen.getByText(/接口返回 201 行/)).toBeVisible();
    for (const context of [[], [{ field: 'truncated', label: '截断', value: false }]]) {
      rerender(<AgentAnalysisCard view={{ ...view, context }} />);
      expect(screen.queryByText(warning)).not.toBeInTheDocument();
    }
    rerender(<AgentAnalysisCard view={{ ...view, availability: 'denied' }} />);
    expect(screen.queryByText(warning)).not.toBeInTheDocument();
  });
  it('renders actual values as text and retains source, conditions and metadata', () => {
    const { container } = render(<AgentAnalysisCard view={view} />);
    expect(screen.getByText('7.5')).toBeInTheDocument();
    expect(screen.getByText('<script>alert(1)</script>')).toBeInTheDocument();
    expect(container.querySelector('script')).toBeNull();
    expect(screen.getByText('小时')).toBeInTheDocument();
    expect(screen.getByText(/2026-07-01/)).toBeInTheDocument();
    expect(screen.getByText('true')).toBeInTheDocument();
  });
  it('keeps the table when a chart is requested and distinguishes empty and denied data', async () => {
    const { rerender } = render(
      <AgentAnalysisCard view={{ ...view, chart: { ...view.chart, kind: 'column' } }} />,
    );
    await screen.findByText('Chart');
    expect(screen.getByText('7.5')).toBeInTheDocument();
    rerender(
      <AgentAnalysisCard view={{ ...view, chart: { ...view.chart, kind: 'column' }, rows: [] }} />,
    );
    expect(
      screen.getByText('查询未返回记录，未绘制图表；下方保留同一查询的空结果。'),
    ).toBeVisible();
    expect(screen.getByText('本次查询没有数据，不补零或推断业务状态。')).toBeInTheDocument();
    rerender(
      <AgentAnalysisCard
        view={{
          ...view,
          chart: { ...view.chart, kind: 'column' },
          rows: [{ group: 'A', amount: null }],
        }}
      />,
    );
    expect(
      screen.getByText('查询有记录，但分类或数值字段没有可绘制的数据点；未绘制图表。'),
    ).toBeVisible();
    expect(screen.queryByText('Chart')).not.toBeInTheDocument();
    rerender(<AgentAnalysisCard view={{ ...view, availability: 'denied' }} />);
    expect(screen.queryByText('7.5')).not.toBeInTheDocument();
    expect(screen.queryByText('小时')).not.toBeInTheDocument();
    expect(screen.getByText('当前已无权访问该来源，分析数据已隐藏。')).toBeInTheDocument();
  });
});
