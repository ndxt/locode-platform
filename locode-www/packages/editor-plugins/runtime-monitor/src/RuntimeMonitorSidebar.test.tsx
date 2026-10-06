import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RuntimeMonitorSidebar } from './RuntimeMonitorSidebar';

vi.mock('@shenbi/editor-plugin-ai-usage', () => ({ AI_USAGE_STATS_VIEW_ID: 'ai-usage.stats' }));
vi.mock('@shenbi/editor-plugin-project-stats', () => ({
  PROJECT_STATS_OVERVIEW_VIEW_ID: 'project-stats.overview',
}));

afterEach(cleanup);

describe('runtime monitoring navigation', () => {
  it('provides four ordered entries and opens the complete project statistics by default', async () => {
    const execute = vi.fn(async () => undefined);
    render(
      <RuntimeMonitorSidebar
        context={{ environment: { pluginContext: { commands: { execute } } } } as any}
      />,
    );
    const nav = screen.getByRole('navigation', { name: '运行与监控' });
    expect(
      [...nav.querySelectorAll('.runtime-monitor-sidebar__nav-label')].map(
        (node) => node.textContent,
      ),
    ).toEqual(['项目统计', 'AI 使用统计', '接口日志', '系统日志']);
    expect(execute).toHaveBeenCalledWith('workbench.openView', {
      viewId: 'project-stats.overview',
      label: '项目统计',
    });
    fireEvent.click(screen.getByRole('button', { name: /AI 使用统计/ }));
    await waitFor(() =>
      expect(screen.getByRole('button', { name: /AI 使用统计/ }).getAttribute('aria-current')).toBe(
        'page',
      ),
    );
    expect(execute).toHaveBeenLastCalledWith('workbench.openView', {
      viewId: 'ai-usage.stats',
      label: 'AI 使用统计',
    });
    fireEvent.click(screen.getByRole('button', { name: /接口日志/ }));
    await waitFor(() =>
      expect(execute).toHaveBeenLastCalledWith('workbench.openView', {
        viewId: 'runtime-monitor.api-logs',
        label: '接口日志',
      }),
    );
    fireEvent.click(screen.getByRole('button', { name: /系统日志/ }));
    await waitFor(() =>
      expect(execute).toHaveBeenLastCalledWith('workbench.openView', {
        viewId: 'runtime-monitor.system-logs',
        label: '系统日志',
      }),
    );
  });

  it('preserves the active monitoring tab on mount and follows tab changes', () => {
    const execute = vi.fn();
    const context = {
      file: { type: 'runtime-monitor.api-logs' },
      environment: { pluginContext: { commands: { execute } } },
    };
    const { rerender } = render(<RuntimeMonitorSidebar context={context as any} />);
    expect(execute).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: /接口日志/ }).getAttribute('aria-current')).toBe(
      'page',
    );
    rerender(
      <RuntimeMonitorSidebar context={{ ...context, file: { type: 'ai-usage.stats' } } as any} />,
    );
    expect(screen.getByRole('button', { name: /AI 使用统计/ }).getAttribute('aria-current')).toBe(
      'page',
    );
  });

  it('reports navigation errors and keeps the active entry', async () => {
    const execute = vi.fn(async () => {
      throw new Error('当前页面不可用');
    });
    const notify = vi.fn();
    render(
      <RuntimeMonitorSidebar
        context={
          {
            file: { type: 'project-stats.overview' },
            environment: {
              pluginContext: { commands: { execute }, notifications: { error: notify } },
            },
          } as any
        }
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /系统日志/ }));
    await waitFor(() => expect(notify).toHaveBeenCalledWith('当前页面不可用'));
    expect(screen.getByRole('button', { name: /项目统计/ }).getAttribute('aria-current')).toBe(
      'page',
    );
  });
});
