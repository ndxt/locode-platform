import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { i18n } from '@shenbi/i18n';
import type { ValidationIssue } from '@shenbi/schema';
import { DatabaseProblems, type DatabaseProblemsReport } from '../database-problems';
import { DatabaseProblemsPanel } from './DatabaseProblemsPanel';

beforeEach(async () => {
  await i18n.changeLanguage('zh-CN');
});
afterEach(async () => {
  cleanup();
  await i18n.changeLanguage('zh-CN');
});

function report(): DatabaseProblemsReport {
  return {
    readStatus: 'ready',
    unsavedTableCount: 1,
    tables: ['a', 'b'].map((resourceId) => ({
      key: `node-${resourceId}`,
      nodeId: `node-${resourceId}`,
      tableName: 'ORDERS',
      resourceId,
      resourceName: `数据库 ${resourceId}`,
      unsaved: resourceId === 'a',
      problems:
        resourceId === 'a'
          ? [{ code: 'db_missing' }, { code: 'missing_primary_key' }]
          : [{ code: 'metadata_missing' }],
    })),
  };
}

describe('database problems panel', () => {
  it('shows one row per member table, keeps same-name resources distinct and locates the selected row', async () => {
    const reports = new DatabaseProblems();
    reports.updateReport('file', report());
    const locate = vi.fn().mockResolvedValue('located');
    reports.registerLocator('file', locate);
    render(<DatabaseProblemsPanel reports={reports} fileId="file" />);

    expect(screen.getByText('2 张表，3 项问题')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(3);
    const first = screen.getByText('数据库 a').closest('tr')!;
    expect(within(first).getByText('数据库表缺失')).toHaveClass('er-structure-status--db_missing');
    expect(within(first).getByText('草稿缺少主键')).toBeInTheDocument();
    expect(within(first).getByText('包含未保存修改')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: '定位 数据库 b 中的表 ORDERS' }));
    await waitFor(() => expect(locate).toHaveBeenCalledWith(report().tables[1]));
    expect(locate).toHaveBeenCalledTimes(1);
  });

  it('updates eliminated problems, translates live labels and preserves other file diagnostics without duplicates', async () => {
    const reports = new DatabaseProblems();
    reports.updateReport('file', report());
    const diagnostic: ValidationIssue = {
      level: 'warning',
      code: 'extension.problem',
      messageKey: 'validation.reportText',
      params: { text: 'external message' },
      target: { path: '/nodes/0' },
    };
    render(
      <DatabaseProblemsPanel
        reports={reports}
        fileId="file"
        diagnostics={[
          diagnostic,
          {
            ...diagnostic,
            code: 'database-er.problems.db_missing',
            params: { text: 'duplicate' },
          },
        ]}
      />,
    );
    expect(screen.getByText('其他文件问题（1）')).toBeInTheDocument();
    expect(screen.getByText('external message')).toBeInTheDocument();
    expect(screen.queryByText('duplicate')).not.toBeInTheDocument();
    await act(async () => {
      await i18n.changeLanguage('en-US');
      reports.updateReport('file', {
        readStatus: 'ready',
        tables: [report().tables[1]!],
        unsavedTableCount: 0,
      });
    });
    expect(screen.getByText('1 tables, 1 problems')).toBeInTheDocument();
    expect(screen.getByText('Metadata missing')).toBeInTheDocument();
    expect(screen.getAllByRole('row')).toHaveLength(2);
    expect(screen.getByText('external message')).toBeInTheDocument();
  });

  it('does not present failed or pending reads as a verified clean result', () => {
    const reports = new DatabaseProblems();
    reports.updateReport('file', {
      readStatus: 'error',
      message: '读取超时',
      tables: [],
      unsavedTableCount: 0,
    });
    render(<DatabaseProblemsPanel reports={reports} fileId="file" />);
    expect(screen.getByText('读取超时')).toBeInTheDocument();
    expect(screen.getByText('部分结构尚未完成核验，请先处理读取提示。')).toBeInTheDocument();
    expect(screen.queryByText('当前设计成员没有已确认的表结构问题。')).not.toBeInTheDocument();
    act(() =>
      reports.updateReport('file', { readStatus: 'loading', tables: [], unsavedTableCount: 0 }),
    );
    expect(screen.getByText('正在读取表结构，完成后更新问题列表。')).toBeInTheDocument();
  });

  it('silently accepts cancelled navigation and does not leak a previous file navigation result', async () => {
    const reports = new DatabaseProblems();
    reports.updateReport('first', report());
    reports.updateReport('second', { tables: [], unsavedTableCount: 0 });
    let finish!: (value: 'unavailable') => void;
    reports.registerLocator('first', () => new Promise((resolve) => (finish = resolve)));
    const view = render(<DatabaseProblemsPanel reports={reports} fileId="first" />);
    fireEvent.click(screen.getByRole('button', { name: '定位 数据库 a 中的表 ORDERS' }));
    expect(screen.getByRole('button', { name: '定位 数据库 b 中的表 ORDERS' })).toBeDisabled();
    view.rerender(<DatabaseProblemsPanel reports={reports} fileId="second" />);
    await act(async () => finish('unavailable'));
    expect(screen.queryByText('当前画布尚未就绪，请稍后定位。')).not.toBeInTheDocument();
    expect(screen.getByText('0 张表，0 项问题')).toBeInTheDocument();
  });
});
