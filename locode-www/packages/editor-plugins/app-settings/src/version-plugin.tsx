import { i18n } from './i18n';
import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { GitBranch } from 'lucide-react';
import { VersionWorkbenchView } from './VersionWorkbenchView';
import { FileVersionPanel } from './FileVersionPanel';
import { FILE_VERSION_PANEL_ID } from './file-version-commands';
import { FlowReleasePanel } from './FlowReleasePanel';
import { FLOW_RELEASE_PANEL_ID } from './flow-release-commands';
import { VersionSidebar } from './VersionSidebar';
import { VERSION_NAVIGATION_ITEMS } from './version-navigation';
export const PROJECT_VERSION_PANEL_ID = 'project-version';
export function createProjectVersionPlugin() {
  return defineEditorPlugin({
    id: 'project-version',
    get name() {
      return i18n.t('version.pluginName', { ns: 'pluginAppSettings' });
    },
    version: '0.1.0',
    contributes: {
      bottomPanelTabs: [
        {
          id: FILE_VERSION_PANEL_ID,
          get label() {
            return i18n.t('version.fileVersions', { ns: 'pluginAppSettings' });
          },
          order: 100,
          render: (context) => (
            <FileVersionPanel
              key={`${context.environment?.pluginContext?.backend?.applicationId}:${context.file?.id}`}
              context={context}
            />
          ),
        },
        {
          id: FLOW_RELEASE_PANEL_ID,
          get label() {
            return i18n.t('flowRelease.tab', { ns: 'pluginAppSettings' });
          },
          docTypes: ['flow'],
          order: 10,
          render: (context) => (
            <FlowReleasePanel
              key={`${context.environment?.pluginContext?.backend?.applicationId}:${context.file?.id}`}
              context={context}
            />
          ),
        },
      ],
      activityBarItems: [
        {
          id: PROJECT_VERSION_PANEL_ID,
          get label() {
            return i18n.t('version.activityLabel', { ns: 'pluginAppSettings' });
          },
          icon: GitBranch,
          order: 95,
          section: 'main',
          target: { type: 'panel', panelId: PROJECT_VERSION_PANEL_ID },
          relatedViewIds: VERSION_NAVIGATION_ITEMS.map((item) => item.viewId),
        },
      ],
      primaryPanels: [
        {
          id: PROJECT_VERSION_PANEL_ID,
          modeId: 'ide',
          get label() {
            return i18n.t('version.viewLabel', { ns: 'pluginAppSettings' });
          },
          render: (context) => (
            <VersionSidebar
              key={context.environment.pluginContext?.backend?.applicationId}
              context={context}
            />
          ),
        },
      ],
      workbenchViews: VERSION_NAVIGATION_ITEMS.map((item, index) => ({
        id: item.viewId,
        keepAlive: true,
        consolePolicy: 'close-on-enter',
        useViewLabelForTab: true,
        get label() {
          return item.label;
        },
        icon: item.icon,
        order: 95 + index,
        render: (context) => (
          <VersionWorkbenchView
            key={`${context.backend?.applicationId}:${item.id}`}
            pluginContext={context}
            section={item.id}
          />
        ),
      })),
    },
  });
}
