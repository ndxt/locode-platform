import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { changeLanguage, i18n } from '@shenbi/i18n';
import { AppShell } from './AppShell';
import {
  LocodeCacheWorkspacePersistenceAdapter,
  WORKSPACE_PREFERENCES_NAMESPACE,
  WORKSPACE_WORKBENCH_KEY,
  type WorkspacePersistenceAdapter,
} from '../persistence/workspace-persistence';

const TEST_WORKSPACE_ID = 'test-workspace';

function getScopedStorageKey(workspaceId: string, namespace: string, key: string) {
  return `shenbi:workspace:${workspaceId}:${namespace}:${key}`;
}

function createAuxiliaryPanelPlugin() {
  return defineEditorPlugin({
    id: 'plugin.tool-width',
    name: 'Tool Width Plugin',
    contributes: {
      auxiliaryPanels: [
        {
          id: 'plugin-tool-width',
          label: 'PluginToolWidth',
          order: 99,
          defaultOpen: true,
          defaultWidth: 300,
          render: () => <div>Plugin Tool Width Panel</div>,
        },
      ],
    },
  });
}

function createMultiAuxiliaryPanelPlugin() {
  return defineEditorPlugin({
    id: 'plugin.multi-tool-width',
    name: 'Multi Tool Width Plugin',
    contributes: {
      auxiliaryPanels: [
        {
          id: 'plugin-helper-chat-width',
          label: 'PluginHelperChatWidth',
          order: 98,
          defaultWidth: 300,
          titleBarButton: {
            title: 'Plugin Helper Chat',
            icon: () => <span>Chat</span>,
          },
          render: () => <div>Plugin Helper Chat Width Panel</div>,
        },
        {
          id: 'plugin-helper-agent-width',
          label: 'PluginHelperAgentWidth',
          order: 99,
          defaultWidth: 300,
          titleBarButton: {
            title: 'Plugin Helper Agent',
            icon: () => <span>Agent</span>,
          },
          render: () => <div>Plugin Helper Agent Width Panel</div>,
        },
      ],
    },
  });
}

describe('AppShell persistence', () => {
  it('ignores a previous workspace locale when its preferences arrive after switching workspaces', async () => {
    let resolvePreviousPreferences!: (value: { locale: string }) => void;
    const previousPreferences = new Promise((resolve) => {
      resolvePreviousPreferences = resolve;
    });
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockImplementation((workspaceId, namespace) => {
        if (namespace !== WORKSPACE_PREFERENCES_NAMESPACE) return Promise.resolve(undefined);
        return workspaceId === 'previous-workspace'
          ? previousPreferences
          : Promise.resolve({ locale: 'zh-CN' });
      }),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };
    const view = render(
      <AppShell workspaceId="previous-workspace" persistenceAdapter={adapter}>
        <div />
      </AppShell>,
    );
    view.rerender(
      <AppShell workspaceId="current-workspace" persistenceAdapter={adapter}>
        <div />
      </AppShell>,
    );
    await waitFor(() => expect(i18n.language).toBe('zh-CN'));
    await act(async () => {
      resolvePreviousPreferences({ locale: 'en-US' });
      await previousPreferences;
    });
    expect(i18n.language).toBe('zh-CN');
    expect(adapter.setJSON).not.toHaveBeenCalledWith(
      'previous-workspace',
      'preferences',
      'workbench',
      expect.anything(),
    );
  });

  beforeEach(async () => {
    window.localStorage.clear();
    document.documentElement.className = '';
    await changeLanguage('en-US');
  });

  afterEach(async () => {
    cleanup();
    await changeLanguage('en-US');
  });

  it('无缓存首次进入时默认隐藏底栏并打开默认辅助面板', async () => {
    const plugins = [createAuxiliaryPanelPlugin()];

    render(
      <AppShell workspaceId={TEST_WORKSPACE_ID} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    expect(screen.queryByText('No active file selected.')).not.toBeInTheDocument();
    expect(await screen.findByText('Plugin Tool Width Panel')).toBeInTheDocument();
    await waitFor(() => {
      expect(document.documentElement.classList.contains('theme-light')).toBe(true);
      expect(screen.getByRole('button', { name: /切换主题/ })).toBeInTheDocument();
    });
  });

  it('会恢复面板显示状态和辅助面板宽度', async () => {
    const plugins = [createAuxiliaryPanelPlugin()];

    const firstRender = render(
      <AppShell workspaceId={TEST_WORKSPACE_ID} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    const firstPanel = (await screen.findByText('Plugin Tool Width Panel')).closest('div[style]');
    expect(firstPanel).not.toBeNull();

    const resizeHandle = firstPanel?.querySelector('.cursor-col-resize');
    expect(resizeHandle).not.toBeNull();
    fireEvent.mouseDown(resizeHandle as Element, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 900 });
    fireEvent.mouseUp(document);

    await waitFor(() => {
      expect(firstPanel).toHaveStyle({ width: '400px' });
    });

    fireEvent.click(screen.getByRole('button', { name: /Toggle Sidebar|切换侧边栏/ }));
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });

    firstRender.unmount();

    render(
      <AppShell workspaceId={TEST_WORKSPACE_ID} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });
    const secondPanel = (await screen.findByText('Plugin Tool Width Panel')).closest('div[style]');
    expect(secondPanel).not.toBeNull();
    await waitFor(() => {
      expect(secondPanel).toHaveStyle({ width: '400px' });
    });
  });

  it('会恢复右侧检查器面板宽度', async () => {
    const firstRender = render(
      <AppShell workspaceId={TEST_WORKSPACE_ID}>
        <div>Content</div>
      </AppShell>,
    );

    const firstInspector = document.querySelector(
      '[data-shenbi-shortcut-area="inspector"]',
    ) as HTMLElement | null;
    expect(firstInspector).not.toBeNull();

    const resizeHandle = firstInspector?.querySelector('.cursor-col-resize');
    expect(resizeHandle).not.toBeNull();
    fireEvent.mouseDown(resizeHandle as Element, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 900 });
    fireEvent.mouseUp(document);

    await waitFor(() => {
      expect(firstInspector).toHaveStyle({ width: '356px' });
    });

    firstRender.unmount();

    render(
      <AppShell workspaceId={TEST_WORKSPACE_ID}>
        <div>Content</div>
      </AppShell>,
    );

    const secondInspector = document.querySelector(
      '[data-shenbi-shortcut-area="inspector"]',
    ) as HTMLElement | null;
    expect(secondInspector).not.toBeNull();
    await waitFor(() => {
      expect(secondInspector).toHaveStyle({ width: '356px' });
    });
  });

  it('会恢复当前打开的辅助面板和宽度', async () => {
    const plugins = [createMultiAuxiliaryPanelPlugin()];

    const firstRender = render(
      <AppShell workspaceId={TEST_WORKSPACE_ID} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Plugin Helper Agent' }));

    const firstPanel = screen.getByText('Plugin Helper Agent Width Panel').closest('div[style]');
    expect(firstPanel).not.toBeNull();
    const resizeHandle = firstPanel?.querySelector('.cursor-col-resize');
    expect(resizeHandle).not.toBeNull();
    fireEvent.mouseDown(resizeHandle as Element, { clientX: 1000 });
    fireEvent.mouseMove(document, { clientX: 900 });
    fireEvent.mouseUp(document);

    await waitFor(() => {
      expect(firstPanel).toHaveStyle({ width: '400px' });
    });

    firstRender.unmount();

    render(
      <AppShell workspaceId={TEST_WORKSPACE_ID} plugins={plugins}>
        <div>Content</div>
      </AppShell>,
    );

    const secondPanel = (await screen.findByText('Plugin Helper Agent Width Panel')).closest(
      'div[style]',
    );
    expect(secondPanel).not.toBeNull();
    await waitFor(() => {
      expect(secondPanel).toHaveStyle({ width: '400px' });
    });
  });

  it('不同 workspaceId 的布局状态互不污染', async () => {
    const firstRender = render(
      <AppShell workspaceId="workspace-a">
        <div>Content</div>
      </AppShell>,
    );

    fireEvent.click(screen.getByRole('button', { name: /Toggle Sidebar|切换侧边栏/ }));
    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
    });
    firstRender.unmount();

    render(
      <AppShell workspaceId="workspace-b">
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).not.toBeNull();
    });
  });

  it('首帧会从 Locode 缓存同步恢复浅色主题', () => {
    window.localStorage.setItem(
      'locode2_store',
      JSON.stringify({
        workspacePersistence: {
          [`${TEST_WORKSPACE_ID}:preferences:workbench`]: {
            theme: 'light',
            locale: 'zh-CN',
          },
        },
      }),
    );

    render(
      <AppShell
        workspaceId={TEST_WORKSPACE_ID}
        persistenceAdapter={new LocodeCacheWorkspacePersistenceAdapter(window.localStorage)}
      >
        <div>Content</div>
      </AppShell>,
    );

    expect(document.documentElement.classList.contains('theme-light')).toBe(true);
    expect(document.documentElement.classList.contains('theme-dark')).toBe(false);
  });

  it('会恢复主题和语言偏好', async () => {
    window.localStorage.setItem(
      getScopedStorageKey(
        TEST_WORKSPACE_ID,
        WORKSPACE_PREFERENCES_NAMESPACE,
        WORKSPACE_WORKBENCH_KEY,
      ),
      JSON.stringify({
        theme: 'light',
        locale: 'zh-CN',
      }),
    );

    render(
      <AppShell workspaceId={TEST_WORKSPACE_ID}>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(document.documentElement.classList.contains('theme-light')).toBe(true);
      expect(screen.getByRole('button', { name: /Change Theme|切换主题/ })).toBeInTheDocument();
    });
  });

  it('admin 模式可切换主题并在重新进入时恢复', async () => {
    const renderAdmin = () =>
      render(
        <AppShell workspaceId={TEST_WORKSPACE_ID} initialWorkbenchModeId="admin">
          <div>Admin content</div>
        </AppShell>,
      );
    const firstRender = renderAdmin();
    const themeButton = await screen.findByRole('button', { name: /Change Theme|切换主题/ });
    fireEvent.click(themeButton);
    fireEvent.click(screen.getByRole('button', { name: /WebStorm Dark|WebStorm 深色/ }));

    await waitFor(() => {
      expect(document.documentElement).toHaveClass('theme-webstorm-dark');
      const preferences = JSON.parse(
        window.localStorage.getItem(
          getScopedStorageKey(
            TEST_WORKSPACE_ID,
            WORKSPACE_PREFERENCES_NAMESPACE,
            WORKSPACE_WORKBENCH_KEY,
          ),
        ) ?? '{}',
      );
      expect(preferences.theme).toBe('webstorm-dark');
    });

    firstRender.unmount();
    document.documentElement.className = '';
    renderAdmin();
    await waitFor(() => {
      expect(document.documentElement).toHaveClass('theme-webstorm-dark');
      expect(screen.getByRole('button', { name: /Change Theme|切换主题/ })).toBeInTheDocument();
    });
  });

  it('不同 workspaceId 的偏好互不污染', async () => {
    window.localStorage.setItem(
      getScopedStorageKey('workspace-a', WORKSPACE_PREFERENCES_NAMESPACE, WORKSPACE_WORKBENCH_KEY),
      JSON.stringify({
        theme: 'light',
        locale: 'zh-CN',
      }),
    );

    const firstRender = render(
      <AppShell workspaceId="workspace-a">
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(document.documentElement.classList.contains('theme-light')).toBe(true);
      expect(screen.getByRole('button', { name: /Change Theme|切换主题/ })).toBeInTheDocument();
    });

    firstRender.unmount();

    render(
      <AppShell workspaceId="workspace-b">
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(document.documentElement.classList.contains('theme-light')).toBe(true);
      expect(screen.getByRole('button', { name: /Change Theme|切换主题/ })).toBeInTheDocument();
    });
  });

  it('会通过自定义 persistenceAdapter 读写布局状态', async () => {
    const adapter: WorkspacePersistenceAdapter = {
      getJSON: vi.fn().mockImplementation(async (_workspaceId, namespace) => {
        if (namespace === 'layout') {
          return { showSidebar: false };
        }
        return { theme: 'light', locale: 'en-US' };
      }),
      setJSON: vi.fn().mockResolvedValue(undefined),
      remove: vi.fn().mockResolvedValue(undefined),
    };

    render(
      <AppShell workspaceId={TEST_WORKSPACE_ID} persistenceAdapter={adapter}>
        <div>Content</div>
      </AppShell>,
    );

    await waitFor(() => {
      expect(adapter.getJSON).toHaveBeenCalledWith(TEST_WORKSPACE_ID, 'layout', 'workbench');
      expect(adapter.getJSON).toHaveBeenCalledWith(TEST_WORKSPACE_ID, 'preferences', 'workbench');
      expect(document.querySelector('[data-shenbi-shortcut-area="sidebar"]')).toBeNull();
      expect(document.documentElement.classList.contains('theme-light')).toBe(true);
    });

    fireEvent.click(screen.getByRole('button', { name: /Toggle Sidebar|切换侧边栏/ }));

    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalledWith(
        TEST_WORKSPACE_ID,
        'layout',
        'workbench',
        expect.objectContaining({
          showSidebar: true,
        }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Change Theme|切换主题/ }));
    fireEvent.click(screen.getByRole('button', { name: 'Locode Dark' }));

    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalledWith(
        TEST_WORKSPACE_ID,
        'preferences',
        'workbench',
        expect.objectContaining({
          theme: 'dark',
          locale: 'en-US',
        }),
      );
    });

    fireEvent.click(screen.getByRole('button', { name: /Language|语言/ }));
    fireEvent.click(screen.getByRole('button', { name: '简体中文' }));

    await waitFor(() => {
      expect(adapter.setJSON).toHaveBeenCalledWith(
        TEST_WORKSPACE_ID,
        'preferences',
        'workbench',
        expect.objectContaining({
          locale: 'zh-CN',
        }),
      );
      expect(screen.getByRole('button', { name: /Change Theme|切换主题/ })).toBeInTheDocument();
    });
  });
});
