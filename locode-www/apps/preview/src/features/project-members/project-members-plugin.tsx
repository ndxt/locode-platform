import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { Users } from 'lucide-react';
import type { PreviewPluginFactoryContext } from '../../preview-types';
import { LOCODE_PROJECT_MEMBER_COMMAND_IDS } from './project-members-host';

export function createProjectMembersPlugin(context: PreviewPluginFactoryContext) {
  return defineEditorPlugin({
    id: 'preview.project-members',
    name: 'Project Members',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: 'locode.projectMembers',
          label: '项目组员',
          icon: Users,
          order: 56.35,
          section: 'main',
          target: { type: 'action' },
          onClick: () => {
            void context.commands.executeAppCommand(LOCODE_PROJECT_MEMBER_COMMAND_IDS.openDrawer);
          },
        },
      ],
    },
  });
}
