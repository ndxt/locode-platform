import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from './i18n';
import { ActivityBarBadge } from '@shenbi/editor-ui';
import { defineEditorPlugin, type ActivityBarItemIconProps } from '@shenbi/editor-plugin-api';
import { Users } from 'lucide-react';
import { MEMBER_COMMAND_IDS } from './host';
import { useOptionalConnection } from './core/connection-provider';
import type { CreateImPluginContext } from './types';

function ProjectMembersIcon(props: ActivityBarItemIconProps) {
  useCurrentLocale();
  const connection = useOptionalConnection();
  const unreadCount = Math.max(0, Number(connection?.totalUnread) || 0);

  return (
    <span className="relative inline-flex">
      <Users {...props} />
      <ActivityBarBadge
        count={unreadCount}
        ariaLabel={i18n.t('unreadCount', { ns: 'pluginIm', unreadCount: unreadCount })}
      />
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
          get label() {
            return i18n.t('members.activity', { ns: 'pluginIm' });
          },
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
