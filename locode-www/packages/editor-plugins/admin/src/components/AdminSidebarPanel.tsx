import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Shield } from 'lucide-react';
import { getPluginCommandAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import type { AdminViewId } from '../types';
import {
  ADMIN_DEFAULT_VIEW_ID,
  ADMIN_NAVIGATION_GROUPS,
  ADMIN_VIEW_LABELS,
} from './admin-navigation';

interface AdminSidebarPanelProps {
  context: SidebarTabRenderContext;
}

export function AdminSidebarPanel({ context }: AdminSidebarPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [activeViewId, setActiveViewId] = useState<AdminViewId>(ADMIN_DEFAULT_VIEW_ID);
  const openedDefaultRef = useRef(false);

  const openView = useCallback(
    (viewId: AdminViewId) => {
      setActiveViewId(viewId);
      void commandAccess?.execute('workbench.openView', {
        viewId,
        label: ADMIN_VIEW_LABELS[viewId],
      });
    },
    [commandAccess],
  );

  const returnToIde = useCallback(() => {
    void commandAccess?.execute('workbench.enterMode', {
      modeId: 'ide',
      panelId: 'search',
    });
  }, [commandAccess]);

  useEffect(() => {
    if (openedDefaultRef.current || !commandAccess?.canExecute()) {
      return;
    }
    openedDefaultRef.current = true;
    openView(ADMIN_DEFAULT_VIEW_ID);
  }, [commandAccess, openView]);

  return (
    <div className="admin-sidebar">
      <div className="admin-sidebar__header">
        <div className="admin-sidebar__brand-icon">
          <Shield size={18} />
        </div>
        <div>
          <div className="admin-sidebar__brand-title">后台管理</div>
          <div className="admin-sidebar__brand-subtitle">治理业务独立于设计器</div>
        </div>
      </div>

      <button type="button" className="admin-sidebar__return" onClick={returnToIde}>
        <ArrowLeft size={15} />
        返回设计器
      </button>

      <nav className="admin-sidebar__nav" aria-label="后台管理功能导航">
        {ADMIN_NAVIGATION_GROUPS.map((group) => {
          const GroupIcon = group.icon;
          return (
            <section key={group.id} className="admin-sidebar__group">
              <div className="admin-sidebar__group-title">
                <GroupIcon size={15} />
                {group.label}
              </div>
              <div className="admin-sidebar__group-items">
                {group.items.map((item) => {
                  const ItemIcon = item.icon;
                  const active = item.id === activeViewId;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      className={`admin-sidebar__nav-item ${
                        active ? 'admin-sidebar__nav-item--active' : ''
                      }`}
                      onClick={() => openView(item.id)}
                    >
                      <span className="admin-sidebar__nav-icon">
                        <ItemIcon size={15} />
                      </span>
                      <span className="admin-sidebar__nav-label">{item.label}</span>
                    </button>
                  );
                })}
              </div>
            </section>
          );
        })}
      </nav>
    </div>
  );
}
