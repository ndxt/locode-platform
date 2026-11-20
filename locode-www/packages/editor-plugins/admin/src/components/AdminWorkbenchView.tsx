import { useCallback, useMemo } from 'react';
import { adminText, useAdminLocale } from '../i18n';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { getAdminPageModule } from '../admin-page-modules';
import { findAdminNavigationGroupByViewId, findAdminNavigationItem } from '../admin-navigation';
import {
  canAccessAdminView,
  getAdminViewPermissionDenialReason,
  getVisibleAdminNavigationGroups,
  isPlatformModelSettings,
} from '../admin-permissions';
import type { AdminHostRuntimeContext, AdminViewId, AdminWorkbenchViewProps } from '../types';
import { AdminApplicationView } from './AdminApplicationView';
import { AdminApkView } from './AdminApkView';
import { AdminAuthorizationView } from './AdminAuthorizationView';
import { AdminCalendarView } from './AdminCalendarView';
import { AdminCurrentTenantView } from './AdminCurrentTenantView';
import { AdminDatabaseView } from './AdminDatabaseView';
import { AdminDictionaryView } from './AdminDictionaryView';
import { AdminDeptUnitView } from './AdminDeptUnitView';
import { AdminDeptUserView } from './AdminDeptUserView';
import { AdminPermissionExpressionView } from './AdminPermissionExpressionView';
import { AdminPersonalSettingsView } from './AdminPersonalSettingsView';
import { AdminSystemLogView } from './AdminSystemLogView';
import { AdminSystemUnitView } from './AdminSystemUnitView';
import { AdminSystemUserView } from './AdminSystemUserView';
import { AdminTenantView } from './AdminTenantView';
import { AdminTenantModelSettingsView } from './AdminTenantModelSettingsView';
import { AdminValidationRuleView } from './AdminValidationRuleView';

export function AdminWorkbenchView({
  viewId,
  pluginContext,
  runtimeContext,
}: AdminWorkbenchViewProps) {
  const locale = useAdminLocale();
  const pageModule = useMemo(() => getAdminPageModule(viewId), [viewId]);
  const commandAccess = useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const activeGroup = findAdminNavigationGroupByViewId(viewId);
  const canAccessCurrentView = useMemo(
    () =>
      !pageModule ||
      canAccessAdminView(pageModule.viewId, runtimeContext?.topUnit, runtimeContext?.tenantRole),
    [pageModule, runtimeContext?.tenantRole, runtimeContext?.topUnit],
  );
  const filteredActiveGroup = useMemo(() => {
    if (!activeGroup) {
      return undefined;
    }
    return getVisibleAdminNavigationGroups(
      [activeGroup],
      runtimeContext?.topUnit,
      runtimeContext?.tenantRole,
    )[0];
  }, [activeGroup, runtimeContext?.tenantRole, runtimeContext?.topUnit]);
  const currentViewDeniedReason = useMemo(() => {
    if (!pageModule || canAccessCurrentView) {
      return undefined;
    }
    return getAdminViewPermissionDenialReason(pageModule.viewId) ?? adminText('accessDenied');
  }, [canAccessCurrentView, pageModule, locale]);
  const ActiveGroupIcon = filteredActiveGroup?.icon;

  const openView = useCallback(
    async (nextViewId: AdminViewId) => {
      await commandAccess?.execute('workbench.openView', {
        viewId: nextViewId,
        label: findAdminNavigationItem(nextViewId)?.label ?? nextViewId,
        activate: true,
      });
    },
    [commandAccess],
  );

  const renderContent = () => {
    if (!pageModule) {
      return null;
    }
    if (!canAccessCurrentView) {
      return (
        <section className="admin-page admin-management-page">
          <div className="admin-catalog-list">
            <div className="admin-section-title">
              <span>{pageModule.label}</span>
            </div>
            <div className="flex flex-1 items-center justify-center px-8 text-center text-sm text-text-muted">
              {currentViewDeniedReason}
            </div>
          </div>
        </section>
      );
    }

    const viewProps = {
      viewId,
      pageModule,
      pluginContext,
      runtimeContext,
    };

    if (viewId === 'admin.myApplications') {
      return <AdminApplicationView {...viewProps} />;
    }

    if (viewId === 'admin.application.authorization') {
      return <AdminAuthorizationView {...viewProps} />;
    }

    if (viewId === 'admin.personalSettings') {
      return <AdminPersonalSettingsView {...viewProps} />;
    }

    if (viewId === 'admin.resource.dictionary') {
      return <AdminDictionaryView {...viewProps} />;
    }

    if (viewId === 'admin.resource.database') {
      return <AdminDatabaseView {...viewProps} />;
    }

    if (viewId === 'admin.system.unit') {
      return <AdminSystemUnitView {...viewProps} />;
    }

    if (viewId === 'admin.system.user') {
      return <AdminSystemUserView {...viewProps} />;
    }

    if (viewId === 'admin.dept.unit') {
      return <AdminDeptUnitView {...viewProps} />;
    }

    if (viewId === 'admin.dept.user') {
      return <AdminDeptUserView {...viewProps} />;
    }

    if (viewId === 'admin.resource.validationRule') {
      return <AdminValidationRuleView {...viewProps} />;
    }

    if (viewId === 'admin.resource.permissionExpression') {
      return <AdminPermissionExpressionView {...viewProps} />;
    }

    if (viewId === 'admin.system.log') {
      return <AdminSystemLogView {...viewProps} />;
    }

    if (viewId === 'admin.system.calendar') {
      return <AdminCalendarView {...viewProps} />;
    }

    if (viewId === 'admin.application.apk') {
      return <AdminApkView {...viewProps} />;
    }

    if (viewId === 'admin.tenant.current') {
      return <AdminCurrentTenantView {...viewProps} />;
    }

    if (viewId === 'admin.tenant.models') {
      const platform = isPlatformModelSettings(runtimeContext);
      return (
        <AdminTenantModelSettingsView
          key={platform ? 'platform' : runtimeContext?.topUnit}
          platform={platform}
          {...viewProps}
        />
      );
    }

    if (viewId === 'admin.tenant') {
      return <AdminTenantView {...viewProps} />;
    }

    return null;
  };

  const content = renderContent();
  if (!filteredActiveGroup) {
    return content;
  }

  return (
    <div className="admin-workbench-view">
      <aside className="admin-sidebar">
        <div className="admin-sidebar__content">
          <div className="admin-sidebar__brand">
            <div className="admin-sidebar__brand-icon">
              {ActiveGroupIcon ? <ActiveGroupIcon size={18} /> : null}
            </div>
            <div>
              <div className="admin-sidebar__brand-title">{filteredActiveGroup.label}</div>
              <div className="admin-sidebar__brand-subtitle">{adminText('governanceSubtitle')}</div>
            </div>
          </div>

          <nav className="admin-sidebar__nav" aria-label={adminText('navigationAria')}>
            <div className="admin-sidebar__group-items">
              {filteredActiveGroup.items.map((item) => {
                const ItemIcon = item.icon;
                const active = item.id === viewId;
                return (
                  <button
                    key={item.id}
                    type="button"
                    className={`admin-sidebar__nav-item ${
                      active ? 'admin-sidebar__nav-item--active' : ''
                    }`}
                    onClick={() => void openView(item.id)}
                  >
                    <span className="admin-sidebar__nav-icon">
                      <ItemIcon size={15} />
                    </span>
                    <span className="admin-sidebar__nav-text">
                      <span className="admin-sidebar__nav-label">{item.label}</span>
                      <span className="admin-sidebar__nav-description">{item.description}</span>
                    </span>
                  </button>
                );
              })}
            </div>
          </nav>
        </div>
      </aside>

      <div className="admin-workbench-view__content">{content}</div>
    </div>
  );
}
