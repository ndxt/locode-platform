import React from 'react';
import { defineEditorPlugin, type ActivityBarItemIconProps } from '@shenbi/editor-plugin-api';
import { Users } from 'lucide-react';
import { MEMBER_COMMAND_IDS } from './host';
import { useOptionalConnection } from './core/connection-provider';
import type { CreateImPluginContext } from './types';

function formatUnreadBadgeCount(count: number): string {
  return count > 99 ? '99+' : String(count);
}

function ProjectMembersIcon(props: ActivityBarItemIconProps) {
  const connection = useOptionalConnection();
  const unreadCount = Math.max(0, Number(connection?.totalUnread) || 0);

  return (
    <span className="relative inline-flex">
      <Users {...props} />
      {unreadCount > 0 ? (
        <span
          className="absolute -right-2 -top-1 min-w-[16px] rounded-full bg-[#ff4d4f] px-1 text-center text-[10px] font-semibold leading-4 text-white shadow-sm"
          aria-label={`未读消息 ${unreadCount}`}
        >
          {formatUnreadBadgeCount(unreadCount)}
        </span>
      ) : null}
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
          label: '项目组员',
          icon: ProjectMembersIcon,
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
