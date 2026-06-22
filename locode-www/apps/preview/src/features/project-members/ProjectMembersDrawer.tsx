import React from 'react';
import {
  App,
  Avatar,
  Button,
  Drawer,
  Empty,
  List,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
} from 'antd';
import { UserPlus, X } from 'lucide-react';
import type { PluginContext } from '@shenbi/editor-plugin-api';
import { getPluginCommandAccess, getPluginFeedbackAccess } from '@shenbi/editor-plugin-api';
import { LOCODE_ADMIN_USER_COMMAND_IDS } from '../admin/user-admin-host';
import {
  LOCODE_PROJECT_MEMBER_COMMAND_IDS,
  type LocodeProjectMemberRow,
} from './project-members-host';
import './style.css';

interface ProjectMembersDrawerProps {
  open: boolean;
  onClose: () => void;
  pluginContext: PluginContext;
  applicationId?: string | undefined;
}

interface ProjectMemberUserOption {
  label: string;
  value: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function pickString(record: Record<string, unknown>, key: string): string {
  const value = record[key];
  return typeof value === 'string' ? value : value == null ? '' : String(value);
}

function extractRows(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return value.filter((item): item is Record<string, unknown> => isRecord(item));
  }
  if (!isRecord(value)) {
    return [];
  }
  const candidates = [value.objList, value.rows, value.list, value.data];
  for (const candidate of candidates) {
    if (Array.isArray(candidate)) {
      return candidate.filter((item): item is Record<string, unknown> => isRecord(item));
    }
  }
  return [];
}

function normalizeMemberRows(value: unknown): LocodeProjectMemberRow[] {
  return extractRows(value).map((row) => ({
    userCode: pickString(row, 'userCode'),
    userName: pickString(row, 'userName'),
    roleCode: pickString(row, 'roleCode'),
    authDesc: pickString(row, 'authDesc'),
  }));
}

function normalizeUserOptions(
  value: unknown,
  disabledValues: Set<string>,
): ProjectMemberUserOption[] {
  return extractRows(value)
    .map((row) => {
      const userCode =
        pickString(row, 'userCode') ||
        pickString(row, 'id') ||
        pickString(row, 'key') ||
        pickString(row, 'value');
      if (!userCode || disabledValues.has(userCode)) {
        return null;
      }
      const userName =
        pickString(row, 'userName') || pickString(row, 'name') || pickString(row, 'label');
      return {
        value: userCode,
        label: userName ? `${userName} (${userCode})` : userCode,
      };
    })
    .filter((item): item is ProjectMemberUserOption => Boolean(item));
}

export function ProjectMembersDrawer({
  open,
  onClose,
  pluginContext,
  applicationId,
}: ProjectMembersDrawerProps) {
  const { message: messageApi } = App.useApp();
  const commandAccess = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const feedbackAccess = React.useMemo(
    () => getPluginFeedbackAccess(pluginContext),
    [pluginContext],
  );
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [members, setMembers] = React.useState<LocodeProjectMemberRow[]>([]);
  const [userOptions, setUserOptions] = React.useState<ProjectMemberUserOption[]>([]);
  const [selectedUserCode, setSelectedUserCode] = React.useState<string | undefined>(undefined);

  const notifyError = React.useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.error) {
        feedbackAccess.notifications.error(message);
        return;
      }
      void messageApi.error(message);
    },
    [feedbackAccess, messageApi],
  );

  const notifySuccess = React.useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.success) {
        feedbackAccess.notifications.success(message);
        return;
      }
      void messageApi.success(message);
    },
    [feedbackAccess, messageApi],
  );

  const executeCommand = React.useCallback(
    async <T,>(commandId: string, payload?: unknown) => {
      if (!commandAccess.canExecute()) {
        throw new Error('宿主命令不可用');
      }
      return (await commandAccess.execute(commandId, payload)) as T;
    },
    [commandAccess],
  );

  const loadMembers = React.useCallback(async () => {
    if (!applicationId) {
      setMembers([]);
      return;
    }
    setLoading(true);
    try {
      const result = await executeCommand<unknown>(LOCODE_PROJECT_MEMBER_COMMAND_IDS.list, {
        applicationId,
      });
      setMembers(normalizeMemberRows(result));
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '项目组员加载失败');
    } finally {
      setLoading(false);
    }
  }, [applicationId, executeCommand, notifyError]);

  const loadUserOptions = React.useCallback(async () => {
    if (!pluginContext.backend?.topUnit) {
      setUserOptions([]);
      return;
    }
    try {
      const result = await executeCommand<unknown>(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
        topUnit: pluginContext.backend.topUnit,
        pageSize: -1,
      });
      setUserOptions(normalizeUserOptions(result, new Set(members.map((item) => item.userCode))));
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '可选成员加载失败');
    }
  }, [executeCommand, members, notifyError, pluginContext.backend?.topUnit]);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    void loadMembers();
  }, [loadMembers, open]);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    void loadUserOptions();
  }, [loadUserOptions, open]);

  const handleAddMember = React.useCallback(async () => {
    if (!applicationId || !selectedUserCode) {
      return;
    }
    setSubmitting(true);
    try {
      await executeCommand(LOCODE_PROJECT_MEMBER_COMMAND_IDS.add, {
        applicationId,
        userCode: selectedUserCode,
        roleCode: 'developer',
      });
      notifySuccess('添加成功');
      setSelectedUserCode(undefined);
      await loadMembers();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '添加失败');
    } finally {
      setSubmitting(false);
    }
  }, [applicationId, executeCommand, loadMembers, notifyError, notifySuccess, selectedUserCode]);

  const handleRemoveMember = React.useCallback(
    async (userCode: string) => {
      if (!applicationId || !userCode) {
        return;
      }
      setSubmitting(true);
      try {
        await executeCommand(LOCODE_PROJECT_MEMBER_COMMAND_IDS.remove, {
          applicationId,
          userCode,
        });
        notifySuccess('移除成功');
        await loadMembers();
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '移除失败');
      } finally {
        setSubmitting(false);
      }
    },
    [applicationId, executeCommand, loadMembers, notifyError, notifySuccess],
  );

  return (
    <Drawer
      title="项目组员"
      placement="left"
      width={360}
      open={open}
      onClose={onClose}
      destroyOnHidden
    >
      {!applicationId ? (
        <Empty description="缺少当前项目上下文" />
      ) : loading ? (
        <div className="project-members-drawer__loading">
          <Spin />
        </div>
      ) : members.length === 0 ? (
        <>
          <div className="project-members-drawer__toolbar">
            <Space size={8} wrap className="project-members-drawer__toolbar-inner">
              <Select
                allowClear
                showSearch
                placeholder="选择成员"
                value={selectedUserCode}
                size="small"
                className="project-members-drawer__member-select"
                options={userOptions}
                optionFilterProp="label"
                onChange={(value) => setSelectedUserCode(value)}
              />
              <Button
                type="primary"
                size="small"
                icon={<UserPlus size={14} />}
                loading={submitting}
                disabled={!selectedUserCode}
                onClick={() => void handleAddMember()}
              >
                添加
              </Button>
            </Space>
          </div>
          <Empty description="暂无项目组员" />
        </>
      ) : (
        <>
          <div className="project-members-drawer__toolbar project-members-drawer__toolbar--bordered">
            <Space size={8} wrap className="project-members-drawer__toolbar-inner">
              <Select
                allowClear
                showSearch
                placeholder="选择成员"
                value={selectedUserCode}
                size="small"
                className="project-members-drawer__member-select"
                options={userOptions}
                optionFilterProp="label"
                onChange={(value) => setSelectedUserCode(value)}
              />
              <Button
                type="primary"
                size="small"
                icon={<UserPlus size={14} />}
                loading={submitting}
                disabled={!selectedUserCode}
                onClick={() => void handleAddMember()}
              >
                添加
              </Button>
            </Space>
          </div>
          <List
            className="project-members-drawer__list"
            dataSource={members}
            renderItem={(member, index) => {
              const name = member.userName?.trim() || member.userCode;
              const canRemove = member.roleCode?.toLowerCase() !== 'manager';
              return (
                <List.Item
                  className="project-members-drawer__list-item"
                  actions={[
                    canRemove ? (
                      <Tooltip title="移除成员">
                        <Popconfirm
                          key="remove"
                          title={`确认移除成员 ${name} 吗？`}
                          okText="移除"
                          cancelText="取消"
                          okButtonProps={{ danger: true, loading: submitting }}
                          onConfirm={() => handleRemoveMember(member.userCode)}
                        >
                          <Button
                            type="text"
                            size="small"
                            danger
                            icon={<X size={13} />}
                            loading={submitting}
                          />
                        </Popconfirm>
                      </Tooltip>
                    ) : (
                      <Tag key="manager" color="gold" className="project-members-drawer__tag">
                        管理员
                      </Tag>
                    ),
                  ]}
                >
                  <List.Item.Meta
                    avatar={
                      <Avatar
                        size={24}
                        className={`project-members-drawer__avatar ${index % 2 === 0
                            ? 'project-members-drawer__avatar--blue'
                            : 'project-members-drawer__avatar--teal'
                          }`}
                      >
                        {name.slice(0, 1)}
                      </Avatar>
                    }
                    title={
                      <Space size={6} wrap className="project-members-drawer__title">
                        <span className="project-members-drawer__name">{name}</span>
                        {member.roleCode ? (
                          <Tag className="project-members-drawer__role-tag">{member.roleCode}</Tag>
                        ) : null}
                      </Space>
                    }
                    description={
                      <span className="project-members-drawer__description">
                        {member.authDesc?.trim() || member.userCode}
                      </span>
                    }
                  />
                </List.Item>
              );
            }}
          />
        </>
      )}
    </Drawer>
  );
}
