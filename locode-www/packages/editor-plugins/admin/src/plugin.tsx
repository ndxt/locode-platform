import { defineEditorPlugin, type WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import { ArrowLeft, Shield } from 'lucide-react';
import { AdminPlaceholderView } from './components/AdminPlaceholderView';
import { AdminSidebarPanel } from './components/AdminSidebarPanel';
import {
  ADMIN_DEFAULT_VIEW_ID,
  ADMIN_NAVIGATION_GROUPS,
  ADMIN_VIEW_LABELS,
} from './components/admin-navigation';
import type { AdminViewId } from './types';
import './styles/admin.css';

const adminViewContributions: WorkbenchViewContribution[] = ADMIN_NAVIGATION_GROUPS.flatMap((group) =>
  group.items.map((item, index) => ({
    id: item.id,
    modeId: 'admin',
    order: index + 10,
    label: item.label,
    icon: item.icon,
    render: () => <AdminPlaceholderView viewId={item.id} />,
  })),
);

export const adminPlugin = defineEditorPlugin({
  id: 'admin',
  name: 'Admin Workspace',
  version: '0.1.0',
  contributes: {
    activityBarItems: [
      {
        id: 'admin.entry',
        order: 8,
        label: '后台管理',
        icon: Shield,
        section: 'main',
        target: {
          type: 'workbenchMode',
          modeId: 'admin',
          panelId: 'admin',
          viewId: ADMIN_DEFAULT_VIEW_ID,
          label: ADMIN_VIEW_LABELS[ADMIN_DEFAULT_VIEW_ID],
        },
      },
      {
        id: 'admin.backToIde',
        modeId: 'admin',
        order: 1,
        label: '返回设计器',
        icon: ArrowLeft,
        section: 'bottom',
        target: {
          type: 'workbenchMode',
          modeId: 'ide',
          panelId: 'search',
        },
      },
    ],
    primaryPanels: [
      {
        id: 'admin',
        modeId: 'admin',
        label: '后台管理',
        allowOverflow: false,
        render: (context) => <AdminSidebarPanel context={context} />,
      },
    ],
    workbenchViews: adminViewContributions,
    commands: [
      {
        id: 'admin.openView',
        title: 'Open Admin View',
        category: 'Admin',
        description: 'Open an admin workspace view by id.',
        execute: (context, payload) => {
          const record = payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
          const viewId = (record as { viewId?: unknown }).viewId;
          if (typeof viewId !== 'string' || !(viewId in ADMIN_VIEW_LABELS)) {
            return { opened: false };
          }
          const adminViewId = viewId as AdminViewId;
          return context.commands?.execute('workbench.enterMode', {
            modeId: 'admin',
            panelId: 'admin',
            viewId: adminViewId,
            label: ADMIN_VIEW_LABELS[adminViewId],
          });
        },
      },
    ],
  },
});

export function createAdminPlugin() {
  return adminPlugin;
}
