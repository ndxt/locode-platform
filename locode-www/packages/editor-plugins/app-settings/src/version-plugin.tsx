import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { GitBranch } from 'lucide-react';
import { VersionWorkbenchView } from './VersionWorkbenchView';

export const PROJECT_VERSION_VIEW_ID = 'project-version';

export function createProjectVersionPlugin() {
  return defineEditorPlugin({
    id: 'project-version',
    name: 'Project Version',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: PROJECT_VERSION_VIEW_ID,
          label: '版本与发布（Git）',
          icon: GitBranch,
          order: 95,
          section: 'main',
          target: { type: 'workbenchView', viewId: PROJECT_VERSION_VIEW_ID },
        },
      ],
      workbenchViews: [
        {
          id: PROJECT_VERSION_VIEW_ID,
          label: '版本与发布',
          icon: GitBranch,
          order: 95,
          render: (context) => (
            <VersionWorkbenchView key={context.backend?.applicationId} pluginContext={context} />
          ),
        },
      ],
    },
  });
}
