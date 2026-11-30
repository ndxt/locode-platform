import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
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
  PROJECT_KNOWLEDGE_VIEW_ID,
  VERSION_NAVIGATION_ITEMS,
  type VersionSection,
} from './version-navigation';

export function VersionSidebar({ context }: { context: SidebarTabRenderContext }) {
  useCurrentLocale();
  const pluginContext = context.environment.pluginContext;
  const commands = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [section, setSection] = useState<VersionSection>('git');
  const currentSection =
    context.file?.type === PROJECT_KNOWLEDGE_VIEW_ID
      ? 'releases'
      : VERSION_NAVIGATION_ITEMS.find((item) => item.viewId === context.file?.type)?.id;
  useEffect(() => {
    if (currentSection) setSection(currentSection);
  }, [currentSection]);
  const openedDefault = useRef(false);
  const openSection = useCallback(
    async (next: VersionSection) => {
      if (!commands?.canExecute()) return;
      const item = VERSION_NAVIGATION_ITEMS.find((item) => item.id === next)!;
      try {
        await commands.execute('workbench.openView', {
          viewId: item.viewId,
          label: item.label,
        });
        setSection(next);
      } catch (failure) {
        if (pluginContext)
          getPluginFeedbackAccess(pluginContext).notifications?.error?.(
            failure instanceof Error
              ? failure.message
              : i18n.t('feedback.operationFailed', { ns: 'pluginAppSettings' }),
          );
      }
    },
    [commands, pluginContext],
  );

  useEffect(() => {
    if (openedDefault.current || !commands?.canExecute()) return;
    openedDefault.current = true;
    if (!currentSection) void openSection('git');
  }, [commands, currentSection, openSection]);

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
