import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { Activity } from 'lucide-react';
import { RUNTIME_MONITOR_ITEMS, type RuntimeMonitorViewId } from './constants';

export function RuntimeMonitorSidebar({ context }: { context: SidebarTabRenderContext }) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [activeViewId, setActiveViewId] = useState<RuntimeMonitorViewId>(
    RUNTIME_MONITOR_ITEMS[0].id,
  );
  const openedDefault = useRef(false);
  const currentViewId = RUNTIME_MONITOR_ITEMS.find((item) => item.id === context.file?.type)?.id;
  useEffect(() => {
    if (currentViewId) setActiveViewId(currentViewId);
  }, [currentViewId]);

  const openView = useCallback(
    async (viewId: RuntimeMonitorViewId) => {
      if (!commandAccess?.canExecute()) return;
      try {
        await commandAccess.execute('workbench.openView', {
          viewId,
          label: RUNTIME_MONITOR_ITEMS.find((item) => item.id === viewId)?.label,
        });
        setActiveViewId(viewId);
      } catch (error) {
        if (pluginContext) {
          getPluginFeedbackAccess(pluginContext).notifications?.error?.(
            error instanceof Error ? error.message : '无法打开运行与监控页面',
          );
        }
      }
    },
    [commandAccess, pluginContext],
  );

  useEffect(() => {
    if (openedDefault.current || !commandAccess?.canExecute()) return;
    openedDefault.current = true;
    if (!currentViewId) void openView(RUNTIME_MONITOR_ITEMS[0].id);
  }, [commandAccess, currentViewId, openView]);

  return (
    <div className="runtime-monitor-sidebar">
      <div className="runtime-monitor-sidebar__brand">
        <div className="runtime-monitor-sidebar__brand-icon">
          <Activity size={18} />
        </div>
        <div>
          <div className="runtime-monitor-sidebar__brand-title">运行与监控</div>
          <div className="runtime-monitor-sidebar__brand-subtitle">项目运行、AI 用量与日志</div>
        </div>
      </div>
      <nav className="runtime-monitor-sidebar__nav" aria-label="运行与监控">
        {RUNTIME_MONITOR_ITEMS.map((item) => {
          const Icon = item.icon;
          const active = activeViewId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`runtime-monitor-sidebar__nav-item${active ? ' runtime-monitor-sidebar__nav-item--active' : ''}`}
              aria-current={active ? 'page' : undefined}
              onClick={() => void openView(item.id)}
            >
              <span className="runtime-monitor-sidebar__nav-icon">
                <Icon size={15} />
              </span>
              <span className="runtime-monitor-sidebar__nav-copy">
                <span className="runtime-monitor-sidebar__nav-label">{item.label}</span>
                <span className="runtime-monitor-sidebar__nav-description">{item.description}</span>
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
