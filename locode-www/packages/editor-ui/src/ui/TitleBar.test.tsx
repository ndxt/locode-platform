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
      onNewProject: vi.fn(),
      onCloneRepository: vi.fn(),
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
      onClearLocalDatabases: vi.fn(),
    });

    expect(screen.getByText('南大先腾')).toBeInTheDocument();
    expect(screen.queryByText('后台资源')).toBeNull();
    expect(container.querySelector('.lucide-git-branch')).toBeNull();
    expect(container.querySelector('.lucide-panel-left')).toBeNull();
    expect(container.querySelector('.lucide-search')).toBeNull();
    expect(container.querySelector('.lucide-maximize')).toBeNull();
    expect(screen.getByRole('button', { name: '打开文档' })).toBeInTheDocument();
    expect(container.querySelector('.lucide-languages')).toBeNull();
    expect(screen.getByRole('button', { name: '切换主题' })).toBeInTheDocument();
  });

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

  it('shows Locode MCP setup outside the workbench-only controls', () => {
    const onOpenCodexMcpSetup = vi.fn();
    renderTitleBar({
      showWorkbenchControls: false,
      onOpenCodexMcpSetup,
    });

    fireEvent.click(screen.getByRole('button', { name: 'Locode MCP 配置' }));

    expect(onOpenCodexMcpSetup).toHaveBeenCalledTimes(1);
  });

  it('shows project package import/export actions before Locode MCP setup', () => {
    const onImportProject = vi.fn();
    const onExportProject = vi.fn();
    const onOpenCodexMcpSetup = vi.fn();
    renderTitleBar({
      showWorkbenchControls: false,
      onImportProject,
      onExportProject,
      onOpenCodexMcpSetup,
    });

    const importButton = screen.getByRole('button', { name: '导入项目包' });
    const exportButton = screen.getByRole('button', { name: '导出项目包' });
    const mcpButton = screen.getByRole('button', { name: 'Locode MCP 配置' });

    expect(
      importButton.compareDocumentPosition(exportButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(
      exportButton.compareDocumentPosition(mcpButton) & Node.DOCUMENT_POSITION_FOLLOWING,
    ).toBeTruthy();
    expect(importButton.querySelector('.lucide-package-open')).not.toBeNull();
    expect(exportButton.querySelector('.lucide-package-check')).not.toBeNull();
    expect(mcpButton.querySelector('.lucide-plug-zap')).not.toBeNull();

    fireEvent.click(exportButton);
    expect(onExportProject).toHaveBeenCalledTimes(1);

    const input = document.querySelector('input[accept=".zip,application/zip"]');
    expect(input).not.toBeNull();
    fireEvent.click(importButton);
    fireEvent.change(input!, {
      target: {
        files: [new File(['{}'], 'project.zip', { type: 'application/zip' })],
      },
    });
    expect(onImportProject).toHaveBeenCalledTimes(1);

    fireEvent.click(mcpButton);
    expect(onOpenCodexMcpSetup).toHaveBeenCalledTimes(1);
  });

  it('shows Locode MCP setup as connected when a recent heartbeat exists', () => {
    const onOpenCodexMcpSetup = vi.fn();
    renderTitleBar({
      showWorkbenchControls: false,
      onOpenCodexMcpSetup,
      codexMcpConnected: true,
    });

    const button = screen.getByRole('button', { name: 'Locode MCP 已连接' });
    expect(button).toHaveStyle({
      color: '#15803d',
      background: 'rgba(34, 197, 94, 0.12)',
      outline: '1px solid rgba(34, 197, 94, 0.45)',
    });
    expect(button).not.toHaveClass('animate-pulse');
    const led = button.querySelector('.locode-mcp-led');
    expect(led).not.toBeNull();
    expect(led).not.toHaveClass('locode-mcp-led--active');

    fireEvent.click(button);

    expect(onOpenCodexMcpSetup).toHaveBeenCalledTimes(1);
  });

  it('shows Locode MCP setup as active when a tool call was seen recently', () => {
    const onOpenCodexMcpSetup = vi.fn();
    renderTitleBar({
      showWorkbenchControls: false,
      onOpenCodexMcpSetup,
      codexMcpStatus: {
        connected: true,
        active: true,
        lastSeenAt: '2026-06-17T10:00:00.000Z',
        lastToolName: 'mcp__locode_context__get',
      },
    });

    const button = screen.getByRole('button', {
      name: 'Locode MCP 正在调用：mcp__locode_context__get',
    });
    expect(button).not.toHaveClass('animate-pulse');
    expect(button).toHaveStyle({
      color: '#15803d',
      background: 'rgba(34, 197, 94, 0.12)',
      outline: '1px solid rgba(34, 197, 94, 0.45)',
    });
    expect(button.style.boxShadow).toBe('');
    const led = button.querySelector('.locode-mcp-led');
    expect(led).not.toBeNull();
    expect(led).toHaveClass('locode-mcp-led--active');

    fireEvent.click(button);

    expect(onOpenCodexMcpSetup).toHaveBeenCalledTimes(1);
  });

  it('renders the global file search button before the import button and opens on click', () => {
    const onOpenFileSearch = vi.fn();
    const { container } = renderTitleBar({
      onImportProject: vi.fn(),
      onOpenFileSearch,
    });

    const fileSearchButton = screen.getByRole('button', { name: '搜索文件（Ctrl+Shift+F）' });
    const importButton = screen.getByRole('button', { name: '导入项目包' });
    const allButtons = Array.from(container.querySelectorAll('button'));
    expect(allButtons.indexOf(fileSearchButton)).toBeLessThan(allButtons.indexOf(importButton));
    expect(fileSearchButton.querySelector('.lucide-search')).not.toBeNull();

    fireEvent.click(fileSearchButton);

    expect(onOpenFileSearch).toHaveBeenCalledTimes(1);
  });

  it('hides the global file search button when no handler is provided', () => {
    renderTitleBar({ onImportProject: vi.fn() });

    expect(screen.queryByRole('button', { name: '搜索文件（Ctrl+Shift+F）' })).toBeNull();
  });
});
