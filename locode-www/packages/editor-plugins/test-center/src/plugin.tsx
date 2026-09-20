import type { ReactNode } from 'react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { BugPlay } from 'lucide-react';
import { TestCenterPanel } from './TestCenterPanel';
import { TestCenterWorkbenchView } from './TestCenterWorkbenchView';
import {
  TEST_CENTER_ACTIVITY_ITEM_ID,
  TEST_CENTER_PRIMARY_PANEL_ID,
  TEST_CENTER_RUN_TARGETS_COMMAND_ID,
  TEST_CENTER_WORKBENCH_VIEW_ID,
} from './constants';
import { createTestCenterRunTargetsCommand } from './run-targets-command';
import { createTestCenterStore } from './test-center-store';
import type { TestCenterOptions } from './types';
import './styles/test-center.css';

export {
  TEST_CENTER_ACTIVITY_ITEM_ID,
  TEST_CENTER_PRIMARY_PANEL_ID,
  TEST_CENTER_RUN_TARGETS_COMMAND_ID,
  TEST_CENTER_WORKBENCH_VIEW_ID,
};

export interface TestCenterInstance {
  plugin: EditorPluginManifest;
  renderSidebar: (context: SidebarTabRenderContext) => ReactNode;
}

export function createTestCenterInstance(options: TestCenterOptions = {}): TestCenterInstance {
  const store = createTestCenterStore();
  const renderSidebar = (context: SidebarTabRenderContext) => (
    <TestCenterPanel context={context} store={store} />
  );

  const plugin = defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.test-center',
    name: options.name ?? 'Test Center',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: TEST_CENTER_ACTIVITY_ITEM_ID,
          label: '测试中心',
          icon: BugPlay,
          order: options.activityOrder ?? 80,
          section: 'main',
          hidden: Boolean(options.embeddedInPanel),
          target: {
            type: 'panel',
            panelId: TEST_CENTER_PRIMARY_PANEL_ID,
          },
          relatedViewIds: options.embeddedInPanel ? [] : [TEST_CENTER_WORKBENCH_VIEW_ID],
        },
      ],
      primaryPanels: options.embeddedInPanel
        ? []
        : [
            {
              id: TEST_CENTER_PRIMARY_PANEL_ID,
              modeId: 'ide',
              label: '测试文件',
              order: options.panelOrder ?? 40,
              render: renderSidebar,
            },
          ],
      workbenchViews: [
        {
          id: TEST_CENTER_WORKBENCH_VIEW_ID,
          modeId: 'ide',
          label: '测试中心',
          icon: BugPlay,
          order: options.viewOrder ?? 40,
          render: (context, tab) => (
            <TestCenterWorkbenchView context={context} tab={tab} store={store} />
          ),
        },
      ],
      commands: [createTestCenterRunTargetsCommand(store, options.embeddedInPanel)],
    },
  });
  return { plugin, renderSidebar };
}

export function createTestCenterPlugin(options: TestCenterOptions = {}): EditorPluginManifest {
  return createTestCenterInstance(options).plugin;
}

export const testCenterPlugin = createTestCenterPlugin();
