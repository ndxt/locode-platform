import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { Building2, KeyRound, Menu, UserCog, Users } from 'lucide-react';
import { MenuManagementView } from './components/MenuManagementView';
import { PermissionPlaceholderView } from './components/PermissionPlaceholderView';
import { PermissionSidebarPanel } from './components/PermissionSidebarPanel';
import { PermissionGrantMatrixView } from './components/grant/PermissionGrantMatrixView';
import { RoleManagementView } from './components/role/RoleManagementView';
import './styles/permission.css';

export const permissionPlugin = defineEditorPlugin({
  id: 'permission',
  name: 'Permission Center',
  version: '0.1.0',
  contributes: {
    activityBarItems: [
      {
        id: 'permission',
        order: 38,
        label: '权限管理',
        icon: UserCog,
        section: 'main',
        target: { type: 'panel', panelId: 'permission' },
      },
    ],
    primaryPanels: [
      {
        id: 'permission',
        label: '权限中心',
        render: (context) => <PermissionSidebarPanel context={context} />,
      },
    ],
    workbenchViews: [
      {
        id: 'permission.menu',
        order: 10,
        label: '菜单配置',
        icon: Menu,
        render: (context) => <MenuManagementView context={context} />,
      },
      {
        id: 'permission.role',
        order: 20,
        label: '角色管理',
        icon: UserCog,
        render: (context) => <RoleManagementView context={context} />,
      },
      {
        id: 'permission.grant',
        order: 30,
        label: '权限管理',
        icon: KeyRound,
        render: (context) => <PermissionGrantMatrixView context={context} />,
      },
      {
        id: 'permission.org',
        order: 40,
        label: '机构管理',
        icon: Building2,
        render: () => (
          <PermissionPlaceholderView
            icon={Building2}
            title="机构管理"
            description="组织机构树、部门资料和层级授权将在后续版本接入。"
          />
        ),
      },
      {
        id: 'permission.user',
        order: 50,
        label: '人员管理',
        icon: Users,
        render: () => (
          <PermissionPlaceholderView
            icon={Users}
            title="人员管理"
            description="人员档案、账号状态和角色分配将在后续版本接入。"
          />
        ),
      },
    ],
  },
});

export function createPermissionPlugin() {
  return permissionPlugin;
}
