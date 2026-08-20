import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Button, Tabs, Tooltip, message as antdMessage } from 'antd';
import {
  getPluginCommandAccess,
  getPluginFeedbackAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import { Plus } from 'lucide-react';
import type {
  PermissionMenuItem,
  PermissionRole,
  PermissionRoleDataScope,
  PermissionRoleUserGrant,
} from '../../types';
import { refreshDataScopeOptions, usePermissionState } from '../permission-state';
import { ResizableSplitPane } from '@shenbi/editor-ui';
import { RoleApiDataPermissionTab } from './RoleApiDataPermissionTab';
import { RoleBasicInfoTab, roleToMemberGrants, type RoleBasicInfoTabRef } from './RoleBasicInfoTab';
import {
  executeCreatePermissionRoleCommand,
  executeDeletePermissionRoleCommand,
  executePermissionRoleHostCommand,
  executeSavePermissionRoleApiDataPermissionsCommand,
  executeSavePermissionRoleMembersCommand,
  executeSavePermissionRoleMenuPermissionsCommand,
  executeUpdatePermissionRoleCommand,
  PERMISSION_ROLE_COMMAND_IDS,
  type PermissionRoleCommandId,
  type PermissionRoleCommandResultMap,
} from './role-host-commands';
import { RoleListPanel, type RoleListEditValues } from './RoleListPanel';
import { RoleMenuPermissionTab } from './RoleMenuPermissionTab';
import { filterDisplayableMenuTree } from './role-utils';

interface RoleManagementViewProps {
  context: PluginContext;
}

type RoleTabKey = 'users' | 'menu' | 'api-data';

function getErrorMessage(error: unknown): string {
  return error instanceof Error ? error.message : '操作失败。';
}

export function RoleManagementView({ context }: RoleManagementViewProps) {
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const commandAccess = useMemo(() => getPluginCommandAccess(context), [context]);
  const {
    roles,
    users,
    menus,
    apiResources,
    dataScopeOptions,
    dataScopeOptionsError,
    menuRoleGrants,
    apiGrants,
    dataScopes,
  } = usePermissionState(context);
  const [selectedRoleId, setSelectedRoleId] = useState(() => roles[0]?.id ?? '');
  const [activeTab, setActiveTab] = useState<RoleTabKey>('users');
  const roleUserTabRef = useRef<RoleBasicInfoTabRef>(null);
  const selectedRole = useMemo(
    () => roles.find((role) => role.id === selectedRoleId) ?? roles[0],
    [roles, selectedRoleId],
  );
  const selectedMemberGrants = useMemo(
    () => (selectedRole ? roleToMemberGrants(selectedRole) : []),
    [selectedRole],
  );
  const displayMenus = useMemo(() => filterDisplayableMenuTree(menus), [menus]);

  const handleRetryDataScopeOptions = useCallback(() => {
    void refreshDataScopeOptions(context, true).catch((error: unknown) => {
      void antdMessage.error(getErrorMessage(error));
    });
  }, [context]);

  const handleOpenDataScopeDefinition = useCallback(() => {
    void commandAccess?.execute('workbench.openView', {
      viewId: 'permission.dataScope',
      label: '数据范围',
    });
  }, [commandAccess]);

  useEffect(() => {
    if (selectedRoleId && roles.some((role) => role.id === selectedRoleId)) {
      return;
    }
    setSelectedRoleId(roles[0]?.id ?? '');
  }, [roles, selectedRoleId]);

  const notifySuccess = useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.success) {
        feedbackAccess.notifications.success(message);
        return;
      }
      void antdMessage.success(message);
    },
    [feedbackAccess],
  );

  const notifyWarning = useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.warning) {
        feedbackAccess.notifications.warning(message);
        return;
      }
      void antdMessage.warning(message);
    },
    [feedbackAccess],
  );

  const runRoleCommand = useCallback(
    async <TCommandId extends PermissionRoleCommandId>(
      commandId: TCommandId,
      payload: unknown,
      fallback: () => PermissionRoleCommandResultMap[TCommandId],
    ): Promise<PermissionRoleCommandResultMap[TCommandId]> =>
      executePermissionRoleHostCommand(context.commands?.execute, commandId, payload, fallback),
    [context.commands?.execute],
  );

  const handleSaveMemberGrants = useCallback(
    async (memberGrants: PermissionRoleUserGrant[]) => {
      if (!selectedRole) {
        return;
      }
      try {
        await runRoleCommand(
          PERMISSION_ROLE_COMMAND_IDS.saveMembers,
          { roleId: selectedRole.id, memberGrants },
          () =>
            executeSavePermissionRoleMembersCommand({
              roleId: selectedRole.id,
              memberGrants,
            }),
        );
      } catch (error) {
        notifyWarning(getErrorMessage(error));
      }
    },
    [notifyWarning, runRoleCommand, selectedRole],
  );

  const validateRoleValues = useCallback(
    (values: RoleListEditValues, currentRoleId?: string) => {
      const name = values.name.trim();
      const code = values.code.trim();
      if (!name) {
        notifyWarning('请输入角色名称。');
        return null;
      }
      if (!code) {
        notifyWarning('请输入角色编码。');
        return null;
      }
      if (roles.some((role) => role.id !== currentRoleId && role.code === code)) {
        notifyWarning('角色编码已存在。');
        return null;
      }
      return {
        name,
        code,
        description: values.description.trim(),
      };
    },
    [notifyWarning, roles],
  );

  const handleCreateRole = useCallback(
    async (values: RoleListEditValues) => {
      const validated = validateRoleValues(values);
      if (!validated) {
        return false;
      }
      try {
        const nextRole = await runRoleCommand(PERMISSION_ROLE_COMMAND_IDS.create, validated, () =>
          executeCreatePermissionRoleCommand(validated),
        );
        setSelectedRoleId(nextRole.id);
        setActiveTab('users');
        notifySuccess(`已新增「${nextRole.name}」。`);
        return true;
      } catch (error) {
        notifyWarning(getErrorMessage(error));
        return false;
      }
    },
    [notifySuccess, notifyWarning, runRoleCommand, validateRoleValues],
  );

  const handleUpdateRole = useCallback(
    async (role: PermissionRole, values: RoleListEditValues) => {
      const validated = validateRoleValues(values, role.id);
      if (!validated) {
        return false;
      }
      try {
        const nextRole = await runRoleCommand(
          PERMISSION_ROLE_COMMAND_IDS.update,
          { roleId: role.id, values: validated },
          () => executeUpdatePermissionRoleCommand({ roleId: role.id, values: validated }),
        );
        notifySuccess(`已保存「${nextRole.name}」。`);
        return true;
      } catch (error) {
        notifyWarning(getErrorMessage(error));
        return false;
      }
    },
    [notifySuccess, notifyWarning, runRoleCommand, validateRoleValues],
  );

  const handleDeleteRole = useCallback(
    async (role: PermissionRole) => {
      try {
        const nextSelectedRoleId =
          selectedRoleId === role.id ? (roles.find((item) => item.id !== role.id)?.id ?? '') : '';
        await runRoleCommand(PERMISSION_ROLE_COMMAND_IDS.delete, { roleId: role.id }, () =>
          executeDeletePermissionRoleCommand({ roleId: role.id }),
        );
        if (nextSelectedRoleId) {
          setSelectedRoleId(nextSelectedRoleId);
        }
        notifySuccess(`已删除「${role.name}」。`);
      } catch (error) {
        notifyWarning(getErrorMessage(error));
      }
    },
    [notifySuccess, notifyWarning, roles, runRoleCommand, selectedRoleId],
  );

  const handleSaveMenuPermission = useCallback(
    async (menuIds: string[]) => {
      if (!selectedRole) {
        return;
      }
      try {
        await runRoleCommand(
          PERMISSION_ROLE_COMMAND_IDS.saveMenuPermissions,
          { roleId: selectedRole.id, menuIds },
          () =>
            executeSavePermissionRoleMenuPermissionsCommand({
              roleId: selectedRole.id,
              menuIds,
            }),
        );
        notifySuccess(`已保存「${selectedRole.name}」菜单权限。`);
      } catch (error) {
        notifyWarning(getErrorMessage(error));
      }
    },
    [notifySuccess, notifyWarning, runRoleCommand, selectedRole],
  );

  const handleSaveApiDataPermission = useCallback(
    async (apiIds: string[], nextScopes: PermissionRoleDataScope[]) => {
      if (!selectedRole) {
        return;
      }
      try {
        await runRoleCommand(
          PERMISSION_ROLE_COMMAND_IDS.saveApiDataPermissions,
          { roleId: selectedRole.id, apiIds, dataScopes: nextScopes },
          () =>
            executeSavePermissionRoleApiDataPermissionsCommand({
              roleId: selectedRole.id,
              apiIds,
              dataScopes: nextScopes,
            }),
        );
        notifySuccess(`已保存「${selectedRole.name}」接口数据权限。`);
      } catch (error) {
        notifyWarning(getErrorMessage(error));
      }
    },
    [notifySuccess, notifyWarning, runRoleCommand, selectedRole],
  );

  return (
    <section className="permission-page permission-menu-page">
      <ResizableSplitPane
        defaultLeftWidth={600}
        left={
          <RoleListPanel
            roles={roles}
            selectedRoleId={selectedRole?.id ?? ''}
            onSelect={(roleId) => {
              setSelectedRoleId(roleId);
            }}
            onCreate={handleCreateRole}
            onUpdate={handleUpdateRole}
            onConfirmDelete={handleDeleteRole}
          />
        }
        right={
          <div className="permission-menu-detail">
            <div className="permission-menu-detail__summary">
              {selectedRole ? (
                <div className="permission-menu-detail__summary-main">
                  <div className="permission-menu-detail__summary-title">
                    <span>{selectedRole.name || '新建角色'}</span>
                    {selectedRole.description ? (
                      <small className="permission-role-summary__description">
                        {selectedRole.description}
                      </small>
                    ) : null}
                  </div>
                </div>
              ) : (
                <span className="permission-menu-detail__summary-empty">暂无角色</span>
              )}
            </div>
            <Tabs
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as RoleTabKey)}
              tabBarExtraContent={
                activeTab === 'users' && selectedRole ? (
                  <div className="permission-role-tabs__actions">
                    <Tooltip title="新增成员">
                      <Button
                        size="small"
                        className="permission-action--primary"
                        icon={<Plus size={14} />}
                        aria-label="新增成员"
                        onClick={() => roleUserTabRef.current?.startAddMember()}
                      />
                    </Tooltip>
                  </div>
                ) : null
              }
              items={[
                {
                  key: 'users',
                  label: '角色用户',
                  children: selectedRole ? (
                    <RoleBasicInfoTab
                      ref={roleUserTabRef}
                      memberGrants={selectedMemberGrants}
                      users={users}
                      memberEditing
                      onMemberGrantsChange={handleSaveMemberGrants}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无角色配置。</div>
                  ),
                },
                {
                  key: 'menu',
                  label: '菜单权限',
                  children: selectedRole ? (
                    <RoleMenuPermissionTab
                      role={selectedRole}
                      menus={displayMenus}
                      grants={menuRoleGrants}
                      onSave={handleSaveMenuPermission}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无角色配置。</div>
                  ),
                },
                {
                  key: 'api-data',
                  label: '接口数据权限',
                  children: selectedRole ? (
                    <RoleApiDataPermissionTab
                      context={context}
                      role={selectedRole}
                      apiResources={apiResources}
                      apiGrants={apiGrants}
                      dataScopes={dataScopes}
                      dataScopeOptions={dataScopeOptions}
                      dataScopeOptionsError={dataScopeOptionsError}
                      onRetryDataScopeOptions={handleRetryDataScopeOptions}
                      onOpenDataScopeDefinition={handleOpenDataScopeDefinition}
                      onSave={handleSaveApiDataPermission}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无角色配置。</div>
                  ),
                },
              ]}
            />
          </div>
        }
      />
    </section>
  );
}
