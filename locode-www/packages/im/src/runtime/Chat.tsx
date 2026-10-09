import { imText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import { App as AntApp, Avatar, Badge, Button, Modal, Tooltip, notification, theme } from 'antd';
import { ArrowLeftOutlined, MessageOutlined } from '@ant-design/icons';
import { ConnectionProvider, useConnection } from '../core/connection-provider';
import type { ApplicationImPlacement } from '../config';
import type {
  BackendRequest,
  ChatDirectoryItem,
  ChatTarget,
  DirectoryView,
  Group,
  Member,
  Message,
} from '../types';
import { getMessageKey } from '../core/message-utils';
import { ChatDirectory, ChatWorkspace } from '../pc/ChatWorkspace';
import { ConnectionStatus } from '../pc/ConnectionStatus';
import { useFloatingDrag } from '@shenbi/locode-runtime-components/floating-drag';
import './chat.css';

export interface ChatProps {
  applicationId: string;
  topUnit: string;
  currentUserCode: string;
  placement?: ApplicationImPlacement;
  headerContainer?: HTMLElement | null;
  request: BackendRequest;
  endpoint: string;
  tokenProvider: () => string | undefined;
  fileUrlResolver: (fileId: string) => string;
}

export function messageSummary(message: Pick<Message, 'contentType' | 'content'>): string {
  if (message.contentType === 'image') return imText('image');
  if (message.contentType === 'file') return imText('file');
  return message.content?.trim().slice(0, 120) || imText('newMessageReceived');
}

function contactRows(payload: unknown): Member[] {
  const record = payload && typeof payload === 'object' ? (payload as Record<string, unknown>) : {};
  const rows = Array.isArray(payload)
    ? payload
    : ([record.objList, record.rows, record.list, record.data].find(Array.isArray) ?? []);
  return rows.flatMap((row: unknown) => {
    if (!row || typeof row !== 'object') return [];
    const user = row as Record<string, unknown>;
    if (typeof user.userCode !== 'string' || !user.userCode.trim()) return [];
    return [
      {
        userCode: user.userCode,
        userName: typeof user.userName === 'string' ? user.userName : user.userCode,
      },
    ];
  });
}

export function Chat(props: ChatProps) {
  useCurrentLocale();
  const [notifications, notificationHolder] = notification.useNotification();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<ChatTarget>();

  useEffect(() => () => notifications.destroy(), [notifications]);

  const onIncomingMessage = useCallback(
    (message: Message) => {
      if (document.visibilityState === 'hidden') return;
      const id = message.msgType === 'G' ? message.groupId : message.sender;
      if (!id) return;
      const nextTarget: ChatTarget = {
        type: message.msgType === 'G' ? 'group' : 'private',
        id,
        title: message.msgType === 'G' ? imText('groupChat') : message.senderName || id,
      };
      notifications.open({
        key: getMessageKey(message),
        title:
          message.msgType === 'G'
            ? imText('newGroupMessage', {
                value0: message.senderName || imText('groupMember'),
              })
            : nextTarget.title,
        description: <span>{messageSummary(message)}</span>,
        icon: <MessageOutlined />,
        duration: 6,
        onClick: () => {
          setTarget(nextTarget);
          setOpen(true);
          notifications.destroy();
        },
        role: 'status',
      });
    },
    [notifications],
  );

  return (
    <AntApp component={false}>
      {notificationHolder}
      <ConnectionProvider
        request={props.request}
        resetKey={`${props.currentUserCode}:${props.topUnit}`}
        currentUserCode={props.currentUserCode}
        endpoint={props.endpoint}
        tokenProvider={props.tokenProvider}
        fileUrlResolver={props.fileUrlResolver}
        onIncomingMessage={onIncomingMessage}
      >
        <ChatSurface
          {...props}
          open={open}
          setOpen={setOpen}
          target={target}
          setTarget={setTarget}
        />
      </ConnectionProvider>
    </AntApp>
  );
}

function ChatSurface({
  applicationId,
  topUnit,
  currentUserCode,
  placement = 'right-bottom',
  headerContainer,
  request,
  open,
  setOpen,
  target,
  setTarget,
}: ChatProps & {
  open: boolean;
  setOpen: (open: boolean) => void;
  target: ChatTarget | undefined;
  setTarget: React.Dispatch<React.SetStateAction<ChatTarget | undefined>>;
}) {
  const locale = useCurrentLocale();
  const { api, totalUnread, conversations, error, refreshConversations } = useConnection();
  const { token } = theme.useToken();
  const [directory, setDirectory] = useState<DirectoryView>('recent-chats');
  const [search, setSearch] = useState('');
  const [members, setMembers] = useState<Member[]>([]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string>();
  const [reload, setReload] = useState(0);
  const [viewport, setViewport] = useState<{ height: number; top: number }>();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const launcherContainerRef = useRef<HTMLDivElement>(null);
  const dialogRef = useRef<HTMLDivElement>(null);
  const [dialogReady, setDialogReady] = useState(false);
  const [desktop, setDesktop] = useState(() => !window.matchMedia('(max-width: 720px)').matches);
  const [headerBottom, setHeaderBottom] = useState(40);
  const inHeader = placement === 'header';
  const dragResetKey = JSON.stringify([applicationId, currentUserCode, topUnit, placement]);
  const launcherDrag = useFloatingDrag(
    launcherContainerRef,
    desktop && !inHeader,
    true,
    dragResetKey,
    { clickable: true },
  );
  const dialogDrag = useFloatingDrag(dialogRef, desktop, open && dialogReady, dragResetKey);
  const close = useCallback(() => setOpen(false), [setOpen]);

  useLayoutEffect(() => {
    const media = window.matchMedia('(max-width: 720px)');
    const sync = () => setDesktop(!media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  useLayoutEffect(() => {
    if (!open) setDialogReady(false);
  }, [open]);

  useLayoutEffect(() => {
    if (!inHeader || !desktop || !open || !headerContainer) return;
    const header = headerContainer.closest('header') ?? headerContainer;
    const sync = () => setHeaderBottom(Math.max(0, header.getBoundingClientRect().bottom));
    sync();
    const observer = new ResizeObserver(sync);
    observer.observe(header);
    window.addEventListener('resize', sync);
    window.addEventListener('scroll', sync, true);
    return () => {
      observer.disconnect();
      window.removeEventListener('resize', sync);
      window.removeEventListener('scroll', sync, true);
    };
  }, [desktop, headerContainer, inHeader, open]);

  useEffect(() => {
    if (!open || !api) return;
    let cancelled = false;
    setLoading(true);
    setDirectoryError(undefined);
    void Promise.allSettled([
      request('/sys/user', { query: { topUnit, pageSize: -1 } }).then(contactRows),
      Promise.all(
        ['W', 'U', 'G'].map(async (groupType) =>
          (await api.getMyGroups(topUnit, { groupType })).map((group) => ({ ...group, groupType })),
        ),
      ).then((rows) => [
        ...new Map(
          rows
            .flat()
            .filter((group) => group.groupId)
            .map((group) => [group.groupId, group]),
        ).values(),
      ]),
    ]).then(([contacts, joinedGroups]) => {
      if (cancelled) return;
      if (contacts.status === 'fulfilled')
        setMembers(contacts.value.filter((member) => member.userCode !== currentUserCode));
      if (joinedGroups.status === 'fulfilled') setGroups(joinedGroups.value);
      if (contacts.status === 'rejected' || joinedGroups.status === 'rejected')
        setDirectoryError(imText('contactsOrGroupsFailedToLoadPlease'));
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [api, currentUserCode, open, reload, request, topUnit]);

  useEffect(() => {
    if (!open) return;
    const sync = () =>
      setViewport({
        height: window.visualViewport?.height ?? window.innerHeight,
        top: window.visualViewport?.offsetTop ?? 0,
      });
    sync();
    window.visualViewport?.addEventListener('resize', sync);
    window.visualViewport?.addEventListener('scroll', sync);
    window.addEventListener('resize', sync);
    return () => {
      window.visualViewport?.removeEventListener('resize', sync);
      window.visualViewport?.removeEventListener('scroll', sync);
      window.removeEventListener('resize', sync);
    };
  }, [open]);

  const rows = useMemo<ChatDirectoryItem[]>(() => {
    if (directory === 'members')
      return members.map((member) => ({
        key: `C:${member.userCode}`,
        title: member.userName || member.userCode,
        target: {
          type: 'private' as const,
          id: member.userCode,
          title: member.userName || member.userCode,
        },
        description: member.userCode,
      }));
    if (directory !== 'recent-chats') {
      const groupType =
        directory === 'work-groups' ? 'W' : directory === 'organization-groups' ? 'U' : 'G';
      return groups
        .filter((group) => group.groupType === groupType)
        .map((group) => ({
          key: `G:${group.groupId}`,
          title: group.groupName || group.groupId!,
          target: {
            type: 'group' as const,
            id: group.groupId!,
            title: group.groupName || group.groupId!,
          },
          description: group.groupNotice || imText('groupChat'),
          avatar: (
            <Avatar style={{ background: token.colorSuccess }}>
              {(group.groupName || group.groupId!).slice(0, 1)}
            </Avatar>
          ),
        }));
    }
    return conversations
      .filter(
        (conversation) =>
          conversation.targetId && ['C', 'G'].includes(conversation.conversationType || ''),
      )
      .map((conversation) => {
        const group = conversation.conversationType === 'G';
        const id = conversation.targetId!;
        const name = group
          ? groups.find((row) => row.groupId === id)?.groupName
          : members.find((row) => row.userCode === id)?.userName;
        return {
          key: `${conversation.conversationType}:${id}`,
          title: name || conversation.targetName || id,
          target: {
            type: group ? ('group' as const) : ('private' as const),
            id,
            title: name || conversation.targetName || id,
          },
          description: messageSummary({
            content: conversation.lastMsgContent,
            contentType: conversation.lastMsgType,
          }),
          unreadCount: conversation.unreadCount ?? 0,
        };
      });
  }, [conversations, directory, groups, members, locale, token.colorSuccess]);
  const filtered = rows.filter((row) =>
    `${row.target.title} ${row.target.id}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );
  const onGroupUpdated = useCallback(
    (group: Group) => {
      setGroups((current) =>
        current.map((row) => (row.groupId === group.groupId ? { ...row, ...group } : row)),
      );
      setTarget((current) =>
        current?.type === 'group' && current.id === group.groupId && group.groupName
          ? { ...current, title: group.groupName }
          : current,
      );
    },
    [setTarget],
  );
  const dialogStyle = {
    '--im-bg': token.colorBgElevated,
    '--im-text': token.colorText,
    '--im-muted': token.colorTextSecondary,
    '--im-border': token.colorBorderSecondary,
    '--im-hover': token.colorFillTertiary,
    '--im-selected': token.controlItemBgActive,
    '--members-primary': token.colorPrimary,
    '--members-primary-hover': token.colorPrimaryHover,
    '--members-primary-bg': token.controlItemBgActive,
    '--im-focus': token.colorPrimaryBorder,
    '--im-radius': `${token.borderRadiusLG}px`,
    '--im-viewport-height': viewport ? `${viewport.height}px` : '100dvh',
    '--im-viewport-top': viewport ? `${viewport.top}px` : '0px',
    '--im-header-top': `${Math.max(viewport?.top ?? 0, headerBottom) + 8}px`,
  } as CSSProperties;

  const launcher = (
    <div
      ref={launcherContainerRef}
      className={inHeader ? 'application-im-header-launcher' : 'application-im-launcher'}
      data-open={open}
      data-placement={placement}
      style={inHeader ? undefined : { transform: launcherDrag.transform }}
    >
      <Badge count={totalUnread} overflowCount={99} offset={inHeader ? [-2, 12] : [-4, 0]}>
        <Tooltip
          title={
            !inHeader && totalUnread
              ? imText('unreadChat', { value0: totalUnread })
              : imText('chat')
          }
        >
          <Button
            ref={launcherRef}
            type={inHeader ? 'text' : 'primary'}
            shape={inHeader ? 'default' : 'circle'}
            size={inHeader ? 'middle' : 'large'}
            icon={<MessageOutlined />}
            aria-label={
              totalUnread ? imText('openUnreadChat', { value0: totalUnread }) : imText('openChat')
            }
            aria-expanded={open}
            onPointerDown={launcherDrag.onPointerDown}
            onClickCapture={launcherDrag.onClickCapture}
            style={{ cursor: launcherDrag.cursor }}
            onClick={() => setOpen(!open)}
          />
        </Tooltip>
      </Badge>
    </div>
  );

  return (
    <>
      {inHeader ? (headerContainer ? createPortal(launcher, headerContainer) : null) : launcher}
      <Modal
        open={open}
        rootClassName={`application-im-modal application-im-modal--${placement}`}
        className={
          target
            ? 'application-im-window application-im-window--conversation'
            : 'application-im-window'
        }
        width={900}
        style={dialogStyle}
        mask={false}
        footer={null}
        destroyOnHidden
        onCancel={close}
        afterClose={() => launcherRef.current?.focus()}
        afterOpenChange={setDialogReady}
        styles={{ header: { cursor: dialogReady ? dialogDrag.cursor : undefined } }}
        modalRender={(node) => (
          <div
            ref={dialogRef}
            className="application-im-drag-surface"
            style={{ transform: dialogDrag.transform }}
            onPointerDown={(event) => {
              // Include header padding, but exclude controls and nested dialogs.
              const header = event.currentTarget.querySelector('.ant-modal-header');
              if (open && dialogReady && header?.contains(event.target as Node))
                dialogDrag.onPointerDown(event);
            }}
          >
            {node}
          </div>
        )}
        title={
          <div className="application-im-heading">
            {target ? (
              <Button
                className="application-im-back"
                type="text"
                icon={<ArrowLeftOutlined />}
                aria-label={imText('backToConversations')}
                onClick={() => setTarget(undefined)}
              />
            ) : null}
            <span>{imText('chat')}</span>
            <ConnectionStatus className="application-im-connection" />
          </div>
        }
      >
        <ChatWorkspace
          className="application-im-body"
          view={directory}
          panelKey={target ? `${target.type}:${target.id}` : 'empty'}
          onViewChange={setDirectory}
          directory={
            <ChatDirectory
              title={imText(
                directory === 'recent-chats'
                  ? 'workspaceRecent'
                  : directory === 'members'
                    ? 'workspaceContacts'
                    : directory === 'work-groups'
                      ? 'workspaceWorkGroups'
                      : directory === 'organization-groups'
                        ? 'workspaceOrganizations'
                        : 'workspaceGroupChats',
              )}
              items={filtered}
              loading={loading}
              search={search}
              onSearchChange={setSearch}
              onRefresh={() => {
                setReload((value) => value + 1);
                return refreshConversations();
              }}
              emptyText={
                search
                  ? imText('noMatchingContactsOrGroups')
                  : directory === 'recent-chats'
                    ? imText('noConversationsStartAChatFromContacts')
                    : imText('noRecords')
              }
              error={directoryError || error}
              activeTarget={target}
              onSelect={setTarget}
            />
          }
          panelProps={{
            applicationId,
            topUnit,
            currentUserCode,
            members,
            groups,
            groupsLoaded: !loading,
            activeTarget: target,
            visible: open,
            autoSelectProjectGroup: false,
            allowGroupManagement: false,
            onGroupUpdated,
          }}
        />
      </Modal>
    </>
  );
}
