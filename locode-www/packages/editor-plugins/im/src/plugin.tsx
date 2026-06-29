import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { Users } from 'lucide-react';
import { MEMBER_COMMAND_IDS } from './host';
import type { CreateImPluginContext } from './types';

export function createImPlugin(context: CreateImPluginContext) {
  return defineEditorPlugin({
    id: 'im',
    name: 'IM',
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
            void context.commands.executeAppCommand(MEMBER_COMMAND_IDS.openModal);
          },
        },
      ],
    },
  });
}
