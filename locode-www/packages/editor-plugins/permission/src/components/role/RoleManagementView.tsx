import { useCallback, useEffect, useMemo, useState } from 'react';
import { Input, InputNumber, Modal, Select, Tabs, message as antdMessage } from 'antd';
import {
  getPluginFeedbackAccess,
  getPluginStorageAccess,
  type PluginContext,
} from '@shenbi/editor-plugin-api';
import {
  cloneEditablePermissionRoles,
  clonePermissionMenuRoleGrants,
  clonePermissionMenus,
  clonePermissionOrgOptions,
  clonePermissionRoleApiGrants,
  clonePermissionRoleDataScopes,
  INITIAL_PERMISSION_USERS,
} from '../../mock-data';
import type {
  PermissionApiResource,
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
import { loadApiResourcesFromFilesystem } from './api-resource-files';
import { ROLE_STATUS_LABELS, collectMenuIds } from './role-utils';

interface RoleManagementViewProps {
  context: PluginContext;
}

type RoleTabKey = 'basic' | 'menu' | 'api-data';

interface CreateRoleFormValues {
  name: string;
  code: string;
  status: PermissionRole['status'];
  order: number;
  description: string;
  remark: string;
}

function createRoleCodeSuffix(): string {
  return Date.now().toString(36);
}

function createEmptyRoleForm(order: number): CreateRoleFormValues {
  return {
    name: '',
    code: `role_${createRoleCodeSuffix()}`,
    status: 'enabled',
    order,
    description: '',
    remark: '',
  };
}

function createDraftRole(order: number, form?: CreateRoleFormValues): PermissionRole {
  const suffix = Date.now().toString(36);
  return {
    id: `role-new-${suffix}`,
    name: form?.name.trim() || '新建角色',
    code: form?.code.trim() || `role_${suffix}`,
    kind: 'normal',
    status: form?.status ?? 'enabled',
    description: form?.description.trim() ?? '',
    remark: form?.remark.trim() ?? '',
    order: form?.order ?? order,
    userIds: [],
    memberGrants: [],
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
    userIds: draft.memberGrants.map((grant) => grant.userId),
    memberGrants: draft.memberGrants.map((grant) => ({ ...grant })),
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

function replaceRoleDataScopes(
  scopes: PermissionRoleDataScope[],
  roleId: string,
  nextScopes: PermissionRoleDataScope[],
): PermissionRoleDataScope[] {
  return [...scopes.filter((scope) => scope.roleId !== roleId), ...nextScopes];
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
  const storageAccess = useMemo(() => getPluginStorageAccess(context), [context]);
  const [roles, setRoles] = useState<PermissionRole[]>(() => cloneEditablePermissionRoles());
  const [selectedRoleId, setSelectedRoleId] = useState(
    () => cloneEditablePermissionRoles()[0]?.id ?? '',
  );
  const [createRoleOpen, setCreateRoleOpen] = useState(false);
  const [createRoleDraft, setCreateRoleDraft] = useState<CreateRoleFormValues>(() =>
    createEmptyRoleForm(1),
  );
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<RoleTabKey>('basic');
  const [menus] = useState(() => clonePermissionMenus());
  const [apiResources, setApiResources] = useState<PermissionApiResource[]>([]);
  const [apiResourcesLoaded, setApiResourcesLoaded] = useState(false);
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
    const validApiIds = new Set(apiResources.map((resource) => resource.id));
    return (
      apiGrants
        .find((grant) => grant.roleId === selectedRole.id)
        ?.apiIds.filter((apiId) => validApiIds.has(apiId)).length ?? 0
    );
  }, [apiGrants, apiResources, selectedRole]);

  useEffect(() => {
    if (selectedRole) {
      setDraft(roleToForm(selectedRole));
    }
  }, [selectedRole]);

  useEffect(() => {
    let canceled = false;
    setApiResourcesLoaded(false);
    void loadApiResourcesFromFilesystem(storageAccess.filesystem)
      .then((resources) => {
        if (canceled) {
          return;
        }
        setApiResources(resources);
        setApiResourcesLoaded(true);
      })
      .catch(() => {
        if (!canceled) {
          setApiResources([]);
          setApiResourcesLoaded(true);
        }
      });
    return () => {
      canceled = true;
    };
  }, [storageAccess.filesystem]);

  useEffect(() => {
    if (!apiResourcesLoaded) {
      return;
    }
    const validApiIds = new Set(apiResources.map((resource) => resource.id));
    setApiGrants((previous) =>
      previous
        .map((grant) => ({
          ...grant,
          apiIds: grant.apiIds.filter((apiId) => validApiIds.has(apiId)),
        }))
        .filter((grant) => grant.apiIds.length > 0),
    );
    setDataScopes((previous) => previous.filter((scope) => validApiIds.has(scope.apiId)));
  }, [apiResources, apiResourcesLoaded]);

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

  const updateDraft = useCallback((patch: Partial<RoleFormValues>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const openCreateRoleModal = useCallback(() => {
    setCreateRoleDraft(createEmptyRoleForm(roles.length + 1));
    setCreateRoleOpen(true);
  }, [roles.length]);

  const handleCreateRole = useCallback(() => {
    const roleName = createRoleDraft.name.trim();
    const roleCode = createRoleDraft.code.trim();
    if (!roleName) {
      notifyWarning('请输入角色名称。');
      return;
    }
    if (!roleCode) {
      notifyWarning('请输入角色编码。');
      return;
    }
    if (roles.some((role) => role.code === roleCode)) {
      notifyWarning('角色编码已存在。');
      return;
    }
    const nextRole = createDraftRole(roles.length + 1, {
      ...createRoleDraft,
      name: roleName,
      code: roleCode,
    });
    setRoles((previous) => [...previous, nextRole]);
    setSelectedRoleId(nextRole.id);
    setPendingDeleteId(null);
    setActiveTab('basic');
    setCreateRoleOpen(false);
    notifySuccess('已新增角色。');
  }, [createRoleDraft, notifySuccess, notifyWarning, roles]);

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
    (apiIds: string[], nextScopes: PermissionRoleDataScope[]) => {
      if (!selectedRole) {
        return;
      }
      setApiGrants((previous) => upsertRoleApiGrant(previous, selectedRole.id, apiIds));
      setDataScopes((previous) => replaceRoleDataScopes(previous, selectedRole.id, nextScopes));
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
            onCreate={openCreateRoleModal}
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
      <Modal
        title="新增角色"
        open={createRoleOpen}
        width={620}
        okText="创建角色"
        cancelText="取消"
        onOk={handleCreateRole}
        onCancel={() => setCreateRoleOpen(false)}
      >
        <div className="permission-role-create-modal">
          <label className="permission-menu-form__field">
            <span>
              角色名称 <b>*</b>
            </span>
            <Input
              value={createRoleDraft.name}
              placeholder="请输入角色名称"
              onChange={(event) =>
                setCreateRoleDraft((previous) => ({ ...previous, name: event.target.value }))
              }
            />
          </label>
          <label className="permission-menu-form__field">
            <span>
              角色编码 <b>*</b>
            </span>
            <Input
              value={createRoleDraft.code}
              placeholder="请输入角色编码"
              onChange={(event) =>
                setCreateRoleDraft((previous) => ({ ...previous, code: event.target.value }))
              }
            />
          </label>
          <label className="permission-menu-form__field">
            <span>状态</span>
            <Select
              value={createRoleDraft.status}
              options={[
                { label: '启用', value: 'enabled' },
                { label: '停用', value: 'disabled' },
              ]}
              onChange={(status) => setCreateRoleDraft((previous) => ({ ...previous, status }))}
            />
          </label>
          <label className="permission-menu-form__field">
            <span>排序</span>
            <InputNumber
              min={1}
              value={createRoleDraft.order}
              onChange={(order) =>
                setCreateRoleDraft((previous) => ({
                  ...previous,
                  order: Number(order ?? 1),
                }))
              }
            />
          </label>
          <label className="permission-menu-form__field permission-menu-form__field--wide">
            <span>说明</span>
            <Input
              value={createRoleDraft.description}
              placeholder="请输入角色说明"
              onChange={(event) =>
                setCreateRoleDraft((previous) => ({
                  ...previous,
                  description: event.target.value,
                }))
              }
            />
          </label>
          <label className="permission-menu-form__field permission-menu-form__field--wide">
            <span>备注</span>
            <Input.TextArea
              rows={2}
              value={createRoleDraft.remark}
              placeholder="请输入备注"
              onChange={(event) =>
                setCreateRoleDraft((previous) => ({ ...previous, remark: event.target.value }))
              }
            />
          </label>
        </div>
      </Modal>
    </section>
  );
}
