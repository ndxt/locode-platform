import { useCallback, useEffect, useMemo, useState } from 'react';
import { Tabs, message as antdMessage } from 'antd';
import { getPluginFeedbackAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import {
  cloneEditablePermissionRoles,
  clonePermissionApiResources,
  clonePermissionMenuRoleGrants,
  clonePermissionMenus,
  clonePermissionOrgOptions,
  clonePermissionRoleApiGrants,
  clonePermissionRoleDataScopes,
  INITIAL_PERMISSION_USERS,
} from '../../mock-data';
import type {
  PermissionMenuRoleGrant,
  PermissionRole,
  PermissionRoleApiGrant,
  PermissionRoleDataScope,
} from '../../types';
import { PermissionSplitPane } from '../shared/PermissionSplitPane';
import { RoleApiDataPermissionTab } from './RoleApiDataPermissionTab';
import { RoleBasicInfoTab, roleToForm, type RoleFormValues } from './RoleBasicInfoTab';
import { RoleListPanel } from './RoleListPanel';
import { RoleMenuPermissionTab } from './RoleMenuPermissionTab';
import { ROLE_STATUS_LABELS, collectMenuIds } from './role-utils';

interface RoleManagementViewProps {
  context: PluginContext;
}

type RoleTabKey = 'basic' | 'menu' | 'api-data';

function createDraftRole(order: number): PermissionRole {
  const suffix = Date.now().toString(36);
  return {
    id: `role-new-${suffix}`,
    name: '新建角色',
    code: `role_${suffix}`,
    kind: 'normal',
    status: 'enabled',
    description: '前端 Mock 新建角色。',
    remark: '保存后仅在当前页面生效。',
    order,
    userIds: [],
  };
}

function roleFromForm(base: PermissionRole, draft: RoleFormValues): PermissionRole {
  return {
    ...base,
    name: draft.name.trim(),
    code: draft.code.trim(),
    status: draft.status,
    order: draft.order,
    description: draft.description.trim(),
    remark: draft.remark.trim(),
    userIds: [...draft.userIds],
  };
}

function upsertRoleApiGrant(
  grants: PermissionRoleApiGrant[],
  roleId: string,
  apiIds: string[],
): PermissionRoleApiGrant[] {
  const nextGrant = { roleId, apiIds };
  if (!grants.some((grant) => grant.roleId === roleId)) {
    return [...grants, nextGrant];
  }
  return grants.map((grant) => (grant.roleId === roleId ? nextGrant : grant));
}

function upsertRoleDataScope(
  scopes: PermissionRoleDataScope[],
  nextScope: PermissionRoleDataScope,
): PermissionRoleDataScope[] {
  if (!scopes.some((scope) => scope.roleId === nextScope.roleId)) {
    return [...scopes, nextScope];
  }
  return scopes.map((scope) => (scope.roleId === nextScope.roleId ? nextScope : scope));
}

function updateRoleMenuGrants(
  grants: PermissionMenuRoleGrant[],
  allMenuIds: string[],
  roleId: string,
  selectedMenuIds: string[],
): PermissionMenuRoleGrant[] {
  const selectedMenuIdSet = new Set(selectedMenuIds);
  const grantMap = new Map(grants.map((grant) => [grant.menuId, new Set(grant.roleIds)]));

  for (const menuId of allMenuIds) {
    const roleIds = grantMap.get(menuId) ?? new Set<string>();
    if (selectedMenuIdSet.has(menuId)) {
      roleIds.add(roleId);
    } else {
      roleIds.delete(roleId);
    }
    grantMap.set(menuId, roleIds);
  }

  return [...grantMap.entries()]
    .map(([menuId, roleIds]) => ({ menuId, roleIds: [...roleIds] }))
    .filter((grant) => grant.roleIds.length > 0);
}

function removeRoleFromMenuGrants(
  grants: PermissionMenuRoleGrant[],
  roleId: string,
): PermissionMenuRoleGrant[] {
  return grants
    .map((grant) => ({ ...grant, roleIds: grant.roleIds.filter((id) => id !== roleId) }))
    .filter((grant) => grant.roleIds.length > 0);
}

export function RoleManagementView({ context }: RoleManagementViewProps) {
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const [roles, setRoles] = useState<PermissionRole[]>(() => cloneEditablePermissionRoles());
  const [selectedRoleId, setSelectedRoleId] = useState(
    () => cloneEditablePermissionRoles()[0]?.id ?? '',
  );
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RoleTabKey>('basic');
  const [menus] = useState(() => clonePermissionMenus());
  const [apiResources] = useState(() => clonePermissionApiResources());
  const [orgOptions] = useState(() => clonePermissionOrgOptions());
  const [menuRoleGrants, setMenuRoleGrants] = useState(() => clonePermissionMenuRoleGrants());
  const [apiGrants, setApiGrants] = useState(() => clonePermissionRoleApiGrants());
  const [dataScopes, setDataScopes] = useState(() => clonePermissionRoleDataScopes());
  const selectedRole = useMemo(
    () => roles.find((role) => role.id === selectedRoleId) ?? roles[0],
    [roles, selectedRoleId],
  );
  const [draft, setDraft] = useState<RoleFormValues>(() =>
    selectedRole ? roleToForm(selectedRole) : roleToForm(createDraftRole(1)),
  );
  const allMenuIds = useMemo(() => collectMenuIds(menus), [menus]);
  const selectedRoleMenuCount = useMemo(() => {
    if (!selectedRole) {
      return 0;
    }
    return menuRoleGrants.filter((grant) => grant.roleIds.includes(selectedRole.id)).length;
  }, [menuRoleGrants, selectedRole]);
  const selectedRoleApiCount = useMemo(() => {
    if (!selectedRole) {
      return 0;
    }
    return apiGrants.find((grant) => grant.roleId === selectedRole.id)?.apiIds.length ?? 0;
  }, [apiGrants, selectedRole]);

  useEffect(() => {
    if (selectedRole) {
      setDraft(roleToForm(selectedRole));
    }
  }, [selectedRole]);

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

  const updateDraft = useCallback((patch: Partial<RoleFormValues>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const handleCreateRole = useCallback(() => {
    const nextRole = createDraftRole(roles.length + 1);
    setRoles((previous) => [...previous, nextRole]);
    setSelectedRoleId(nextRole.id);
    setPendingDeleteId(null);
    setActiveTab('basic');
    notifySuccess('已新增角色。');
  }, [notifySuccess, roles.length]);

  const handleDeleteRole = useCallback(
    (role: PermissionRole) => {
      setRoles((previous) => {
        const nextRoles = previous.filter((item) => item.id !== role.id);
        if (selectedRoleId === role.id) {
          setSelectedRoleId(nextRoles[0]?.id ?? '');
        }
        return nextRoles;
      });
      setMenuRoleGrants((previous) => removeRoleFromMenuGrants(previous, role.id));
      setApiGrants((previous) => previous.filter((grant) => grant.roleId !== role.id));
      setDataScopes((previous) => previous.filter((scope) => scope.roleId !== role.id));
      setPendingDeleteId(null);
      notifySuccess(`已删除「${role.name}」。`);
    },
    [notifySuccess, selectedRoleId],
  );

  const handleSaveBasic = useCallback(() => {
    if (!selectedRole) {
      return;
    }
    const nextRole = roleFromForm(selectedRole, draft);
    setRoles((previous) =>
      previous
        .map((role) => (role.id === selectedRole.id ? nextRole : role))
        .sort((a, b) => a.order - b.order),
    );
    notifySuccess(`已保存「${nextRole.name}」基础信息。`);
  }, [draft, notifySuccess, selectedRole]);

  const handleResetBasic = useCallback(() => {
    if (selectedRole) {
      setDraft(roleToForm(selectedRole));
    }
  }, [selectedRole]);

  const handleSaveMenuPermission = useCallback(
    (menuIds: string[]) => {
      if (!selectedRole) {
        return;
      }
      setMenuRoleGrants((previous) =>
        updateRoleMenuGrants(previous, allMenuIds, selectedRole.id, menuIds),
      );
      notifySuccess(`已保存「${selectedRole.name}」菜单权限。`);
    },
    [allMenuIds, notifySuccess, selectedRole],
  );

  const handleSaveApiDataPermission = useCallback(
    (apiIds: string[], dataScope: PermissionRoleDataScope) => {
      if (!selectedRole) {
        return;
      }
      setApiGrants((previous) => upsertRoleApiGrant(previous, selectedRole.id, apiIds));
      setDataScopes((previous) => upsertRoleDataScope(previous, dataScope));
      notifySuccess(`已保存「${selectedRole.name}」接口数据权限。`);
    },
    [notifySuccess, selectedRole],
  );

  return (
    <section className="permission-page permission-menu-page">
      <PermissionSplitPane
        className="permission-role-workspace"
        defaultLeftWidth={420}
        minLeftWidth={320}
        minRightWidth={560}
        resizerLabel="调整角色列表宽度"
        left={
          <RoleListPanel
            roles={roles}
            selectedRoleId={selectedRole?.id ?? ''}
            pendingDeleteId={pendingDeleteId}
            onSelect={(roleId) => {
              setSelectedRoleId(roleId);
              setPendingDeleteId(null);
            }}
            onCreate={handleCreateRole}
            onRequestDelete={setPendingDeleteId}
            onCancelDelete={() => setPendingDeleteId(null)}
            onConfirmDelete={handleDeleteRole}
          />
        }
        right={
          <div className="permission-menu-detail">
            <div className="permission-menu-detail__summary">
              {selectedRole ? (
                <>
                  <div className="permission-menu-detail__summary-main">
                    <div className="permission-menu-detail__summary-title">
                      <span>{selectedRole.name}</span>
                      <span
                        className={`permission-status permission-status--${selectedRole.status}`}
                      >
                        {ROLE_STATUS_LABELS[selectedRole.status]}
                      </span>
                    </div>
                    <div className="permission-menu-detail__summary-note">
                      {selectedRole.description || '暂无说明'}
                    </div>
                  </div>
                  <div className="permission-menu-detail__summary-meta">
                    <span>编码：{selectedRole.code}</span>
                    <span>成员：{selectedRole.userIds.length}</span>
                    <span>菜单：{selectedRoleMenuCount}</span>
                    <span>接口：{selectedRoleApiCount}</span>
                  </div>
                </>
              ) : (
                <span className="permission-menu-detail__summary-empty">暂无角色</span>
              )}
            </div>
            <Tabs
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as RoleTabKey)}
              items={[
                {
                  key: 'basic',
                  label: '基础信息',
                  children: selectedRole ? (
                    <RoleBasicInfoTab
                      draft={draft}
                      users={INITIAL_PERMISSION_USERS}
                      onChange={updateDraft}
                      onSave={handleSaveBasic}
                      onReset={handleResetBasic}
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
                      menus={menus}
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
                      role={selectedRole}
                      apiResources={apiResources}
                      apiGrants={apiGrants}
                      dataScopes={dataScopes}
                      orgOptions={orgOptions}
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
