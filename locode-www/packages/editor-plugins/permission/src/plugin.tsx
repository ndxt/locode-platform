import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { SquareCheck, Menu, ShieldCheck, UserCog, Database } from 'lucide-react';
import { MenuManagementView } from './components/MenuManagementView';
import { PermissionSidebarPanel } from './components/PermissionSidebarPanel';
import { DataScopeManagementView } from './components/datascope/DataScopeManagementView';
import { PermissionGrantMatrixView } from './components/grant/PermissionGrantMatrixView';
import { RoleManagementView } from './components/role/RoleManagementView';
import { permissionCommands } from './permission-commands';
import './styles/permission.css';

export const permissionPlugin = defineEditorPlugin({
  id: 'permission',
  name: 'Permission Center',
  version: '0.1.0',
  contributes: {
    commands: permissionCommands,
    activityBarItems: [
      {
        id: 'permission',
        order: 38,
        label: '权限管理',
        icon: ShieldCheck,
        section: 'main',
        target: { type: 'panel', panelId: 'permission' },
        relatedFileTypes: ['menu'],
        relatedViewIds: [
          'permission.menu',
          'permission.role',
          'permission.grant',
          'permission.dataScope',
        ],
      },
    ],
    primaryPanels: [
      {
        id: 'permission',
        label: '权限管理',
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
            refreshKey={
              typeof tab.params?.refreshKey === 'string' ||
              typeof tab.params?.refreshKey === 'number'
                ? tab.params.refreshKey
                : undefined
            }
            focusMenuId={typeof tab.params?.menuId === 'string' ? tab.params.menuId : undefined}
            fallbackFocusMenuId={
              typeof tab.params?.parentMenuId === 'string' ? tab.params.parentMenuId : undefined
            }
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
        label: '授权管理',
        icon: SquareCheck,
        render: (context) => <PermissionGrantMatrixView context={context} />,
      },
      {
        id: 'permission.dataScope',
        order: 40,
        label: '数据范围',
        icon: Database,
        render: (context) => <DataScopeManagementView context={context} />,
      },
    ],
  },
});

export function createPermissionPlugin() {
  return permissionPlugin;
}
