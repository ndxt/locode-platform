import { applicationsText } from '../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  lazy,
  Suspense,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
} from 'react';
import { createPortal } from 'react-dom';
import {
  Alert,
  App as AntApp,
  Avatar,
  Badge,
  Button,
  Empty,
  Input,
  Modal,
  Segmented,
  Spin,
  Tooltip,
  notification,
  theme,
} from 'antd';
import { ArrowLeftOutlined, MessageOutlined, ReloadOutlined } from '@ant-design/icons';
import { ConnectionProvider, useConnection } from '@shenbi/im/connection';
import type { ApplicationImPlacement } from '@shenbi/im/config';
import type { BackendRequest, ChatTarget, Group, Member, Message } from '@shenbi/im';
import { getMessageKey } from '@shenbi/im/message-utils';
import { useFloatingDrag } from '@shenbi/locode-runtime-components/floating-drag';
import {
  getAccessToken,
  LocodeApiClient,
  resolveLocodeApiPrefix,
} from '../../../locode-shell/src/locode/client';
import './application-im.css';

const ChatPanel = lazy(() =>
  import('@shenbi/im/panel').then((module) => ({ default: module.Panel })),
);

export interface ApplicationImProps {
  applicationId: string;
  topUnit: string;
  currentUserCode: string;
  placement?: ApplicationImPlacement;
  headerContainer?: HTMLElement | null;
}

export function messageSummary(message: Pick<Message, 'contentType' | 'content'>): string {
  if (message.contentType === 'image') return applicationsText('image');
  if (message.contentType === 'file') return applicationsText('file');
  return message.content?.trim().slice(0, 120) || applicationsText('newMessageReceived');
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

const fileUrlResolver = (fileId: string) =>
  `${resolveLocodeApiPrefix()}/file/download/file/${encodeURIComponent(fileId)}`;

export default function ApplicationIm(props: ApplicationImProps) {
  useCurrentLocale();
  const client = useMemo(() => new LocodeApiClient(), []);
  const abortRef = useRef<AbortController | undefined>(undefined);
  const [notifications, notificationHolder] = notification.useNotification();
  const [open, setOpen] = useState(false);
  const [target, setTarget] = useState<ChatTarget>();

  useLayoutEffect(() => {
    const controller = new AbortController();
    abortRef.current = controller;
    return () => {
      abortRef.current = undefined;
      controller.abort();
    };
  }, [props.currentUserCode, props.topUnit]);
  useEffect(() => () => notifications.destroy(), [notifications]);

  const request = useCallback<BackendRequest>(
    async (path, options) => {
      const controller = abortRef.current;
      if (!controller || controller.signal.aborted)
        throw new DOMException('IM session ended', 'AbortError');
      return client.request(path, { ...options, signal: controller.signal });
    },
    [client],
  );

  const onIncomingMessage = useCallback(
    (message: Message) => {
      if (document.visibilityState === 'hidden') return;
      const id = message.msgType === 'G' ? message.groupId : message.sender;
      if (!id) return;
      const nextTarget: ChatTarget = {
        type: message.msgType === 'G' ? 'group' : 'private',
        id,
        title: message.msgType === 'G' ? applicationsText('groupChat') : message.senderName || id,
      };
      notifications.open({
        key: getMessageKey(message),
        title:
          message.msgType === 'G'
            ? applicationsText('newGroupMessage', {
                value0: message.senderName || applicationsText('groupMember'),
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
        request={request}
        resetKey={`${props.currentUserCode}:${props.topUnit}`}
        currentUserCode={props.currentUserCode}
        endpoint={`${resolveLocodeApiPrefix()}/ws`}
        tokenProvider={getAccessToken}
        fileUrlResolver={fileUrlResolver}
        onIncomingMessage={onIncomingMessage}
      >
        <ApplicationImSurface
          {...props}
          request={request}
          open={open}
          setOpen={setOpen}
          target={target}
          setTarget={setTarget}
        />
      </ConnectionProvider>
    </AntApp>
  );
}

function ApplicationImSurface({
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
}: ApplicationImProps & {
  request: BackendRequest;
  open: boolean;
  setOpen: (open: boolean) => void;
  target: ChatTarget | undefined;
  setTarget: React.Dispatch<React.SetStateAction<ChatTarget | undefined>>;
}) {
  const locale = useCurrentLocale();
  const { api, connected, totalUnread, conversations, error, refreshConversations } =
    useConnection();
  const { token } = theme.useToken();
  const [directory, setDirectory] = useState('recent');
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
      Promise.all(['W', 'U', 'G'].map((groupType) => api.getMyGroups(topUnit, { groupType }))).then(
        (rows) => [
          ...new Map(
            rows
              .flat()
              .filter((group) => group.groupId)
              .map((group) => [group.groupId, group]),
          ).values(),
        ],
      ),
    ]).then(([contacts, joinedGroups]) => {
      if (cancelled) return;
      if (contacts.status === 'fulfilled')
        setMembers(contacts.value.filter((member) => member.userCode !== currentUserCode));
      if (joinedGroups.status === 'fulfilled') setGroups(joinedGroups.value);
      if (contacts.status === 'rejected' || joinedGroups.status === 'rejected')
        setDirectoryError(applicationsText('contactsOrGroupsFailedToLoadPlease'));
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

  const rows = useMemo(() => {
    if (directory === 'contacts')
      return members.map((member) => ({
        key: `C:${member.userCode}`,
        target: {
          type: 'private' as const,
          id: member.userCode,
          title: member.userName || member.userCode,
        },
        summary: member.userCode,
        unread: 0,
      }));
    if (directory === 'groups')
      return groups.map((group) => ({
        key: `G:${group.groupId}`,
        target: {
          type: 'group' as const,
          id: group.groupId!,
          title: group.groupName || group.groupId!,
        },
        summary: group.groupNotice || applicationsText('groupChat'),
        unread: 0,
      }));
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
          target: {
            type: group ? ('group' as const) : ('private' as const),
            id,
            title: name || conversation.targetName || id,
          },
          summary: messageSummary({
            content: conversation.lastMsgContent,
            contentType: conversation.lastMsgType,
          }),
          unread: conversation.unreadCount ?? 0,
        };
      });
  }, [conversations, directory, groups, members, locale]);
  const filtered = rows.filter((row) =>
    `${row.target.title} ${row.target.id}`
      .toLocaleLowerCase()
      .includes(search.trim().toLocaleLowerCase()),
  );
  const onGroupUpdated = useCallback(
    (group: Group) => {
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
              ? applicationsText('unreadChat', { value0: totalUnread })
              : applicationsText('chat')
          }
        >
          <Button
            ref={launcherRef}
            type={inHeader ? 'text' : 'primary'}
            shape={inHeader ? 'default' : 'circle'}
            size={inHeader ? 'middle' : 'large'}
            icon={<MessageOutlined />}
            aria-label={
              totalUnread
                ? applicationsText('openUnreadChat', { value0: totalUnread })
                : applicationsText('openChat')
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
                aria-label={applicationsText('backToConversations')}
                onClick={() => setTarget(undefined)}
              />
            ) : null}
            <span>{applicationsText('chat')}</span>
            <span className="application-im-connection" role="status">
              {connected ? applicationsText('connected') : applicationsText('reconnecting')}
            </span>
          </div>
        }
      >
        <div className="application-im-body">
          <aside
            className="application-im-directory"
            aria-label={applicationsText('chatDirectory')}
          >
            <Segmented
              block
              size="small"
              value={directory}
              onChange={(value) => setDirectory(String(value))}
              options={[
                { value: 'recent', label: applicationsText('recentConversations') },
                { value: 'contacts', label: applicationsText('contacts') },
                { value: 'groups', label: applicationsText('myGroups') },
              ]}
            />
            <div className="application-im-search">
              <Input
                aria-label={applicationsText('searchChatContactsOrGroups')}
                placeholder={applicationsText('searchContactsOrGroups')}
                value={search}
                onChange={(event) => setSearch(event.target.value)}
                allowClear
              />
              <Button
                type="text"
                icon={<ReloadOutlined />}
                aria-label={applicationsText('refreshConversations')}
                loading={loading}
                onClick={() => {
                  setReload((value) => value + 1);
                  void refreshConversations();
                }}
              />
            </div>
            {directoryError || error ? (
              <Alert type="warning" showIcon title={directoryError || error} />
            ) : null}
            <div className="application-im-rows">
              {loading && !rows.length ? (
                <Spin />
              ) : !filtered.length ? (
                <Empty
                  image={Empty.PRESENTED_IMAGE_SIMPLE}
                  description={
                    search
                      ? applicationsText('noMatchingContactsOrGroups')
                      : directory === 'recent'
                        ? applicationsText('noConversationsStartAChatFromContacts')
                        : applicationsText('noRecords')
                  }
                />
              ) : (
                filtered.map((row) => (
                  <button
                    type="button"
                    key={row.key}
                    className={`application-im-row${target?.id === row.target.id && target.type === row.target.type ? ' application-im-row--selected' : ''}`}
                    onClick={() => setTarget(row.target)}
                    aria-label={applicationsText('openConversationWith', {
                      value0: row.target.title,
                    })}
                  >
                    <Badge count={row.unread} overflowCount={99}>
                      <Avatar
                        style={{
                          background:
                            row.target.type === 'group' ? token.colorSuccess : token.colorPrimary,
                        }}
                      >
                        {row.target.title.slice(0, 1)}
                      </Avatar>
                    </Badge>
                    <span className="application-im-row-text">
                      <strong>{row.target.title}</strong>
                      <span>{row.summary}</span>
                    </span>
                  </button>
                ))
              )}
            </div>
          </aside>
          <section
            className="application-im-conversation"
            aria-label={applicationsText('chatContent')}
          >
            {target ? (
              <Suspense fallback={<Spin />}>
                <ChatPanel
                  key={`${target.type}:${target.id}`}
                  applicationId={applicationId}
                  topUnit={topUnit}
                  currentUserCode={currentUserCode}
                  members={members}
                  groups={groups}
                  groupsLoaded
                  activeTarget={target}
                  visible={open}
                  autoSelectProjectGroup={false}
                  allowGroupManagement={false}
                  onGroupUpdated={onGroupUpdated}
                />
              </Suspense>
            ) : (
              <Empty
                image={Empty.PRESENTED_IMAGE_SIMPLE}
                description={applicationsText('selectAContactOrGroupToStart')}
              />
            )}
          </section>
        </div>
      </Modal>
    </>
  );
}
