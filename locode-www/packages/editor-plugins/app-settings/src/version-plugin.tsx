import { i18n } from './i18n';
import { defineEditorPlugin, type WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import { BookOpen, GitBranch } from 'lucide-react';
import { VersionWorkbenchView } from './VersionWorkbenchView';
import { FileVersionPanel } from './FileVersionPanel';
import { FILE_VERSION_PANEL_ID } from './file-version-commands';
import { FlowReleasePanel } from './FlowReleasePanel';
import { FLOW_RELEASE_PANEL_ID } from './flow-release-commands';
import { VersionSidebar } from './VersionSidebar';
import { PROJECT_KNOWLEDGE_VIEW_ID, VERSION_NAVIGATION_ITEMS } from './version-navigation';
import { KnowledgeSubmissionWorkbench } from './KnowledgeSubmissionWorkbench';
import { SUBMISSION_COMMANDS, submissionText } from './specialty-submission';
import { saveSubmissionPreview } from './submission-preview';
export const PROJECT_VERSION_PANEL_ID = 'project-version';
export function createProjectVersionPlugin() {
  return defineEditorPlugin({
    id: 'project-version',
    get name() {
      return i18n.t('version.pluginName', { ns: 'pluginAppSettings' });
    },
    version: '0.1.0',
    contributes: {
      commands: [
        {
          id: SUBMISSION_COMMANDS.preview,
          get title() {
            return submissionText('saveDraftItems');
          },
          execute: saveSubmissionPreview,
        },
      ],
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
          relatedViewIds: [
            ...VERSION_NAVIGATION_ITEMS.map((item) => item.viewId),
            PROJECT_KNOWLEDGE_VIEW_ID,
          ],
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
      workbenchViews: [
        ...VERSION_NAVIGATION_ITEMS.map(
          (item, index): WorkbenchViewContribution => ({
            id: item.viewId,
            keepAlive: true,
            consolePolicy: 'close-on-enter',
            useViewLabelForTab: true,
            get label() {
              return item.label;
            },
            icon: item.icon,
            order: 95 + index,
            render: (context, tab) => (
              <VersionWorkbenchView
                key={`${context.backend?.applicationId}:${item.id}`}
                pluginContext={context}
                section={item.id}
                active={tab.active ?? true}
                initialTemplateId={
                  item.id === 'import' && typeof tab.params?.templateId === 'string'
                    ? tab.params.templateId
                    : undefined
                }
                initialPreparedSource={
                  item.id === 'import' &&
                  tab.params?.preparedSource &&
                  typeof tab.params.preparedSource === 'object'
                    ? (tab.params.preparedSource as Record<string, unknown>)
                    : undefined
                }
              />
            ),
          }),
        ),
        {
          id: PROJECT_KNOWLEDGE_VIEW_ID,
          get label() {
            return submissionText('workspace');
          },
          icon: BookOpen,
          order: 99,
          keepAlive: true,
          useViewLabelForTab: true,
          consolePolicy: 'close-on-enter',
          render: (context, tab) => (
            <KnowledgeSubmissionWorkbench
              key={context.backend?.applicationId}
              context={context}
              tab={tab}
            />
          ),
        },
      ],
    },
  });
}
