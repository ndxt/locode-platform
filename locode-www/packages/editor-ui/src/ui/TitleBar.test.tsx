import React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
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
  it.each(['tenant', 'project'] as const)('links the %s toolbar logo to the homepage', (variant) => {
    renderTitleBar({ switcherVariant: variant });
    const home = screen.getByRole('link', { name: '返回首页' });
    expect(home).toHaveAttribute('href', '/home');
    expect(home.querySelector('img')).toBeInTheDocument();
  });

  it.each([true, false])(
    'falls back to the name after avatar load failure (settings: %s)',
    (withSettings) => {
      const { container } = renderTitleBar({
        userName: '张三',
        userAvatarUrl: '/broken-avatar.png',
        ...(withSettings ? { onOpenUserSettings: vi.fn() } : {}),
      });
      fireEvent.error(container.querySelector('img[src="/broken-avatar.png"]')!);
      expect(container.querySelector('img[src="/broken-avatar.png"]')).toBeNull();
      expect(screen.getByText('张')).toBeInTheDocument();
    },
  );

  it('uses tenant metadata instead of the backend resource subtitle in Locode mode', () => {
    const { container } = renderTitleBar({
      subtitle: '后台资源',
      tenantName: '南大先腾',
    });

    expect(screen.getByText('南大先腾')).toBeInTheDocument();
    expect(screen.queryByText('后台资源')).toBeNull();
    expect(container.querySelector('.lucide-git-branch')).toBeNull();
  });

  it('shows the current tenant role name after the username', () => {
    renderTitleBar({
      userName: '张三',
      userTenantRoleName: '租户管理员',
    });

    expect(screen.getByText('张三「租户管理员」')).toBeInTheDocument();
  });

  it('opens the tenant workbench from the tenant name when its identity is available', () => {
    const onOpenTenantWorkbench = vi.fn();
    renderTitleBar({ tenantName: '南大先腾', topUnit: 'tenant-1', onOpenTenantWorkbench });

    const tenantButton = screen.getByRole('button', { name: '返回租户工作台' });
    expect(tenantButton).toHaveTextContent('南大先腾');
    fireEvent.click(tenantButton);
    expect(onOpenTenantWorkbench).toHaveBeenCalledOnce();
  });

  it('keeps the tenant name as plain text until its identity is available', () => {
    renderTitleBar({ tenantName: '南大先腾', onOpenTenantWorkbench: vi.fn() });
    expect(screen.getByText('南大先腾')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: '返回租户工作台' })).toBeNull();
  });

  it('renders the swagger docs button only when a handler is provided', () => {
    const onOpenSwaggerDocs = vi.fn();
    const { rerender } = renderTitleBar({ onOpenSwaggerDocs });

    fireEvent.click(screen.getByRole('button', { name: 'Swagger 文档' }));

    expect(onOpenSwaggerDocs).toHaveBeenCalledTimes(1);

    rerender(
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
      />,
    );

    expect(screen.queryByRole('button', { name: 'Swagger 文档' })).toBeNull();
  });

  it('offers project manager access without requiring cloud applications in the recent list', () => {
    const onOpenProjectManager = vi.fn();
    const onOpenProjectDropdown = vi.fn();
    renderTitleBar({
      onOpenProjectManager,
      onOpenProjectDropdown,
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
    expect(onOpenProjectDropdown).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByText('打开其他应用...'));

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

  it('uses the same project icon color in the title bar and project dropdown', () => {
    renderTitleBar({
      title: '待办事项管理系统',
      activeProjectId: 'recent-1',
      projectList: [
        {
          id: 'recent-1',
          name: '待办事项管理系统',
          applicationId: 'recent-1',
          tenantName: '南大先腾',
          syncStatus: 'normal',
        },
      ],
    });

    fireEvent.click(screen.getByRole('button', { name: /待办事项管理系统/ }));

    const projectInitials = screen.getAllByText('待');
    expect(projectInitials).toHaveLength(2);
    expect(projectInitials[0]).toHaveStyle({
      background: projectInitials[1].style.background,
      color: projectInitials[1].style.color,
    });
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

  it('uses tenant switching instead of project switching in the admin variant', async () => {
    const onSelectTenant = vi.fn().mockResolvedValue(undefined);
    renderTitleBar({
      switcherVariant: 'tenant',
      tenantName: '南大先腾',
      topUnit: 'tenant-1',
      tenantOptions: [
        {
          topUnit: 'tenant-1',
          tenantName: '南大先腾',
          creatorName: '张三',
          creatorCode: 'U0000001',
        },
        {
          topUnit: 'tenant-2',
          tenantName: '华东租户',
          creatorName: '李四',
          creatorCode: 'U0000002',
        },
      ],
      selectedTopUnit: 'tenant-1',
      onSelectTenant,
      onOpenProjectManager: vi.fn(),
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

    fireEvent.click(screen.getByRole('button', { name: /南大先腾/ }));

    expect(screen.getByText('租户')).toBeInTheDocument();
    expect(screen.queryByText('新建项目...')).toBeNull();
    expect(screen.queryByText('最近项目')).toBeNull();
    expect(screen.getByText('tenant-1（张三/U0000001）')).toBeInTheDocument();
    expect(screen.getByText('tenant-2（李四/U0000002）')).toBeInTheDocument();

    fireEvent.click(screen.getByText('华东租户'));

    await waitFor(() => {
      expect(onSelectTenant).toHaveBeenCalledWith('tenant-2');
    });
  });

  it('can hide admin context info and workbench controls while keeping tenant switcher and help', () => {
    const { container } = renderTitleBar({
      switcherVariant: 'tenant',
      tenantName: '南大先腾',
      topUnit: 'tenant-1',
      subtitle: '后台资源',
      showContextInfo: false,
      showWorkbenchControls: false,
      onOpenDocuments: vi.fn(),
    });

    expect(screen.getByText('南大先腾')).toBeInTheDocument();
    expect(screen.queryByText('后台资源')).toBeNull();
    expect(container.querySelector('.lucide-git-branch')).toBeNull();
    expect(container.querySelector('.lucide-panel-left')).toBeNull();
    expect(container.querySelector('.lucide-search')).toBeNull();
    expect(container.querySelector('.lucide-maximize')).toBeNull();
    const documents = screen.getByRole('button', { name: '文档中心' });
    const language = screen.getByRole('button', { name: '语言' });
    const theme = screen.getByRole('button', { name: '切换主题' });
    expect(
      documents.compareDocumentPosition(language) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(language.compareDocumentPosition(theme) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(container.querySelectorAll('.lucide-languages')).toHaveLength(1);
  });

  it.each([true, false])(
    'uses the same language handler with workbench controls: %s',
    (showWorkbenchControls) => {
      const onChangeLocale = vi.fn();
      renderTitleBar({ showWorkbenchControls, onChangeLocale });

      fireEvent.click(screen.getByRole('button', { name: '语言' }));
      expect(screen.getByRole('button', { name: '简体中文' })).toHaveAttribute(
        'aria-pressed',
        'true',
      );
      fireEvent.click(screen.getByRole('button', { name: 'English' }));

      expect(onChangeLocale).toHaveBeenCalledExactlyOnceWith('en-US');
      expect(screen.queryByText('选择语言')).toBeNull();
    },
  );

  it.each([
    ['Locode 深色', 'dark'],
    ['Locode 亮色', 'light'],
    ['Cursor 深色', 'cursor'],
    ['WebStorm 深色', 'webstorm-dark'],
  ])('switches to %s from the admin title bar', (name, theme) => {
    const onToggleTheme = vi.fn();
    renderTitleBar({ showWorkbenchControls: false, onToggleTheme });

    fireEvent.click(screen.getByRole('button', { name: '切换主题' }));
    fireEvent.click(screen.getByRole('button', { name }));

    expect(onToggleTheme).toHaveBeenCalledWith(theme);
    expect(screen.queryByText('选择主题')).toBeNull();
  });

  it('opens user settings from the user/avatar area when configured', () => {
    const onOpenUserSettings = vi.fn();
    renderTitleBar({
      userName: '杨准生',
      userTenantRoleName: '租户管理员',
      onOpenUserSettings,
    });

    fireEvent.click(screen.getByRole('button', { name: '个人设置' }));

    expect(onOpenUserSettings).toHaveBeenCalledTimes(1);
  });

  it('keeps project package actions out of the title bar', () => {
    const { container } = renderTitleBar({
      showWorkbenchControls: false,
    });

    expect(screen.queryByRole('button', { name: '导入项目包' })).toBeNull();
    expect(screen.queryByRole('button', { name: '导出项目包' })).toBeNull();
    expect(container.querySelector('input[type="file"]')).toBeNull();
  });

  it('renders the global file search button and opens on click', () => {
    const onOpenSearch = vi.fn();
    renderTitleBar({
      onOpenSearch,
    });

    const fileSearchButton = screen.getByRole('button', { name: '搜索（Ctrl+Shift+F）' });
    expect(fileSearchButton.querySelector('.lucide-search')).not.toBeNull();

    fireEvent.click(fileSearchButton);

    expect(onOpenSearch).toHaveBeenCalledTimes(1);
  });

  it('hides the global file search button when no handler is provided', () => {
    renderTitleBar();

    expect(screen.queryByRole('button', { name: '搜索（Ctrl+Shift+F）' })).toBeNull();
  });
});
