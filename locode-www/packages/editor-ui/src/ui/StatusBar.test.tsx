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

  it('根据全局诊断中心展示 errors/warnings 计数', () => {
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

    render(<StatusBar />);

    expect(screen.getByText('错误: 1')).toBeInTheDocument();
    expect(screen.getByText('警告: 1')).toBeInTheDocument();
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

