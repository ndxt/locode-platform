import { defineEditorPlugin, type WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import { ArrowLeft, LayoutGrid, UserRoundCog } from 'lucide-react';
import { parseAdminHostInvokeRequest } from './admin-host';
import {
  createAdminHostAdapterRegistry,
  type AdminHostAdapter,
  type AdminHostRuntimeContext,
} from './admin-host-adapter';
import { createMockAdminHostAdapter } from './admin-mock-host';
import { listAdminPageModules, getAdminPageModule } from './admin-page-modules';
import { AdminSidebarPanel } from './components/AdminSidebarPanel';
import { AdminApplicationView } from './components/AdminApplicationView';
import { AdminApkView } from './components/AdminApkView';
import { AdminCalendarView } from './components/AdminCalendarView';
import { AdminCurrentTenantView } from './components/AdminCurrentTenantView';
import { AdminTenantView } from './components/AdminTenantView';
import { AdminPermissionExpressionView } from './components/AdminPermissionExpressionView';
import { AdminPersonalSettingsView } from './components/AdminPersonalSettingsView';
import { AdminSystemLogView } from './components/AdminSystemLogView';
import { AdminValidationRuleView } from './components/AdminValidationRuleView';
import { AdminWorkbenchView } from './components/AdminWorkbenchView';
import {
  ADMIN_DEFAULT_VIEW_ID,
  ADMIN_NAVIGATION_GROUPS,
  findAdminNavigationItem,
} from './admin-navigation';
import { canAccessAdminView, getAdminViewPermissionDenialReason } from './admin-permissions';
import type { AdminViewId, CreateAdminPluginOptions } from './types';
import './styles/admin.css';

const ADMIN_MY_APPLICATIONS_VIEW_ID = 'admin.myApplications';
const ADMIN_PERSONAL_SETTINGS_VIEW_ID = 'admin.personalSettings';

function getAdminGroupActivityOrder(groupId: string, index: number): number {
  if (groupId === 'resource') {
    return 2;
  }
  return index + 10;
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
      render: (context, tab) =>
        pageModule.viewId === 'admin.resource.validationRule' ? (
          <AdminValidationRuleView
            viewId={pageModule.viewId}
            pageModule={pageModule}
            pluginContext={context}
          />
        ) : pageModule.viewId === 'admin.resource.permissionExpression' ? (
          <AdminPermissionExpressionView
            viewId={pageModule.viewId}
            pageModule={pageModule}
            pluginContext={context}
          />
        ) : pageModule.viewId === 'admin.system.log' ? (
          <AdminSystemLogView
            viewId={pageModule.viewId}
            pageModule={pageModule}
            pluginContext={context}
          />
        ) : pageModule.viewId === 'admin.system.calendar' ? (
          <AdminCalendarView
            viewId={pageModule.viewId}
            pageModule={pageModule}
            pluginContext={context}
          />
        ) : pageModule.viewId === 'admin.application.apk' ? (
          <AdminApkView
            viewId={pageModule.viewId}
            pageModule={pageModule}
            pluginContext={context}
          />
        ) : pageModule.viewId === 'admin.tenant.current' ? (
          <AdminCurrentTenantView
            viewId={pageModule.viewId}
            pageModule={pageModule}
            pluginContext={context}
          />
        ) : pageModule.viewId === 'admin.tenant' ? (
          <AdminTenantView
            viewId={pageModule.viewId}
            pageModule={pageModule}
            pluginContext={context}
          />
        ) : (
          <AdminWorkbenchView viewId={pageModule.viewId} pluginContext={context} tab={tab} />
        ),
    };
  },
);

const adminStandaloneViewContributions: WorkbenchViewContribution[] = [
  {
    id: ADMIN_MY_APPLICATIONS_VIEW_ID,
    modeId: 'admin',
    order: 1,
    label: '我的应用',
    icon: LayoutGrid,
    render: (context) => {
      const pageModule = getAdminPageModule(ADMIN_MY_APPLICATIONS_VIEW_ID);
      return pageModule ? (
        <AdminApplicationView
          viewId={ADMIN_MY_APPLICATIONS_VIEW_ID}
          pageModule={pageModule}
          pluginContext={context}
        />
      ) : null;
    },
  },
  {
    id: ADMIN_PERSONAL_SETTINGS_VIEW_ID,
    modeId: 'admin',
    order: 100,
    label: '个人设置',
    icon: UserRoundCog,
    render: (context) => {
      const pageModule = getAdminPageModule(ADMIN_PERSONAL_SETTINGS_VIEW_ID);
      return pageModule ? (
        <AdminPersonalSettingsView
          viewId={ADMIN_PERSONAL_SETTINGS_VIEW_ID}
          pageModule={pageModule}
          pluginContext={context}
        />
      ) : null;
    },
  },
];

export function createAdminPlugin(options: CreateAdminPluginOptions = {}) {
  const runtimeContext = options.runtimeContext ?? {};
  const hostAdapterRegistry = createAdminHostAdapterRegistry({
    runtimeContext,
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
        ...ADMIN_NAVIGATION_GROUPS.map((group, index) => ({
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
            panelId: 'admin',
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
      primaryPanels: [
        {
          id: 'admin',
          modeId: 'admin',
          label: '后台管理',
          allowOverflow: false,
          render: (context) => (
            <AdminSidebarPanel context={context} runtimeContext={runtimeContext} />
          ),
        },
      ],
      workbenchViews: [...adminStandaloneViewContributions, ...adminViewContributions],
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
