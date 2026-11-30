import { imText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  useCallback,
  useEffect,
  useImperativeHandle,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type Ref,
} from 'react';
import { createPortal } from 'react-dom';
import { App as AntApp, Avatar, Badge, Button, Modal, Tooltip, notification, theme } from 'antd';
import { ArrowLeftOutlined, MessageOutlined } from '@ant-design/icons';
import { Maximize2, MessageCirclePlus, Minimize2, UserPlus } from 'lucide-react';
import { NewConversationDialog, type NewConversation } from './NewConversationDialog';
import { OrganizationDirectory } from './OrganizationDirectory';
import { contactRows } from '../core/people';
import { ConnectionProvider, useConnection } from '../core/connection-provider';
import type { ApplicationImPlacement } from '../config';
import type {
  BackendRequest,
  ChatDirectoryItem,
  ChatFocusTarget,
  ChatTarget,
  DirectoryView,
  Group,
  Conversation,
  Member,
  Message,
} from '../types';
import { getMessageKey } from '../core/message-utils';
import { ChatDirectory, ChatWorkspace } from '../pc/ChatWorkspace';
import { ConnectionStatus } from '../pc/ConnectionStatus';
import { useFloatingDrag } from '@shenbi/locode-runtime-components/floating-drag';
import './chat.css';

export interface ChatProps {
  ref?: Ref<{ openConversation: (target: ChatFocusTarget) => void }>;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  currentUserCode: string;
  currentUserName?: string | undefined;
  showWorkGroups?: boolean | undefined;
  unitAsImGroup?: boolean | undefined;
  placement?: ApplicationImPlacement;
  headerContainer?: HTMLElement | null;
  request: BackendRequest;
  endpoint: string;
  tokenProvider: () => string | undefined;
  fileUrlResolver: (fileId: string) => string;
}

function messageSummary(message: Pick<Message, 'contentType' | 'content'>): string {
  if (message.contentType === 'image') return imText('image');
  if (message.contentType === 'file') return imText('file');
  return message.content?.trim().slice(0, 120) || imText('newMessageReceived');
}

export function useChatNotifications({
  scopeKey,
  onOpenChat,
}: {
  scopeKey: string;
  onOpenChat: (target: ChatFocusTarget) => void;
}) {
  const [notifications, notificationHolder] = notification.useNotification({
    placement: 'bottomRight',
  });
  useEffect(() => () => notifications.destroy(), [notifications, scopeKey]);

  const onIncomingMessage = useCallback(
    (message: Message) => {
      if (document.visibilityState === 'hidden') return;
      const group = message.msgType === 'G';
      const id = (group ? message.groupId : message.sender)?.trim();
      if (!id) return;
      const target: ChatFocusTarget = {
        type: group ? 'group' : 'private',
        id,
        title: group ? imText('groupChat') : message.senderName?.trim() || id,
      };
      notifications.open({
        key: getMessageKey(message),
        title: group
          ? imText('newGroupMessage', { value0: message.senderName || imText('groupMember') })
          : target.title,
        description: <span>{messageSummary(message)}</span>,
        icon: <MessageOutlined />,
        duration: 6,
        onClick: () => {
          onOpenChat({ ...target });
          notifications.destroy();
        },
        role: 'status',
      });
    },
    [notifications, onOpenChat],
  );
  return { onIncomingMessage, notificationHolder };
}

export function Chat({ ref, ...props }: ChatProps) {
  const {
    applicationId,
    topUnit,
    currentUserCode,
    placement = 'right-bottom',
    headerContainer,
  } = props;
  const [open, setOpen] = useState(false);
  const [focusTarget, setFocusTarget] = useState<ChatFocusTarget>();
  const launcherRef = useRef<HTMLButtonElement>(null);
  const close = useCallback(() => {
    setOpen(false);
    setFocusTarget(undefined);
  }, []);
  const openConversation = useCallback((target: ChatFocusTarget) => {
    setFocusTarget(target);
    setOpen(true);
  }, []);
  useImperativeHandle(ref, () => ({ openConversation }), [openConversation]);
  const scopeKey = JSON.stringify([currentUserCode, topUnit]);
  const { onIncomingMessage, notificationHolder } = useChatNotifications({
    scopeKey,
    onOpenChat: openConversation,
  });

  return (
    <AntApp component={false}>
      {notificationHolder}
      <ConnectionProvider
        request={props.request}
        resetKey={scopeKey}
        currentUserCode={currentUserCode}
        endpoint={props.endpoint}
        tokenProvider={props.tokenProvider}
        fileUrlResolver={props.fileUrlResolver}
        onIncomingMessage={onIncomingMessage}
      >
        <ChatLauncher
          open={open}
          placement={placement}
          headerContainer={headerContainer}
          launcherRef={launcherRef}
          dragResetKey={JSON.stringify([applicationId, scopeKey, placement])}
          onToggle={() => {
            if (open) close();
            else setOpen(true);
          }}
        />
        <ChatWindow
          {...props}
          placement={placement}
          open={open}
          focusTarget={focusTarget}
          onClose={close}
          afterClose={() => launcherRef.current?.focus()}
        />
      </ConnectionProvider>
    </AntApp>
  );
}

function ChatLauncher({
  open,
  placement,
  headerContainer,
  launcherRef,
  dragResetKey,
  onToggle,
}: {
  open: boolean;
  placement: ApplicationImPlacement;
  headerContainer?: HTMLElement | null | undefined;
  launcherRef: React.RefObject<HTMLButtonElement | null>;
  dragResetKey: string;
  onToggle: () => void;
}) {
  useCurrentLocale();
  const { totalUnread } = useConnection();
  const inHeader = placement === 'header';
  const desktop = useDesktop();
  const launcherContainerRef = useRef<HTMLDivElement>(null);
  const launcherDrag = useFloatingDrag(
    launcherContainerRef,
    desktop && !inHeader,
    true,
    dragResetKey,
    { clickable: true },
  );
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
            onClick={onToggle}
          />
        </Tooltip>
      </Badge>
    </div>
  );

  return inHeader ? (headerContainer ? createPortal(launcher, headerContainer) : null) : launcher;
}

function useDesktop() {
  const [desktop, setDesktop] = useState(() => !window.matchMedia('(max-width: 720px)').matches);
  useLayoutEffect(() => {
    const media = window.matchMedia('(max-width: 720px)');
    const sync = () => setDesktop(!media.matches);
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);
  return desktop;
}

const CONVERSATION_PAGE_SIZE = 50;

export interface ChatWindowProps {
  open: boolean;
  modal?: boolean;
  onClose: () => void;
  afterClose?: (() => void) | undefined;
  focusTarget?: ChatFocusTarget | undefined;
  applicationId?: string | undefined;
  topUnit?: string | undefined;
  currentUserCode?: string | undefined;
  currentUserName?: string | undefined;
  showWorkGroups?: boolean | undefined;
  unitAsImGroup?: boolean | undefined;
  request?: BackendRequest | undefined;
  placement?: ApplicationImPlacement | 'center' | undefined;
  headerContainer?: HTMLElement | null | undefined;
}

export function ChatWindow({
  applicationId,
  topUnit,
  currentUserCode,
  currentUserName,
  showWorkGroups = false,
  unitAsImGroup = false,
  placement = 'center',
  headerContainer,
  request,
  open,
  modal = false,
  onClose,
  afterClose,
  focusTarget,
}: ChatWindowProps) {
  const locale = useCurrentLocale();
  const { api, conversations, error, refreshConversations } = useConnection();
  const { token } = theme.useToken();
  const { message } = AntApp.useApp();
  const [directory, setDirectory] = useState<DirectoryView>('messages');
  const [target, setTarget] = useState<ChatTarget>();
  const [search, setSearch] = useState('');
  const [directoryMembers, setDirectoryMembers] = useState<Member[]>([]);
  const contacts = useMemo(
    () => directoryMembers.filter(({ userCode }) => userCode !== currentUserCode),
    [currentUserCode, directoryMembers],
  );
  const members = useMemo(() => {
    const userName = currentUserName?.trim();
    if (!currentUserCode || !userName || userName === currentUserCode) return directoryMembers;
    const directoryName = directoryMembers.find(
      ({ userCode }) => userCode === currentUserCode,
    )?.userName;
    return directoryName
      ? directoryMembers
      : [...contacts, { userCode: currentUserCode, userName }];
  }, [contacts, currentUserCode, currentUserName, directoryMembers]);
  const [groups, setGroups] = useState<Group[]>([]);
  const [loading, setLoading] = useState(false);
  const [directoryError, setDirectoryError] = useState<string>();
  const [reload, setReload] = useState(0);
  const [viewport, setViewport] = useState<{ height: number; top: number }>();
  const dialogRef = useRef<HTMLDivElement>(null);
  const [newConversation, setNewConversation] = useState<NewConversation>();
  const [olderConversations, setOlderConversations] = useState<Conversation[]>([]);
  const nextPage = useRef(2);
  const [hasMore, setHasMore] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const pendingPerson = useRef<string | undefined>(undefined);
  const openLifetime = useRef(0);
  const [dialogReady, setDialogReady] = useState(false);
  const [maximized, setMaximized] = useState(false);
  const desktop = useDesktop();
  const [headerBottom, setHeaderBottom] = useState(40);
  const inHeader = placement === 'header';
  const dragResetKey = JSON.stringify([applicationId, currentUserCode, topUnit, placement]);
  const expanded = desktop && maximized;
  const dialogDrag = useFloatingDrag(
    dialogRef,
    desktop && !expanded,
    open && dialogReady,
    dragResetKey,
  );

  const changeDirectory = useCallback((view: DirectoryView) => {
    setDirectory(view);
    setSearch('');
  }, []);

  useLayoutEffect(() => {
    openLifetime.current += 1;
    pendingPerson.current = undefined;
    setLoadingMore(false);
    if (!open) {
      setDialogReady(false);
      setNewConversation(undefined);
    }
    return () => {
      openLifetime.current += 1;
    };
  }, [applicationId, currentUserCode, open, topUnit]);

  useLayoutEffect(() => {
    if (!open || !focusTarget) return;
    changeDirectory(showWorkGroups && focusTarget.groupType === 'W' ? 'work-groups' : 'messages');
    setTarget(focusTarget);
    if (focusTarget.type === 'private') void refreshConversations();
  }, [changeDirectory, focusTarget, open, refreshConversations, showWorkGroups]);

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
      topUnit && request
        ? request('/sys/user', { query: { topUnit, pageSize: -1 } }).then(contactRows)
        : Promise.resolve([]),
      showWorkGroups ? api.getMyGroups({ groupType: 'W' }) : Promise.resolve([]),
    ] as const).then(([contactsResult, workGroupsResult]) => {
      if (cancelled) return;
      if (contactsResult.status === 'fulfilled') setDirectoryMembers(contactsResult.value);
      if (workGroupsResult.status === 'fulfilled') {
        setGroups(
          workGroupsResult.value.filter(
            (group) => group.groupId && (!group.groupType || group.groupType === 'W'),
          ),
        );
      }
      if (contactsResult.status === 'rejected' || workGroupsResult.status === 'rejected') {
        setDirectoryError(imText('contactsOrGroupsFailedToLoadPlease'));
      }
      setLoading(false);
    });
    return () => {
      cancelled = true;
    };
  }, [api, open, reload, request, showWorkGroups, topUnit]);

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

  const visibleDirectory = !showWorkGroups && directory === 'work-groups' ? 'messages' : directory;
  const rows = useMemo<ChatDirectoryItem[]>(() => {
    if (visibleDirectory === 'work-groups') {
      return groups.map((group) => ({
        key: 'G:' + group.groupId,
        title: group.groupName || group.groupId!,
        target: {
          type: 'group',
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
    const all = new Map<string, Conversation>();
    for (const item of [...conversations, ...olderConversations]) {
      const key = item.conversationType + ':' + item.targetId;
      if (!all.has(key)) all.set(key, item);
    }
    const focusedPrivate = focusTarget?.type === 'private' ? focusTarget : undefined;
    const inbox = [...all.values()];
    if (focusedPrivate && !all.has('C:' + focusedPrivate.id)) {
      // Opening an older conversation does not change its last message time or its inbox page.
      inbox.unshift({
        conversationType: 'C',
        targetId: focusedPrivate.id,
        targetName: focusedPrivate.title,
      });
    }
    return inbox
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
        const focusedName = !group && focusedPrivate?.id === id ? focusedPrivate.title : undefined;
        const title = (focusedName !== id && focusedName) || name || conversation.targetName || id;
        return {
          key: `${conversation.conversationType}:${id}`,
          title,
          target: {
            type: group ? ('group' as const) : ('private' as const),
            id,
            title,
          },
          description:
            conversation.lastMsgType || conversation.lastMsgContent
              ? messageSummary({
                  content: conversation.lastMsgContent,
                  contentType: conversation.lastMsgType,
                })
              : undefined,
          unreadCount: conversation.unreadCount ?? 0,
        };
      });
  }, [
    conversations,
    focusTarget,
    olderConversations,
    visibleDirectory,
    groups,
    members,
    locale,
    token.colorSuccess,
  ]);
  const filtered = rows.filter((row) =>
    `${row.target.title} ${row.target.id}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );
  const selectionTitle =
    target?.type === 'group'
      ? groups.find(({ groupId }) => groupId === target.id)?.groupName
      : rows.find(({ target: item }) => item.type === 'private' && item.id === target?.id)?.title;
  const activeTarget = useMemo(
    () => (target && selectionTitle ? { ...target, title: selectionTitle } : target),
    [target, selectionTitle],
  );
  const onGroupUpdated = useCallback((group: Group) => {
    setGroups((current) =>
      current.map((row) => (row.groupId === group.groupId ? { ...row, ...group } : row)),
    );
    setTarget((current) =>
      current?.type === 'group' && current.id === group.groupId && group.groupName
        ? { ...current, title: group.groupName }
        : current,
    );
  }, []);
  const showConversation = useCallback(
    (next: ChatTarget) => {
      setNewConversation(undefined);
      changeDirectory('messages');
      setTarget(next);
      void refreshConversations();
    },
    [changeDirectory, refreshConversations],
  );

  const openPerson = useCallback(
    async (member: Member) => {
      if (!api || member.userCode === currentUserCode || pendingPerson.current) return;
      const version = openLifetime.current;
      pendingPerson.current = member.userCode;
      try {
        await api.openPrivateConversation(member.userCode);
        if (openLifetime.current === version) {
          showConversation({
            type: 'private',
            id: member.userCode,
            title: member.userName || member.userCode,
          });
        }
      } catch {
        if (openLifetime.current === version) void message.error(imText('openPrivateFailed'));
      } finally {
        if (openLifetime.current === version) pendingPerson.current = undefined;
      }
    },
    [api, currentUserCode, message, showConversation],
  );

  const openUnitGroup = async (unitCode: string) => {
    if (!api || !applicationId || !unitAsImGroup) return;
    const version = openLifetime.current;
    const group = await api.openUnitGroup(applicationId, unitCode);
    if (openLifetime.current !== version) return;
    if (!group.groupId) throw new Error(imText('openUnitGroupFailed'));
    setTarget({ type: 'group', id: group.groupId, title: group.groupName || unitCode });
  };

  const loadMore = async () => {
    if (!api || loadingMore) return;
    const version = openLifetime.current;
    setLoadingMore(true);
    try {
      const result = await api.listConversations({
        currentPage: nextPage.current,
        pageSize: CONVERSATION_PAGE_SIZE,
      });
      if (openLifetime.current !== version) return;
      nextPage.current += 1;
      setHasMore(result.length >= CONVERSATION_PAGE_SIZE);
      setOlderConversations((previous) => [...previous, ...result]);
    } catch {
      if (openLifetime.current === version)
        void message.error(imText('chatConversationsFailedToLoad'));
    } finally {
      if (openLifetime.current === version) setLoadingMore(false);
    }
  };

  const refreshDirectory = () => {
    nextPage.current = 2;
    setHasMore(true);
    setOlderConversations([]);
    setReload((value) => value + 1);
    return refreshConversations();
  };

  const newActions =
    api && topUnit ? (
      <>
        <Tooltip title={imText('newConversation')}>
          <Button
            type="text"
            size="small"
            icon={<UserPlus size={16} />}
            aria-label={imText('newConversation')}
            onClick={() => setNewConversation({ type: 'private' })}
          />
        </Tooltip>
        <Tooltip title={imText('createGroupChat')}>
          <Button
            type="text"
            size="small"
            icon={<MessageCirclePlus size={16} />}
            aria-label={imText('createGroupChat')}
            onClick={() => setNewConversation({ type: 'group' })}
          />
        </Tooltip>
      </>
    ) : null;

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

  return (
    <Modal
      open={open}
      {...(modal ? { zIndex: token.zIndexPopupBase + 1 } : {})}
      rootClassName={`application-im-modal application-im-modal--${placement}${modal ? '' : ' application-im-modal--floating'}`}
      className={`application-im-window${target ? ' application-im-window--conversation' : ''}${expanded ? ' application-im-window--maximized' : ''}`}
      width={900}
      style={dialogStyle}
      mask={modal}
      footer={null}
      destroyOnHidden
      onCancel={onClose}
      afterClose={() => afterClose?.()}
      afterOpenChange={setDialogReady}
      styles={{ header: { cursor: dialogReady && !expanded ? dialogDrag.cursor : undefined } }}
      modalRender={(node) => (
        <div
          ref={dialogRef}
          className="application-im-drag-surface"
          style={{ transform: expanded ? undefined : dialogDrag.transform }}
          onPointerDown={(event) => {
            // Include header padding, but exclude controls and nested dialogs.
            const header = event.currentTarget.querySelector('.ant-modal-header');
            if (!expanded && open && dialogReady && header?.contains(event.target as Node))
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
          <span>{imText('windowTitle')}</span>
          <ConnectionStatus className="application-im-connection" />
          {desktop && (
            <Button
              className="application-im-maximize"
              type="text"
              size="small"
              icon={expanded ? <Minimize2 size={16} /> : <Maximize2 size={16} />}
              aria-label={imText(expanded ? 'restoreWindow' : 'maximizeWindow')}
              onClick={() => setMaximized((current) => !current)}
            />
          )}
        </div>
      }
    >
      <ChatWorkspace
        className="application-im-body"
        view={visibleDirectory}
        showWorkGroups={showWorkGroups}
        panelKey={target ? target.type + ':' + target.id : 'empty'}
        onViewChange={changeDirectory}
        directory={
          visibleDirectory === 'organization' ? (
            <OrganizationDirectory
              request={request}
              topUnit={topUnit}
              currentUserCode={currentUserCode}
              unitAsImGroup={unitAsImGroup && Boolean(applicationId)}
              onPerson={({ userCode, userName }) =>
                setTarget({ type: 'private', id: userCode, title: userName || userCode })
              }
              onGroup={openUnitGroup}
            />
          ) : (
            <ChatDirectory
              title={imText(
                visibleDirectory === 'messages' ? 'workspaceMessages' : 'workspaceWorkGroups',
              )}
              items={filtered}
              actions={visibleDirectory === 'messages' ? newActions : undefined}
              loading={loading}
              search={search}
              onSearchChange={setSearch}
              onRefresh={refreshDirectory}
              emptyText={imText(
                search
                  ? 'noMatchingContactsOrGroups'
                  : visibleDirectory === 'messages' && newActions
                    ? 'noConversationsStartNew'
                    : 'noRecords',
              )}
              error={directoryError || error}
              activeTarget={activeTarget}
              onSelect={setTarget}
              footer={
                visibleDirectory === 'messages' &&
                hasMore &&
                conversations.length >= CONVERSATION_PAGE_SIZE ? (
                  <Button
                    type="text"
                    size="small"
                    loading={loadingMore}
                    onClick={() => void loadMore()}
                  >
                    {imText('loadMoreConversations')}
                  </Button>
                ) : null
              }
            />
          )
        }
        panelProps={{
          applicationId,
          topUnit,
          currentUserCode,
          members,
          groupsLoaded: !loading,
          activeTarget,
          visible: open,
          onGroupMemberSelect: openPerson,
          onStartGroupFromPrivate: (peer) => {
            if (!contacts.some((member) => member.userCode === peer.id)) {
              void message.info(imText('groupPeerOutsideTenant'));
              return;
            }
            setNewConversation({ type: 'group', peer });
          },
          onGroupRemoved: (id) => {
            setTarget((current) =>
              current?.type === 'group' && current.id === id ? undefined : current,
            );
            void refreshDirectory();
          },
          onGroupUpdated,
        }}
      />
      {open && topUnit && newConversation ? (
        <NewConversationDialog
          mode={newConversation}
          contacts={contacts}
          topUnit={topUnit}
          onClose={() => setNewConversation(undefined)}
          onCreated={showConversation}
        />
      ) : null}
    </Modal>
  );
}
