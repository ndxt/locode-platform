import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { Building2, KeyRound, Menu, UserCog, Users } from 'lucide-react';
import { MenuManagementView } from './components/MenuManagementView';
import { PermissionSidebarPanel } from './components/PermissionSidebarPanel';
import { PermissionGrantMatrixView } from './components/grant/PermissionGrantMatrixView';
import { OrgManagementView } from './components/org/OrgManagementView';
import { RoleManagementView } from './components/role/RoleManagementView';
import { UserManagementView } from './components/user/UserManagementView';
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
        render: (context, tab) => (
          <MenuManagementView
            context={context}
            fileName={tab.fileName}
            fileId={typeof tab.params?.fileId === 'string' ? tab.params.fileId : undefined}
          />
        ),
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
        render: (context) => <OrgManagementView context={context} />,
      },
      {
        id: 'permission.user',
        order: 50,
        label: '人员管理',
        icon: Users,
        render: (context) => <UserManagementView context={context} />,
      },
    ],
  },
});

export function createPermissionPlugin() {
  return permissionPlugin;
}
