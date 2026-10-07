import { i18n } from './i18n';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { Activity, FileText, ScrollText } from 'lucide-react';
import {
  RUNTIME_API_LOGS_VIEW_ID,
  RUNTIME_MONITOR_ITEMS,
  RUNTIME_MONITOR_PANEL_ID,
  RUNTIME_SYSTEM_LOGS_VIEW_ID,
} from './constants';
import { RuntimeMonitorSidebar } from './RuntimeMonitorSidebar';
import { RuntimeApiLogsView } from './RuntimeApiLogsView';
import { FileApiLogsView } from './FileApiLogsView';
import { RuntimeSystemLogsView } from './RuntimeSystemLogsView';
import './styles.css';

export function createRuntimeMonitorPlugin() {
  return defineEditorPlugin({
    id: 'shenbi.plugin.runtime-monitor',
    get name() {
      return i18n.t('pluginName', { ns: 'pluginRuntimeMonitor' });
    },
    version: '0.1.0',
    contributes: {
      bottomPanelTabs: [
        {
          id: 'output',
          fileTypes: ['api'],
          get label() {
            return i18n.t('console.output', { ns: 'editorUi' });
          },
          render: (context) => <FileApiLogsView context={context} />,
        },
      ],
      activityBarItems: [
        {
          id: RUNTIME_MONITOR_PANEL_ID,
          get label() {
            return i18n.t('navigation.runtime', { ns: 'pluginRuntimeMonitor' });
          },
          icon: Activity,
          order: 100,
          section: 'main',
          target: { type: 'panel', panelId: RUNTIME_MONITOR_PANEL_ID },
          relatedViewIds: RUNTIME_MONITOR_ITEMS.map((item) => item.id),
        },
      ],
      primaryPanels: [
        {
          id: RUNTIME_MONITOR_PANEL_ID,
          modeId: 'ide',
          get label() {
            return i18n.t('navigation.runtime', { ns: 'pluginRuntimeMonitor' });
          },
          render: (context) => <RuntimeMonitorSidebar context={context} />,
        },
      ],
      workbenchViews: [
        {
          id: RUNTIME_API_LOGS_VIEW_ID,
          useViewLabelForTab: true,
          modeId: 'ide',
          get label() {
            return i18n.t('logs.api', { ns: 'pluginRuntimeMonitor' });
          },
          icon: ScrollText,
          render: (context) => (
            <RuntimeApiLogsView key={context.backend?.applicationId} context={context} />
          ),
        },
        {
          id: RUNTIME_SYSTEM_LOGS_VIEW_ID,
          useViewLabelForTab: true,
          modeId: 'ide',
          get label() {
            return i18n.t('logs.system', { ns: 'pluginRuntimeMonitor' });
          },
          icon: FileText,
          render: (context) => (
            <RuntimeSystemLogsView key={context.backend?.applicationId} context={context} />
          ),
        },
      ],
    },
  });
}
