import { useCallback, useMemo } from 'react';
import { getPluginCommandAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import { getAdminPageModule } from '../admin-page-modules';
import {
  findAdminNavigationGroupByViewId,
  findAdminNavigationItem,
} from '../admin-navigation';
import { canAccessAdminView } from '../admin-permissions';
import type { AdminHostRuntimeContext, AdminViewId } from '../types';
import { AdminApplicationView } from './AdminApplicationView';
import { AdminApkView } from './AdminApkView';
import { AdminCalendarView } from './AdminCalendarView';
import { AdminCurrentTenantView } from './AdminCurrentTenantView';
import { AdminDictionaryView } from './AdminDictionaryView';
import { AdminDeptUnitView } from './AdminDeptUnitView';
import { AdminDeptUserView } from './AdminDeptUserView';
import { AdminPermissionExpressionView } from './AdminPermissionExpressionView';
import { AdminPersonalSettingsView } from './AdminPersonalSettingsView';
import { AdminSystemLogView } from './AdminSystemLogView';
import { AdminSystemUnitView } from './AdminSystemUnitView';
import { AdminTenantView } from './AdminTenantView';
import { AdminValidationRuleView } from './AdminValidationRuleView';

interface AdminWorkbenchViewProps {
  viewId: AdminViewId;
  pluginContext: PluginContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

export function AdminWorkbenchView({
  viewId,
  pluginContext,
  runtimeContext,
}: AdminWorkbenchViewProps) {
  const pageModule = useMemo(() => getAdminPageModule(viewId), [viewId]);
  const commandAccess = useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const activeGroup = findAdminNavigationGroupByViewId(viewId);
  const filteredActiveGroup = useMemo(() => {
    if (!activeGroup) {
      return undefined;
    }
    return {
      ...activeGroup,
      items: activeGroup.items.filter((item) =>
        canAccessAdminView(item.id, runtimeContext?.topUnit, runtimeContext?.tenantRole),
      ),
    };
  }, [activeGroup, runtimeContext?.tenantRole, runtimeContext?.topUnit]);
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
    if (viewId === 'admin.myApplications') {
      return pageModule ? (
        <AdminApplicationView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.personalSettings') {
      return pageModule ? (
        <AdminPersonalSettingsView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.resource.dictionary') {
      return pageModule ? (
        <AdminDictionaryView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.system.unit') {
      return pageModule ? (
        <AdminSystemUnitView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.dept.unit') {
      return pageModule ? (
        <AdminDeptUnitView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
      ) : null;
    }

    if (viewId === 'admin.dept.user') {
      return pageModule ? (
        <AdminDeptUserView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
      ) : null;
    }

    if (viewId === 'admin.resource.validationRule') {
      return pageModule ? (
        <AdminValidationRuleView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.resource.permissionExpression') {
      return pageModule ? (
        <AdminPermissionExpressionView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.system.log') {
      return pageModule ? (
        <AdminSystemLogView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.system.calendar') {
      return pageModule ? (
        <AdminCalendarView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
      ) : null;
    }

    if (viewId === 'admin.application.apk') {
      return pageModule ? (
        <AdminApkView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
      ) : null;
    }

    if (viewId === 'admin.tenant.current') {
      return pageModule ? (
        <AdminCurrentTenantView
          viewId={viewId}
          pageModule={pageModule}
          pluginContext={pluginContext}
        />
      ) : null;
    }

    if (viewId === 'admin.tenant') {
      return pageModule ? (
        <AdminTenantView viewId={viewId} pageModule={pageModule} pluginContext={pluginContext} />
      ) : null;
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
              <div className="admin-sidebar__brand-subtitle">治理业务独立于设计器</div>
            </div>
          </div>

          <nav className="admin-sidebar__nav" aria-label="后台管理功能导航">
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
