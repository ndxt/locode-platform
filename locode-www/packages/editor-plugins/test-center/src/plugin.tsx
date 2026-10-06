import { i18n } from './i18n';
import type { ReactNode } from 'react';
import {
  defineEditorPlugin,
  type EditorPluginManifest,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { BugPlay } from 'lucide-react';
import { TestCenterPanel } from './TestCenterPanel';
import { TestCenterWorkbenchView } from './TestCenterWorkbenchView';
import { TEST_CENTER_RUN_TARGETS_COMMAND_ID, TEST_CENTER_WORKBENCH_VIEW_ID } from './constants';
import { createTestCenterRunTargetsCommand } from './run-targets-command';
import { createTestCenterStore } from './test-center-store';
import type { TestCenterOptions } from './types';
import './styles/test-center.css';

export { TEST_CENTER_RUN_TARGETS_COMMAND_ID, TEST_CENTER_WORKBENCH_VIEW_ID };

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
    get name() {
      return options.name ?? i18n.t('title', { ns: 'pluginTestCenter' });
    },
    version: '0.1.0',
    contributes: {
      workbenchViews: [
        {
          id: TEST_CENTER_WORKBENCH_VIEW_ID,
          getTabLabel: (tab) => {
            const targetName = tab.params?.targetName;
            return typeof targetName === 'string' && targetName
              ? i18n.t('tab.targetCases', { ns: 'pluginTestCenter', name: targetName })
              : i18n.t('title', { ns: 'pluginTestCenter' });
          },
          modeId: 'ide',
          get label() {
            return i18n.t('title', { ns: 'pluginTestCenter' });
          },
          icon: BugPlay,
          order: options.viewOrder ?? 40,
          render: (context, tab) => (
            <TestCenterWorkbenchView context={context} tab={tab} store={store} />
          ),
        },
      ],
      commands: [createTestCenterRunTargetsCommand(store, options.hostPanelId)],
    },
  });
  return { plugin, renderSidebar };
}

export function createTestCenterPlugin(options: TestCenterOptions = {}): EditorPluginManifest {
  return createTestCenterInstance(options).plugin;
}

export const testCenterPlugin = createTestCenterPlugin();
