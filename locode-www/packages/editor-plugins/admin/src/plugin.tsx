import { adminText } from './i18n';
import { defineEditorPlugin, type WorkbenchViewContribution } from '@shenbi/editor-plugin-api';
import { LayoutGrid, UserRoundCog } from 'lucide-react';
import { parseAdminHostInvokeRequest } from './admin-host';
import { createAdminHostAdapterRegistry } from './admin-host-adapter';
import { listAdminPageModules, getAdminPageModule } from './admin-page-modules';
import { AdminWorkbenchView } from './components/AdminWorkbenchView';
import {
  ADMIN_DEFAULT_VIEW_ID,
  ADMIN_NAVIGATION_GROUPS,
  findAdminNavigationItem,
} from './admin-navigation';
import {
  canAccessAdminView,
  getAdminViewPermissionDenialReason,
  getVisibleAdminNavigationGroups,
} from './admin-permissions';
import type { AdminViewId, CreateAdminPluginOptions } from './types';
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

function createAdminWorkbenchViewContribution(
  pageModule: NonNullable<ReturnType<typeof getAdminPageModule>>,
  order: number,
  runtimeContext: CreateAdminPluginOptions['runtimeContext'],
): WorkbenchViewContribution {
  const item = findAdminNavigationItem(pageModule.viewId);
  const icon =
    pageModule.viewId === ADMIN_MY_APPLICATIONS_VIEW_ID
      ? LayoutGrid
      : pageModule.viewId === ADMIN_PERSONAL_SETTINGS_VIEW_ID
        ? UserRoundCog
        : item?.icon;
  return {
    id: pageModule.viewId,
    modeId: 'admin',
    order,
    get label() {
      return getAdminPageModule(pageModule.viewId)?.label ?? pageModule.label;
    },
    useViewLabelForTab: true,
    ...(icon ? { icon } : {}),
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
    runtimeContext.topUnit,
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
          id: 'admin.myApplications',
          modeId: 'admin',
          order: 1,
          active: true,
          get label() {
            return adminText('myApplications');
          },
          icon: LayoutGrid,
          section: 'main',
          target: {
            type: 'workbenchMode',
            modeId: 'admin',
            viewId: ADMIN_MY_APPLICATIONS_VIEW_ID,
            get label() {
              return adminText('myApplications');
            },
          },
        },
        ...visibleNavigationGroups.map((group, index) => ({
          id: `admin.group.${group.id}`,
          modeId: 'admin',
          order: getAdminGroupActivityOrder(group.id, index),
          get label() {
            return group.label;
          },
          icon: group.icon,
          section: 'main' as const,
          relatedViewIds: group.items.map((item) => item.id),
          target: {
            type: 'workbenchMode' as const,
            modeId: 'admin',
            viewId: group.items[0]?.id ?? ADMIN_DEFAULT_VIEW_ID,
            get label() {
              return group.items[0]?.label ?? group.label;
            },
          },
        })),
        {
          id: 'admin.personalSettings',
          modeId: 'admin',
          order: 13,
          get label() {
            return adminText('personalSettings');
          },
          icon: UserRoundCog,
          section: 'bottom',
          target: {
            type: 'workbenchMode',
            modeId: 'admin',
            viewId: ADMIN_PERSONAL_SETTINGS_VIEW_ID,
            get label() {
              return adminText('personalSettings');
            },
          },
        },
      ],
      workbenchViews: adminViewContributions,
      commands: [
        {
          id: 'admin.openView',
          get title() {
            return adminText('openAdminView');
          },
          get category() {
            return adminText('adminCategory');
          },
          get description() {
            return adminText('openAdminViewDescription');
          },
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
                  getAdminViewPermissionDenialReason(pageModule.viewId) ??
                  adminText('accessDenied'),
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
          get title() {
            return adminText('invokeAdminHostAction');
          },
          get category() {
            return adminText('adminCategory');
          },
          get description() {
            return adminText('invokeAdminHostActionDescription');
          },
          execute: (_context, payload) => {
            const parsed = parseAdminHostInvokeRequest(payload);
            if (!parsed.ok) {
              return { ok: false, reason: parsed.reason };
            }
            // Page visibility is handled by admin.openView; operation authorization belongs to the backend.
            return hostAdapterRegistry.invoke(parsed.request, parsed.pageModule);
          },
        },
      ],
    },
  });
}

export const adminPlugin = createAdminPlugin();
