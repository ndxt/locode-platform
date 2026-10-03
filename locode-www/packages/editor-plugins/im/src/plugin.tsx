import { ActivityBarBadge } from '@shenbi/editor-ui';
import { defineEditorPlugin, type ActivityBarItemIconProps } from '@shenbi/editor-plugin-api';
import { Users } from 'lucide-react';
import { MEMBER_COMMAND_IDS } from './host';
import { useOptionalConnection } from './core/connection-provider';
import type { CreateImPluginContext } from './types';

function ProjectMembersIcon(props: ActivityBarItemIconProps) {
  const connection = useOptionalConnection();
  const unreadCount = Math.max(0, Number(connection?.totalUnread) || 0);

  return (
    <span className="relative inline-flex">
      <Users {...props} />
      <ActivityBarBadge count={unreadCount} ariaLabel={`未读消息 ${unreadCount}`} />
    </span>
  );
}

export function createImPlugin(context: CreateImPluginContext) {
  return defineEditorPlugin({
    id: 'im',
    name: 'IM',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: 'locode.projectMembers',
          label: '组员交流',
          icon: ProjectMembersIcon,
          order: 0,
          section: 'bottom',
          target: { type: 'action' },
          onClick: () => {
            void context.commands.executeAppCommand(MEMBER_COMMAND_IDS.openModal);
          },
        },
      ],
    },
  });
}
