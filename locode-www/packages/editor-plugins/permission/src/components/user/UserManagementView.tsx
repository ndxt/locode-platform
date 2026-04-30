import { useCallback, useEffect, useMemo, useState } from 'react';
import { Tabs, message as antdMessage } from 'antd';
import { getPluginFeedbackAccess, type PluginContext } from '@shenbi/editor-plugin-api';
import type { PermissionUser } from '../../types';
import { usePermissionState } from '../permission-state';
import { PermissionSplitPane } from '../shared/PermissionSplitPane';
import { findOrgUnit } from '../org/org-utils';
import { UserListPanel } from './UserListPanel';
import {
  UserBasicInfoTab,
  getUserPrimaryRelation,
  userFromForm,
  userToForm,
  type UserFormValues,
} from './UserBasicInfoTab';
import { UserOrgRelationsTab } from './UserOrgRelationsTab';
import { UserRoleRelationsTab } from './UserRoleRelationsTab';
import { cleanupUserReferences, USER_STATUS_LABELS, USER_TYPE_LABELS } from './user-utils';

interface UserManagementViewProps {
  context: PluginContext;
}

type UserTabKey = 'basic' | 'org' | 'role';

function createUserId(): string {
  return `user-new-${Date.now().toString(36)}`;
}

function getDefaultUserId(users: PermissionUser[]): string {
  return users[0]?.id ?? '';
}

function getDefaultOrgId(user: PermissionUser | undefined, fallbackOrgId: string): string {
  return user?.primaryOrgId ?? fallbackOrgId;
}

function createDraftUser(order: number, fallbackOrgId: string): PermissionUser {
  const suffix = Date.now().toString(36);
  return {
    id: createUserId(),
    name: '新建人员',
    account: `user_${suffix}`,
    org: '未设置机构',
    status: 'active',
    userType: 'normal',
    primaryOrgId: fallbackOrgId,
    phone: '',
    email: '',
    employeeNo: `U${suffix}`,
    order,
    tags: [],
  };
}

function createPrimaryOrgMember(userId: string, draft: UserFormValues, order: number) {
  return {
    id: `org-member-${Date.now().toString(36)}`,
    orgId: draft.primaryOrgId,
    userId,
    duty: draft.duty,
    position: draft.position,
    relation: draft.relation,
    rank: draft.rank,
    order,
    description: '人员主机构关系。',
  };
}

export function UserManagementView({ context }: UserManagementViewProps) {
  const feedbackAccess = useMemo(() => getPluginFeedbackAccess(context), [context]);
  const { users, roles, orgUnits, orgOptions, orgMembers, setUsers, setRoles, setOrgMembers } =
    usePermissionState(context);
  const fallbackOrgId = orgOptions[0]?.id ?? '';
  const [selectedUserId, setSelectedUserId] = useState(() => getDefaultUserId(users));
  const [pendingDeleteId, setPendingDeleteId] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<UserTabKey>('basic');
  const selectedUser = useMemo(
    () => users.find((user) => user.id === selectedUserId) ?? users[0],
    [selectedUserId, users],
  );
  const [draft, setDraft] = useState<UserFormValues>(() =>
    selectedUser
      ? userToForm(selectedUser, orgMembers, getDefaultOrgId(selectedUser, fallbackOrgId))
      : userToForm(createDraftUser(1, fallbackOrgId), [], fallbackOrgId),
  );
  const selectedUserRoles = useMemo(
    () =>
      selectedUser ? roles.filter((role) => role.userIds.includes(selectedUser.id)).length : 0,
    [roles, selectedUser],
  );
  const selectedUserOrgCount = useMemo(
    () =>
      selectedUser ? orgMembers.filter((member) => member.userId === selectedUser.id).length : 0,
    [orgMembers, selectedUser],
  );
  const selectedPrimaryOrgName = useMemo(() => {
    if (!selectedUser?.primaryOrgId) {
      return selectedUser?.org ?? '未设置机构';
    }
    return findOrgUnit(orgUnits, selectedUser.primaryOrgId)?.name ?? selectedUser.org;
  }, [orgUnits, selectedUser]);

  useEffect(() => {
    if (!selectedUser) {
      return;
    }
    setDraft(userToForm(selectedUser, orgMembers, getDefaultOrgId(selectedUser, fallbackOrgId)));
  }, [fallbackOrgId, orgMembers, selectedUser]);

  useEffect(() => {
    if (selectedUserId && users.some((user) => user.id === selectedUserId)) {
      return;
    }
    setSelectedUserId(getDefaultUserId(users));
  }, [selectedUserId, users]);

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

  const updateDraft = useCallback((patch: Partial<UserFormValues>) => {
    setDraft((previous) => ({ ...previous, ...patch }));
  }, []);

  const createUser = useCallback(() => {
    const nextUser = createDraftUser(users.length + 1, fallbackOrgId);
    setUsers((previous) => [...previous, nextUser]);
    setSelectedUserId(nextUser.id);
    setPendingDeleteId(null);
    setActiveTab('basic');
    notifySuccess('已新增人员。');
  }, [fallbackOrgId, notifySuccess, setUsers, users.length]);

  const deleteUser = useCallback(
    (user: PermissionUser) => {
      const cleanup = cleanupUserReferences(user.id, roles, orgMembers);
      setRoles(cleanup.roles);
      setOrgMembers(cleanup.orgMembers);
      setUsers((previous) => previous.filter((item) => item.id !== user.id));
      setPendingDeleteId(null);
      notifySuccess(`已删除「${user.name}」。`);
    },
    [notifySuccess, orgMembers, roles, setOrgMembers, setRoles, setUsers],
  );

  const saveBasic = useCallback(() => {
    if (!selectedUser) {
      return;
    }
    if (!draft.name.trim()) {
      notifyWarning('请输入用户名。');
      return;
    }
    if (!draft.account.trim()) {
      notifyWarning('请输入登录名。');
      return;
    }
    if (
      users.some((user) => user.id !== selectedUser.id && user.account === draft.account.trim())
    ) {
      notifyWarning('登录名已存在。');
      return;
    }
    const orgName =
      orgOptions.find((org) => org.id === draft.primaryOrgId)?.name ?? selectedUser.org;
    const nextUser = {
      ...userFromForm(selectedUser, draft),
      org: orgName,
    };
    setUsers((previous) => previous.map((user) => (user.id === nextUser.id ? nextUser : user)));
    setOrgMembers((previous) => {
      const primaryRelation = getUserPrimaryRelation(selectedUser, previous);
      if (!draft.primaryOrgId) {
        return previous;
      }
      if (!primaryRelation) {
        return [
          ...previous,
          createPrimaryOrgMember(
            selectedUser.id,
            draft,
            previous.filter((member) => member.userId === selectedUser.id).length + 1,
          ),
        ];
      }
      return previous.map((member) =>
        member.id === primaryRelation.id
          ? {
              ...member,
              orgId: draft.primaryOrgId,
              duty: draft.duty,
              position: draft.position,
              relation: draft.relation,
              rank: draft.rank,
              order: draft.order,
            }
          : member,
      );
    });
    notifySuccess(`已保存「${nextUser.name}」基本信息。`);
  }, [
    draft,
    notifySuccess,
    notifyWarning,
    orgOptions,
    selectedUser,
    setOrgMembers,
    setUsers,
    users,
  ]);

  const resetBasic = useCallback(() => {
    if (selectedUser) {
      setDraft(userToForm(selectedUser, orgMembers, getDefaultOrgId(selectedUser, fallbackOrgId)));
    }
  }, [fallbackOrgId, orgMembers, selectedUser]);

  return (
    <section className="permission-page permission-menu-page">
      <PermissionSplitPane
        className="permission-user-workspace"
        defaultLeftWidth={520}
        minLeftWidth={380}
        minRightWidth={620}
        resizerLabel="调整人员列表宽度"
        left={
          <UserListPanel
            users={users}
            orgMembers={orgMembers}
            orgUnits={orgUnits}
            selectedUserId={selectedUser?.id ?? ''}
            pendingDeleteId={pendingDeleteId}
            onSelect={(userId) => {
              setSelectedUserId(userId);
              setPendingDeleteId(null);
            }}
            onCreate={createUser}
            onRequestDelete={setPendingDeleteId}
            onCancelDelete={() => setPendingDeleteId(null)}
            onConfirmDelete={deleteUser}
          />
        }
        right={
          <div className="permission-menu-detail">
            <div className="permission-menu-detail__summary">
              {selectedUser ? (
                <>
                  <div className="permission-menu-detail__summary-main">
                    <div className="permission-menu-detail__summary-title">
                      <span>{selectedUser.name}</span>
                      <span
                        className={`permission-status permission-status--${selectedUser.status}`}
                      >
                        {USER_STATUS_LABELS[selectedUser.status]}
                      </span>
                    </div>
                    <div className="permission-menu-detail__summary-note">
                      {selectedUser.account} · {selectedPrimaryOrgName}
                    </div>
                  </div>
                  <div className="permission-menu-detail__summary-meta">
                    <span>类型：{USER_TYPE_LABELS[selectedUser.userType ?? 'normal']}</span>
                    <span>机构：{selectedUserOrgCount}</span>
                    <span>角色：{selectedUserRoles}</span>
                  </div>
                </>
              ) : (
                <span className="permission-menu-detail__summary-empty">暂无选中人员</span>
              )}
            </div>
            <Tabs
              activeKey={activeTab}
              onChange={(key) => setActiveTab(key as UserTabKey)}
              items={[
                {
                  key: 'basic',
                  label: '人员基本信息',
                  children: selectedUser ? (
                    <UserBasicInfoTab
                      user={selectedUser}
                      draft={draft}
                      orgOptions={orgOptions}
                      onChange={updateDraft}
                      onSave={saveBasic}
                      onReset={resetBasic}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无人员配置。</div>
                  ),
                },
                {
                  key: 'org',
                  label: '人员机构',
                  children: selectedUser ? (
                    <UserOrgRelationsTab
                      user={selectedUser}
                      users={users}
                      orgOptions={orgOptions}
                      members={orgMembers}
                      onChange={setOrgMembers}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无人员配置。</div>
                  ),
                },
                {
                  key: 'role',
                  label: '人员角色',
                  children: selectedUser ? (
                    <UserRoleRelationsTab
                      user={selectedUser}
                      roles={roles}
                      onChangeRoles={setRoles}
                    />
                  ) : (
                    <div className="permission-menu-detail__empty">暂无人员配置。</div>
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
