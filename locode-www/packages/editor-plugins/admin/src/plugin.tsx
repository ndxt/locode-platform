import { defineEditorPlugin, type WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import { ArrowLeft, LayoutDashboard } from 'lucide-react';
import { parseAdminHostInvokeRequest } from './admin-host';
import {
  createAdminHostAdapterRegistry,
  type AdminHostAdapter,
  type AdminHostRuntimeContext,
} from './admin-host-adapter';
import { createMockAdminHostAdapter } from './admin-mock-host';
import { listAdminPageModules, getAdminPageModule } from './admin-page-modules';
import { AdminSidebarPanel } from './components/AdminSidebarPanel';
import { AdminWorkbenchView } from './components/AdminWorkbenchView';
import {
  ADMIN_DEFAULT_VIEW_ID,
  ADMIN_NAVIGATION_GROUPS,
  ADMIN_VIEW_LABELS,
  findAdminNavigationItem,
} from './components/admin-navigation';
import type { AdminViewId } from './types';
import './styles/admin.css';

export interface CreateAdminPluginOptions {
  hostAdapters?: AdminHostAdapter[] | undefined;
  useMockHostAdapter?: boolean | undefined;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

const adminViewContributions: WorkbenchViewContribution[] = listAdminPageModules().map(
  (pageModule, index) => {
    const item = findAdminNavigationItem(pageModule.viewId);
    return {
      id: pageModule.viewId,
      modeId: 'admin',
      order: index + 10,
      label: pageModule.label,
      ...(item?.icon ? { icon: item.icon } : {}),
      render: (context, tab) => (
        <AdminWorkbenchView viewId={pageModule.viewId} pluginContext={context} tab={tab} />
      ),
    };
  },
);

export function createAdminPlugin(options: CreateAdminPluginOptions = {}) {
  const hostAdapterRegistry = createAdminHostAdapterRegistry({
    runtimeContext: options.runtimeContext,
    adapters: [
      ...(options.hostAdapters ?? []),
      ...(options.useMockHostAdapter === false ? [] : [createMockAdminHostAdapter()]),
    ],
  });

  return defineEditorPlugin({
    id: 'admin',
    name: 'Admin Workspace',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: 'admin.entry',
          order: 8,
          label: '后台管理',
          icon: LayoutDashboard,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'admin',
            panelId: 'admin',
            viewId: ADMIN_DEFAULT_VIEW_ID,
            label: ADMIN_VIEW_LABELS[ADMIN_DEFAULT_VIEW_ID],
          },
        },
        ...ADMIN_NAVIGATION_GROUPS.map((group, index) => ({
          id: `admin.group.${group.id}`,
          modeId: 'admin',
          order: index + 1,
          active: group.items.some((item) => item.id === ADMIN_DEFAULT_VIEW_ID),
          label: group.label,
          icon: group.icon,
          section: 'main' as const,
          target: {
            type: 'workbenchMode' as const,
            modeId: 'admin',
            panelId: 'admin',
            viewId: group.items[0]?.id ?? ADMIN_DEFAULT_VIEW_ID,
            label: group.items[0]?.label ?? group.label,
          },
        })),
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
            const record =
              payload && typeof payload === 'object' && !Array.isArray(payload) ? payload : {};
            const viewId = (record as { viewId?: unknown }).viewId;
            const pageModule = getAdminPageModule(viewId);
            if (!pageModule) {
              return { opened: false };
            }
            const adminViewId = pageModule.viewId as AdminViewId;
            return context.commands?.execute('workbench.enterMode', {
              modeId: 'admin',
              panelId: 'admin',
              viewId: adminViewId,
              label: pageModule.label,
            });
          },
        },
        {
          id: 'admin.invoke',
          title: 'Invoke Admin Host Action',
          category: 'Admin',
          description:
            'Bridge admin pages to IDE host commands. Business handlers are provided by host adapters.',
          execute: (_context, payload) => {
            const parsed = parseAdminHostInvokeRequest(payload);
            if (!parsed.ok) {
              return { ok: false, reason: parsed.reason };
            }
            return hostAdapterRegistry.invoke(parsed.request, parsed.pageModule);
          },
        },
      ],
    },
  });
}

export const adminPlugin = createAdminPlugin();
