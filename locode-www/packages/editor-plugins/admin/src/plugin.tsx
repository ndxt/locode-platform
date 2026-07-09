import { defineEditorPlugin, type WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import { ArrowLeft, LayoutGrid, UserRoundCog } from 'lucide-react';
import { parseAdminHostInvokeRequest } from './admin-host';
import { createAdminHostAdapterRegistry } from './admin-host-adapter';
import { listAdminPageModules, getAdminPageModule } from './admin-page-modules';
import { AdminWorkbenchView } from './components/AdminWorkbenchView';
import {
  ADMIN_DEFAULT_VIEW_ID,
  ADMIN_NAVIGATION_GROUPS,
  findAdminNavigationItem,
} from './admin-navigation';
import { canAccessAdminView, getAdminViewPermissionDenialReason } from './admin-permissions';
import type { AdminNavigationGroup, AdminViewId, CreateAdminPluginOptions } from './types';
import './styles/admin.css';
import './styles/admin-block.css';

const ADMIN_MY_APPLICATIONS_VIEW_ID = 'admin.myApplications';
const ADMIN_PERSONAL_SETTINGS_VIEW_ID = 'admin.personalSettings';

function getAdminGroupActivityOrder(groupId: string, index: number): number {
  if (groupId === 'resource') {
    return 2;
  }
  return index + 10;
}

export function getVisibleAdminNavigationGroups(
  groups: readonly AdminNavigationGroup[],
  tenantRole: string | undefined,
): AdminNavigationGroup[] {
  const role = tenantRole?.trim() ?? '';
  return groups.filter((group) => {
    if (group.id === 'department') {
      return role === 'orgAdmin';
    }
    if (group.id === 'application' || group.id === 'tenant') {
      return role === 'tenantOwner' || role === 'tenantAdmin';
    }
    return true;
  });
}

function createAdminWorkbenchViewContribution(
  pageModule: NonNullable<ReturnType<typeof getAdminPageModule>>,
  order: number,
  runtimeContext: CreateAdminPluginOptions['runtimeContext'],
): WorkbenchViewContribution {
  const item = findAdminNavigationItem(pageModule.viewId);
  return {
    id: pageModule.viewId,
    modeId: 'admin',
    order,
    label: pageModule.label,
    ...(item?.icon ? { icon: item.icon } : {}),
    render: (context) => (
      <AdminWorkbenchView
        viewId={pageModule.viewId}
        pluginContext={context}
        runtimeContext={runtimeContext}
      />
    ),
  };
}

export function createAdminPlugin(options: CreateAdminPluginOptions = {}) {
  const runtimeContext = options.runtimeContext ?? {};
  const visibleNavigationGroups = getVisibleAdminNavigationGroups(
    ADMIN_NAVIGATION_GROUPS,
    runtimeContext.tenantRole,
  );
  const hostAdapterRegistry = createAdminHostAdapterRegistry({
    runtimeContext,
    adapters: options.hostAdapters ?? [],
  });
  const adminViewContributions: WorkbenchViewContribution[] = [
    getAdminPageModule(ADMIN_MY_APPLICATIONS_VIEW_ID),
    getAdminPageModule(ADMIN_PERSONAL_SETTINGS_VIEW_ID),
  ]
    .filter((pageModule): pageModule is NonNullable<typeof pageModule> => Boolean(pageModule))
    .map((pageModule) =>
      createAdminWorkbenchViewContribution(
        pageModule,
        pageModule.viewId === ADMIN_MY_APPLICATIONS_VIEW_ID ? 1 : 100,
        runtimeContext,
      ),
    )
    .concat(
      listAdminPageModules().map((pageModule, index) =>
        createAdminWorkbenchViewContribution(pageModule, index + 10, runtimeContext),
      ),
    );

  return defineEditorPlugin({
    id: 'admin',
    name: 'Admin Workspace',
    version: '0.1.0',
    contributes: {
      activityBarItems: [
        {
          id: 'admin.entry',
          order: 0,
          label: '我的应用',
          icon: LayoutGrid,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'admin',
            viewId: ADMIN_MY_APPLICATIONS_VIEW_ID,
            label: '我的应用',
          },
        },
        {
          id: 'admin.myApplications',
          modeId: 'admin',
          order: 1,
          active: true,
          label: '我的应用',
          icon: LayoutGrid,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'admin',
            viewId: ADMIN_MY_APPLICATIONS_VIEW_ID,
            label: '我的应用',
          },
        },
        ...visibleNavigationGroups.map((group, index) => ({
          id: `admin.group.${group.id}`,
          modeId: 'admin',
          order: getAdminGroupActivityOrder(group.id, index),
          label: group.label,
          icon: group.icon,
          section: 'main' as const,
          relatedViewIds: group.items.map((item) => item.id),
          target: {
            type: 'workbenchMode' as const,
            modeId: 'admin',
            viewId: group.items[0]?.id ?? ADMIN_DEFAULT_VIEW_ID,
            label: group.items[0]?.label ?? group.label,
          },
        })),
        {
          id: 'admin.backToIde',
          modeId: 'admin',
          order: 0,
          label: '返回设计器',
          icon: ArrowLeft,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'ide',
            panelId: 'search',
          },
        },
        {
          id: 'admin.personalSettings',
          modeId: 'admin',
          order: 13,
          label: '个人设置',
          icon: UserRoundCog,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'admin',
            viewId: ADMIN_PERSONAL_SETTINGS_VIEW_ID,
            label: '个人设置',
          },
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
            if (
              !canAccessAdminView(
                pageModule.viewId,
                runtimeContext.topUnit,
                runtimeContext.tenantRole,
              )
            ) {
              return {
                opened: false,
                reason:
                  getAdminViewPermissionDenialReason(pageModule.viewId) ?? '您暂无权限访问该页面',
              };
            }
            const adminViewId = pageModule.viewId as AdminViewId;
            return context.commands?.execute('workbench.enterMode', {
              modeId: 'admin',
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
            if (
              !canAccessAdminView(
                parsed.pageModule.viewId,
                runtimeContext.topUnit,
                runtimeContext.tenantRole,
              )
            ) {
              return {
                ok: false,
                reason:
                  getAdminViewPermissionDenialReason(parsed.pageModule.viewId) ??
                  '您暂无权限访问该页面',
              };
            }
            return hostAdapterRegistry.invoke(parsed.request, parsed.pageModule);
          },
        },
      ],
    },
  });
}

export const adminPlugin = createAdminPlugin();
