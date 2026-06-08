import { useCallback, useEffect, useMemo, useState } from 'react';
import { getPluginCommandAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import type { AdminViewId, AdminHostRuntimeContext } from '../types';
import {
  ADMIN_DEFAULT_VIEW_ID,
  ADMIN_NAVIGATION_GROUPS,
  findAdminNavigationGroupByViewId,
  findAdminNavigationItem,
  isAdminViewId,
} from '../admin-navigation';
import { canAccessAdminView } from '../admin-permissions';

interface AdminSidebarPanelProps {
  context: SidebarTabRenderContext;
  runtimeContext?: AdminHostRuntimeContext | undefined;
}

export function AdminSidebarPanel({ context, runtimeContext }: AdminSidebarPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const currentAdminViewId = isAdminViewId(context.file?.type) ? context.file.type : undefined;
  const [fallbackActiveViewId, setFallbackActiveViewId] =
    useState<AdminViewId>(ADMIN_DEFAULT_VIEW_ID);
  const activeViewId = currentAdminViewId ?? fallbackActiveViewId;
  const allGroups = useMemo(
    () =>
      ADMIN_NAVIGATION_GROUPS.map((group) => ({
        ...group,
        items: group.items.filter((item) =>
          canAccessAdminView(item.id, runtimeContext?.topUnit, runtimeContext?.tenantRole),
        ),
      })),
    [runtimeContext?.topUnit, runtimeContext?.tenantRole],
  );
  const activeGroup = findAdminNavigationGroupByViewId(activeViewId) ?? allGroups[0];
  // Refetch active group from filtered groups if it's the same view
  const filteredActiveGroup =
    allGroups.find((g) => g.items.some((item) => item.id === activeViewId)) ?? activeGroup;
  const ActiveGroupIcon = filteredActiveGroup?.icon;

  const openView = useCallback(
    async (viewId: AdminViewId) => {
      setFallbackActiveViewId(viewId);
      const result = await commandAccess?.execute('workbench.openView', {
        viewId,
        label: findAdminNavigationItem(viewId)?.label ?? viewId,
        activate: true,
      });
      if (result === undefined && commandAccess?.canExecute()) {
        await commandAccess.execute('workbench.openPrimaryPanel', {
          panelId: 'admin',
        });
      }
    },
    [commandAccess],
  );

  useEffect(() => {
    if (currentAdminViewId) {
      setFallbackActiveViewId(currentAdminViewId);
      return;
    }
    if (!commandAccess?.canExecute()) {
      return;
    }
    const firstAccessible = allGroups[0]?.items[0]?.id ?? ADMIN_DEFAULT_VIEW_ID;
    openView(firstAccessible);
  }, [commandAccess, currentAdminViewId, openView, allGroups]);

  return (
    <div className="admin-sidebar">
      <div className="admin-sidebar__content">
        <div className="admin-sidebar__brand">
          <div className="admin-sidebar__brand-icon">
            {ActiveGroupIcon ? <ActiveGroupIcon size={18} /> : null}
          </div>
          <div>
            <div className="admin-sidebar__brand-title">
              {filteredActiveGroup?.label ?? '后台管理'}
            </div>
            <div className="admin-sidebar__brand-subtitle">治理业务独立于设计器</div>
          </div>
        </div>

        <nav className="admin-sidebar__nav" aria-label="后台管理功能导航">
          {filteredActiveGroup ? (
            <div className="admin-sidebar__group-items">
              {filteredActiveGroup.items.map((item) => {
                const ItemIcon = item.icon;
                const active = item.id === activeViewId;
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
          ) : null}
        </nav>
      </div>
    </div>
  );
}
