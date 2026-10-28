import { WorkbenchNavigation } from '@shenbi/editor-ui/workbench-navigation';
import { i18n } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { Activity } from 'lucide-react';
import { RUNTIME_MONITOR_ITEMS, type RuntimeMonitorViewId } from './constants';

export function RuntimeMonitorSidebar({ context }: { context: SidebarTabRenderContext }) {
  useCurrentLocale();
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
            error instanceof Error
              ? error.message
              : i18n.t('errors.openView', { ns: 'pluginRuntimeMonitor' }),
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
    <WorkbenchNavigation
      title={i18n.t('navigation.runtime', { ns: 'pluginRuntimeMonitor' })}
      subtitle={i18n.t('navigation.subtitle', { ns: 'pluginRuntimeMonitor' })}
      icon={Activity}
      items={RUNTIME_MONITOR_ITEMS}
      activeId={activeViewId}
      onSelect={(viewId) => void openView(viewId)}
    />
  );
}
