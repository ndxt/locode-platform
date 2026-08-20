import React from 'react';
import {
  App,
  Avatar,
  Button,
  Empty,
  Form,
  Input,
  Modal,
  Popconfirm,
  Select,
  Spin,
  Tag,
  Tooltip,
} from 'antd';
import { createPortal } from 'react-dom';
import {
  BriefcaseBusiness,
  Building2,
  LogOut,
  Maximize2,
  MessageCircle,
  MessageCirclePlus,
  MessagesSquare,
  Minimize2,
  MessageSquareMore,
  Search,
  UserPlus,
  Users,
  X,
} from 'lucide-react';
import Draggable from 'react-draggable';
import { getPluginCommandAccess, getPluginFeedbackAccess } from '@shenbi/editor-plugin-api';
import { useOptionalConnection } from '../core/connection-provider';
import { createApi } from '../core/api';
import { Panel } from './Panel';
import type {
  AddMemberFormValues,
  ChatTarget,
  Conversation,
  CreateGroupFormValues,
  DirectoryView,
  FloatingDialogProps,
  Group,
  GroupKindCode,
  Member,
  MembersModalProps,
  MemberUserOption,
  PropagationEvent,
} from '../types';
import { MEMBER_COMMAND_IDS } from '../host';
import '../style.css';

const LOCODE_ADMIN_USER_COMMAND_IDS = {
  list: 'locode.admin.user.list',
} as const;

const GROUP_KIND_META: Record<
  GroupKindCode,
  {
    title: string;
    searchPlaceholder: string;
    emptyDescription: string;
  }
> = {
  W: {
    title: '工作组',
    searchPlaceholder: '搜索工作组',
    emptyDescription: '暂无工作组',
  },
  U: {
    title: '组织架构',
    searchPlaceholder: '搜索组织架构',
    emptyDescription: '暂无组织架构群',
  },
  G: {
    title: '群聊',
    searchPlaceholder: '搜索群聊',
    emptyDescription: '暂无群聊',
  },
};

const GROUP_DIRECTORY_KIND_MAP: Record<
  Exclude<DirectoryView, 'members' | 'recent-chats'>,
  GroupKindCode
> = {
  'work-groups': 'W',
  'organization-groups': 'U',
  'group-chats': 'G',
};

const ALL_GROUP_KIND_CODES: GroupKindCode[] = ['W', 'U', 'G'];
const RECENT_CHAT_LIMIT = 12;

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
): Promise<T> {
  const normalizedKey = key.trim();
  if (!normalizedKey) {
    return await loader();
  }
  const cached = cache.get(normalizedKey);
  if (cached && cached.expiresAt > Date.now()) {
    return cached.value;
  }
  const activeRequest = inflight.get(normalizedKey);
  if (activeRequest) {
    return await activeRequest;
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

function getGroupAvatarToneClass(group: Group): string {
  const groupKindCode = getGroupKindCode(group);
  if (groupKindCode === 'W') {
    return 'members__avatar--teal';
  }
  if (groupKindCode === 'U') {
    return 'members__avatar--amber';
  }
  return 'members__avatar--violet';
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

function getDisplayInitial(value: string, fallback: string): string {
  const normalized = value.trim();
  return Array.from(normalized)[0] || fallback;
}

function getGroupKindCode(group: Group | undefined): GroupKindCode {
  const code = (group?.groupType || 'G').trim().toUpperCase();
  if (code === 'W' || code === 'U' || code === 'G') {
    return code;
  }
  return 'G';
}

function getDirectoryViewByGroup(group: Group | undefined): Exclude<DirectoryView, 'members'> {
  const code = getGroupKindCode(group);
  if (code === 'W') {
    return 'work-groups';
  }
  if (code === 'U') {
    return 'organization-groups';
  }
  return 'group-chats';
}

function formatConversationTime(value: Conversation['lastMsgTime']): string {
  if (!value) {
    return '';
  }
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) {
    return '';
  }
  return new Intl.DateTimeFormat('zh-CN', {
    month: 'numeric',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
}

function getConvField<K extends keyof Conversation>(
  conv: Conversation | undefined | null,
  camelKey: K,
  lowerKey: string,
): Conversation[K] | undefined {
  if (!conv) {
    return undefined;
  }
  const rec = conv as Record<string, unknown>;
  return (rec[camelKey] ?? rec[lowerKey]) as Conversation[K] | undefined;
}

function getConversationTitle(conversation: Conversation): string {
  return getConvField(conversation, 'targetName', 'targetname')?.trim()
    || getConvField(conversation, 'targetId', 'targetid')?.trim()
    || '消息';
}

function resolveConversationName(
  conversation: Conversation,
  members: Member[],
  currentUserCode?: string,
): string {
  const existingName = getConvField(conversation, 'targetName', 'targetname')?.trim();
  if (existingName) {
    return existingName;
  }
  const convType = getConvField(conversation, 'conversationType', 'conversationtype');
  if (convType !== 'C') {
    return getConvField(conversation, 'targetId', 'targetid')?.trim() || '消息';
  }
  const targetId = getConvField(conversation, 'targetId', 'targetid')?.trim();
  if (!targetId || targetId === currentUserCode) {
    return targetId || '消息';
  }
  const member = members.find((m) => m.userCode === targetId);
  return member?.userName?.trim() || targetId;
}

function getConversationDescription(conversation: Conversation): string {
  return getConvField(conversation, 'lastMsgContent', 'lastmsgcontent')?.trim() || '暂无消息';
}

function getConversationAvatarInitial(conversation: Conversation): string {
  const title = getConversationTitle(conversation);
  const convType = getConvField(conversation, 'conversationType', 'conversationtype');
  return getDisplayInitial(title, convType === 'G' ? '群' : '聊');
}

function getConversationAvatarClass(conversation: Conversation): string {
  const convType = getConvField(conversation, 'conversationType', 'conversationtype');
  const targetId = getConvField(conversation, 'targetId', 'targetid') ?? '';
  // Group chats use fixed tones like the group list
  if (convType === 'G') {
    return 'members__avatar--violet';
  }
  // Private chats use hash-based tone like the member list
  const toneIndex = getStableToneIndex(targetId, 0);
  return `members__avatar--${MEMBER_AVATAR_TONES[toneIndex]}`;
}

function getConversationTargetType(conversation: Conversation): ChatTarget['type'] {
  const convType = getConvField(conversation, 'conversationType', 'conversationtype');
  return convType === 'G' ? 'group' : 'private';
}

function getGroupKindForDirectoryView(view: DirectoryView): GroupKindCode {
  if (view === 'members' || view === 'recent-chats') {
    return 'G';
  }
  return GROUP_DIRECTORY_KIND_MAP[view];
}

function stopEventPropagation(event?: PropagationEvent) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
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
              <Button
                type="text"
                icon={isMaximized ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
                onClick={() => setIsMaximized((value) => !value)}
              />
              <Button type="text" icon={<X size={18} />} onClick={onClose} />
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
  const connection = useOptionalConnection();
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
  const [groupsLoaded, setGroupsLoaded] = React.useState(true);
  const [memberSearchText, setMemberSearchText] = React.useState('');
  const [groupSearchText, setGroupSearchText] = React.useState('');
  const [isAddMemberModalOpen, setIsAddMemberModalOpen] = React.useState(false);
  const [isCreateGroupModalOpen, setIsCreateGroupModalOpen] = React.useState(false);
  const [allUserOptions, setAllUserOptions] = React.useState<MemberUserOption[]>([]);
  const [activeChatTarget, setActiveChatTarget] = React.useState<ChatTarget | undefined>(undefined);
  const [skipAutoLoadGroupId, setSkipAutoLoadGroupId] = React.useState<string | undefined>(undefined);
  const [directoryView, setDirectoryView] = React.useState<DirectoryView>('recent-chats');
  const memberRequestIdRef = React.useRef(0);
  const userOptionsRequestIdRef = React.useRef(0);
  const groupRequestIdRef = React.useRef(0);
  const memberItemRefs = React.useRef(new Map<string, HTMLDivElement | null>());
  const submitLockRef = React.useRef(false);
  const membersRef = React.useRef<Member[]>([]);
  const groupsRef = React.useRef<Group[]>([]);
  const memberSearchTextRef = React.useRef('');
  const groupSearchTextRef = React.useRef('');
  const [addMemberForm] = Form.useForm<AddMemberFormValues>();
  const [createGroupForm] = Form.useForm<CreateGroupFormValues>();
  const selectedAddMemberUserCodes = Form.useWatch('userCodes', addMemberForm) ?? [];
  const selectedCreateGroupUserCodes = Form.useWatch('userCodes', createGroupForm) ?? [];
  const newGroupName = Form.useWatch('groupName', createGroupForm) ?? '';
  const newGroupNotice = Form.useWatch('groupNotice', createGroupForm) ?? '';
  const recentChats = React.useMemo(() => {
    const conversations = connection?.conversations ?? [];
    const seenConvs = new Set<string>();
    return [...conversations]
      .filter(
        (conversation) => {
          const type = getConvField(conversation, 'conversationType', 'conversationtype');
          return type === 'C' || type === 'G';
        },
      )
      // Deduplicate by conversationType + targetId (both camelCase and lowercase)
      .reduce<Array<Conversation>>((acc, conv) => {
        const type = getConvField(conv, 'conversationType', 'conversationtype') ?? '';
        const target = getConvField(conv, 'targetId', 'targetid') ?? '';
        const key = `${type}:${target}`;
        if (!seenConvs.has(key)) {
          seenConvs.add(key);
          acc.push(conv);
        }
        return acc;
      }, [])
      .sort((left, right) => {
        const leftTime = getConvField(left, 'lastMsgTime', 'lastmsgtime');
        const rightTime = getConvField(right, 'lastMsgTime', 'lastmsgtime');
        const leftMs = leftTime ? new Date(leftTime).getTime() : 0;
        const rightMs = rightTime ? new Date(rightTime).getTime() : 0;
        return rightMs - leftMs;
      })
      .slice(0, RECENT_CHAT_LIMIT);
  }, [connection?.conversations]);

  React.useEffect(() => {
    membersRef.current = members;
  }, [members]);

  React.useEffect(() => {
    groupsRef.current = groups;
  }, [groups]);

  React.useEffect(() => {
    memberSearchTextRef.current = memberSearchText;
  }, [memberSearchText]);

  React.useEffect(() => {
    groupSearchTextRef.current = groupSearchText;
  }, [groupSearchText]);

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
        const response = await executeCommand<unknown>(MEMBER_COMMAND_IDS.list, {
          applicationId,
        });
        const result = normalizeMemberRows(response);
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
    async (
      requestId: number,
      options?: { groupType?: GroupKindCode },
    ) => {
      const topUnit = pluginContext.backend?.topUnit?.trim();
      if (!api || !topUnit) {
        if (groupRequestIdRef.current === requestId) {
          setGroups([]);
          setGroupsLoaded(true);
        }
        return;
      }
      const targetGroupTypes = options?.groupType ? [options.groupType] : ALL_GROUP_KIND_CODES;
      if (groupRequestIdRef.current === requestId) {
        setGroupsLoaded(false);
      }
      try {
        const result = (
          await Promise.all(
            targetGroupTypes.map(async (groupType) =>
              await api.getMyGroups(topUnit, { pageSize: -1, groupType }),
            ),
          )
        ).flat();
        const normalizedGroups = normalizeGroupRows(result).map((group) => ({
          ...group,
          groupType: getGroupKindCode(group),
        }));
        if (groupRequestIdRef.current === requestId) {
          setGroups((currentGroups) => {
            const requestedTypes = new Set(targetGroupTypes);
            const remainingGroups = currentGroups.filter(
              (group) => !requestedTypes.has(getGroupKindCode(group)),
            );
            return [...remainingGroups, ...normalizedGroups];
          });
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

  const lastOpenRef = React.useRef(false);
  React.useEffect(() => {
    if (!open) {
      lastOpenRef.current = false;
      memberRequestIdRef.current += 1;
      userOptionsRequestIdRef.current += 1;
      groupRequestIdRef.current += 1;
      setIsAddMemberModalOpen(false);
      setIsCreateGroupModalOpen(false);
      addMemberForm.resetFields();
      createGroupForm.resetFields();
      setGroups([]);
      setMemberSearchText('');
      setGroupSearchText('');
      setActiveChatTarget(undefined);
      setSkipAutoLoadGroupId(undefined);
      setDirectoryView('recent-chats');
      setMembersLoaded(false);
      setGroupsLoaded(true);
      return;
    }
    // Only refresh once per open cycle to avoid infinite loop with connection context updates
    if (lastOpenRef.current) {
      return;
    }
    lastOpenRef.current = true;
    const memberRequestId = memberRequestIdRef.current + 1;
    memberRequestIdRef.current = memberRequestId;
    const userOptionsRequestId = userOptionsRequestIdRef.current + 1;
    userOptionsRequestIdRef.current = userOptionsRequestId;
    const groupRequestId = groupRequestIdRef.current + 1;
    groupRequestIdRef.current = groupRequestId;
    void loadMembers(memberRequestId);
    void loadUserOptions(userOptionsRequestId);
    void loadGroups(groupRequestId);
    void connection?.refreshConversations?.();
  }, [addMemberForm, connection, createGroupForm, loadGroups, loadMembers, loadUserOptions, open]);

  const refreshMembers = React.useCallback(async () => {
    const requestId = memberRequestIdRef.current + 1;
    memberRequestIdRef.current = requestId;
    await loadMembers(requestId);
  }, [loadMembers]);

  const refreshGroups = React.useCallback(async (groupType?: GroupKindCode) => {
    const requestId = groupRequestIdRef.current + 1;
    groupRequestIdRef.current = requestId;
    await loadGroups(requestId, {
      ...(groupType ? { groupType } : {}),
    });
  }, [loadGroups]);

  const activateMemberDirectory = React.useCallback(async () => {
    if (directoryView === 'members') {
      return;
    }
    setDirectoryView('members');
    setSkipAutoLoadGroupId(undefined);
    setActiveChatTarget((currentTarget) =>
      currentTarget?.type === 'group' ? undefined : currentTarget,
    );
    await refreshMembers();
  }, [directoryView, refreshMembers]);

  const activateGroupDirectory = React.useCallback(
    async (view: Exclude<DirectoryView, 'members' | 'recent-chats'>) => {
      if (directoryView === view) {
        return;
      }
      setDirectoryView(view);
      setSkipAutoLoadGroupId(undefined);
      await refreshGroups(GROUP_DIRECTORY_KIND_MAP[view]);
    },
    [directoryView, refreshGroups],
  );

  const activateRecentChatDirectory = React.useCallback(() => {
    if (directoryView === 'recent-chats') {
      return;
    }
    setDirectoryView('recent-chats');
    setSkipAutoLoadGroupId(undefined);
    void connection?.refreshConversations?.();
  }, [directoryView]);

  const handleAddMember = React.useCallback(async () => {
    if (!applicationId || selectedAddMemberUserCodes.length === 0 || submitLockRef.current) {
      return;
    }
    submitLockRef.current = true;
    setSubmitting(true);
    try {
      await Promise.all(
        selectedAddMemberUserCodes.map(async (userCode) => {
          await executeCommand(MEMBER_COMMAND_IDS.add, {
            applicationId,
            userCode,
            roleCode: 'developer',
          });
        }),
      );
      notifySuccess('添加成功');
      addMemberForm.resetFields();
      setIsAddMemberModalOpen(false);
      await refreshMembers();
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '添加失败');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }, [
    addMemberForm,
    applicationId,
    executeCommand,
    notifyError,
    notifySuccess,
    refreshMembers,
    selectedAddMemberUserCodes,
  ]);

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
        groupType: 'G',
        groupNotice: newGroupNotice.trim() || undefined,
      });
      const groupId = group.groupId?.trim();
      if (!groupId) {
        throw new Error('创建群聊失败：缺少 groupId');
      }
      const memberCodes = Array.from(
        new Set([...(currentUserCode ? [currentUserCode] : []), ...selectedCreateGroupUserCodes]),
      );
      if (memberCodes.length > 0) {
        await api.addGroupMembersBatch(groupId, memberCodes);
      }
      const normalizedGroup: Group = {
        ...group,
        groupType: group.groupType?.trim() || 'G',
      };
      notifySuccess('群聊创建成功');
      createGroupForm.resetFields();
      setIsCreateGroupModalOpen(false);
      setSkipAutoLoadGroupId(groupId);
      await refreshGroups('G');
      setDirectoryView('group-chats');
      setActiveChatTarget({
        type: 'group',
        id: groupId,
        title: getGroupTitle(normalizedGroup, projectName),
      });
    } catch (error) {
      notifyError(error instanceof Error ? error.message : '创建群聊失败');
    } finally {
      submitLockRef.current = false;
      setSubmitting(false);
    }
  }, [
    api,
    createGroupForm,
    newGroupName,
    newGroupNotice,
    notifyError,
    notifySuccess,
    projectName,
    refreshGroups,
    selectedCreateGroupUserCodes,
  ]);

  const handleAddMemberModalSubmit = React.useCallback(async () => {
    try {
      await addMemberForm.validateFields();
    } catch {
      return;
    }
    await handleAddMember();
  }, [addMemberForm, handleAddMember]);

  const handleCreateGroupModalSubmit = React.useCallback(async () => {
    try {
      await createGroupForm.validateFields();
    } catch {
      return;
    }
    await handleCreateGroup();
  }, [createGroupForm, handleCreateGroup]);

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
    async (userCode: string, event?: PropagationEvent) => {
      stopEventPropagation(event);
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

  const handleRemoveGroupMember = React.useCallback(
    async (groupId: string, userCode: string, event?: PropagationEvent) => {
      stopEventPropagation(event);
      if (!groupId.trim() || !userCode.trim() || submitLockRef.current) {
        return;
      }
      submitLockRef.current = true;
      setSubmitting(true);
      try {
        await executeCommand(MEMBER_COMMAND_IDS.removeGroupMember, {
          groupId,
          userCode,
          topUnit: pluginContext.backend?.topUnit,
        });
      } finally {
        submitLockRef.current = false;
        setSubmitting(false);
      }
    },
    [executeCommand, pluginContext.backend?.topUnit],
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
    async (group: Group, event?: PropagationEvent) => {
      stopEventPropagation(event);
      const groupId = group.groupId?.trim();
      const groupKindCode = getGroupKindCode(group);
      if (!api || !groupId || submitLockRef.current) {
        return;
      }
      if (groupKindCode === 'W' || groupKindCode === 'U') {
        notifyInfo(groupKindCode === 'W' ? '工作组不支持删除' : '组织架构不支持删除');
        return;
      }
      submitLockRef.current = true;
      setSubmitting(true);
      try {
        await api.deleteGroup(groupId);
        notifySuccess('群聊已删除');
        clearActiveGroupIfNeeded(groupId);
        await refreshGroups(groupKindCode);
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '删除群聊失败');
      } finally {
        submitLockRef.current = false;
        setSubmitting(false);
      }
    },
    [api, clearActiveGroupIfNeeded, notifyError, notifyInfo, notifySuccess, refreshGroups],
  );

  const handleLeaveGroup = React.useCallback(
    async (group: Group, event?: PropagationEvent) => {
      stopEventPropagation(event);
      const groupId = group.groupId?.trim();
      if (!api || !groupId || submitLockRef.current) {
        return;
      }
      if (getGroupKindCode(group) === 'W') {
        notifyInfo('工作组群不支持退出');
        return;
      }
      submitLockRef.current = true;
      setSubmitting(true);
      try {
        await api.leaveGroup(groupId);
        notifySuccess('已退出群聊');
        clearActiveGroupIfNeeded(groupId);
        await refreshGroups(getGroupKindCode(group));
      } catch (error) {
        notifyError(error instanceof Error ? error.message : '退出群聊失败');
      } finally {
        submitLockRef.current = false;
        setSubmitting(false);
      }
    },
    [api, clearActiveGroupIfNeeded, notifyError, notifyInfo, notifySuccess, refreshGroups],
  );

  const openGroupChat = React.useCallback(
    (group?: Group) => {
      setDirectoryView(getDirectoryViewByGroup(group));
      setSkipAutoLoadGroupId(undefined);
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
      setSkipAutoLoadGroupId(undefined);
      setActiveChatTarget({
        type: 'private',
        id: member.userCode,
        title,
      });
    },
    [currentUserCode, notifyInfo],
  );

  const openRecentChat = React.useCallback((conversation: Conversation) => {
    const targetId = getConvField(conversation, 'targetId', 'targetid')?.trim();
    if (!targetId) {
      return;
    }
    setDirectoryView('recent-chats');
    setSkipAutoLoadGroupId(undefined);
    setActiveChatTarget({
      type: getConversationTargetType(conversation),
      id: targetId,
      title: resolveConversationName(conversation, members, currentUserCode),
    });
  }, [members, currentUserCode]);

  const filteredMembers = React.useMemo(() => {
    const query = normalizeText(memberSearchText);
    return members.filter((member) => matchesMemberSearch(member, query));
  }, [memberSearchText, members]);

  const filteredGroups = React.useMemo(() => {
    const query = normalizeText(groupSearchText);
    const targetKind = getGroupKindForDirectoryView(directoryView);
    return groups.filter(
      (group) => getGroupKindCode(group) === targetKind && matchesGroupSearch(group, query),
    );
  }, [directoryView, groupSearchText, groups]);

  const groupDirectoryKind = getGroupKindForDirectoryView(directoryView);

  const recentChatsDirectory = (
    <>
      <div className="members__pane-header members__pane-header--recent">
        <span className="members__pane-title">历史消息</span>
      </div>
      <div className="members__list">
        {recentChats.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            className="members__empty"
            description="暂无历史消息"
          />
        ) : (
          recentChats.map((conversation) => {
            const title = resolveConversationName(conversation, members, currentUserCode);
            const description = getConversationDescription(conversation);
            const avatarClass = getConversationAvatarClass(conversation);
            const targetType = getConversationTargetType(conversation);
            const targetId = getConvField(conversation, 'targetId', 'targetid')?.trim() || '';
            const isActive =
              activeChatTarget?.type === targetType && activeChatTarget.id === targetId;
            return (
              <div
                key={`${getConvField(conversation, 'conversationType', 'conversationtype') ?? ''}:${targetId}`}
                className={`members__list-item ${isActive ? 'members__list-item--active' : ''}`}
                onClick={() => openRecentChat(conversation)}
              >
                <Avatar size={30} className={`members__avatar ${avatarClass}`}>
                  {getConversationAvatarInitial(conversation)}
                </Avatar>
                <div className="members__member-info">
                  <span className="members__name">{title}</span>
                  <span className="members__description">{description}</span>
                </div>
                <span className="members__conversation-time">
                  {formatConversationTime(getConvField(conversation, 'lastMsgTime', 'lastmsgtime') as Conversation['lastMsgTime'])}
                </span>
              </div>
            );
          })
        )}
      </div>
    </>
  );

  const syncFocusTarget = React.useCallback((target: ChatTarget | undefined) => {
    if (!target) {
      return;
    }
    if (target.type === 'group') {
      const group = groupsRef.current.find((item) => item.groupId === target.id);
      setDirectoryView(getDirectoryViewByGroup(group));
      setActiveChatTarget(target);
      if (group && !matchesGroupSearch(group, normalizeText(groupSearchTextRef.current))) {
        setGroupSearchText('');
      }
      return;
    }
    setDirectoryView('recent-chats');
    setActiveChatTarget(target);
  }, []);

  React.useEffect(() => {
    if (!open) {
      return;
    }
    // Only react to external target changes. Avoid re-applying this on list refreshes,
    // otherwise manual directory switches can be overwritten by async updates.
    syncFocusTarget(focusTarget);
  }, [focusTarget, open, syncFocusTarget]);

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

  const addMemberUserOptions = React.useMemo(() => {
    const currentMemberCodes = new Set(members.map((item) => item.userCode));
    return allUserOptions.filter((option) => !currentMemberCodes.has(option.value));
  }, [allUserOptions, members]);

  const createGroupUserOptions = React.useMemo(
    () =>
      members
        .map((member) => {
          const userCode = member.userCode?.trim();
          if (!userCode) {
            return null;
          }
          const userName = member.userName?.trim();
          return {
            value: userCode,
            label: userName ? `${userName} (${userCode})` : userCode,
          };
        })
        .filter((option): option is MemberUserOption => Boolean(option)),
    [members],
  );

  const openAddMemberModal = React.useCallback(() => {
    addMemberForm.resetFields();
    setIsAddMemberModalOpen(true);
  }, [addMemberForm]);

  const openCreateGroupModal = React.useCallback(() => {
    createGroupForm.resetFields();
    setIsCreateGroupModalOpen(true);
  }, [createGroupForm]);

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
        <Tooltip title="添加成员">
          <Button
            type="text"
            size="small"
            icon={<UserPlus size={14} />}
            onClick={openAddMemberModal}
          />
        </Tooltip>
      </div>

      <div className="members__list">
        {filteredMembers.length === 0 ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} className="members__empty" description="暂无项目组员" />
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

            return (
              <div
                key={member.userCode}
                ref={(node) => {
                  memberItemRefs.current.set(member.userCode, node);
                }}
                className={`members__list-item ${isActivePrivateChat ? 'members__list-item--active' : ''}`}
                onClick={() => openPrivateChat(member)}
              >
                <Avatar size={30} className={`members__avatar ${avatarToneClass}`}>
                  {getDisplayInitial(name, '成')}
                </Avatar>
                <div className="members__member-info">
                  <span className="members__name">{name}</span>
                  <span className="members__description">{description}</span>
                </div>
                {isSelf ? (<Tag color="blue">我</Tag>) : null}
                {isManager ? (<Tag color="gold">管理员</Tag>) : null}
                {canRemove ? (
                  <Tooltip title="删除成员">
                    <Popconfirm
                      title={`确认删除成员「${name}」吗？`}
                      okButtonProps={{ danger: true, loading: submitting }}
                      onConfirm={(event) => handleRemoveMember(member.userCode, event)}
                      onCancel={stopEventPropagation}
                    >
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<X size={14} />}
                        loading={submitting}
                        className="members__remove-button"
                        onClick={(event) => stopEventPropagation(event)}
                      />
                    </Popconfirm>
                  </Tooltip>
                ) : null}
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
          placeholder={
            GROUP_KIND_META[groupDirectoryKind].searchPlaceholder
          }
          prefix={<Search size={14} />}
          value={groupSearchText}
          className="members__search-input"
          onChange={(event) => setGroupSearchText(event.target.value)}
        />
        {directoryView === 'group-chats' ? (
          <Tooltip title="创建群聊">
            <Button
              type="text"
              size="small"
              icon={<MessageCirclePlus size={14} />}
              onClick={openCreateGroupModal}
            />
          </Tooltip>
        ) : null}
      </div>
      <div className="members__group-list">
        {!groupsLoaded ? (
          <Spin className="members__loading" />
        ) : filteredGroups.length === 0 ? (
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            className="members__empty"
            description={
              GROUP_KIND_META[groupDirectoryKind].emptyDescription
            }
          />
        ) : (
          filteredGroups.map((group) => {
            const title = getGroupTitle(group, projectName);
            const groupKindCode = getGroupKindCode(group);
            const avatarToneClass = getGroupAvatarToneClass(group);
            const isActiveGroupChat =
              activeChatTarget?.type === 'group' && activeChatTarget.id === group.groupId;
            const isGroupCreator = Boolean(
              currentUserCode &&
              group.creator?.trim() &&
              group.creator.trim() === currentUserCode,
            );
            const canDeleteGroup = isGroupCreator && groupKindCode !== 'W' && groupKindCode !== 'U';
            const canLeaveGroup = groupKindCode !== 'W';
            return (
              <div
                key={group.groupId}
                className={`members__group-item ${isActiveGroupChat ? 'members__group-item--active' : ''}`}
                onClick={() => openGroupChat(group)}
              >
                <Avatar size={30} className={`members__avatar ${avatarToneClass}`}>
                  {getDisplayInitial(
                    title,
                    groupKindCode === 'W' ? '工' : groupKindCode === 'U' ? '组' : '群',
                  )}
                </Avatar>
                <span className="members__group-name">{title}</span>
                {canDeleteGroup ? (
                  <Tooltip title="删除群聊">
                    <Popconfirm
                      title={`确认删除群聊「${title}」吗？`}
                      okButtonProps={{ danger: true, loading: submitting }}
                      onConfirm={(event) => void handleDeleteGroup(group, event)}
                      onCancel={stopEventPropagation}
                    >
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<X size={14} />}
                        loading={submitting}
                        className="members__remove-button"
                        onClick={(event) => stopEventPropagation(event)}
                      />
                    </Popconfirm>
                  </Tooltip>
                ) : canLeaveGroup ? (
                  <Tooltip title="退出群聊">
                    <Popconfirm
                      title={`确认退出群聊「${title}」吗？`}
                      okButtonProps={{ danger: true, loading: submitting }}
                      onConfirm={(event) => void handleLeaveGroup(group, event)}
                    >
                      <Button
                        type="text"
                        size="small"
                        danger
                        icon={<LogOut size={14} />}
                        loading={submitting}
                        className="members__remove-button"
                        onClick={(event) => stopEventPropagation(event)}
                      />
                    </Popconfirm>
                  </Tooltip>
                ) : null}
              </div>
            );
          })
        )}
      </div>
    </>
  );

  const leftPane = (
    <div className="members__pane-shell">
      <div className="members__directory-rail">
        <Tooltip title="消息" placement="left">
          <Button
            className={`members__directory-button ${directoryView === 'recent-chats' ? 'members__directory-button--active' : ''
              }`}
            aria-pressed={directoryView === 'recent-chats'}
            icon={<MessageSquareMore size={17} />}
            onClick={activateRecentChatDirectory}
          />
        </Tooltip>
        <Tooltip title="组员" placement="left">
          <Button
            className={`members__directory-button ${directoryView === 'members' ? 'members__directory-button--active' : ''
              }`}
            aria-pressed={directoryView === 'members'}
            icon={<Users size={17} />}
            onClick={() => void activateMemberDirectory()}
          />
        </Tooltip>
        <Tooltip title="群聊" placement="left">
          <Button
            className={`members__directory-button ${directoryView === 'group-chats' ? 'members__directory-button--active' : ''
              }`}
            aria-pressed={directoryView === 'group-chats'}
            icon={<MessagesSquare size={18} />}
            onClick={() => void activateGroupDirectory('group-chats')}
          />
        </Tooltip>
        <Tooltip title="工作组" placement="left">
          <Button
            className={`members__directory-button ${directoryView === 'work-groups' ? 'members__directory-button--active' : ''
              }`}
            aria-pressed={directoryView === 'work-groups'}
            icon={<BriefcaseBusiness size={18} />}
            onClick={() => void activateGroupDirectory('work-groups')}
          />
        </Tooltip>
        <Tooltip title="组织架构" placement="left">
          <Button
            className={`members__directory-button ${directoryView === 'organization-groups' ? 'members__directory-button--active' : ''
              }`}
            aria-pressed={directoryView === 'organization-groups'}
            icon={<Building2 size={18} />}
            onClick={() => void activateGroupDirectory('organization-groups')}
          />
        </Tooltip>
      </div>
      <div className="members__pane">
        {directoryView === 'recent-chats'
          ? recentChatsDirectory
          : directoryView === 'members'
            ? memberDirectory
            : groupDirectory}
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
      skipAutoLoadGroupId={skipAutoLoadGroupId}
      onGroupMemberSelect={openPrivateChat}
      onGroupMemberRemove={handleRemoveGroupMember}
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
        width={directoryView === 'group-chats' || directoryView === 'work-groups' || directoryView === 'organization-groups' ? 900 : 800}
        height={600}
        onClose={onClose}
      >
        {!applicationId ? (
          <Empty image={Empty.PRESENTED_IMAGE_SIMPLE} description="缺少当前项目上下文" />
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
        title="添加成员"
        open={open && isAddMemberModalOpen}
        onCancel={() => {
          setIsAddMemberModalOpen(false);
          addMemberForm.resetFields();
        }}
        onOk={() => void handleAddMemberModalSubmit()}
        confirmLoading={submitting}
        okButtonProps={{ disabled: selectedAddMemberUserCodes.length === 0 }}
        destroyOnHidden
      >
        <Form
          form={addMemberForm}
          className="members-modal-form"
          labelCol={{ span: 3 }}
          initialValues={{ userCodes: [] }}
        >
          <Form.Item
            label="成员"
            name="userCodes"
            rules={[{ required: true, type: 'array', min: 1, message: '请选择成员' }]}
          >
            <Select
              mode="multiple"
              allowClear
              showSearch
              options={addMemberUserOptions}
              optionFilterProp="label"
            />
          </Form.Item>
        </Form>
      </Modal>

      <Modal
        centered
        mask={{ closable: false }}
        title="创建群聊"
        open={open && isCreateGroupModalOpen}
        onCancel={() => {
          setIsCreateGroupModalOpen(false);
          createGroupForm.resetFields();
        }}
        onOk={() => void handleCreateGroupModalSubmit()}
        confirmLoading={submitting}
        okButtonProps={{
          disabled: !newGroupName.trim() || selectedCreateGroupUserCodes.length === 0,
        }}
        destroyOnHidden
      >
        <Form
          form={createGroupForm}
          className="members-modal-form"
          labelCol={{ span: 4 }}
          initialValues={{ groupName: '', groupNotice: '', userCodes: [] }}
        >
          <Form.Item
            label="群名称"
            name="groupName"
            rules={[{ required: true, whitespace: true, message: '请输入群名称' }]}
          >
            <Input allowClear />
          </Form.Item>
          <Form.Item
            label="群成员"
            name="userCodes"
            rules={[{ required: true, type: 'array', min: 1, message: '请选择群成员' }]}
          >
            <Select
              mode="multiple"
              allowClear
              showSearch
              options={createGroupUserOptions}
              optionFilterProp="label"
            />
          </Form.Item>
          <Form.Item label="群公告" name="groupNotice">
            <Input.TextArea allowClear rows={3} maxLength={200} showCount />
          </Form.Item>
        </Form>
      </Modal>
    </>
  );
}
