import { useCallback, useEffect, useMemo, useRef, useSyncExternalStore } from 'react';
import { GitBranch } from 'lucide-react';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type SidebarTabRenderContext,
} from '@shenbi/editor-plugin-api';
import { WorkbenchNavigation } from '@shenbi/editor-ui/workbench-navigation';
import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import {
  VERSION_NAVIGATION_ITEMS,
  type VersionNavigation,
  type VersionSection,
} from './version-navigation';

export function VersionSidebar({
  context,
  navigation,
}: {
  context: SidebarTabRenderContext;
  navigation: VersionNavigation;
}) {
  useCurrentLocale();
  const pluginContext = context.environment.pluginContext;
  const commands = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const section = useSyncExternalStore(navigation.subscribe, navigation.getSnapshot);
  const openedDefault = useRef(false);
  const openSection = useCallback(
    async (next: VersionSection) => {
      if (!commands?.canExecute()) return;
      const previous = navigation.getSnapshot();
      navigation.select(next);
      try {
        await commands.execute('workbench.openView', {
          viewId: 'project-version',
          label: i18n.t('version.viewLabel', { ns: 'pluginAppSettings' }),
        });
      } catch (failure) {
        if (navigation.getSnapshot() === next) navigation.select(previous);
        if (pluginContext)
          getPluginFeedbackAccess(pluginContext).notifications?.error?.(
            failure instanceof Error
              ? failure.message
              : i18n.t('feedback.operationFailed', { ns: 'pluginAppSettings' }),
          );
      }
    },
    [commands, navigation, pluginContext],
  );

  useEffect(() => {
    if (openedDefault.current || !commands?.canExecute()) return;
    openedDefault.current = true;
    if (context.file?.type !== 'project-version') void openSection(navigation.getSnapshot());
  }, [commands, context.file?.type, navigation, openSection]);

  return (
    <WorkbenchNavigation
      title={i18n.t('version.viewLabel', { ns: 'pluginAppSettings' })}
      subtitle={i18n.t('version.navigation.subtitle', { ns: 'pluginAppSettings' })}
      icon={GitBranch}
      items={VERSION_NAVIGATION_ITEMS}
      activeId={section}
      onSelect={(next) => void openSection(next)}
    />
  );
}
