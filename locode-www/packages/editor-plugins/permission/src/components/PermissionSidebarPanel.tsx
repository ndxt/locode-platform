import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { getPluginCommandAccess, type SidebarTabRenderContext } from '@shenbi/editor-plugin-api';
import { Building2, KeyRound, Menu, ShieldCheck, UserCog, Users } from 'lucide-react';
import type { PermissionViewId as PermissionCenterViewId } from '../types';

interface PermissionSidebarPanelProps {
  context: SidebarTabRenderContext;
}

interface PermissionNavigationItem {
  id: PermissionCenterViewId;
  label: string;
  description: string;
  icon: typeof Menu;
}

const NAVIGATION_ITEMS: PermissionNavigationItem[] = [
  {
    id: 'permission.menu',
    label: '菜单配置',
    description: '系统菜单、路由和权限配置',
    icon: Menu,
  },
  {
    id: 'permission.role',
    label: '角色管理',
    description: '角色授权与成员范围',
    icon: UserCog,
  },
  {
    id: 'permission.grant',
    label: '权限管理',
    description: '角色与资源授权矩阵',
    icon: KeyRound,
  },
  {
    id: 'permission.org',
    label: '机构管理',
    description: '组织架构与层级关系',
    icon: Building2,
  },
  {
    id: 'permission.user',
    label: '人员管理',
    description: '人员账号与角色分配',
    icon: Users,
  },
];

const VIEW_LABELS: Record<PermissionCenterViewId, string> = {
  'permission.menu': '菜单配置',
  'permission.role': '角色管理',
  'permission.grant': '权限管理',
  'permission.org': '机构管理',
  'permission.user': '人员管理',
};

export function PermissionSidebarPanel({ context }: PermissionSidebarPanelProps) {
  const pluginContext = context.environment.pluginContext;
  const commandAccess = useMemo(
    () => (pluginContext ? getPluginCommandAccess(pluginContext) : undefined),
    [pluginContext],
  );
  const [activeViewId, setActiveViewId] = useState<PermissionCenterViewId>('permission.menu');
  const openedDefaultRef = useRef(false);

  const openView = useCallback(
    (viewId: PermissionCenterViewId) => {
      setActiveViewId(viewId);
      void commandAccess?.execute('workbench.openView', {
        viewId,
        label: VIEW_LABELS[viewId],
      });
    },
    [commandAccess],
  );

  useEffect(() => {
    if (openedDefaultRef.current || !commandAccess?.canExecute()) {
      return;
    }
    openedDefaultRef.current = true;
    void commandAccess.execute('workbench.openView', {
      viewId: 'permission.menu',
      label: VIEW_LABELS['permission.menu'],
    });
  }, [commandAccess]);

  return (
    <div className="permission-sidebar">
      <div className="permission-sidebar__brand">
        <div className="permission-sidebar__brand-icon">
          <ShieldCheck size={18} />
        </div>
        <div>
          <div className="permission-sidebar__brand-title">权限中心</div>
          <div className="permission-sidebar__brand-subtitle">后台资源访问控制</div>
        </div>
      </div>

      <nav className="permission-sidebar__nav" aria-label="权限中心">
        {NAVIGATION_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activeViewId === item.id;
          return (
            <button
              key={item.id}
              type="button"
              className={`permission-sidebar__nav-item ${
                isActive ? 'permission-sidebar__nav-item--active' : ''
              }`}
              onClick={() => openView(item.id)}
            >
              <span className="permission-sidebar__nav-icon">
                <Icon size={15} />
              </span>
              <span className="permission-sidebar__nav-copy">
                <span className="permission-sidebar__nav-label">{item.label}</span>
                <span className="permission-sidebar__nav-description">{item.description}</span>
              </span>
            </button>
          );
        })}
      </nav>
    </div>
  );
}
