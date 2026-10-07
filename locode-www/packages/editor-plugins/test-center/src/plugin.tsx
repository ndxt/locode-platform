import { i18n } from './i18n';
import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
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
}

export function createTestCenterInstance(options: TestCenterOptions = {}): TestCenterInstance {
  const store = createTestCenterStore();
  const plugin = defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.test-center',
    get name() {
      return options.name ?? i18n.t('title', { ns: 'pluginTestCenter' });
    },
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: TEST_CENTER_ACTIVITY_ITEM_ID,
          get label() {
            return i18n.t('title', { ns: 'pluginTestCenter' });
          },
          icon: BugPlay,
          order: 91,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'ide',
            panelId: TEST_CENTER_PRIMARY_PANEL_ID,
          },
          relatedViewIds: [TEST_CENTER_WORKBENCH_VIEW_ID],
        },
      ],
      primaryPanels: [
        {
          id: TEST_CENTER_PRIMARY_PANEL_ID,
          modeId: 'ide',
          get label() {
            return i18n.t('title', { ns: 'pluginTestCenter' });
          },
          order: 91,
          keepAlive: true,
          render: (context) => <TestCenterPanel context={context} store={store} />,
        },
      ],
      workbenchViews: [
        {
          id: TEST_CENTER_WORKBENCH_VIEW_ID,
          consolePolicy: 'close-on-enter',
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
      commands: [createTestCenterRunTargetsCommand(store)],
    },
  });
  return { plugin };
}

export function createTestCenterPlugin(options: TestCenterOptions = {}): EditorPluginManifest {
  return createTestCenterInstance(options).plugin;
}

export const testCenterPlugin = createTestCenterPlugin();
