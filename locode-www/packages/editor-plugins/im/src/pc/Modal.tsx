import React from 'react';
import {
  App,
  Avatar,
  Button,
  Empty,
  Input,
  Modal,
  Popconfirm,
  Select,
  Space,
  Spin,
  Tag,
  Tooltip,
} from 'antd';
import { Search, UserPlus, Users, X } from 'lucide-react';
import Draggable from 'react-draggable';
import { getPluginCommandAccess, getPluginFeedbackAccess } from '@shenbi/editor-plugin-api';
import { Panel } from './Panel';
import type { ChatTarget, Member, MembersModalProps, MemberUserOption } from '../types';
import { MEMBER_COMMAND_IDS } from '../host';
import '../style.css';

const LOCODE_ADMIN_USER_COMMAND_IDS = {
  list: 'locode.admin.user.list',
} as const;

const MEMBER_AVATAR_TONES = [
  'blue',
  'teal',
  'violet',
  'rose',
  'amber',
  'green',
  'cyan',
  'indigo',
] as const;

function getStableToneIndex(value: string, fallback: number): number {
  const source = value.trim();
  if (!source) {
    return fallback % MEMBER_AVATAR_TONES.length;
  }
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) >>> 0;
  }
  return hash % MEMBER_AVATAR_TONES.length;
}

function getMemberAvatarToneClass(member: Member, index: number): string {
  const tone = MEMBER_AVATAR_TONES[getStableToneIndex(member.userCode || member.userName || '', index)];
  return `members__avatar--${tone}`;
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

function normalizeMemberRows(value: unknown): Member[] {
  return extractRows(value).map((row) => ({
    userCode: pickString(row, 'userCode'),
    userName: pickString(row, 'userName'),
    roleCode: pickString(row, 'roleCode'),
    authDesc: pickString(row, 'authDesc'),
  }));
}

function normalizeUserOptions(value: unknown, disabledValues: Set<string>): MemberUserOption[] {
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
    .filter((item): item is MemberUserOption => Boolean(item));
}

function normalizeText(value: string | undefined): string {
  return value?.trim().toLowerCase() || '';
}

function matchesMemberSearch(member: Member, query: string): boolean {
  if (!query) {
    return true;
  }
  const haystack = [
    member.userCode,
    member.userName,
    member.roleCode,
    member.authDesc,
  ]
    .map(normalizeText)
    .join(' ');
  return haystack.includes(query);
}

function getMemberName(member: Member): string {
  return member.userName?.trim() || member.userCode;
}

function getMemberDescription(member: Member): string {
  return member.authDesc?.trim() || member.userCode;
}

export function MembersModal({
  open,
  onClose,
  pluginContext,
  applicationId,
  projectName,
}: MembersModalProps) {
  const { message: messageApi } = App.useApp();
  const commandAccess = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const feedbackAccess = React.useMemo(
    () => getPluginFeedbackAccess(pluginContext),
    [pluginContext],
  );
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [members, setMembers] = React.useState<Member[]>([]);
  const [memberSearchText, setMemberSearchText] = React.useState('');
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = React.useState(false);
  const [userOptions, setUserOptions] = React.useState<MemberUserOption[]>([]);
  const [selectedUserCode, setSelectedUserCode] = React.useState<string | undefined>(undefined);
  const [activeChatTarget, setActiveChatTarget] = React.useState<ChatTarget | undefined>(
    undefined,
  );
  const dragNodeRef = React.useRef<HTMLDivElement>(null);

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
      const result = await executeCommand<unknown>(MEMBER_COMMAND_IDS.list, {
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
      setIsAddMemberModalOpen(false);
      setSelectedUserCode(undefined);
      setMemberSearchText('');
      setActiveChatTarget(undefined);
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
      await executeCommand(MEMBER_COMMAND_IDS.add, {
        applicationId,
        userCode: selectedUserCode,
        roleCode: 'developer',
      });
      notifySuccess('添加成功');
      setSelectedUserCode(undefined);
      setIsAddMemberModalOpen(false);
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
        await executeCommand(MEMBER_COMMAND_IDS.remove, {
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

  const openGroupChat = React.useCallback(() => {
    setActiveChatTarget(undefined);
  }, []);

  const openPrivateChat = React.useCallback((member: Member) => {
    const title = member.userName?.trim() || member.userCode;
    setActiveChatTarget({
      type: 'private',
      id: member.userCode,
      title,
    });
  }, []);

  const filteredMembers = React.useMemo(() => {
    const query = normalizeText(memberSearchText);
    return members.filter((member) => matchesMemberSearch(member, query));
  }, [memberSearchText, members]);

  const leftPane = (
    <div className="members__pane">
      <div className="members__pane-header">
        <div className="members__pane-actions">
          <Input
            allowClear
            size="small"
            placeholder="搜索成员"
            prefix={<Search size={14} />}
            value={memberSearchText}
            className="members__search-input"
            onChange={(event) => setMemberSearchText(event.target.value)}
          />
          <Tooltip title="添加成员">
            <Button
              type="text"
              size="small"
              className="members__add-button"
              icon={<UserPlus size={15} />}
              onClick={() => setIsAddMemberModalOpen(true)}
            />
          </Tooltip>
        </div>
        <Button
          size="small"
          type={activeChatTarget ? 'default' : 'primary'}
          icon={<Users size={14} />}
          className="members__group-chat-button"
          onClick={openGroupChat}
        >
          项目群聊
        </Button>
      </div>

      <div className="members__list">
        {filteredMembers.length === 0 ? (
          <Empty className="members__empty" description="暂无项目组员" />
        ) : (
          filteredMembers.map((member, index) => {
            const name = getMemberName(member);
            const canRemove = member.roleCode?.toLowerCase() !== 'manager';
            const avatarToneClass = getMemberAvatarToneClass(member, index);
            const isCurrentUser = member.userCode === pluginContext.backend?.userCode;
            const isActivePrivateChat =
              activeChatTarget?.type === 'private' && activeChatTarget.id === member.userCode;

            return (
              <div
                key={member.userCode}
                className={`members__list-item ${isActivePrivateChat ? 'members__list-item--active' : ''}`}
              >
                <button
                  type="button"
                  className="members__member-main members__member-main--button"
                  onClick={() => openPrivateChat(member)}
                >
                  <Avatar size={30} className={`members__avatar ${avatarToneClass}`}>
                    {name.slice(0, 1)}
                  </Avatar>
                  <span className="members__member-content">
                    <Space size={6} wrap className="members__title">
                      <span className="members__name">{name}</span>
                      {member.roleCode ? (
                        <Tag className="members__role-tag">{member.roleCode}</Tag>
                      ) : null}
                    </Space>
                    <span className="members__description">{getMemberDescription(member)}</span>
                  </span>
                </button>
                <div className="members__row-actions">
                  {canRemove ? (
                    <Tooltip title="移除成员">
                      <Popconfirm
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
                          className="members__remove-button"
                        />
                      </Popconfirm>
                    </Tooltip>
                  ) : (
                    <Tag color="gold" className="members__tag">
                      管理员
                    </Tag>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </div>
  );

  const rightPane = (
    <Panel
      applicationId={applicationId}
      topUnit={pluginContext.backend?.topUnit}
      currentUserCode={pluginContext.backend?.userCode}
      projectName={projectName}
      members={members}
      activeTarget={activeChatTarget}
      onOpenGroupChat={openGroupChat}
    />
  );

  const modalTitle = (
    <div className="members-modal__title">
      <Users size={16} />
      <span>项目组员</span>
    </div>
  );

  return (
    <>
      <Modal
        centered
        title={modalTitle}
        open={open}
        onCancel={onClose}
        destroyOnHidden
        footer={null}
        width={800}
        mask={false}
        className="members-modal"
        modalRender={(modal) => (
          <Draggable handle=".members-modal__title" nodeRef={dragNodeRef}>
            <div ref={dragNodeRef} className="members-modal__drag-shell">
              {modal}
            </div>
          </Draggable>
        )}
      >
        {!applicationId ? (
          <Empty description="缺少当前项目上下文" />
        ) : loading ? (
          <div className="members__loading">
            <Spin />
          </div>
        ) : (
          <div className="members__layout">
            {leftPane}
            {rightPane}
          </div>
        )}
      </Modal>

      <Modal
        centered
        title="添加成员"
        open={isAddMemberModalOpen}
        onCancel={() => {
          setIsAddMemberModalOpen(false);
          setSelectedUserCode(undefined);
        }}
        onOk={() => void handleAddMember()}
        okText="添加"
        cancelText="取消"
        confirmLoading={submitting}
        okButtonProps={{ disabled: !selectedUserCode }}
        width={360}
        destroyOnHidden
        className="members-add-modal"
      >
        <Space direction="vertical" size={12} className="members-add-modal__body">
          <Select
            allowClear
            showSearch
            placeholder="选择成员"
            value={selectedUserCode}
            className="members-add-modal__select"
            options={userOptions}
            optionFilterProp="label"
            onChange={(value) => setSelectedUserCode(value)}
          />
        </Space>
      </Modal>
    </>
  );
}
