import React from 'react';
import {
  App,
  Avatar,
  Button,
  Dropdown,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Spin,
  Tag,
  Tooltip,
  type MenuProps,
} from 'antd';
import { createPortal } from 'react-dom';
import {
  CirclePile,
  LogOut,
  Maximize2,
  MessageCircle,
  MessageCircleMore,
  Minimize2,
  Search,
  Plus,
  Users,
  X,
} from 'lucide-react';
import Draggable from 'react-draggable';
import { getPluginCommandAccess, getPluginFeedbackAccess } from '@shenbi/editor-plugin-api';
import { createApi } from '../core/api';
import { Panel } from './Panel';
import type {
  ChatTarget,
  Group,
  Member,
  MembersModalProps,
  MemberUserOption,
} from '../types';
import { MEMBER_COMMAND_IDS } from '../host';
import '../style.css';

const LOCODE_ADMIN_USER_COMMAND_IDS = {
  list: 'locode.admin.user.list',
} as const;

type DirectoryView = 'members' | 'groups';
type MemberDialogMode = 'add-member' | 'create-group';
type ActionFormValues = {
  groupName?: string | undefined;
  userCodes?: string[] | undefined;
};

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

const PROJECT_MEMBER_CACHE_TTL_MS = 1500;
const projectMembersInflight = new Map<string, Promise<Member[]>>();
const projectMembersCache = new Map<string, { expiresAt: number; value: Member[] }>();
const projectMemberUsersInflight = new Map<string, Promise<MemberUserOption[]>>();
const projectMemberUsersCache = new Map<
  string,
  { expiresAt: number; value: MemberUserOption[] }
>();

async function loadCachedCollection<T>(
  key: string,
  inflight: Map<string, Promise<T>>,
  cache: Map<string, { expiresAt: number; value: T }>,
  loader: () => Promise<T>,
  options?: { force?: boolean },
): Promise<T> {
  const normalizedKey = key.trim();
  if (!normalizedKey) {
    return await loader();
  }
  if (!options?.force) {
    const cached = cache.get(normalizedKey);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.value;
    }
    const activeRequest = inflight.get(normalizedKey);
    if (activeRequest) {
      return await activeRequest;
    }
  }
  const request = loader()
    .then((result) => {
      cache.set(normalizedKey, {
        expiresAt: Date.now() + PROJECT_MEMBER_CACHE_TTL_MS,
        value: result,
      });
      return result;
    })
    .finally(() => {
      if (inflight.get(normalizedKey) === request) {
        inflight.delete(normalizedKey);
      }
    });
  inflight.set(normalizedKey, request);
  return await request;
}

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
  const tone =
    MEMBER_AVATAR_TONES[getStableToneIndex(member.userCode || member.userName || '', index)];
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

function normalizeGroupRows(value: unknown): Group[] {
  return extractRows(value)
    .map((row) => ({
      groupId: pickString(row, 'groupId') || pickString(row, 'id'),
      topUnit: pickString(row, 'topUnit'),
      groupType: pickString(row, 'groupType'),
      groupName: pickString(row, 'groupName') || pickString(row, 'name'),
      creator: pickString(row, 'creator'),
      groupNotice: pickString(row, 'groupNotice'),
    }))
    .filter((group) => Boolean(group.groupId));
}

function normalizeText(value: string | undefined): string {
  return value?.trim().toLowerCase() || '';
}

function matchesMemberSearch(member: Member, query: string): boolean {
  if (!query) {
    return true;
  }
  const haystack = [member.userCode, member.userName, member.roleCode, member.authDesc]
    .map(normalizeText)
    .join(' ');
  return haystack.includes(query);
}

function matchesGroupSearch(group: Group, query: string): boolean {
  if (!query) {
    return true;
  }
  const haystack = [group.groupName, group.groupId, group.groupNotice].map(normalizeText).join(' ');
  return haystack.includes(query);
}

function getMemberName(member: Member): string {
  return member.userName?.trim() || member.userCode;
}

function getMemberDescription(member: Member): string {
  return member.authDesc?.trim() || member.userCode;
}

function getGroupTitle(group: Group, projectName?: string): string {
  return group.groupName?.trim() || projectName?.trim() || group.groupId || '群聊';
}

interface FloatingDialogProps {
  open: boolean;
  title: React.ReactNode;
  width: number;
  height: number;
  top?: number;
  zIndex?: number;
  className?: string | undefined;
  children: React.ReactNode;
  onClose: () => void;
}

function FloatingDialog({
  open,
  title,
  width,
  height,
  zIndex = 1000,
  className,
  children,
  onClose,
}: FloatingDialogProps) {
  const dragNodeRef = React.useRef<HTMLDivElement>(null);
  const [isMaximized, setIsMaximized] = React.useState(false);

  React.useEffect(() => {
    if (!open) {
      setIsMaximized(false);
    }
  }, [open]);

  if (!open || typeof document === 'undefined') {
    return null;
  }

  const dialogStyle: React.CSSProperties = isMaximized
    ? {
      left: 12,
      top: 12,
      width: 'calc(100vw - 24px)',
      height: 'calc(100vh - 24px)',
    }
    : {
      left: `max(12px, calc(50vw - ${width / 2}px))`,
      top: `max(12px, calc(50vh - ${height / 2}px))`,
      width: `min(calc(100vw - 24px), ${width}px)`,
      height: `${height}px`,
    };

  return createPortal(
    <div className="members-floating-layer" style={{ zIndex }}>
      <Draggable
        key={isMaximized ? 'maximized' : 'normal'}
        handle=".members-floating-dialog__header"
        cancel="button,input,textarea,select,.ant-select,.ant-picker,.ant-popover"
        disabled={isMaximized}
        nodeRef={dragNodeRef}
      >
        <div
          ref={dragNodeRef}
          className={`members-floating-dialog ${isMaximized ? 'members-floating-dialog--maximized' : ''} ${className ?? ''}`}
          role="dialog"
          aria-modal="false"
          style={dialogStyle}
        >
          <div className="members-floating-dialog__header">
            <div className="members-floating-dialog__title">{title}</div>
            <div className="members-floating-dialog__actions">
              <Tooltip title={isMaximized ? '还原' : '最大化'}>
                <button
                  type="button"
                  className="members-floating-dialog__control"
                  aria-label={isMaximized ? '还原' : '最大化'}
                  onClick={() => setIsMaximized((value) => !value)}
                >
                  {isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                </button>
              </Tooltip>
              <button
                type="button"
                className="members-floating-dialog__control members-floating-dialog__close"
                aria-label="关闭"
                onClick={onClose}
              >
                <X size={18} />
              </button>
            </div>
          </div>
          <div className="members-floating-dialog__body">{children}</div>
        </div>
      </Draggable>
    </div>,
    document.body,
  );
}

export function MembersModal({
  open,
  onClose,
  pluginContext,
  applicationId,
  projectName,
  focusTarget,
}: MembersModalProps) {
  const { message: messageApi } = App.useApp();
  const commandAccess = React.useMemo(() => getPluginCommandAccess(pluginContext), [pluginContext]);
  const feedbackAccess = React.useMemo(
    () => getPluginFeedbackAccess(pluginContext),
    [pluginContext],
  );
  const api = React.useMemo(
    () => (pluginContext.backend?.request ? createApi(pluginContext.backend.request) : undefined),
    [pluginContext.backend],
  );
  const [loading, setLoading] = React.useState(false);
  const [submitting, setSubmitting] = React.useState(false);
  const [members, setMembers] = React.useState<Member[]>([]);
  const [membersLoaded, setMembersLoaded] = React.useState(false);
  const [groups, setGroups] = React.useState<Group[]>([]);
  const [groupsLoaded, setGroupsLoaded] = React.useState(false);
  const [memberSearchText, setMemberSearchText] = React.useState('');
  const [groupSearchText, setGroupSearchText] = React.useState('');
  const [isActionModalOpen, setIsActionModalOpen] = React.useState(false);
  const [memberDialogMode, setMemberDialogMode] = React.useState<MemberDialogMode>('add-member');
  const [allUserOptions, setAllUserOptions] = React.useState<MemberUserOption[]>([]);
  const [activeChatTarget, setActiveChatTarget] = React.useState<ChatTarget | undefined>(undefined);
  const [directoryView, setDirectoryView] = React.useState<DirectoryView>('members');
  const memberRequestIdRef = React.useRef(0);
  const userOptionsRequestIdRef = React.useRef(0);
  const groupRequestIdRef = React.useRef(0);
  const memberItemRefs = React.useRef(new Map<string, HTMLDivElement | null>());
  const submitLockRef = React.useRef(false);
  const [actionForm] = Form.useForm<ActionFormValues>();
  const selectedUserCodes = Form.useWatch('userCodes', actionForm) ?? [];
  const newGroupName = Form.useWatch('groupName', actionForm) ?? '';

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

  const notifyInfo = React.useCallback(
    (message: string) => {
      if (feedbackAccess.notifications?.warning) {
        feedbackAccess.notifications.warning(message);
        return;
      }
      void messageApi.info(message);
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

  const loadMembers = React.useCallback(
    async (requestId: number) => {
      if (!applicationId) {
        if (memberRequestIdRef.current === requestId) {
          setMembers([]);
          setMembersLoaded(true);
        }
        return;
      }
      if (memberRequestIdRef.current === requestId) {
        setLoading(true);
        setMembersLoaded(false);
      }
      try {
        const result = await loadCachedCollection(
          applicationId,
          projectMembersInflight,
          projectMembersCache,
          async () => {
            const response = await executeCommand<unknown>(MEMBER_COMMAND_IDS.list, {
              applicationId,
            });
            return normalizeMemberRows(response);
          },
        );
        if (memberRequestIdRef.current === requestId) {
          setMembers(result);
        }
      } catch (error) {
        if (memberRequestIdRef.current === requestId) {
          notifyError(error instanceof Error ? error.message : '项目组员加载失败');
        }
      } finally {
        if (memberRequestIdRef.current === requestId) {
          setLoading(false);
          setMembersLoaded(true);
        }
      }
    },
    [applicationId, executeCommand, notifyError],
  );

  const loadGroups = React.useCallback(
    async (requestId: number) => {
      const topUnit = pluginContext.backend?.topUnit?.trim();
      if (!api || !topUnit) {
        if (groupRequestIdRef.current === requestId) {
          setGroups([]);
          setGroupsLoaded(true);
        }
        return;
      }
      if (groupRequestIdRef.current === requestId) {
        setGroupsLoaded(false);
      }
      try {
        const result = await api.getMyGroups(topUnit, { pageSize: -1 });
        if (groupRequestIdRef.current === requestId) {
          setGroups(normalizeGroupRows(result));
        }
      } catch (error) {
        if (groupRequestIdRef.current === requestId) {
          notifyError(error instanceof Error ? error.message : '群聊列表加载失败');
        }
      } finally {
        if (groupRequestIdRef.current === requestId) {
          setGroupsLoaded(true);
        }
      }
    },
    [api, notifyError, pluginContext.backend?.topUnit],
  );

  const loadUserOptions = React.useCallback(
    async (requestId: number) => {
      const topUnit = pluginContext.backend?.topUnit?.trim();
      if (!topUnit) {
        if (userOptionsRequestIdRef.current === requestId) {
          setAllUserOptions([]);
        }
        return;
      }
      try {
        const result = await loadCachedCollection(
          topUnit,
          projectMemberUsersInflight,
          projectMemberUsersCache,
          async () => {
            const response = await executeCommand<unknown>(LOCODE_ADMIN_USER_COMMAND_IDS.list, {
              topUnit,
              pageSize: -1,
            });
            return normalizeUserOptions(response, new Set());
          },
        );
        if (userOptionsRequestIdRef.current === requestId) {
          setAllUserOptions(result);
        }
      } catch (error) {
        if (userOptionsRequestIdRef.current === requestId) {
          notifyError(error instanceof Error ? error.message : '可选成员加载失败');
        }
      }
    },
    [executeCommand, notifyError, pluginContext.backend?.topUnit],
  );

  React.useEffect(() => {
    if (!open) {
      memberRequestIdRef.current += 1;
      userOptionsRequestIdRef.current += 1;
      groupRequestIdRef.current += 1;
      setIsActionModalOpen(false);
      actionForm.resetFields();
      setMemberSearchText('');
      setGroupSearchText('');
      setActiveChatTarget(undefined);
      setDirectoryView('members');
      setMembersLoaded(false);
      setGroupsLoaded(false);
      return;
    }
    const memberRequestId = memberRequestIdRef.current + 1;
    memberRequestIdRef.current = memberRequestId;
    const userOptionsRequestId = userOptionsRequestIdRef.current + 1;
    userOptionsRequestIdRef.current = userOptionsRequestId;
    const groupRequestId = groupRequestIdRef.current + 1;
    groupRequestIdRef.current = groupRequestId;
    void loadMembers(memberRequestId);
    void loadUserOptions(userOptionsRequestId);
    void loadGroups(groupRequestId);
  }, [actionForm, loadGroups, loadMembers, loadUserOptions, open]);

  const refreshMembers = React.useCallback(async () => {
    const requestId = memberRequestIdRef.current + 1;
    memberRequestIdRef.current = requestId;
    await loadMembers(requestId);
  }, [loadMembers]);

  const refreshGroups = React.useCallback(async () => {
    const requestId = groupRequestIdRef.current + 1;
    groupRequestIdRef.current = requestId;
    await loadGroups(requestId);
  }, [loadGroups]);

  const handleAddMember = React.useCallback(async () => {
    if (!applicationId || selectedUserCodes.length === 0 || submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await Promise.all(
        selectedUserCodes.map(async (userCode) => {
          await executeCommand(MEMBER_COMMAND_IDS.add, {
            applicationId,
            userCode,
            roleCode: 'developer',
          });
        }),
      );
      notifySuccess('添加成功');
      actionForm.resetFields();
      setIsActionModalOpen(false);
      await refreshMembers();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '添加失败');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }, [applicationId, executeCommand, notifyError, notifySuccess, refreshMembers, selectedUserCodes]);

  const handleCreateGroup = React.useCallback(async () => {
    const topUnit = pluginContext.backend?.topUnit?.trim();
    const currentUserCode = pluginContext.backend?.userCode?.trim();
    const normalizedGroupName = newGroupName.trim();
    if (!api || !topUnit || !normalizedGroupName || submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      const group = await api.createGroup({
        topUnit,
        groupName: normalizedGroupName,
      });
      const groupId = group.groupId?.trim();
      if (!groupId) {
        throw new Error('创建群聊失败：缺少 groupId');
      }
      const memberCodes = Array.from(
        new Set([...(currentUserCode ? [currentUserCode] : []), ...selectedUserCodes]),
      );
      if (memberCodes.length > 0) {
        await api.addGroupMembersBatch(groupId, memberCodes);
      }
      notifySuccess('群聊创建成功');
      actionForm.resetFields();
      setIsActionModalOpen(false);
      await refreshGroups();
      setDirectoryView('groups');
      setActiveChatTarget({
        type: 'group',
        id: groupId,
        title: getGroupTitle(group, projectName),
      });
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '创建群聊失败');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }, [
    actionForm,
    api,
    newGroupName,
    notifyError,
    notifySuccess,
    projectName,
    refreshGroups,
    selectedUserCodes,
  ]);

  const handleActionModalSubmit = React.useCallback(async () => {
    try {
      await actionForm.validateFields();
    } catch {
      return;
    }
    if (memberDialogMode === 'create-group') {
      await handleCreateGroup();
      return;
    }
    await handleAddMember();
  }, [actionForm, handleAddMember, handleCreateGroup, memberDialogMode]);

  const currentUserCode = pluginContext.backend?.userCode?.trim();
  const isCurrentUserManager = React.useMemo(
    () =>
      Boolean(
        currentUserCode &&
        members.some(
          (member) =>
            member.userCode === currentUserCode && member.roleCode?.trim().toLowerCase() === 'manager',
        ),
      ),
    [currentUserCode, members],
  );

  const handleRemoveMember = React.useCallback(
    async (userCode: string) => {
      const targetMember = members.find((member) => member.userCode === userCode);
      const isTargetManager = targetMember?.roleCode?.trim().toLowerCase() === 'manager';
      const isSelfTarget = Boolean(currentUserCode && userCode === currentUserCode);
      if (
        !applicationId ||
        !userCode ||
        submitLockRef.current ||
        !isCurrentUserManager ||
        isTargetManager ||
        isSelfTarget
      ) {
        return;
      }
      submitLockRef.current = true;
      setSubmitting(true);
      try {
        await executeCommand(MEMBER_COMMAND_IDS.remove, {
          applicationId,
          userCode,
        });
        notifySuccess('移除成功');
        await refreshMembers();
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '移除失败');
      } finally {
        submitLockRef.current = false;
        setSubmitting(false);
      }
    },
    [
      applicationId,
      currentUserCode,
      executeCommand,
      isCurrentUserManager,
      members,
      notifyError,
      notifySuccess,
      refreshMembers,
    ],
  );

  const clearActiveGroupIfNeeded = React.useCallback((groupId: string) => {
    setActiveChatTarget((current) =>
      current?.type === 'group' && current.id === groupId ? undefined : current,
    );
  }, []);

  const handleGroupUpdated = React.useCallback((group: Group) => {
    const groupId = group.groupId?.trim();
    if (!groupId) {
      return;
    }
    setGroups((currentGroups) =>
      currentGroups.map((currentGroup) =>
        currentGroup.groupId === groupId ? { ...currentGroup, ...group } : currentGroup,
      ),
    );
    setActiveChatTarget((currentTarget) =>
      currentTarget?.type === 'group' && currentTarget.id === groupId
        ? {
          ...currentTarget,
          title: getGroupTitle(group, projectName),
        }
        : currentTarget,
    );
  }, [projectName]);

  const handleDeleteGroup = React.useCallback(
    async (groupId: string) => {
      if (!api || !groupId || submitLockRef.current) {
        return;
      }
      submitLockRef.current = true;
      setSubmitting(true);
      try {
        await api.deleteGroup(groupId);
        notifySuccess('群聊已删除');
        clearActiveGroupIfNeeded(groupId);
        await refreshGroups();
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '删除群聊失败');
      } finally {
        submitLockRef.current = false;
        setSubmitting(false);
      }
    },
    [api, clearActiveGroupIfNeeded, notifyError, notifySuccess, refreshGroups],
  );

  const handleLeaveGroup = React.useCallback(
    async (groupId: string) => {
      if (!api || !groupId || submitLockRef.current) {
        return;
      }
      submitLockRef.current = true;
      setSubmitting(true);
      try {
        await api.leaveGroup(groupId);
        notifySuccess('已退出群聊');
        clearActiveGroupIfNeeded(groupId);
        await refreshGroups();
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '退出群聊失败');
      } finally {
        submitLockRef.current = false;
        setSubmitting(false);
      }
    },
    [api, clearActiveGroupIfNeeded, notifyError, notifySuccess, refreshGroups],
  );

  const openGroupChat = React.useCallback(
    (group?: Group) => {
      setDirectoryView('groups');
      if (!group?.groupId) {
        setActiveChatTarget(undefined);
        return;
      }
      setActiveChatTarget({
        type: 'group',
        id: group.groupId,
        title: getGroupTitle(group, projectName),
      });
    },
    [projectName],
  );

  const openPrivateChat = React.useCallback(
    (member: Member) => {
      if (currentUserCode && member.userCode === currentUserCode) {
        notifyInfo('不能和自己发起私聊，请选择其他成员');
        return;
      }
      const title = member.userName?.trim() || member.userCode;
      setDirectoryView('members');
      setActiveChatTarget({
        type: 'private',
        id: member.userCode,
        title,
      });
    },
    [currentUserCode, notifyInfo],
  );

  const filteredMembers = React.useMemo(() => {
    const query = normalizeText(memberSearchText);
    return members.filter((member) => matchesMemberSearch(member, query));
  }, [memberSearchText, members]);

  const filteredGroups = React.useMemo(() => {
    const query = normalizeText(groupSearchText);
    return groups.filter((group) => matchesGroupSearch(group, query));
  }, [groupSearchText, groups]);

  React.useEffect(() => {
    if (!open || !focusTarget) {
      return;
    }
    if (focusTarget.type === 'group') {
      setDirectoryView('groups');
      setActiveChatTarget(focusTarget);
      const group = groups.find((item) => item.groupId === focusTarget.id);
      if (group && !matchesGroupSearch(group, normalizeText(groupSearchText))) {
        setGroupSearchText('');
      }
      return;
    }
    setDirectoryView('members');
    setActiveChatTarget(focusTarget);
    const member = members.find((item) => item.userCode === focusTarget.id);
    if (member && !matchesMemberSearch(member, normalizeText(memberSearchText))) {
      setMemberSearchText('');
    }
  }, [focusTarget, groupSearchText, groups, memberSearchText, members, open]);

  React.useEffect(() => {
    if (!open || focusTarget?.type !== 'private') {
      return;
    }
    const item = memberItemRefs.current.get(focusTarget.id);
    if (!item) {
      return;
    }
    item.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
  }, [filteredMembers, focusTarget, open]);

  const userOptions = React.useMemo(() => {
    if (memberDialogMode === 'add-member') {
      const currentMemberCodes = new Set(members.map((item) => item.userCode));
      return allUserOptions.filter((option) => !currentMemberCodes.has(option.value));
    }
    return allUserOptions;
  }, [allUserOptions, memberDialogMode, members]);

  const actionMenuItems = React.useMemo<NonNullable<MenuProps['items']>>(
    () => [
      { key: 'add-member', label: '添加成员' },
      { key: 'create-group', label: '创建群聊' },
    ],
    [],
  );

  const handleActionMenuClick = React.useCallback<NonNullable<MenuProps['onClick']>>(
    ({ key }) => {
      const mode = key === 'create-group' ? 'create-group' : 'add-member';
      setMemberDialogMode(mode);
      actionForm.resetFields();
      setIsActionModalOpen(true);
    },
    [actionForm],
  );

  const memberDirectory = (
    <>
      <div className="members__pane-header">
        <Input
          allowClear
          size="small"
          placeholder="搜索成员"
          prefix={<Search size={14} />}
          value={memberSearchText}
          className="members__search-input"
          onChange={(event) => setMemberSearchText(event.target.value)}
        />
        <Dropdown menu={{ items: actionMenuItems, onClick: handleActionMenuClick }}>
          <Button
            type="text"
            size="small"
            className="members__add-button"
            icon={<Plus size={15} />}
          />
        </Dropdown>
      </div>

      <div className="members__list">
        {filteredMembers.length === 0 ? (
          <Empty className="members__empty" description="暂无项目组员" />
        ) : (
          filteredMembers.map((member, index) => {
            const name = getMemberName(member);
            const isManager = member.roleCode?.trim().toLowerCase() === 'manager';
            const description = getMemberDescription(member);
            const avatarToneClass = getMemberAvatarToneClass(member, index);
            const isSelf = Boolean(currentUserCode && member.userCode === currentUserCode);
            const canRemove = isCurrentUserManager && !isManager && !isSelf;
            const isActivePrivateChat =
              activeChatTarget?.type === 'private' && activeChatTarget.id === member.userCode;
            const memberTooltip = (
              <div className="members__item-tooltip">
                <div>{name}</div>
                {description ? <div>{description}</div> : null}
                {isManager ? <div>管理员</div> : null}
              </div>
            );

            return (
              <div
                key={member.userCode}
                ref={(node) => {
                  memberItemRefs.current.set(member.userCode, node);
                }}
                className={`members__list-item ${isActivePrivateChat ? 'members__list-item--active' : ''}`}
              >
                <Tooltip title={memberTooltip} placement="left">
                  <button
                    type="button"
                    className="members__member-main"
                    onClick={() => openPrivateChat(member)}
                  >
                    <Avatar size={30} className={`members__avatar ${avatarToneClass}`}>
                      {name.slice(0, 1)}
                    </Avatar>
                    <span className="members__member-content">
                      <span className="members__title">
                        <span className="members__name">{name}</span>
                      </span>
                      <span className="members__description">{description}</span>
                    </span>
                  </button>
                </Tooltip>
                <div className="members__row-actions">
                  {isSelf ? (
                    <Tag color="blue" className="members__tag members__tag--self">我</Tag>
                  ) : null}
                  {canRemove ? (
                    <Tooltip title="删除成员">
                      <Popconfirm
                        title={`确认删除成员「${name}」吗？`}
                        okButtonProps={{ danger: true, loading: submitting }}
                        onConfirm={() => handleRemoveMember(member.userCode)}
                      >
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<X size={14} />}
                          loading={submitting}
                          className="members__remove-button"
                        />
                      </Popconfirm>
                    </Tooltip>
                  ) : isManager ? (
                    <Tag color="gold" className="members__tag">
                      管理员
                    </Tag>
                  ) : null}
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  const groupDirectory = (
    <>
      <div className="members__pane-header">
        <Input
          allowClear
          size="small"
          placeholder="搜索群聊"
          prefix={<Search size={14} />}
          value={groupSearchText}
          className="members__search-input"
          onChange={(event) => setGroupSearchText(event.target.value)}
        />
        <Dropdown menu={{ items: actionMenuItems, onClick: handleActionMenuClick }} trigger={['click']}>
          <Button
            type="text"
            size="small"
            className="members__add-button"
            icon={<Plus size={15} />}
          />
        </Dropdown>
      </div>
      <div className="members__group-list">
        {!groupsLoaded ? (
          <Spin className="members__loading" />
        ) : filteredGroups.length === 0 ? (
          <Empty className="members__empty" description="暂无群聊" />
        ) : (
          filteredGroups.map((group) => {
            const title = getGroupTitle(group, projectName);
            const isActiveGroupChat =
              activeChatTarget?.type === 'group' && activeChatTarget.id === group.groupId;
            const isGroupCreator = Boolean(
              currentUserCode &&
              group.creator?.trim() &&
              group.creator.trim() === currentUserCode,
            );
            return (
              <div
                key={group.groupId}
                className={`members__group-item ${isActiveGroupChat ? 'members__group-item--active' : ''}`}
              >
                <Tooltip
                  title={
                    <div className="members__item-tooltip">
                      <div>{title}</div>
                      {group.groupNotice?.trim() ? <div>{group.groupNotice.trim()}</div> : null}
                      {group.groupId ? <div>{group.groupId}</div> : null}
                    </div>
                  }
                  placement="left"
                >
                  <button
                    type="button"
                    className="members__group-main"
                    onClick={() => openGroupChat(group)}
                  >
                    <span className="members__group-avatar">
                      <MessageCircleMore size={16} />
                    </span>
                    <span className="members__group-content">{title}</span>
                  </button>
                </Tooltip>
                <div className="members__row-actions members__row-actions--group">
                  {isGroupCreator ? (
                    <Tooltip title="删除群聊">
                      <Popconfirm
                        title={`确认删除群聊「${title}」吗？`}
                        okButtonProps={{ danger: true, loading: submitting }}
                        onConfirm={() => void handleDeleteGroup(group.groupId || '')}
                      >
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<X size={14} />}
                          loading={submitting}
                          className="members__remove-button members__remove-button--group"
                        />
                      </Popconfirm>
                    </Tooltip>
                  ) : (
                    <Tooltip title="退出群聊">
                      <Popconfirm
                        title={`确认退出群聊「${title}」吗？`}
                        okButtonProps={{ danger: true, loading: submitting }}
                        onConfirm={() => void handleLeaveGroup(group.groupId || '')}
                      >
                        <Button
                          type="text"
                          size="small"
                          danger
                          icon={<LogOut size={14} />}
                          loading={submitting}
                          className="members__remove-button members__remove-button--group"
                        />
                      </Popconfirm>
                    </Tooltip>
                  )}
                </div>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  const leftPane = (
    <div className="members__pane-shell">
      <div className="members__directory-rail" aria-label="项目沟通目录">
        <Tooltip title="组员" placement="left">
          <button
            type="button"
            className={`members__directory-button ${directoryView === 'members' ? 'members__directory-button--active' : ''
              }`}
            aria-label="组员"
            aria-pressed={directoryView === 'members'}
            onClick={() => setDirectoryView('members')}
          >
            <Users size={17} />
          </button>
        </Tooltip>
        <Tooltip title="群聊" placement="left">
          <button
            type="button"
            className={`members__directory-button ${directoryView === 'groups' ? 'members__directory-button--active' : ''
              }`}
            aria-label="群聊"
            aria-pressed={directoryView === 'groups'}
            onClick={() => setDirectoryView('groups')}
          >
            <CirclePile size={20} />
          </button>
        </Tooltip>
      </div>
      <div className="members__pane">
        {directoryView === 'members' ? memberDirectory : groupDirectory}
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
      groups={groups}
      groupsLoaded={groupsLoaded}
      activeTarget={activeChatTarget}
      onGroupMemberSelect={openPrivateChat}
      onGroupUpdated={handleGroupUpdated}
    />
  );

  const modalTitle = (
    <div className="members-modal__title">
      <MessageCircle size={16} />
      项目组员
    </div>
  );

  return (
    <>
      <FloatingDialog
        title={modalTitle}
        open={open}
        width={directoryView === 'groups' ? 900 : 800}
        height={600}
        className="members-modal"
        onClose={onClose}
      >
        {!applicationId ? (
          <Empty description="缺少当前项目上下文" />
        ) : loading || !membersLoaded ? (
          <Spin className="members__loading" />
        ) : (
          <div className="members__layout">
            {leftPane}
            {rightPane}
          </div>
        )}
      </FloatingDialog>

      <Modal
        centered
        mask={{ closable: false }}
        title={memberDialogMode === 'create-group' ? '创建群聊' : '添加成员'}
        open={open && isActionModalOpen}
        onCancel={() => {
          setIsActionModalOpen(false);
          actionForm.resetFields();
        }}
        onOk={() => void handleActionModalSubmit()}
        confirmLoading={submitting}
        okButtonProps={{
          disabled:
            memberDialogMode === 'create-group'
              ? !newGroupName.trim() || selectedUserCodes.length === 0
              : selectedUserCodes.length === 0,
        }}
        destroyOnHidden
      >
        <Form
          form={actionForm}
          className="members-modal-form"
          labelCol={{ span: 4 }}
          initialValues={{ groupName: '', userCodes: [] }}
        >
          {memberDialogMode === 'create-group' ? (
            <>
              <Form.Item
                label="群名称"
                name="groupName"
                rules={[{ required: true, whitespace: true, message: '请输入群名称' }]}
              >
                <Input allowClear />
              </Form.Item>
              <Form.Item
                label="成员"
                name="userCodes"
                rules={[{ required: true, type: 'array', min: 1, message: '请选择成员' }]}
              >
                <Select
                  mode="multiple"
                  allowClear
                  showSearch
                  options={userOptions}
                  optionFilterProp="label"
                />
              </Form.Item>
            </>
          ) : (
            <Form.Item
              label="成员"
              name="userCodes"
              rules={[{ required: true, type: 'array', min: 1, message: '请选择成员' }]}
            >
              <Select
                mode="multiple"
                allowClear
                showSearch
                options={userOptions}
                optionFilterProp="label"
              />
            </Form.Item>
          )}
        </Form>
      </Modal>
    </>
  );
}
