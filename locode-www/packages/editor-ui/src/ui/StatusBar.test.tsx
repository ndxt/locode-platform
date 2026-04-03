import { render, screen } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { StatusBar } from './StatusBar';
import { useDiagnosticStore } from '../store/diagnosticStore';

describe('StatusBar', () => {
  beforeEach(() => {
    useDiagnosticStore.setState({ files: {} });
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

    expect(screen.getByText('Errors: 1')).toBeInTheDocument();
    expect(screen.getByText('Warnings: 1')).toBeInTheDocument();
  });
});

