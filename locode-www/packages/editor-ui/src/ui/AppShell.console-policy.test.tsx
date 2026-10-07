import React from 'react';
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { FileText } from 'lucide-react';
import { defineEditorPlugin, type PluginContext } from '@shenbi/editor-plugin-api';
import type { TabState } from '@shenbi/editor-core';
import { i18n } from '@shenbi/i18n';
import { AppShell } from './AppShell';
import { WORKSPACE_LAYOUT_NAMESPACE } from '../persistence/workspace-persistence';

const fileTab: TabState = {
  fileId: 'policy-file',
  fileType: 'page',
  fileName: 'Policy file',
  filePath: '/policy.page.json',
  schema: { id: 'policy-page', name: 'Policy file', body: [] },
  isDirty: false,
};

function workbenchTab(viewId: string, instanceId = viewId): TabState {
  return {
    kind: 'workbench',
    viewId,
    instanceId,
    fileId: `workbench:${viewId}:${instanceId}`,
    fileName: instanceId,
    schema: {},
    isDirty: false,
  };
}

function createFixture() {
  let context: PluginContext;
  let requestFileResources: (() => void) | undefined;
  const deactivateFileVersion = vi.fn();
  const delegatedCommand = vi.fn();
  const adapter = {
    getJSON: vi.fn().mockResolvedValue(undefined),
    setJSON: vi.fn().mockResolvedValue(undefined),
    remove: vi.fn().mockResolvedValue(undefined),
  };
  const plugin = defineEditorPlugin({
    id: 'console-policy-fixture',
    name: 'Console policy fixture',
    contributes: {
      activityBarItems: [
        {
          id: 'policy-files',
          label: 'Policy Files',
          icon: FileText,
          active: true,
          target: { type: 'panel', panelId: 'policy-files' },
        },
        {
          id: 'policy-tests',
          label: 'Policy Tests',
          icon: FileText,
          target: { type: 'panel', panelId: 'policy-tests' },
          relatedViewIds: ['policy-tests'],
        },
      ],
      primaryPanels: [
        { id: 'policy-files', label: 'Policy Files', render: () => <div>File sidebar</div> },
        { id: 'policy-tests', label: 'Policy Tests', render: () => <div>Test sidebar</div> },
      ],
      workbenchViews: [
        {
          id: 'policy-management',
          label: 'Management',
          consolePolicy: 'disabled',
          render: (value) => {
            context = value;
            return <div>Management content</div>;
          },
        },
        {
          id: 'policy-tests',
          label: 'Test page',
          consolePolicy: 'close-on-enter',
          render: (value) => {
            context = value;
            return <div>Test content</div>;
          },
        },
      ],
      canvasRenderers: [
        {
          id: 'policy-file-renderer',
          fileTypes: ['page'],
          render: ({ environment, canvasHost }) => {
            context = environment.pluginContext!;
            requestFileResources = () =>
              canvasHost.interaction.requestBottomPanelTab?.('resources');
            return <div>File content</div>;
          },
        },
      ],
      bottomPanelTabs: [
        {
          id: 'file-version',
          label: 'Policy file version',
          fileTypes: ['page'],
          onDeactivate: deactivateFileVersion,
          render: () => <div>File version content</div>,
        },
      ],
    },
  });
  const tabs = [
    fileTab,
    workbenchTab('policy-management'),
    workbenchTab('policy-tests', 'Test A'),
    workbenchTab('policy-tests', 'Test B'),
  ];
  const props = {
    workspaceId: 'console-policy-workspace',
    plugins: [plugin],
    tabs,
    persistenceAdapter: adapter,
    pluginContext: { commands: { execute: delegatedCommand } },
    children: <div>Canvas fallback</div>,
  };
  return {
    tabs,
    props,
    adapter,
    deactivateFileVersion,
    delegatedCommand,
    context: () => context,
    requestFileResources: () => requestFileResources?.(),
  };
}

function consoleToggle() {
  return screen.getByRole('button', { name: /Toggle Console|切换控制台/ });
}

function resourcesTab() {
  return screen.queryByRole('tab', { name: /File Resources|文件资源/ });
}

describe('AppShell workbench console policy', () => {
  beforeEach(async () => {
    await i18n.changeLanguage('en-US');
  });
  afterEach(async () => {
    cleanup();
    await i18n.changeLanguage('zh-CN');
  });

  it('hides and disables management consoles, including command and stale renderer requests', async () => {
    const fixture = createFixture();
    const { rerender } = render(<AppShell {...fixture.props} activeTabId={fileTab.fileId} />);
    await screen.findByText('File content');
    fireEvent.click(consoleToggle());
    expect(resourcesTab()).toBeVisible();
    fireEvent.click(screen.getByRole('tab', { name: 'Policy file version' }));

    rerender(<AppShell {...fixture.props} activeTabId={fixture.tabs[1]!.fileId} />);
    expect(screen.getByText('Management content')).toBeVisible();
    expect(consoleToggle()).toBeDisabled();
    expect(resourcesTab()).toBeNull();
    expect(fixture.deactivateFileVersion).toHaveBeenCalledTimes(1);
    act(() => {
      fixture.context().commands?.execute('layout.toggleConsole');
      fixture.requestFileResources();
    });
    fireEvent.keyDown(document, { key: 'j', ctrlKey: true });
    expect(resourcesTab()).toBeNull();
    expect(fixture.delegatedCommand).not.toHaveBeenCalled();

    rerender(<AppShell {...fixture.props} activeTabId={fileTab.fileId} />);
    expect(consoleToggle()).toBeEnabled();
    act(() => fixture.requestFileResources());
    expect(resourcesTab()).toBeVisible();
  });

  it('closes on each instance entry while allowing manual opening without rerender resets', async () => {
    const fixture = createFixture();
    const { rerender } = render(<AppShell {...fixture.props} activeTabId={fileTab.fileId} />);
    await screen.findByText('File content');
    fireEvent.click(consoleToggle());
    rerender(<AppShell {...fixture.props} activeTabId={fixture.tabs[2]!.fileId} />);
    expect(consoleToggle()).toBeEnabled();
    expect(resourcesTab()).toBeNull();
    fireEvent.click(consoleToggle());
    expect(resourcesTab()).toBeVisible();
    expect(screen.getAllByRole('tab')).toHaveLength(1);
    rerender(<AppShell {...fixture.props} activeTabId={fixture.tabs[2]!.fileId} />);
    expect(resourcesTab()).toBeVisible();

    rerender(<AppShell {...fixture.props} activeTabId={fixture.tabs[3]!.fileId} />);
    expect(resourcesTab()).toBeNull();
    fireEvent.click(consoleToggle());
    rerender(<AppShell {...fixture.props} activeTabId={fixture.tabs[2]!.fileId} />);
    expect(resourcesTab()).toBeNull();
  });

  it('closes when the current page is reopened but not when a page opens in the background', async () => {
    const fixture = createFixture();
    render(<AppShell {...fixture.props} activeTabId={fixture.tabs[2]!.fileId} />);
    await screen.findByText('Test content');
    fireEvent.click(consoleToggle());
    act(() => {
      fixture.context().commands?.execute('workbench.openView', {
        viewId: 'policy-management',
        activate: false,
      });
    });
    expect(resourcesTab()).toBeVisible();
    act(() => {
      fixture.context().commands?.execute('workbench.openView', {
        viewId: 'policy-tests',
        instanceId: 'Test A',
      });
    });
    expect(resourcesTab()).toBeNull();
    expect(fixture.delegatedCommand).toHaveBeenCalledTimes(2);
    fireEvent.click(consoleToggle());
    fireEvent.click(screen.getByText('Test A', { exact: true }));
    expect(resourcesTab()).toBeNull();
  });

  it('closes on associated navigation and primary-panel commands without disabling the active file', async () => {
    const fixture = createFixture();
    render(<AppShell {...fixture.props} activeTabId={fileTab.fileId} />);
    await screen.findByText('File content');
    fireEvent.click(consoleToggle());
    fireEvent.click(screen.getByRole('button', { name: 'Policy Tests' }));
    expect(resourcesTab()).toBeNull();
    expect(screen.getByText('Test sidebar')).toBeVisible();
    expect(consoleToggle()).toBeEnabled();
    fireEvent.click(consoleToggle());
    act(() =>
      fixture
        .context()
        .commands?.execute('workbench.openPrimaryPanel', { panelId: 'policy-tests' }),
    );
    expect(resourcesTab()).toBeNull();
    expect(consoleToggle()).toBeEnabled();
  });

  it('does not restore a previously open console after reopening the maximized current page', async () => {
    const fixture = createFixture();
    render(<AppShell {...fixture.props} activeTabId={fixture.tabs[2]!.fileId} />);
    await screen.findByText('Test content');
    fireEvent.click(consoleToggle());
    expect(resourcesTab()).toBeVisible();
    act(() => fixture.context().commands?.execute('layout.toggleMaximize'));
    expect(resourcesTab()).toBeNull();
    act(() =>
      fixture.context().commands?.execute('workbench.openView', {
        viewId: 'policy-tests',
        instanceId: 'Test A',
      }),
    );
    act(() => fixture.context().commands?.execute('layout.toggleMaximize'));
    expect(resourcesTab()).toBeNull();
    expect(consoleToggle()).toBeEnabled();
  });

  it.each(['policy-management', 'policy-tests'])(
    'ignores a saved open console on first entry to %s',
    async (viewId) => {
      const fixture = createFixture();
      fixture.adapter.getJSON.mockImplementation(async (_workspace: string, namespace: string) =>
        namespace === WORKSPACE_LAYOUT_NAMESPACE ? { showConsole: true } : undefined,
      );
      const tab = fixture.tabs.find(
        (candidate) => candidate.kind === 'workbench' && candidate.viewId === viewId,
      )!;
      render(<AppShell {...fixture.props} activeTabId={tab.fileId} />);
      await waitFor(() => expect(fixture.adapter.setJSON).toHaveBeenCalled());
      expect(resourcesTab()).toBeNull();
      expect(consoleToggle().hasAttribute('disabled')).toBe(viewId === 'policy-management');
    },
  );
});
