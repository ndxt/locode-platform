import { AI_USAGE_STATS_VIEW_ID } from '@shenbi/editor-plugin-ai-usage';
import { PROJECT_STATS_OVERVIEW_VIEW_ID } from '@shenbi/editor-plugin-project-stats';
import { BarChart3, FileText, LayoutDashboard, ScrollText } from 'lucide-react';

export const RUNTIME_MONITOR_PANEL_ID = 'runtime-monitor';
export const RUNTIME_API_LOGS_VIEW_ID = 'runtime-monitor.api-logs';
export const RUNTIME_SYSTEM_LOGS_VIEW_ID = 'runtime-monitor.system-logs';

export const RUNTIME_MONITOR_ITEMS = [
  {
    id: PROJECT_STATS_OVERVIEW_VIEW_ID,
    label: '项目统计',
    description: '项目资源、接口运行与开发任务',
    icon: LayoutDashboard,
  },
  {
    id: AI_USAGE_STATS_VIEW_ID,
    label: 'AI 使用统计',
    description: '模型请求统计与请求明细',
    icon: BarChart3,
  },
  {
    id: RUNTIME_API_LOGS_VIEW_ID,
    label: '接口日志',
    description: '当前应用的接口执行记录',
    icon: ScrollText,
  },
  {
    id: RUNTIME_SYSTEM_LOGS_VIEW_ID,
    label: '系统日志',
    description: '当前应用的系统运行日志',
    icon: FileText,
  },
] as const;

export type RuntimeMonitorViewId = (typeof RUNTIME_MONITOR_ITEMS)[number]['id'];
