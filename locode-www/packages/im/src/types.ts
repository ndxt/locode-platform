import type React from 'react';
import type { Api } from './core/api';

export type ConversationType = 'C' | 'G';

export interface Message {
  msgId?: string | undefined;
  msgType: string;
  clientMsgId?: string | undefined;
  groupId?: string | undefined;
  sender?: string | undefined;
  senderName?: string | undefined;
  receiver?: string | undefined;
  sendTime?: string | number | Date | undefined;
  msgState?: string | undefined;
  readTime?: string | number | Date | undefined;
  contentType?: string | undefined;
  content?: string | undefined;
  extraParams?: string | undefined;
  pending?: boolean | undefined;
  failed?: boolean | undefined;
}

export interface Group {
  groupId?: string | undefined;
  topUnit?: string | undefined;
  groupType?: string | undefined;
  groupName?: string | undefined;
  creator?: string | undefined;
  createTime?: string | number | Date | undefined;
  groupNotice?: string | undefined;
  isDeleted?: boolean | undefined;
  lastUpdator?: string | undefined;
  lastUpdateTime?: string | number | Date | undefined;
}

export interface GroupMember {
  groupId?: string | undefined;
  userCode?: string | undefined;
  groupMemo?: string | undefined;
  roleCode?: string | undefined;
  groupAlias?: string | undefined;
  joinTime?: string | number | Date | undefined;
  lastReadTime?: string | number | Date | undefined;
}

export interface Conversation {
  conversationType?: ConversationType | string | undefined;
  targetId?: string | undefined;
  targetName?: string | undefined;
  lastMsgContent?: string | undefined;
  lastMsgTime?: string | number | Date | undefined;
  lastMsgType?: string | undefined;
  unreadCount?: number | undefined;
}

export interface PageResult<T> {
  objList: T[];
  pageDesc?: Record<string, unknown> | undefined;
}

export interface ChatTarget {
  type: 'group' | 'private';
  id: string;
  title: string;
}

export interface Member {
  userCode: string;
  userName?: string | undefined;
  roleCode?: string | undefined;
  authDesc?: string | undefined;
}

export interface MemberUserOption {
  label: string;
  value: string;
}

export type BackendRequest = <T>(
  path: string,
  options?: { method?: string; query?: Record<string, unknown>; body?: unknown },
) => Promise<T>;

export interface UploadedFile {
  fileId?: string | undefined;
  fileName?: string | undefined;
  fileUrl?: string | undefined;
  previewUrl?: string | undefined;
  url?: string | undefined;
}

export interface PageQuery {
  pageSize?: number | undefined;
  currentPage?: number | undefined;
}

export type SocketEvent =
  | { type: 'connected' }
  | { type: 'disconnected' }
  | { type: 'message'; payload: Message }
  | { type: 'receipt'; payload: Message }
  | { type: 'online'; payload: Message }
  | { type: 'error'; payload: Message };

export type SocketListener = (event: SocketEvent) => void;

export interface SockJsFactory {
  new (url: string, reserved?: unknown, options?: unknown): WebSocket;
  (url: string, reserved?: unknown, options?: unknown): WebSocket;
}

export interface StompClientOptions {
  tokenProvider?: (() => string | undefined) | undefined;
  endpoint?: string | undefined;
}

export interface ConnectionContextValue {
  connected: boolean;
  enabled: boolean;
  conversations: Conversation[];
  messages: Message[];
  totalUnread: number;
  error?: string | undefined;
  clearError: () => void;
  refreshConversations: () => Promise<void>;
  mergeMessages: (messages: Message[]) => void;
  setActiveConversation: (conversationKey?: string | undefined) => void;
  sendPrivateMessage: (receiver: string, content: string, contentType?: string) => boolean;
  sendGroupMessage: (groupId: string, content: string, contentType?: string) => boolean;
  markChatRead: (sender: string) => boolean;
  markGroupRead: (groupId: string) => boolean;
  api?: Api | undefined;
}

export interface ConnectionProviderProps {
  children: React.ReactNode;
  enabled?: boolean | undefined;
  request?: BackendRequest | undefined;
  resetKey?: string | undefined;
  currentUserCode?: string | undefined;
  endpoint?: string | undefined;
  tokenProvider?: (() => string | undefined) | undefined;
  onIncomingMessage?: ((message: Message) => void) | undefined;
  fileUrlResolver?: ((fileId: string) => string) | undefined;
}

export interface PanelProps {
  visible?: boolean | undefined;
  autoSelectProjectGroup?: boolean | undefined;
  allowGroupManagement?: boolean | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  currentUserCode?: string | undefined;
  projectName?: string | undefined;
  members: Member[];
  groups: Group[];
  groupsLoaded?: boolean | undefined;
  activeTarget?: ChatTarget | undefined;
  skipAutoLoadGroupId?: string | undefined;
  onGroupMemberSelect?: ((member: Member) => void) | undefined;
  onGroupMemberRemove?: ((groupId: string, userCode: string) => Promise<void>) | undefined;
  onGroupUpdated?: ((group: Group) => void) | undefined;
}

export interface UploadButtonProps {
  disabled?: boolean | undefined;
  onFilesSelected: (files: File[]) => void;
  title?: string | undefined;
}

export interface LoadMessagesOptions {
  silent?: boolean;
  markRead?: boolean;
}

export interface ImFilePayload {
  url?: string | undefined;
  name?: string | undefined;
  fileId?: string | undefined;
  size?: number | undefined;
  mime?: string | undefined;
}

export type GroupKindCode = 'W' | 'U' | 'G';

export type DirectoryView =
  | 'recent-chats'
  | 'members'
  | 'work-groups'
  | 'organization-groups'
  | 'group-chats';

export interface AddMemberFormValues {
  userCodes?: string[] | undefined;
}

export interface CreateGroupFormValues {
  groupName?: string | undefined;
  groupNotice?: string | undefined;
  userCodes?: string[] | undefined;
}

export interface PropagationEvent {
  preventDefault?: () => void;
  stopPropagation?: () => void;
}

export interface FloatingDialogProps {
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

export interface ChatWorkspaceProps {
  view: DirectoryView;
  onViewChange: (view: DirectoryView) => void;
  memberLabel?: string | undefined;
  directory: React.ReactNode;
  panelProps: PanelProps;
  panelKey?: string | undefined;
  className?: string | undefined;
}

export interface ChatDirectoryItem {
  key: string;
  target: ChatTarget;
  title: string;
  description?: string | undefined;
  avatar?: React.ReactNode;
  unreadCount?: number | undefined;
  trailing?: React.ReactNode;
}

export interface ChatDirectoryProps {
  title: string;
  items: ChatDirectoryItem[];
  loading?: boolean | undefined;
  search: string;
  onSearchChange: (search: string) => void;
  onRefresh: () => void | Promise<void>;
  refreshing?: boolean | undefined;
  emptyText: string;
  error?: string | undefined;
  activeTarget?: ChatTarget | undefined;
  onSelect: (target: ChatTarget) => void;
  actions?: React.ReactNode;
}
