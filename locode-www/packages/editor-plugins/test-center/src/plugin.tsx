import { defineEditorPlugin, type EditorPluginManifest } from '@shenbi/editor-plugin-api';
import { BugPlay } from 'lucide-react';
import { TestCenterPanel } from './TestCenterPanel';
import { TestCenterWorkbenchView } from './TestCenterWorkbenchView';
import { createTestCenterStore } from './test-center-store';
import type { TestCenterOptions } from './types';
import './styles/test-center.css';

export const TEST_CENTER_ACTIVITY_ITEM_ID = 'debug';
export const TEST_CENTER_PRIMARY_PANEL_ID = 'test-center.files';
export const TEST_CENTER_WORKBENCH_VIEW_ID = 'test-center';

export function createTestCenterPlugin(options: TestCenterOptions = {}): EditorPluginManifest {
  const store = createTestCenterStore();

  return defineEditorPlugin({
    id: options.id ?? 'shenbi.plugin.test-center',
    name: options.name ?? 'Test Center',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: TEST_CENTER_ACTIVITY_ITEM_ID,
          label: '测试中心',
          icon: BugPlay,
          order: options.activityOrder ?? 40,
          section: 'main',
          target: {
            type: 'panel',
            panelId: TEST_CENTER_PRIMARY_PANEL_ID,
          },
          relatedViewIds: [TEST_CENTER_WORKBENCH_VIEW_ID],
        },
      ],
      primaryPanels: [
        {
          id: TEST_CENTER_PRIMARY_PANEL_ID,
          modeId: 'ide',
          label: '测试文件',
          order: options.panelOrder ?? 40,
          render: (context) => <TestCenterPanel context={context} store={store} />,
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
    },
  });
}

export const testCenterPlugin = createTestCenterPlugin();
