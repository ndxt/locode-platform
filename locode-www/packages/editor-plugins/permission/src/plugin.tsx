import {
  defineEditorPlugin,
  getPluginBackendAccess,
  getPluginStorageAccess,
} from '@shenbi/editor-plugin-api';
import { Building2, KeyRound, Menu, ShieldCheck, UserCog, Users } from 'lucide-react';
import {
  MenuManagementView,
  buildPageFileOptions,
  collectPageFileOptionValues,
  loadGeneratedPermissionMenuSyncContext,
  normalizeGeneratedMenuSyncPayload,
  syncGeneratedPermissionMenus,
} from './components/MenuManagementView';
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
    commands: [
      {
        id: 'permission.menu.syncGeneratedMenus',
        title: '同步 AI 生成菜单',
        category: 'Permission',
        description: '将 AI 生成的菜单定义同步到后台 ModuleInfo 和菜单权限接口。',
        execute: async (context, payload) => {
          const rawPageOptions =
            getPluginStorageAccess(context).filesystem?.queryFileOptions?.('page');
          const normalizedPayload = normalizeGeneratedMenuSyncPayload(payload);
          const result = await syncGeneratedPermissionMenus(
            getPluginBackendAccess(context),
            normalizedPayload,
            {
              pageComponentValues: rawPageOptions
                ? collectPageFileOptionValues(rawPageOptions)
                : undefined,
            },
          );
          if (normalizedPayload.openAfterSync) {
            await context.commands?.execute?.('workbench.openView', {
              viewId: 'permission.menu',
              label: '菜单配置',
              params: { refreshKey: Date.now() },
            });
            await context.commands?.execute?.('workbench.openPrimaryPanel', {
              panelId: 'permission',
            });
          }
          return result;
        },
      },
      {
        id: 'permission.menu.getSyncContext',
        title: '读取 AI 菜单同步上下文',
        category: 'Permission',
        description: '读取后台菜单、可授权角色和页面选项，供 AI 同步菜单前确认现状。',
        execute: async (context) => {
          const rawPageOptions =
            getPluginStorageAccess(context).filesystem?.queryFileOptions?.('page');
          return await loadGeneratedPermissionMenuSyncContext(getPluginBackendAccess(context), {
            pageOptions: rawPageOptions ? buildPageFileOptions(rawPageOptions) : undefined,
          });
        },
      },
    ],
    activityBarItems: [
      {
        id: 'permission',
        order: 38,
        label: '权限管理',
        icon: ShieldCheck,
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
            refreshKey={
              typeof tab.params?.refreshKey === 'string' ||
                typeof tab.params?.refreshKey === 'number'
                ? tab.params.refreshKey
                : undefined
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
