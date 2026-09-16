import { defineEditorPlugin } from '@shenbi/editor-plugin-api';
import { SquareCheck, Menu, UserCog } from 'lucide-react';
import { MenuManagementView } from './components/MenuManagementView';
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
    workbenchViews: [
      {
        id: 'permission.menu',
        order: 10,
        label: '业务模块',
        icon: Menu,
        render: (context, tab) => (
          <MenuManagementView
            key={`${context.backend?.topUnit}:${context.backend?.applicationId}`}
            context={context}
            detailTab={tab.params?.detailTab === 'dataScope' ? 'dataScope' : undefined}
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
        render: (context) => (
          <RoleManagementView
            key={`${context.backend?.topUnit}:${context.backend?.applicationId}`}
            context={context}
          />
        ),
      },
      {
        id: 'permission.grant',
        order: 30,
        label: '权限管理',
        icon: SquareCheck,
        render: (context) => (
          <PermissionGrantMatrixView
            key={`${context.backend?.topUnit}:${context.backend?.applicationId}`}
            context={context}
          />
        ),
      },
    ],
  },
});

export function createPermissionPlugin() {
  return permissionPlugin;
}
