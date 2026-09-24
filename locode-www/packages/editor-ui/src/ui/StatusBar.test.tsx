import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { StatusBar } from './StatusBar';
import { useBackgroundTaskStore } from '../store/backgroundTaskStore';
import { useDiagnosticStore } from '../store/diagnosticStore';

describe('StatusBar', () => {
  beforeEach(() => {
    useDiagnosticStore.setState({ files: {} });
    useBackgroundTaskStore.getState().reset();
  });

  it('页面诊断不计入全局计数，当前页隐藏诊断汇总', () => {
    useDiagnosticStore.getState().replaceFileDiagnostics('page-1', {
      'provider.page': [
        {
          id: 'diag-error',
          level: 'error',
          code: 'TEST_ERROR',
          message: 'error',
          file: { id: 'page-1', type: 'page', name: 'Page 1' },
          chain: {
            reference: 'state.loading',
            scope: 'method:query',
            page: 'Page 1',
          },
        },
        {
          id: 'diag-warning',
          level: 'warning',
          code: 'TEST_WARNING',
          message: 'warning',
          file: { id: 'page-1', type: 'page', name: 'Page 1' },
          chain: {
            reference: 'params.id',
            scope: 'method:query',
            page: 'Page 1',
          },
        },
      ],
    });

    const { rerender } = render(<StatusBar />);

    expect(screen.getByText('错误: 0')).toBeInTheDocument();
    expect(screen.getByText('警告: 0')).toBeInTheDocument();
    rerender(<StatusBar activeFileType="page" />);
    expect(screen.queryByText(/错误:/)).not.toBeInTheDocument();
    expect(screen.queryByText(/警告:/)).not.toBeInTheDocument();
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toHaveLength(2);
  });

  it('在状态栏展示数据库 Diff 后台任务进度', () => {
    useBackgroundTaskStore.getState().upsertTask({
      taskId: 'database-diff:svc-1',
      kind: 'database-diff',
      title: '数据库 Diff · 客户库',
      status: 'running',
      current: 3,
      total: 18,
      resourceId: 'svc-1',
      startedAt: Date.now(),
    });

    render(<StatusBar />);

    expect(screen.getByText('数据库 Diff 3/18')).toBeInTheDocument();
  });
});
