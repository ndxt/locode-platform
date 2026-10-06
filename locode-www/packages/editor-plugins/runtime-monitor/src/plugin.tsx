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
import { RuntimeSystemLogsView } from './RuntimeSystemLogsView';
import './styles.css';

export function createRuntimeMonitorPlugin() {
  return defineEditorPlugin({
    id: 'shenbi.plugin.runtime-monitor',
    name: 'Runtime Monitor',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: RUNTIME_MONITOR_PANEL_ID,
          label: '运行与监控',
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
          label: '运行与监控',
          render: (context) => <RuntimeMonitorSidebar context={context} />,
        },
      ],
      workbenchViews: [
        {
          id: RUNTIME_API_LOGS_VIEW_ID,
          modeId: 'ide',
          label: '接口日志',
          icon: ScrollText,
          render: (context) => (
            <RuntimeApiLogsView key={context.backend?.applicationId} context={context} />
          ),
        },
        {
          id: RUNTIME_SYSTEM_LOGS_VIEW_ID,
          modeId: 'ide',
          label: '系统日志',
          icon: FileText,
          render: (context) => (
            <RuntimeSystemLogsView key={context.backend?.applicationId} context={context} />
          ),
        },
      ],
    },
  });
}
