import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { changeLanguage } from '@shenbi/i18n';
import { StatusBar } from './StatusBar';
import { useBackgroundTaskStore } from '../store/backgroundTaskStore';
import { useDiagnosticStore } from '../store/diagnosticStore';

describe('StatusBar', () => {
  it('removes the complete footer without a placeholder when disabled for this build', () => {
    vi.stubEnv('VITE_SHOW_BRAND_FOOTER', 'false');
    const { container } = render(<StatusBar />);
    expect(container).toBeEmptyDOMElement();
  });

  it('keeps the default footer when explicitly enabled', () => {
    vi.stubEnv('VITE_SHOW_BRAND_FOOTER', 'true');
    render(<StatusBar />);
    expect(screen.getByRole('contentinfo')).toBeInTheDocument();
  });

  beforeEach(async () => {
    useDiagnosticStore.setState({ files: {} });
    useBackgroundTaskStore.getState().reset();
    await changeLanguage('zh-CN');
  });

  afterEach(async () => {
    cleanup();
    vi.unstubAllEnvs();
    useDiagnosticStore.getState().clearAllDiagnostics();
    useBackgroundTaskStore.getState().reset();
    await changeLanguage('zh-CN');
  });

  it('shows the brand and exact company contact information with the registration link', () => {
    render(<StatusBar />);

    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent('咨询热线 025-84207500-100');
    expect(footer).toHaveTextContent('@2018 江苏南大先腾信息产业股份有限公司 版权所有');
    expect(screen.getByRole('img')).toHaveAccessibleName();
    const registration = screen.getByRole('link', { name: '苏ICP备10211477号-3' });
    expect(registration).toHaveAttribute('href', 'http://beian.miit.gov.cn/');
    expect(registration).toHaveAttribute('target', '_blank');
    expect(registration).toHaveAttribute('rel', expect.stringContaining('noopener'));
    expect(footer).not.toHaveTextContent(/Schema:|UTF-8|TypeScript React/);
  });

  it('translates the footer captions in English while retaining the legal registration and company name', async () => {
    await changeLanguage('en-US');
    render(<StatusBar />);

    const footer = screen.getByRole('contentinfo');
    expect(footer).toHaveTextContent(/Hotline 025-84207500-100/i);
    expect(footer).toHaveTextContent(
      /@2018 江苏南大先腾信息产业股份有限公司\. All rights reserved\./i,
    );
    expect(screen.getByRole('link', { name: '苏ICP备10211477号-3' })).toHaveAttribute(
      'href',
      'http://beian.miit.gov.cn/',
    );
    expect(footer).not.toHaveTextContent('咨询热线');
    expect(footer).not.toHaveTextContent('版权所有');
  });

  it('omits diagnostic summaries and background progress without removing their stored state', () => {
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

    expect(screen.getByRole('contentinfo')).not.toHaveTextContent(
      /就绪|错误:|警告:|数据库 Diff|Schema:|UTF-8|TypeScript React/,
    );
    expect(useDiagnosticStore.getState().getFileDiagnostics('page-1')).toHaveLength(2);
    expect(useBackgroundTaskStore.getState().tasks['database-diff:svc-1']).toMatchObject({
      current: 3,
      total: 18,
      status: 'running',
    });
  });
});
