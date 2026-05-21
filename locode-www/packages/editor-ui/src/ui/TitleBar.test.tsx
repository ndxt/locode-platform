import React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { TitleBar } from './TitleBar';

function renderTitleBar(overrides: Partial<React.ComponentProps<typeof TitleBar>> = {}) {
  return render(
    <TitleBar
      theme="light"
      onToggleTheme={vi.fn()}
      locale="zh-CN"
      onChangeLocale={vi.fn()}
      showSidebar
      onToggleSidebar={vi.fn()}
      showInspector
      onToggleInspector={vi.fn()}
      showConsole={false}
      onToggleConsole={vi.fn()}
      showAssistantPanel={false}
      onToggleAssistantPanel={vi.fn()}
      isMaximized={false}
      onToggleMaximize={vi.fn()}
      title="考勤管理系统"
      {...overrides}
    />,
  );
}

describe('TitleBar', () => {
  it('uses tenant metadata instead of the backend resource subtitle in Locode mode', () => {
    const { container } = renderTitleBar({
      subtitle: '后台资源',
      tenantName: '南大先腾',
    });

    expect(screen.getByText('南大先腾')).toBeInTheDocument();
    expect(screen.queryByText('后台资源')).toBeNull();
    expect(container.querySelector('.lucide-git-branch')).toBeNull();
  });

  it('offers project manager access without requiring cloud applications in the recent list', () => {
    const onOpenProjectManager = vi.fn();
    renderTitleBar({
      onOpenProjectManager,
      projectList: [
        {
          id: 'local-1',
          name: '本地最近项目',
          syncStatus: 'normal',
        },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /考勤管理系统/ }));
    expect(screen.getByText('最近项目')).toBeInTheDocument();
    fireEvent.click(screen.getByText('打开其他租户应用...'));

    expect(onOpenProjectManager).toHaveBeenCalledTimes(1);
  });

  it('shows tenant applications below recent projects and switches to a selected app', () => {
    const onSwitchProject = vi.fn();
    renderTitleBar({
      activeProjectId: 'recent-1',
      onSwitchProject,
      projectList: [
        {
          id: 'recent-1',
          name: '考勤管理系统',
          applicationId: 'recent-1',
          tenantName: '南大先腾',
          syncStatus: 'normal',
        },
      ],
      tenantApplications: [
        {
          id: 'tenant-app-1',
          name: '商机管理系统',
          applicationId: 'tenant-app-1',
          tenantName: '南大先腾',
          syncStatus: 'cloud',
        },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /考勤管理系统/ }));

    expect(screen.getByText('最近项目')).toBeInTheDocument();
    expect(screen.getByText('租户应用')).toBeInTheDocument();

    fireEvent.click(screen.getByText('商机管理系统'));

    expect(onSwitchProject).toHaveBeenCalledWith('tenant-app-1');
    expect(screen.queryByText('租户应用')).toBeNull();
  });

  it('limits tenant application shortcuts to five items', () => {
    renderTitleBar({
      tenantApplications: Array.from({ length: 6 }, (_, index) => ({
        id: `tenant-app-${index + 1}`,
        name: `租户应用 ${index + 1}`,
        applicationId: `tenant-app-${index + 1}`,
        syncStatus: 'cloud' as const,
      })),
    });

    fireEvent.click(screen.getByRole('button', { name: /考勤管理系统/ }));

    expect(screen.getByText('租户应用 5')).toBeInTheDocument();
    expect(screen.queryByText('租户应用 6')).toBeNull();
  });
});
