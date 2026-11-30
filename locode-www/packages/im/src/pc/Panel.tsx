import { imText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import React from 'react';
import Chat, { Bubble, FileCard, type MessageProps } from '@chatui/core';
import '@chatui/core/dist/index.css';
import {
  Alert,
  App,
  Avatar,
  Button,
  Empty,
  Form,
  Image,
  Input,
  Modal,
  Popconfirm,
  Select,
  Spin,
  Tag,
  Tooltip,
  Typography,
} from 'antd';
import {
  FileText,
  LogOut,
  MessageCirclePlus,
  Pencil,
  RefreshCw,
  Save,
  ShieldMinus,
  ShieldPlus,
  UploadCloud,
  UserPlus,
  X,
} from 'lucide-react';
import { useConnection } from '../core/connection-provider';
import { memberOptions } from '../core/people';
import {
  getMessageTimestamp,
  isGroupMessageForTarget,
  isPrivateMessageForTarget,
  sortMessages,
} from '../core/message-utils';
import type {
  AddMemberFormValues,
  ChatTarget,
  Group,
  GroupMember,
  ImFilePayload,
  LoadMessagesOptions,
  Message,
  Member,
  PanelProps,
  PropagationEvent,
  UploadedFile,
} from '../types';
import { UploadButton } from './Upload';
import { ConnectionStatus } from './ConnectionStatus';
import '../style.css';

const DISCONNECTED_REFRESH_INTERVAL = 30000;

const MEMBER_AVATAR_GRADIENTS = [
  ['#1677ff', '#4096ff'],
  ['#08979c', '#36cfc9'],
  ['#722ed1', '#9254de'],
  ['#c41d7f', '#eb2f96'],
  ['#d48806', '#faad14'],
  ['#389e0d', '#73d13d'],
  ['#096dd9', '#13c2c2'],
  ['#2f54eb', '#597ef7'],
] as const;

function getMemberName(members: Member[], userCode?: string): string {
  if (!userCode) {
    return '';
  }
  const member = members.find((item) => item.userCode === userCode);
  return member?.userName?.trim() || '';
}

function getStableToneIndex(value: string, fallback: number): number {
  const source = value.trim();
  if (!source) {
    return fallback % 8;
  }
  let hash = 0;
  for (let index = 0; index < source.length; index += 1) {
    hash = (hash * 31 + source.charCodeAt(index)) >>> 0;
  }
  return hash % 8;
}

function getMemberAvatarToneClass(member: Member, index: number): string {
  const tones = ['blue', 'teal', 'violet', 'rose', 'amber', 'green', 'cyan', 'indigo'] as const;
  const toneIndex = getStableToneIndex(member.userCode || member.userName || '', index);
  return `members__avatar--${tones[toneIndex]}`;
}

function getAvatarLabel(name: string, fallback: string): string {
  const source = name.trim() || fallback.trim();
  return source ? source.slice(0, 1).toUpperCase() : '?';
}

function createMemberAvatarDataUrl(name: string, stableKey: string): string {
  const toneIndex = getStableToneIndex(stableKey || name, 0);
  const [startColor, endColor] = MEMBER_AVATAR_GRADIENTS[toneIndex] ?? MEMBER_AVATAR_GRADIENTS[0];
  const label = getAvatarLabel(name, stableKey);
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="64" height="60" viewBox="0 0 64 64">
<defs>
<linearGradient id="g" x1="0%" y1="0%" x2="100%" y2="100%">
<stop offset="0%" stop-color="${startColor}"/>
<stop offset="100%" stop-color="${endColor}"/>
</linearGradient>
</defs>
<circle cx="30" cy="30" r="32" fill="url(#g)"/>
<text x="50%" y="48%" dominant-baseline="central" text-anchor="middle" fill="#ffffff" font-family="Segoe UI, Arial, sans-serif" font-size="28">${label}</text>
</svg>`;
  return `data:image/svg+xml;utf8,${encodeURIComponent(svg)}`;
}

function normalizeGroupMember(groupMember: GroupMember, members: Member[]): Member | undefined {
  const userCode = groupMember.userCode?.trim();
  if (!userCode) {
    return undefined;
  }
  const matchedMember = members.find((item) => item.userCode === userCode);
  return {
    userCode,
    userName: matchedMember?.userName?.trim() || groupMember.groupAlias?.trim() || userCode,
    roleCode: groupMember.roleCode?.trim(),
    authDesc:
      matchedMember?.authDesc?.trim() ||
      groupMember.groupMemo?.trim() ||
      groupMember.roleCode?.trim(),
  };
}

function toChatMessage(
  message: Message,
  input: { currentUserCode?: string | undefined; members: Member[]; peer?: ChatTarget | undefined },
): MessageProps {
  const sender = message.sender ?? '';
  const isSelf = sender && sender === input.currentUserCode;
  const createdAt = getMessageTimestamp(message);
  const stableUserCode = (isSelf ? input.currentUserCode : sender) ?? '';
  const peer = input.peer?.id === sender ? input.peer : undefined;
  const peerName = peer?.title !== sender ? peer?.title : undefined;
  const displayName = isSelf
    ? getMemberName(input.members, input.currentUserCode) ||
      message.senderName?.trim() ||
      imText('me')
    : peerName ||
      message.senderName?.trim() ||
      getMemberName(input.members, sender) ||
      sender ||
      imText('member');
  return {
    _id:
      message.msgId ||
      `${message.msgType || 'M'}-${sender}-${message.receiver || message.groupId || ''}-${createdAt || Date.now()}`,
    type: message.contentType || 'text',
    content: {
      text: message.content || '',
      raw: message,
    },
    ...(createdAt ? { createdAt } : {}),
    position: message.msgType === 'S' ? 'center' : isSelf ? 'right' : 'left',
    hasTime: true,
    status: message.failed ? 'fail' : message.pending ? 'pending' : 'sent',
    user: {
      ...(peer && !isSelf ? { name: displayName } : {}),
      avatar: createMemberAvatarDataUrl(displayName, stableUserCode),
      avatarAlt: displayName,
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function getContentRecord(message: MessageProps): Record<string, unknown> {
  return isRecord(message.content) ? message.content : {};
}

function pickString(record: Record<string, unknown>, keys: string[]): string {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'string' && value.trim()) {
      return value.trim();
    }
  }
  return '';
}

function pickNumber(record: Record<string, unknown>, keys: string[]): number | undefined {
  for (const key of keys) {
    const value = record[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      return value;
    }
    if (typeof value === 'string' && value.trim()) {
      const parsed = Number(value);
      if (Number.isFinite(parsed)) {
        return parsed;
      }
    }
  }
  return undefined;
}

function isImageFile(file: File): boolean {
  return (
    file.type.startsWith('image/') ||
    /\.(?:png|jpe?g|gif|webp|bmp|svg|avif|heic|heif)$/i.test(file.name)
  );
}

function parseStructuredFileContent(value: unknown): ImFilePayload | undefined {
  if (typeof value !== 'string' || !value.trim()) {
    return undefined;
  }
  try {
    const parsed = JSON.parse(value) as unknown;
    if (!isRecord(parsed)) {
      return undefined;
    }
    const url = pickString(parsed, ['url', 'fileUrl', 'downloadUrl', 'previewUrl']);
    const name = pickString(parsed, ['name', 'fileName']);
    const fileId = pickString(parsed, ['fileId', 'id']);
    const size = pickNumber(parsed, ['size', 'fileSize']);
    const mime = pickString(parsed, ['mime', 'fileType']);
    return url || name || fileId
      ? {
          ...(url ? { url } : {}),
          ...(name ? { name } : {}),
          ...(fileId ? { fileId } : {}),
          ...(size !== undefined ? { size } : {}),
          ...(mime ? { mime } : {}),
        }
      : undefined;
  } catch {
    return undefined;
  }
}

function resolveUploadedFileUrl(file: UploadedFile): string {
  return file.previewUrl?.trim() || file.fileUrl?.trim() || file.url?.trim() || '';
}

function renderMessageContent(message: MessageProps) {
  if (message.type === 'image') {
    const content = getContentRecord(message);
    const src =
      typeof content.url === 'string'
        ? content.url
        : typeof content.text === 'string'
          ? content.text
          : '';
    if (src) {
      return (
        <Image
          className="chat-panel__image-message"
          src={src}
          alt={typeof content.name === 'string' ? content.name : imText('image')}
        />
      );
    }
  }
  if (message.type === 'file') {
    const content = getContentRecord(message);
    const file = content.file;
    if (typeof File !== 'undefined' && file instanceof File) {
      return <FileCard file={file} />;
    }
    const filePayload = parseStructuredFileContent(
      typeof content.text === 'string' ? content.text : undefined,
    );
    const name =
      (typeof content.name === 'string' && content.name.trim()) ||
      filePayload?.name ||
      imText('file');
    const url = (typeof content.url === 'string' && content.url.trim()) || filePayload?.url || '';
    return (
      <div className="chat-panel__file-message">
        <span className="chat-panel__file-icon">
          <FileText size={16} />
        </span>
        <span className="chat-panel__file-meta">
          <span className="chat-panel__file-name">{name}</span>
          {url ? (
            <Typography.Link href={url} target="_blank" rel="noreferrer">
              {imText('openFile')}
            </Typography.Link>
          ) : (
            <span className="chat-panel__file-link chat-panel__file-link--disabled">
              {imText('filePreviewIsUnavailable')}
            </span>
          )}
        </span>
      </div>
    );
  }
  const text = String(message.content?.text ?? '');
  return <Bubble content={text} />;
}

function stopEventPropagation(event?: PropagationEvent) {
  event?.preventDefault?.();
  event?.stopPropagation?.();
}

export function Panel({
  visible = true,
  applicationId,
  topUnit,
  currentUserCode,
  members,
  groupsLoaded,
  activeTarget: resolvedTarget,
  onGroupMemberSelect,
  onGroupUpdated,
  onGroupRemoved,
  onStartGroupFromPrivate,
}: PanelProps) {
  const locale = useCurrentLocale();
  const { message: messageApi } = App.useApp();
  const {
    api,
    connected,
    error: connectionError,
    clearError: clearConnectionError,
    messages,
    mergeMessages,
    setActiveConversation,
    sendPrivateMessage,
    sendGroupMessage,
    markChatRead,
    markGroupRead,
  } = useConnection();
  const [loading, setLoading] = React.useState(false);
  const [loadedConversationKey, setLoadedConversationKey] = React.useState<string>();
  const [uploading, setUploading] = React.useState(false);
  const [dragActive, setDragActive] = React.useState(false);
  const [uploadingFileNames, setUploadingFileNames] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | undefined>(undefined);
  const [groupMembersLoading, setGroupMembersLoading] = React.useState(false);
  const [groupMemberRows, setGroupMemberRows] = React.useState<GroupMember[]>([]);
  const [groupMemberRowsGroupId, setGroupMemberRowsGroupId] = React.useState<string | undefined>(
    undefined,
  );
  const [currentGroup, setCurrentGroup] = React.useState<Group | undefined>(undefined);
  const [groupNoticeDraft, setGroupNoticeDraft] = React.useState('');
  const [editingGroupNotice, setEditingGroupNotice] = React.useState(false);
  const [savingGroupNotice, setSavingGroupNotice] = React.useState(false);
  const [isAddGroupMemberModalOpen, setIsAddGroupMemberModalOpen] = React.useState(false);
  const [addingGroupMembers, setAddingGroupMembers] = React.useState(false);
  const [inviteError, setInviteError] = React.useState<string>();
  const [changingRoleOf, setChangingRoleOf] = React.useState<string>();
  const [addGroupMemberForm] = Form.useForm<AddMemberFormValues>();
  const selectedAddGroupMemberUserCodes = Form.useWatch('userCodes', addGroupMemberForm) ?? [];
  const messageSyncingRef = React.useRef(false);
  const invitationRequestRef = React.useRef<number | undefined>(undefined);
  const requestGenerationRef = React.useRef(0);
  React.useLayoutEffect(() => {
    requestGenerationRef.current += 1;
    messageSyncingRef.current = false;
    return () => {
      requestGenerationRef.current += 1;
    };
  }, [
    resolvedTarget?.id,
    resolvedTarget?.type,
    api,
    applicationId,
    currentUserCode,
    topUnit,
    visible,
  ]);
  const dragDepthRef = React.useRef(0);
  const activeError = error ?? connectionError;

  const canUpload = Boolean(applicationId && topUnit);
  const resolvedTargetType = resolvedTarget?.type;
  const resolvedTargetId = resolvedTarget?.id;
  const activeGroup = React.useMemo(() => {
    if (resolvedTargetType !== 'group' || !resolvedTargetId) {
      return undefined;
    }
    return currentGroup?.groupId?.trim() === resolvedTargetId ? currentGroup : undefined;
  }, [currentGroup, resolvedTargetId, resolvedTargetType]);
  const visibleGroupMemberRows = React.useMemo(() => {
    if (resolvedTargetType !== 'group' || !resolvedTargetId) {
      return [];
    }
    return groupMemberRowsGroupId === resolvedTargetId ? groupMemberRows : [];
  }, [groupMemberRows, groupMemberRowsGroupId, resolvedTargetId, resolvedTargetType]);
  const groupMembers = React.useMemo(
    () =>
      visibleGroupMemberRows
        .map((groupMember) => normalizeGroupMember(groupMember, members))
        .filter((member): member is Member => Boolean(member)),
    [members, visibleGroupMemberRows],
  );
  const availableGroupMemberOptions = React.useMemo(() => {
    const currentGroupMemberCodes = new Set(groupMembers.map((member) => member.userCode));
    return memberOptions(
      members.filter(
        ({ userCode }) => userCode !== currentUserCode && !currentGroupMemberCodes.has(userCode),
      ),
    );
  }, [currentUserCode, groupMembers, members]);

  const peer = resolvedTarget?.type === 'private' ? resolvedTarget : undefined;
  const chatMessages = React.useMemo(
    () =>
      sortMessages(messages).map((message) =>
        toChatMessage(message, { currentUserCode, members, peer }),
      ),
    [currentUserCode, members, messages, peer],
  );

  React.useEffect(() => {
    if (!visible || !api || resolvedTargetType !== 'group' || !resolvedTargetId) {
      setCurrentGroup(undefined);
      setGroupMemberRows([]);
      setGroupMemberRowsGroupId(undefined);
      setGroupMembersLoading(false);
      setGroupNoticeDraft('');
      setEditingGroupNotice(false);
      setSavingGroupNotice(false);
      return;
    }
    let cancelled = false;
    const groupId = resolvedTargetId;
    setCurrentGroup(undefined);
    setGroupMemberRows([]);
    setGroupMemberRowsGroupId(undefined);
    setGroupNoticeDraft('');
    setEditingGroupNotice(false);
    setSavingGroupNotice(false);
    setGroupMembersLoading(true);
    api
      .getGroup(groupId)
      .then((group) => {
        if (cancelled) {
          return;
        }
        setCurrentGroup(group);
        setGroupNoticeDraft(group.groupNotice?.trim() || '');
        onGroupUpdated?.(group);
      })
      .catch(() => {
        if (!cancelled) {
          setCurrentGroup(undefined);
          setGroupNoticeDraft('');
        }
      });
    api
      .listGroupMembers(groupId)
      .then((result) => {
        if (cancelled) {
          return;
        }
        setGroupMemberRows(result);
        setGroupMemberRowsGroupId(groupId);
      })
      .catch(() => {
        if (!cancelled) {
          setGroupMemberRows([]);
          setGroupMemberRowsGroupId(undefined);
        }
      })
      .finally(() => {
        if (!cancelled) {
          setGroupMembersLoading(false);
        }
      });
    return () => {
      cancelled = true;
    };
  }, [
    api,
    applicationId,
    currentUserCode,
    onGroupUpdated,
    resolvedTargetId,
    resolvedTargetType,
    topUnit,
    visible,
  ]);

  const loadMessages = React.useCallback(
    async (options: LoadMessagesOptions = {}) => {
      if (!api || !resolvedTargetId || !resolvedTargetType) {
        return;
      }
      if (messageSyncingRef.current) {
        return;
      }
      const generation = requestGenerationRef.current;
      const silent = options.silent === true;
      messageSyncingRef.current = true;
      if (!silent) {
        setLoading(true);
        setError(undefined);
      }
      try {
        const result =
          resolvedTargetType === 'group'
            ? await api.listGroupMessages(resolvedTargetId)
            : await api.listChatMessages(resolvedTargetId);
        if (generation !== requestGenerationRef.current) return;
        mergeMessages(result);
        setLoadedConversationKey(
          `${resolvedTargetType === 'group' ? 'G' : 'C'}:${resolvedTargetId}`,
        );
        if (options.markRead !== false && visible && document.visibilityState !== 'hidden') {
          if (resolvedTargetType === 'group') {
            markGroupRead(resolvedTargetId);
          } else {
            markChatRead(resolvedTargetId);
          }
        }
      } catch (err) {
        if (generation !== requestGenerationRef.current) return;
        if (!silent) {
          setError(err instanceof Error ? err.message : imText('messagesFailedToLoad'));
        }
      } finally {
        if (generation === requestGenerationRef.current) {
          messageSyncingRef.current = false;
          if (!silent) {
            setLoading(false);
          }
        }
      }
    },
    [
      api,
      markChatRead,
      markGroupRead,
      mergeMessages,
      resolvedTargetId,
      resolvedTargetType,
      visible,
    ],
  );

  React.useEffect(() => {
    if (visible) void loadMessages();
  }, [loadMessages, visible]);

  React.useEffect(() => {
    if (!visible) return;
    if (connected) void loadMessages({ silent: true });
    const onVisible = () => {
      if (document.visibilityState !== 'hidden') void loadMessages({ silent: true });
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => document.removeEventListener('visibilitychange', onVisible);
  }, [connected, loadMessages, visible]);

  React.useEffect(() => {
    if (!visible || !api || !resolvedTargetId || !resolvedTargetType || connected) {
      return undefined;
    }
    const intervalId = window.setInterval(() => {
      if (document.visibilityState === 'hidden') {
        return;
      }
      void loadMessages({ silent: true, markRead: false });
    }, DISCONNECTED_REFRESH_INTERVAL);
    return () => window.clearInterval(intervalId);
  }, [api, connected, loadMessages, resolvedTargetId, resolvedTargetType, visible]);

  const visibleMessages = React.useMemo(() => {
    if (!resolvedTargetId || !resolvedTargetType) {
      return [];
    }
    return chatMessages.filter((message) => {
      const raw = message.content?.raw as Message | undefined;
      if (!raw) {
        return true;
      }
      return resolvedTargetType === 'group'
        ? isGroupMessageForTarget(raw, resolvedTargetId)
        : isPrivateMessageForTarget(raw, resolvedTargetId, currentUserCode);
    });
  }, [chatMessages, currentUserCode, resolvedTargetId, resolvedTargetType]);

  React.useEffect(() => {
    const key = `${resolvedTargetType === 'group' ? 'G' : 'C'}:${resolvedTargetId}`;
    if (!visible || !resolvedTargetId || !resolvedTargetType || loadedConversationKey !== key) {
      setActiveConversation(undefined);
      return;
    }
    setActiveConversation(key);
    return () => setActiveConversation(undefined);
  }, [loadedConversationKey, resolvedTargetId, resolvedTargetType, setActiveConversation, visible]);

  const trySendMessage = React.useCallback(
    (type: string, content: string) => {
      const text = content.trim();
      if (!resolvedTarget || !text) return false;
      const contentType = canUpload ? type || 'text' : 'text';
      const sent =
        resolvedTarget.type === 'group'
          ? sendGroupMessage(resolvedTarget.id, text, contentType)
          : sendPrivateMessage(resolvedTarget.id, text, contentType);
      setError(sent ? undefined : imText('chatIsDisconnectedTheMessageHasNot'));
      return sent;
    },
    [canUpload, resolvedTarget, sendGroupMessage, sendPrivateMessage],
  );

  const handleAttachmentFiles = React.useCallback(
    async (files: File[]) => {
      if (files.length === 0) {
        return;
      }
      if (!api || !resolvedTarget || !applicationId || !topUnit) {
        setError(imText('theProjectOrTenantContextRequiredTo'));
        return;
      }
      const generation = requestGenerationRef.current;
      setUploading(true);
      setUploadingFileNames(files.map((file) => file.name));
      setError(undefined);
      try {
        for (const file of files) {
          const isImage = isImageFile(file);
          const uploadedFile = isImage
            ? await api.uploadImage({
                file,
                applicationId,
                topUnit,
              })
            : await api.uploadFile({
                file,
                applicationId,
                topUnit,
              });
          if (generation !== requestGenerationRef.current) return;
          const fileUrl = resolveUploadedFileUrl(uploadedFile);
          if (!fileUrl) {
            throw new Error(imText('fileUploadFailed', { value0: file.name }));
          }
          const content = isImage
            ? fileUrl
            : JSON.stringify({
                url: fileUrl,
                name: uploadedFile.fileName?.trim() || file.name,
                fileId: uploadedFile.fileId?.trim() || '',
                size: file.size,
                mime: file.type,
              });
          const contentType = isImage ? 'image' : 'file';
          const sent =
            resolvedTarget.type === 'group'
              ? sendGroupMessage(resolvedTarget.id, content, contentType)
              : sendPrivateMessage(resolvedTarget.id, content, contentType);
          if (!sent) {
            throw new Error(
              imText('attachmentDisconnected', {
                value0: isImage ? imText('image') : imText('file'),
              }),
            );
          }
        }
      } catch (reason) {
        if (generation !== requestGenerationRef.current) return;
        setError(reason instanceof Error ? reason.message : imText('fileSendingFailed'));
      } finally {
        if (generation === requestGenerationRef.current) {
          setUploading(false);
          setUploadingFileNames([]);
        }
      }
    },
    [api, applicationId, resolvedTarget, sendGroupMessage, sendPrivateMessage, topUnit],
  );

  const handleDragEnter = React.useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (!connected) {
        return;
      }
      dragDepthRef.current += 1;
      setDragActive(true);
    },
    [connected],
  );

  const handleDragOver = React.useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (!connected) {
        return;
      }
      event.dataTransfer.dropEffect = 'copy';
    },
    [connected],
  );

  const handleDragLeave = React.useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      if (!connected) {
        return;
      }
      dragDepthRef.current = Math.max(0, dragDepthRef.current - 1);
      if (dragDepthRef.current === 0) {
        setDragActive(false);
      }
    },
    [connected],
  );

  const handleDrop = React.useCallback(
    (event: React.DragEvent<HTMLDivElement>) => {
      event.preventDefault();
      event.stopPropagation();
      dragDepthRef.current = 0;
      setDragActive(false);
      if (!connected) {
        return;
      }
      const droppedFiles = Array.from(event.dataTransfer.files ?? []);
      void handleAttachmentFiles(droppedFiles);
    },
    [connected, handleAttachmentFiles],
  );

  const handlePastedImageSend = React.useCallback(
    async (file: File) => {
      if (!connected) {
        setError(imText('chatIsDisconnectedTheImageHasNot'));
        return;
      }
      await handleAttachmentFiles([file]);
    },
    [connected, handleAttachmentFiles],
  );

  const uploadStatusText = React.useMemo(() => {
    if (!uploading || uploadingFileNames.length === 0) {
      return '';
    }
    if (uploadingFileNames.length === 1) {
      return imText('sendingFile', { value0: uploadingFileNames[0] });
    }
    return imText('sendingFiles', {
      value0: uploadingFileNames[0],
      value1: uploadingFileNames.length,
    });
  }, [uploading, uploadingFileNames, locale]);
  const showGroupMembersPane = resolvedTargetType === 'group';
  const ordinaryGroup = activeGroup?.groupType === 'G';
  const inScopeOrdinaryGroup = Boolean(ordinaryGroup && topUnit && activeGroup.topUnit === topUnit);
  const ownerCode = activeGroup?.creator?.trim();
  const isGroupOwner = Boolean(currentUserCode && ownerCode === currentUserCode);
  const currentGroupMember = groupMembers.find((member) => member.userCode === currentUserCode);
  const currentGroupRole = currentGroupMember?.roleCode;
  const canModerateGroup =
    inScopeOrdinaryGroup && (currentGroupRole === 'O' || currentGroupRole === 'M');
  const canEditGroupNotice = inScopeOrdinaryGroup && isGroupOwner;
  const canInviteGroupMembers = Boolean(inScopeOrdinaryGroup && currentGroupMember);
  const canAddGroupMembers = canInviteGroupMembers && availableGroupMemberOptions.length > 0;
  const canDeleteOrLeaveGroup = Boolean(
    inScopeOrdinaryGroup && (isGroupOwner || currentGroupMember) && onGroupRemoved,
  );
  const groupTitle = activeGroup?.groupName?.trim() || resolvedTarget?.title || imText('groupChat');
  const normalizedGroupNotice =
    activeGroup?.groupNotice?.trim() ||
    (activeGroup?.groupType === 'U'
      ? imText('defaultUnitGroupNotice', { value0: groupTitle })
      : '');
  const isGroupNoticeChanged = groupNoticeDraft.trim() !== normalizedGroupNotice;

  React.useEffect(() => {
    setIsAddGroupMemberModalOpen(false);
    setAddingGroupMembers(false);
    setInviteError(undefined);
    setChangingRoleOf(undefined);
    addGroupMemberForm.resetFields();
  }, [
    addGroupMemberForm,
    api,
    applicationId,
    currentUserCode,
    resolvedTargetId,
    resolvedTargetType,
    topUnit,
    visible,
  ]);

  const handleSaveGroupNotice = React.useCallback(async () => {
    if (
      !api ||
      !activeGroup?.groupId ||
      !canEditGroupNotice ||
      savingGroupNotice ||
      !isGroupNoticeChanged
    ) {
      return;
    }
    const groupId = activeGroup.groupId;
    const generation = requestGenerationRef.current;
    setSavingGroupNotice(true);
    setError(undefined);
    try {
      const nextGroup: Group = {
        ...activeGroup,
        groupNotice: groupNoticeDraft.trim(),
      };
      await api.updateGroup(groupId, nextGroup);
      if (generation !== requestGenerationRef.current) return;
      const freshGroup = await api.getGroup(groupId);
      if (generation !== requestGenerationRef.current) return;
      setCurrentGroup(freshGroup);
      setGroupNoticeDraft(freshGroup.groupNotice?.trim() || '');
      setEditingGroupNotice(false);
      onGroupUpdated?.(freshGroup);
    } catch (reason) {
      if (generation !== requestGenerationRef.current) return;
      setError(
        reason instanceof Error ? reason.message : imText('theGroupNoticeCouldNotBeUpdated'),
      );
    } finally {
      if (generation === requestGenerationRef.current) setSavingGroupNotice(false);
    }
  }, [
    activeGroup,
    api,
    groupNoticeDraft,
    isGroupNoticeChanged,
    canEditGroupNotice,
    onGroupUpdated,
    savingGroupNotice,
  ]);

  const handleRemoveGroupMember = React.useCallback(
    async (member: Member, event?: PropagationEvent) => {
      stopEventPropagation(event);
      const groupId = activeGroup?.groupId;
      const { userCode } = member;
      if (!api || !groupId || !canModerateGroup) return;
      const generation = requestGenerationRef.current;
      try {
        await api.removeGroupMember(groupId, userCode);
        if (generation !== requestGenerationRef.current) return;
        setGroupMemberRows((currentRows) =>
          currentRows.filter((groupMember) => groupMember.userCode?.trim() !== userCode),
        );
        void messageApi.success(imText('memberRemoved'));
      } catch (reason) {
        if (generation !== requestGenerationRef.current) return;
        void messageApi.error(
          reason instanceof Error ? reason.message : imText('theMemberCouldNotBeRemoved'),
        );
      }
    },
    [activeGroup?.groupId, api, canModerateGroup, messageApi],
  );

  const handleSetGroupMemberRole = async (userCode: string, roleCode: 'M' | 'U') => {
    const groupId = activeGroup?.groupId;
    if (!api || !groupId || !canModerateGroup || changingRoleOf) return;
    const generation = requestGenerationRef.current;
    setChangingRoleOf(userCode);
    try {
      await api.setGroupMemberRole(groupId, userCode, roleCode);
      if (generation !== requestGenerationRef.current) return;
      setGroupMemberRows((rows) =>
        rows.map((row) => (row.userCode?.trim() === userCode ? { ...row, roleCode } : row)),
      );
    } catch (reason) {
      if (generation !== requestGenerationRef.current) return;
      void messageApi.error(
        reason instanceof Error ? reason.message : imText('groupRoleUpdateFailed'),
      );
    } finally {
      if (generation === requestGenerationRef.current) setChangingRoleOf(undefined);
    }
  };

  const handleDeleteOrLeaveGroup = async () => {
    const groupId = activeGroup?.groupId;
    if (!api || !groupId || !canDeleteOrLeaveGroup) return;
    const generation = requestGenerationRef.current;
    try {
      if (isGroupOwner) await api.deleteGroup(groupId);
      else await api.leaveGroup(groupId);
      if (generation !== requestGenerationRef.current) return;
      onGroupRemoved?.(groupId);
    } catch (reason) {
      if (generation !== requestGenerationRef.current) return;
      void messageApi.error(reason instanceof Error ? reason.message : imText('groupActionFailed'));
    }
  };

  const openAddGroupMemberModal = () => {
    addGroupMemberForm.resetFields();
    setInviteError(undefined);
    setIsAddGroupMemberModalOpen(true);
  };

  const handleAddGroupMembersModalSubmit = async () => {
    const groupId = activeGroup?.groupId;
    const generation = requestGenerationRef.current;
    if (!api || !groupId || !canInviteGroupMembers || invitationRequestRef.current === generation)
      return;
    invitationRequestRef.current = generation;
    setAddingGroupMembers(true);
    setInviteError(undefined);
    try {
      const values = await addGroupMemberForm.validateFields().catch(() => undefined);
      if (!values || generation !== requestGenerationRef.current) return;
      const selected = new Set(values.userCodes);
      const candidates = availableGroupMemberOptions.filter(({ value }) => selected.has(value));
      if (candidates.length === 0) return;
      // Check membership before a retry, including requests whose result was lost.
      const currentMembers = await api.listGroupMembers(groupId);
      const currentCodes = new Set(currentMembers.map((member) => member.userCode));
      if (generation !== requestGenerationRef.current) return;
      for (const { value } of candidates) {
        if (generation !== requestGenerationRef.current) return;
        // The final membership read confirms both successful and uncertain invitations.
        if (!currentCodes.has(value))
          await api.addGroupMember(groupId, value).catch(() => undefined);
      }
      if (generation !== requestGenerationRef.current) return;
      const refreshedMembers = await api.listGroupMembers(groupId);
      if (generation !== requestGenerationRef.current) return;
      setGroupMemberRows(refreshedMembers);
      setGroupMemberRowsGroupId(groupId);
      const refreshedCodes = new Set(refreshedMembers.map((member) => member.userCode));
      const failures = candidates.filter(({ value }) => !refreshedCodes.has(value));
      if (failures.length > 0) {
        addGroupMemberForm.setFieldValue(
          'userCodes',
          failures.map(({ value }) => value),
        );
        setInviteError(
          imText('inviteMembersFailed', { value0: failures.map(({ label }) => label).join(', ') }),
        );
        return;
      }
      setIsAddGroupMemberModalOpen(false);
      addGroupMemberForm.resetFields();
      void messageApi.success(imText('memberAdded'));
    } catch (reason) {
      if (generation !== requestGenerationRef.current) return;
      setInviteError(reason instanceof Error ? reason.message : imText('theMemberCouldNotBeAdded'));
    } finally {
      if (invitationRequestRef.current === generation) invitationRequestRef.current = undefined;
      if (generation === requestGenerationRef.current) setAddingGroupMembers(false);
    }
  };

  if (!api) {
    return (
      <div className="chat-panel chat-panel--empty">
        <Empty
          image={Empty.PRESENTED_IMAGE_SIMPLE}
          description={imText('theCurrentHostHasNoBackendService')}
        />
      </div>
    );
  }

  const groupActionLabel = imText(isGroupOwner ? 'deleteGroupChat' : 'leaveGroupChat');
  return (
    <div className="chat-panel">
      <div className="chat-panel__header">
        <div className="chat-panel__title">{resolvedTarget?.title || imText('chat')}</div>
        <div className="chat-panel__actions">
          {topUnit && resolvedTarget?.type === 'private' && onStartGroupFromPrivate ? (
            <Tooltip title={imText('startGroupFromPrivate')}>
              <Button
                type="text"
                size="small"
                icon={<MessageCirclePlus size={14} />}
                aria-label={imText('startGroupFromPrivate')}
                onClick={() => onStartGroupFromPrivate(resolvedTarget)}
              />
            </Tooltip>
          ) : null}
          {canDeleteOrLeaveGroup ? (
            <Tooltip title={groupActionLabel}>
              <Popconfirm
                title={imText(isGroupOwner ? 'confirmDeleteGroupChat' : 'confirmLeaveGroupChat', {
                  title: groupTitle,
                })}
                okButtonProps={{ danger: true }}
                onConfirm={handleDeleteOrLeaveGroup}
              >
                <Button
                  type="text"
                  size="small"
                  danger
                  icon={isGroupOwner ? <X size={14} /> : <LogOut size={14} />}
                  aria-label={groupActionLabel}
                />
              </Popconfirm>
            </Tooltip>
          ) : null}
          <ConnectionStatus icon />
          <Tooltip title={imText('refreshMessages')}>
            <Button
              size="small"
              type="text"
              icon={<RefreshCw size={14} />}
              aria-label={imText('refreshMessages')}
              loading={loading}
              onClick={() => void loadMessages()}
            />
          </Tooltip>
        </div>
      </div>
      {activeError ? (
        <Alert
          className="chat-panel__alert"
          type="warning"
          showIcon
          title={activeError}
          closable={{
            onClose: () => {
              setError(undefined);
              clearConnectionError();
            },
          }}
        />
      ) : null}
      {!groupsLoaded && !resolvedTarget ? (
        <div className="chat-panel__loading">
          <Spin />
        </div>
      ) : !resolvedTarget ? (
        <div className="chat-panel__empty">
          <Empty
            image={Empty.PRESENTED_IMAGE_SIMPLE}
            description={imText('selectAContactOrGroupToStart')}
          />
        </div>
      ) : (
        <div
          className={`chat-panel__content ${showGroupMembersPane ? 'chat-panel__content--with-members' : ''}`}
        >
          <div
            className={`chat-panel__chat ${canUpload ? '' : 'chat-panel__chat--text-only'} ${dragActive ? 'chat-panel__chat--drag-active' : ''}`}
            onDragEnter={canUpload ? handleDragEnter : undefined}
            onDragOver={canUpload ? handleDragOver : undefined}
            onDragLeave={canUpload ? handleDragLeave : undefined}
            onDrop={canUpload ? handleDrop : undefined}
          >
            {canUpload && (
              <UploadButton
                disabled={uploading || !connected}
                onFilesSelected={handleAttachmentFiles}
                title={imText('sendAnImageOrFile')}
              />
            )}
            {uploadStatusText ? (
              <div className="chat-panel__upload-status">
                <Spin size="small" />
                <span>{uploadStatusText}</span>
              </div>
            ) : null}
            {dragActive ? (
              <div className="chat-panel__drop-overlay">
                <UploadCloud size={22} />
                <div className="chat-panel__drop-title">{imText('dropHereToSend')}</div>
                <div className="chat-panel__drop-description">
                  {imText('imagesCanBePreviewedDirectlyOtherFiles')}
                </div>
              </div>
            ) : null}
            <Chat
              locale={locale}
              messages={visibleMessages}
              renderMessageContent={renderMessageContent}
              placeholder={imText('enterAMessage')}
              // ChatUI clears the draft after onSend. Confirm transport acceptance before clearing.
              onBeforeSend={trySendMessage}
              onSend={() => {}}
              {...(canUpload ? { onImageSend: handlePastedImageSend } : {})}
              loadMoreText={loading ? imText('loading') : imText('pullToRefresh')}
              onRefresh={loadMessages}
            />
          </div>
          {showGroupMembersPane ? (
            <aside className="chat-panel__members" aria-label={imText('groupMembers')}>
              <div className="chat-panel__notice">
                <div className="chat-panel__notice-header">
                  <span className="chat-panel__notice-title">{imText('groupNotice')}</span>
                  {canEditGroupNotice ? (
                    <div className="chat-panel__notice-actions">
                      {editingGroupNotice ? (
                        <>
                          <Button
                            size="small"
                            type="text"
                            icon={<Save size={14} />}
                            aria-label={imText('saveGroupNotice')}
                            loading={savingGroupNotice}
                            disabled={!isGroupNoticeChanged}
                            onClick={() => void handleSaveGroupNotice()}
                          />
                          <Button
                            size="small"
                            type="text"
                            icon={<X size={14} />}
                            aria-label={imText('cancelGroupNoticeEditing')}
                            disabled={savingGroupNotice}
                            onClick={() => {
                              setEditingGroupNotice(false);
                              setGroupNoticeDraft(normalizedGroupNotice);
                            }}
                          />
                        </>
                      ) : (
                        <Button
                          size="small"
                          type="text"
                          icon={<Pencil size={14} />}
                          aria-label={imText('editGroupNotice')}
                          onClick={() => setEditingGroupNotice(true)}
                        />
                      )}
                    </div>
                  ) : null}
                </div>
                {editingGroupNotice && canEditGroupNotice ? (
                  <Input.TextArea
                    value={groupNoticeDraft}
                    rows={4}
                    maxLength={1000}
                    placeholder={imText('enterAGroupNotice')}
                    className="chat-panel__notice-editor"
                    onChange={(event) => setGroupNoticeDraft(event.target.value)}
                  />
                ) : (
                  <div
                    className={`chat-panel__notice-content ${normalizedGroupNotice ? '' : 'chat-panel__notice-content--empty'}`}
                  >
                    {normalizedGroupNotice ||
                      (canEditGroupNotice
                        ? imText('clickToAddAGroupNotice')
                        : imText('noGroupNotice'))}
                  </div>
                )}
              </div>
              <div className="chat-panel__members-header">
                <span>{imText('groupMember')}</span>
                {canInviteGroupMembers ? (
                  <Tooltip
                    title={
                      canAddGroupMembers ? imText('addMember') : imText('noMembersAvailableToAdd')
                    }
                  >
                    <Button
                      size="small"
                      type="text"
                      icon={<UserPlus size={14} />}
                      aria-label={imText('addMember')}
                      disabled={!canAddGroupMembers}
                      onClick={openAddGroupMemberModal}
                    />
                  </Tooltip>
                ) : null}
              </div>
              {groupMembersLoading ? (
                <div className="chat-panel__members-loading">
                  <Spin size="small" />
                </div>
              ) : groupMembers.length === 0 ? (
                <Empty
                  className="chat-panel__members-empty"
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={imText('noGroupMembers')}
                />
              ) : (
                <div className="chat-panel__members-list">
                  {groupMembers.map((member, index) => {
                    const name = member.userName?.trim() || member.userCode;
                    const isSelf = Boolean(currentUserCode && member.userCode === currentUserCode);
                    const isOwner =
                      ordinaryGroup && (member.userCode === ownerCode || member.roleCode === 'O');
                    const isManager = ordinaryGroup && !isOwner && member.roleCode === 'M';
                    const isOrdinaryMember = member.roleCode === 'U';
                    const canModerateMember = canModerateGroup && !isOwner && !isSelf;
                    const canRemoveMember = canModerateMember && (isOrdinaryMember || isManager);
                    const roleAction =
                      canModerateMember && (isOrdinaryMember || (isGroupOwner && isManager));
                    const roleLabel = imText(isManager ? 'unsetGroupManager' : 'setGroupManager');
                    return (
                      <div
                        key={member.userCode}
                        className="chat-panel__members-row"
                        onClick={() => onGroupMemberSelect?.(member)}
                      >
                        <Avatar
                          size={20}
                          className={`members__avatar ${getMemberAvatarToneClass(member, index)}`}
                        >
                          {name.slice(0, 1)}
                        </Avatar>
                        <span className="chat-panel__members-name">{name}</span>
                        {isSelf ? <Tag color="blue">{imText('me')}</Tag> : null}
                        {isOwner ? <Tag color="gold">{imText('owner')}</Tag> : null}
                        {isManager ? <Tag color="purple">{imText('groupManager')}</Tag> : null}
                        {roleAction ? (
                          <Tooltip title={roleLabel}>
                            <Button
                              type="text"
                              size="small"
                              icon={
                                isManager ? <ShieldMinus size={14} /> : <ShieldPlus size={14} />
                              }
                              aria-label={roleLabel}
                              loading={changingRoleOf === member.userCode}
                              disabled={Boolean(
                                changingRoleOf && changingRoleOf !== member.userCode,
                              )}
                              onClick={(event) => {
                                stopEventPropagation(event);
                                void handleSetGroupMemberRole(
                                  member.userCode,
                                  isManager ? 'U' : 'M',
                                );
                              }}
                            />
                          </Tooltip>
                        ) : null}
                        {canRemoveMember ? (
                          <Tooltip title={imText('removeMember')}>
                            <Popconfirm
                              title={imText('confirmRemoveMember', { value0: name })}
                              okButtonProps={{ danger: true }}
                              onConfirm={(event) => handleRemoveGroupMember(member, event)}
                              onCancel={stopEventPropagation}
                            >
                              <Button
                                type="text"
                                size="small"
                                danger
                                icon={<X size={14} />}
                                aria-label={imText('removeMember')}
                                className="members__remove-button"
                                onClick={(event) => stopEventPropagation(event)}
                              />
                            </Popconfirm>
                          </Tooltip>
                        ) : null}
                      </div>
                    );
                  })}
                </div>
              )}
            </aside>
          ) : null}
        </div>
      )}
      <Modal
        centered
        mask={{ closable: false }}
        title={imText('addMembersTitle', {
          value0:
            activeGroup?.groupName?.trim() || resolvedTarget?.title
              ? ` - ${activeGroup?.groupName?.trim() || resolvedTarget?.title}`
              : '',
        })}
        open={isAddGroupMemberModalOpen}
        onCancel={() => {
          if (addingGroupMembers) return;
          setIsAddGroupMemberModalOpen(false);
          addGroupMemberForm.resetFields();
        }}
        onOk={() => void handleAddGroupMembersModalSubmit()}
        confirmLoading={addingGroupMembers}
        cancelButtonProps={{ disabled: addingGroupMembers }}
        closable={!addingGroupMembers}
        okButtonProps={{ disabled: selectedAddGroupMemberUserCodes.length === 0 }}
        destroyOnHidden
      >
        {inviteError ? <Alert type="warning" showIcon title={inviteError} /> : null}
        <Form
          form={addGroupMemberForm}
          className="members-modal-form"
          labelCol={{ span: 3 }}
          initialValues={{ userCodes: [] }}
        >
          <Form.Item
            label={imText('member')}
            name="userCodes"
            rules={[{ required: true, type: 'array', min: 1, message: imText('selectMembers') }]}
          >
            <Select
              mode="multiple"
              disabled={addingGroupMembers}
              allowClear
              showSearch
              options={availableGroupMemberOptions}
              optionFilterProp="label"
              placeholder={imText('selectMembers')}
            />
          </Form.Item>
        </Form>
      </Modal>
    </div>
  );
}
