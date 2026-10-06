import { i18n } from './i18n';
import { AI_USAGE_STATS_VIEW_ID } from '@shenbi/editor-plugin-ai-usage';
import { PROJECT_STATS_OVERVIEW_VIEW_ID } from '@shenbi/editor-plugin-project-stats';
import { BarChart3, FileText, LayoutDashboard, ScrollText } from 'lucide-react';

export const RUNTIME_MONITOR_PANEL_ID = 'runtime-monitor';
export const RUNTIME_API_LOGS_VIEW_ID = 'runtime-monitor.api-logs';
export const RUNTIME_SYSTEM_LOGS_VIEW_ID = 'runtime-monitor.system-logs';

export const RUNTIME_MONITOR_ITEMS = [
  {
    id: PROJECT_STATS_OVERVIEW_VIEW_ID,
    get label() {
      return i18n.t('navigation.projectStats', { ns: 'pluginRuntimeMonitor' });
    },
    get description() {
      return i18n.t('navigation.projectDescription', { ns: 'pluginRuntimeMonitor' });
    },
    icon: LayoutDashboard,
  },
  {
    id: AI_USAGE_STATS_VIEW_ID,
    get label() {
      return i18n.t('navigation.aiUsage', { ns: 'pluginRuntimeMonitor' });
    },
    get description() {
      return i18n.t('navigation.aiDescription', { ns: 'pluginRuntimeMonitor' });
    },
    icon: BarChart3,
  },
  {
    id: RUNTIME_API_LOGS_VIEW_ID,
    get label() {
      return i18n.t('logs.api', { ns: 'pluginRuntimeMonitor' });
    },
    get description() {
      return i18n.t('navigation.apiDescription', { ns: 'pluginRuntimeMonitor' });
    },
    icon: ScrollText,
  },
  {
    id: RUNTIME_SYSTEM_LOGS_VIEW_ID,
    get label() {
      return i18n.t('logs.system', { ns: 'pluginRuntimeMonitor' });
    },
    get description() {
      return i18n.t('navigation.systemDescription', { ns: 'pluginRuntimeMonitor' });
    },
    icon: FileText,
  },
] as const;

export type RuntimeMonitorViewId = (typeof RUNTIME_MONITOR_ITEMS)[number]['id'];
