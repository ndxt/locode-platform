import React from 'react';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { defineEditorPlugin, type ActivityBarItemIconProps } from '@shenbi/editor-plugin-api';
import { createPageCanvasPlugin } from '@shenbi/editor-plugin-page-canvas';
import { usePageDebugStore } from '../store/pageDebugStore';
import { AppShell as RawAppShell } from './AppShell';

const pageCanvasPlugin = createPageCanvasPlugin();

function MockIcon(_props: ActivityBarItemIconProps) {
  return <span aria-hidden>Icon</span>;
}

type AppShellProps = Omit<React.ComponentProps<typeof RawAppShell>, 'workspaceId'> & {
  workspaceId?: string;
};

function AppShell(props: AppShellProps) {
  const mergedPlugins = React.useMemo(() => {
    const base = props.plugins ?? [];
    return [pageCanvasPlugin, ...base];
  }, [props.plugins]);
  return (
    <RawAppShell
      {...props}
      plugins={mergedPlugins}
      workspaceId={props.workspaceId ?? 'test-workbench-sidebar'}
    />
  );
}

function createPageTab() {
  return {
    kind: 'file' as const,
    fileId: 'page-1',
    filePath: '/page-1.json',
    fileType: 'page' as const,
    fileName: 'Page 1',
    schema: { id: 'page', name: 'Page 1', body: [] },
    isDirty: false,
  };
}

function createWorkbenchTab() {
  return {
    kind: 'workbench' as const,
    fileId: 'workbench:agent-trace',
    viewId: 'agent-trace',
    fileName: 'Agent Trace',
    isDirty: false,
  };
}

function WorkbenchSidebarHarness() {
  const [tabs, setTabs] = React.useState([createPageTab()]);
  const [activeTabId, setActiveTabId] = React.useState('page-1');

  const pluginContext = React.useMemo(
    () => ({
      commands: {
        execute: async (commandId: string, payload?: unknown) => {
          if (commandId !== 'workbench.openView') {
            return;
          }
          const viewId = (payload as { viewId?: string } | undefined)?.viewId;
          if (viewId !== 'agent-trace') {
            return;
          }
          setTabs((previous) =>
            previous.some((tab) => tab.fileId === 'workbench:agent-trace')
              ? previous
              : [...previous, createWorkbenchTab()],
          );
          setActiveTabId('workbench:agent-trace');
        },
      },
    }),
    [],
  );

  const plugins = React.useMemo(
    () => [
      defineEditorPlugin({
        id: 'plugin.workbench-sidebar-test',
        name: 'Workbench Sidebar Test',
        contributes: {
          activityBarItems: [
            {
              id: 'test-nav',
              label: 'Test Nav',
              icon: MockIcon,
              order: 10,
              active: true,
              target: {
                type: 'panel',
                panelId: 'test-nav-panel',
              },
            },
            {
              id: 'test-trace',
              label: 'Agent Trace',
              icon: MockIcon,
              order: 20,
              target: {
                type: 'workbenchView',
                viewId: 'agent-trace',
              },
            },
          ],
          primaryPanels: [
            {
              id: 'test-nav-panel',
              label: 'Test Nav',
              render: () => <div>Default Sidebar Content</div>,
            },
          ],
          workbenchViews: [
            {
              id: 'agent-trace',
              label: 'Agent Trace',
              render: () => <div>Trace Workspace Content</div>,
              sidebar: {
                render: () => <div>Trace Session Sidebar</div>,
                autoShow: true,
              },
            },
          ],
        },
      }),
    ],
    [],
  );

  return (
    <AppShell
      tabs={tabs}
      activeTabId={activeTabId}
      onActivateTab={setActiveTabId}
      plugins={plugins}
      pluginContext={pluginContext}
    >
      <div>Content</div>
    </AppShell>
  );
}

describe('AppShell workbench sidebar', () => {
  beforeEach(() => {
    usePageDebugStore.setState({
      files: {},
      nextFocusToken: 1,
    });
  });

  it('shows a workbench-owned sidebar only while the matching workbench tab is active', async () => {
    render(<WorkbenchSidebarHarness />);

    expect(screen.getByText('Default Sidebar Content')).toBeInTheDocument();
    expect(screen.queryByText('Trace Session Sidebar')).not.toBeInTheDocument();

    const activityBar = document.querySelector('[data-shenbi-shortcut-area="activity-bar"]');
    expect(activityBar).not.toBeNull();
    fireEvent.click(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Agent Trace' }),
    );

    await screen.findByText('Trace Workspace Content');
    expect(screen.getByText('Trace Session Sidebar')).toBeInTheDocument();
    expect(screen.queryByText('Default Sidebar Content')).not.toBeInTheDocument();

    fireEvent.click(screen.getByTitle('Toggle Sidebar'));
    await waitFor(() => {
      expect(screen.queryByText('Trace Session Sidebar')).not.toBeInTheDocument();
    });

    fireEvent.click(screen.getByText('Page 1'));
    await waitFor(() => {
      expect(screen.getByText('Default Sidebar Content')).toBeInTheDocument();
    });

    const agentTraceTab = screen
      .getAllByText('Agent Trace')
      .find((element) => element.tagName === 'SPAN');
    expect(agentTraceTab).toBeDefined();
    fireEvent.click(agentTraceTab!);
    await waitFor(() => {
      expect(screen.getByText('Trace Workspace Content')).toBeInTheDocument();
    });
    expect(screen.queryByText('Trace Session Sidebar')).not.toBeInTheDocument();

    fireEvent.click(
      within(activityBar as HTMLElement).getByRole('button', { name: 'Agent Trace' }),
    );
    await waitFor(() => {
      expect(screen.getByText('Trace Session Sidebar')).toBeInTheDocument();
    });
  });
});
