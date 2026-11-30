import { runtimeComponentText } from './i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { MessageTimestamp } from './MessageTimestamp';
import { AgentConversationDelete, type PrepareConversationDelete } from './AgentConversationDelete';
import {
  AgentConversationHeader,
  type ConversationWorkbenchActions,
} from './AgentConversationHeader';
import { useFloatingDrag } from './useFloatingDrag';
import './agent-chat.css';
import {
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
  type HTMLAttributes,
} from 'react';
import { Avatar, Button, Drawer, Tooltip, theme } from 'antd';
import {
  CloseOutlined,
  MenuOutlined,
  MessageOutlined,
  PaperClipOutlined,
  RobotOutlined,
  UserOutlined,
} from '@ant-design/icons';
import {
  Bubble,
  Conversations,
  FileCard,
  Sender,
  XProvider,
  type BubbleItemType,
} from '@ant-design/x';

export interface AgentChatOptions extends Omit<
  HTMLAttributes<HTMLDivElement>,
  'children' | 'onSubmit'
> {
  displayMode?: 'floating' | 'inline';
  fillContainer?: boolean;
  title?: string;
  placeholder?: string;
  defaultOpen?: boolean;
  position?: 'right-bottom' | 'right-top' | 'left-bottom' | 'left-top';
  width?: number;
  height?: number;
  showHeader?: boolean;
  allowUpload?: boolean;
  attachmentDisplay?: 'compact' | 'dropzone';
  allowDragUpload?: boolean;
  allowPasteUpload?: boolean;
  maxFiles?: number;
  accept?: string;
  uploadTitle?: string;
  uploadDescription?: string;
  showConversationList?: boolean;
  conversationListWidth?: number;
  conversationListCollapsible?: boolean;
  defaultConversationListCollapsed?: boolean;
  showAvatar?: boolean;
  userBubbleVariant?: 'filled' | 'outlined' | 'shadow' | 'borderless';
  assistantBubbleVariant?: 'filled' | 'outlined' | 'shadow' | 'borderless';
  submitType?: 'enter' | 'shiftEnter';
  inputMinRows?: number;
  inputMaxRows?: number;
  disabled?: boolean;
}

export interface AgentChatAttachment {
  id: string;
  name: string;
  status: 'uploading' | 'done' | 'error';
  error?: string;
  url?: string;
  thumbUrl?: string;
}

export function normalizeAgentNumber(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  return typeof value === 'number' && Number.isFinite(value)
    ? Math.min(max, Math.max(min, Math.floor(value)))
    : fallback;
}

export function acceptsAgentFile(file: File, accept: string): boolean {
  const rules = accept
    .toLowerCase()
    .split(',')
    .map((rule) => rule.trim())
    .filter(Boolean);
  return (
    !rules.length ||
    rules.some(
      (rule) =>
        rule === '*/*' ||
        (rule.startsWith('.')
          ? file.name.toLowerCase().endsWith(rule)
          : rule.endsWith('/*')
            ? file.type.toLowerCase().startsWith(rule.slice(0, -1))
            : file.type.toLowerCase() === rule),
    )
  );
}

type AgentConversationSplitPane = ComponentType<{
  children: ReactNode;
  className: string;
  defaultLeftWidth?: number;
  minLeftWidth?: number;
  minRightWidth?: number;
  resizerLabel?: string;
}>;

interface AgentChatViewProps extends AgentChatOptions {
  conversationSplitPane?: AgentConversationSplitPane | undefined;
  conversationItems?: Array<{ key: string; label: string; description?: string }>;
  conversationToolbar?: ReactNode;
  conversationWorkbench?: ConversationWorkbenchActions;
  conversationNotice?: ReactNode;
  modelPicker?: ReactNode;
  submitDisabled?: boolean;
  inputDisabled?: boolean;
  activeConversationId?: string | undefined;
  onConversationSelect?: ((id: string) => void) | undefined;
  onNewConversation?: (() => void) | undefined;
  onPrepareConversationDelete?: PrepareConversationDelete;
  messages: (BubbleItemType & { createdAt?: number | undefined })[];
  input: string;
  requesting?: boolean;
  attachments: AgentChatAttachment[];
  onInputChange: (value: string) => void;
  onSubmit: (message: string) => void;
  onAttachFiles: (files: File[]) => void | Promise<void>;
  onRemoveAttachment: (id: string) => void;
  preview?: boolean;
}

/** Shared presentation only: session creation and network requests belong to the host. */
export function AgentChatView({
  displayMode = 'floating',
  fillContainer = false,
  title = runtimeComponentText('aIAssistant'),
  placeholder,
  defaultOpen = false,
  position = 'right-bottom',
  width = 420,
  height = 620,
  showHeader = true,
  allowUpload = true,
  attachmentDisplay = 'compact',
  allowDragUpload = true,
  allowPasteUpload = true,
  maxFiles = 5,
  accept = '.txt,.md,.json,.csv,.pdf,.doc,.docx',
  uploadTitle = runtimeComponentText('uploadFile'),
  uploadDescription = runtimeComponentText('documentsPDFAndTextFilesAreSupported'),
  showConversationList = true,
  conversationListWidth = 200,
  conversationListCollapsible = true,
  defaultConversationListCollapsed = false,
  showAvatar = false,
  userBubbleVariant = 'filled',
  assistantBubbleVariant = 'outlined',
  submitType = 'enter',
  inputMinRows = 1,
  inputMaxRows = 4,
  disabled = false,
  messages,
  input,
  requesting = false,
  attachments,
  onInputChange,
  onSubmit,
  onAttachFiles,
  onRemoveAttachment,
  preview = false,
  conversationSplitPane,
  conversationItems,
  conversationToolbar,
  conversationWorkbench,
  conversationNotice,
  modelPicker,
  submitDisabled = false,
  inputDisabled = false,
  activeConversationId,
  onConversationSelect,
  onNewConversation,
  onPrepareConversationDelete,
  className,
  style,
  ...domProps
}: AgentChatViewProps) {
  useCurrentLocale();
  const { token } = theme.useToken();
  const [open, setOpen] = useState(defaultOpen);
  const [collapsed, setCollapsed] = useState(defaultConversationListCollapsed);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const panelWidth = normalizeAgentNumber(width, 420, 1, 3840);
  const panelHeight = normalizeAgentNumber(height, 620, 240, 2160);
  const [narrow, setNarrow] = useState(panelWidth < 600);
  const [dragging, setDragging] = useState(false);
  const [fileError, setFileError] = useState('');
  const panelRef = useRef<HTMLDivElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const pendingFiles = useRef(0);
  const attachmentsRef = useRef(attachments);
  attachmentsRef.current = attachments;
  // Hosts publish pending cards synchronously; reserve slots until that render commits.
  useLayoutEffect(() => {
    pendingFiles.current = 0;
  }, [attachments]);
  const minRows = normalizeAgentNumber(inputMinRows, 1, 1, 12);
  const maxRows = Math.max(minRows, normalizeAgentNumber(inputMaxRows, 4, 1, 12));
  const sidebarWidth = normalizeAgentNumber(conversationListWidth, 200, 120, 360);
  const canUpload = allowUpload && !disabled && !inputDisabled && !submitDisabled;
  const sidebarVisible =
    showConversationList && !narrow && (!conversationListCollapsible || !collapsed);
  const ConversationBody = conversationSplitPane ?? 'div';
  const splitProps = conversationSplitPane
    ? {
        defaultLeftWidth: sidebarWidth,
        minLeftWidth: 144,
        minRightWidth: 300,
        resizerLabel: runtimeComponentText('resizeConversationSidebar'),
      }
    : {};
  const visible = displayMode === 'inline' || open;
  const fillsParent = displayMode === 'inline' && fillContainer;
  const floatingDrag = useFloatingDrag(
    panelRef,
    displayMode === 'floating' && !preview,
    visible,
    position,
  );
  const launcherDrag = useFloatingDrag(
    launcherRef,
    displayMode === 'floating' && !preview,
    displayMode === 'floating',
    position,
    { clickable: true },
  );

  useEffect(() => {
    const panel = panelRef.current;
    if (!panel) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setNarrow(entry.contentRect.width < 600);
    });
    observer.observe(panel);
    return () => observer.disconnect();
  }, [visible]);
  useEffect(() => {
    setCollapsed(defaultConversationListCollapsed);
  }, [defaultConversationListCollapsed]);
  useEffect(() => {
    setOpen(defaultOpen);
  }, [defaultOpen]);
  useEffect(() => {
    // Close only after the host accepted the switch; a failed switch stays visible.
    setDrawerOpen(false);
  }, [activeConversationId]);
  useEffect(() => {
    setDragging(false);
    setFileError('');
  }, [allowUpload, disabled, allowDragUpload]);

  const attach = async (files: File[]) => {
    if (!canUpload) return;
    const limit = normalizeAgentNumber(maxFiles, 5, 1, 100);
    const errors: string[] = [];
    const accepted = files.filter((file) => {
      if (acceptsAgentFile(file, accept)) return true;
      errors.push(runtimeComponentText('unsupportedFileType', { value0: file.name }));
      return false;
    });
    const available = Math.max(0, limit - attachmentsRef.current.length - pendingFiles.current);
    if (accepted.length > available)
      errors.push(runtimeComponentText('attachmentLimit', { value0: limit }));
    const selected = accepted.slice(0, available);
    setFileError(errors.join('；'));
    if (!selected.length) return;
    pendingFiles.current += selected.length;
    try {
      await onAttachFiles(selected);
    } catch (error) {
      pendingFiles.current = Math.max(0, pendingFiles.current - selected.length);
      setFileError(error instanceof Error ? error.message : String(error));
    }
  };

  const conversations = (
    <>
      <AgentConversationHeader
        workbench={conversationWorkbench}
        disabled={disabled || requesting}
        onNewConversation={onNewConversation}
      />
      {conversationToolbar}
      <Conversations
        style={{ padding: 0 }}
        styles={{ item: { padding: '5px 8px', height: 'auto', minHeight: 0 } }}
        classNames={{ item: 'locode-agent-chat__conversation-item' }}
        activeKey={activeConversationId ?? 'current'}
        items={
          conversationItems?.map(({ key, label, description }) => ({
            key,
            label: (
              <span className="locode-agent-chat__conversation-row">
                <span className="locode-agent-chat__conversation-text">
                  <span title={label}>{label}</span>
                  {description && <small>{description}</small>}
                </span>
                {onPrepareConversationDelete && (
                  <AgentConversationDelete
                    sessionId={key}
                    prepare={onPrepareConversationDelete}
                    disabled={disabled || requesting}
                  />
                )}
              </span>
            ),
          })) ?? [{ key: 'current', label: title }]
        }
        onActiveChange={(key) => {
          if (!disabled && !requesting) onConversationSelect?.(key);
        }}
      />
    </>
  );
  const sidebarToggle =
    showConversationList && (narrow || conversationListCollapsible) ? (
      <Button
        type="text"
        aria-label={
          sidebarVisible
            ? runtimeComponentText('collapseConversationSidebar')
            : runtimeComponentText('expandConversationSidebar')
        }
        aria-expanded={sidebarVisible || (narrow && drawerOpen)}
        icon={<MenuOutlined />}
        onClick={() => (narrow ? setDrawerOpen(true) : setCollapsed((value) => !value))}
      />
    ) : null;
  const closeButton =
    displayMode === 'floating' ? (
      <Button
        type="text"
        aria-label={runtimeComponentText('closeAIAssistant')}
        icon={<CloseOutlined />}
        onClick={() => setOpen(false)}
      />
    ) : null;
  const uploadButton = (
    <Tooltip title={uploadTitle}>
      <Button
        type="text"
        aria-label={uploadTitle}
        disabled={!canUpload}
        icon={<PaperClipOutlined />}
        onClick={() => inputRef.current?.click()}
      />
    </Tooltip>
  );
  const bottomOffset =
    position === 'right-bottom'
      ? 'var(--locode-floating-right-bottom-offset, 0px)'
      : position === 'left-bottom'
        ? 'var(--locode-floating-left-bottom-offset, 0px)'
        : '0px';
  const edge = {
    [position.startsWith('left') ? 'left' : 'right']: 24,
    [position.endsWith('top') ? 'top' : 'bottom']: `calc(92px + ${bottomOffset})`,
  };

  return (
    <div
      {...domProps}
      className={['locode-agent-chat', className].filter(Boolean).join(' ')}
      data-agent-bubble-floating={(displayMode === 'floating' && !preview) || undefined}
      data-agent-bubble-fill={fillsParent || undefined}
      style={
        fillsParent
          ? {
              ...style,
              width: '100%',
              height: '100%',
              minWidth: 0,
              minHeight: 0,
              boxSizing: 'border-box',
              display: 'flex',
              flexDirection: 'column',
            }
          : { ...style, minWidth: 0, maxWidth: '100%' }
      }
    >
      <XProvider>
        {visible && (
          <div
            ref={panelRef}
            data-agent-bubble-panel
            data-agent-bubble-preview-panel={preview || undefined}
            onDragOver={(event) => {
              if (!event.dataTransfer.types.includes('Files')) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = canUpload && allowDragUpload ? 'copy' : 'none';
              if (canUpload && allowDragUpload) setDragging(true);
            }}
            onDragLeave={(event) => {
              if (!event.currentTarget.contains(event.relatedTarget as Node | null))
                setDragging(false);
            }}
            onDrop={(event) => {
              if (!event.dataTransfer.files.length) return;
              event.preventDefault();
              event.stopPropagation();
              setDragging(false);
              if (canUpload && allowDragUpload) void attach(Array.from(event.dataTransfer.files));
            }}
            style={{
              position: displayMode === 'floating' && !preview ? 'fixed' : 'relative',
              ...(displayMode === 'floating' && !preview ? { ...edge, zIndex: 1000 } : {}),
              transform: floatingDrag.transform,
              width: fillsParent ? '100%' : panelWidth,
              maxWidth: displayMode === 'floating' && !preview ? 'calc(100vw - 48px)' : '100%',
              height: fillsParent ? '100%' : panelHeight,
              boxSizing: 'border-box',
              minHeight: 0,
              minWidth: 0,
              ...(fillsParent ? { flex: '1 1 auto' } : {}),
              maxHeight: fillsParent
                ? 'none'
                : displayMode === 'floating' && !preview
                  ? 'calc(100dvh - 116px)'
                  : 'calc(100dvh - 32px)',
              display: 'flex',
              flexDirection: 'column',
              overflow: 'hidden',
              border: `1px solid ${token.colorBorderSecondary}`,
              // borderRadius: token.borderRadiusLG,
              background: token.colorBgContainer,
              color: token.colorText,
              fontFamily: token.fontFamily,
              fontSize: token.fontSize,
              lineHeight: token.lineHeight,
              boxShadow: displayMode === 'floating' ? token.boxShadowSecondary : undefined,
            }}
          >
            {(showHeader || sidebarToggle || closeButton) && (
              <div
                data-agent-bubble-header
                onPointerDown={floatingDrag.onPointerDown}
                style={{
                  cursor: floatingDrag.cursor,
                  display: 'flex',
                  alignItems: 'center',
                  gap: token.marginXS,
                  padding: `${token.paddingXS}px ${token.paddingSM}px`,
                  flexShrink: 0,
                  borderBottom: showHeader ? `1px solid ${token.colorBorderSecondary}` : undefined,
                }}
              >
                {sidebarToggle}
                {showHeader && (
                  <strong
                    style={{
                      flex: 1,
                      minWidth: 0,
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                  >
                    {title}
                  </strong>
                )}
                {!showHeader && <span style={{ flex: 1 }} />}
                {closeButton}
              </div>
            )}
            <ConversationBody
              {...splitProps}
              className={
                conversationSplitPane
                  ? `locode-agent-chat__split${sidebarVisible ? '' : ' locode-agent-chat__split--collapsed'}`
                  : 'locode-agent-chat__body'
              }
            >
              {/* Keep both split pane slots mounted so folding the list preserves the composer. */}
              {(sidebarVisible || conversationSplitPane) && (
                <aside
                  aria-label={runtimeComponentText('conversationSidebar')}
                  hidden={!sidebarVisible}
                  style={{
                    width: conversationSplitPane ? undefined : sidebarWidth,
                    minWidth: 0,
                    flexShrink: 0,
                    overflow: 'auto',
                    padding: token.paddingXS,
                    borderRight: conversationSplitPane
                      ? undefined
                      : `1px solid ${token.colorBorderSecondary}`,
                  }}
                >
                  {sidebarVisible && conversations}
                </aside>
              )}
              <div
                style={{
                  flex: 1,
                  minWidth: 0,
                  minHeight: 0,
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {conversationNotice && !(showConversationList && narrow && drawerOpen) && (
                  <div style={{ padding: token.paddingSM, flexShrink: 0 }}>
                    {conversationNotice}
                  </div>
                )}
                <Bubble.List
                  autoScroll
                  items={messages.map(({ createdAt, ...message }) => ({
                    ...message,
                    ...(createdAt ? { header: <MessageTimestamp createdAt={createdAt} /> } : {}),
                  }))}
                  role={{
                    user: {
                      placement: 'end',
                      variant: userBubbleVariant,
                      ...(showAvatar ? { avatar: <Avatar icon={<UserOutlined />} /> } : {}),
                    },
                    ai: {
                      placement: 'start',
                      variant: assistantBubbleVariant,
                      ...(showAvatar ? { avatar: <Avatar icon={<RobotOutlined />} /> } : {}),
                    },
                  }}
                  style={{ flex: 1, minHeight: 0, overflow: 'auto', padding: token.padding }}
                />
                <div style={{ padding: token.paddingSM, flexShrink: 0 }}>
                  {allowUpload && (
                    <input
                      ref={inputRef}
                      type="file"
                      aria-label={runtimeComponentText('selectChatAttachments')}
                      hidden
                      multiple
                      accept={accept}
                      disabled={!canUpload}
                      onChange={(event) => {
                        const files = Array.from(event.target.files ?? []);
                        event.target.value = '';
                        void attach(files);
                      }}
                    />
                  )}
                  <Sender
                    value={input}
                    onChange={onInputChange}
                    loading={requesting}
                    disabled={disabled || inputDisabled}
                    submitType={submitType}
                    autoSize={{ minRows, maxRows }}
                    placeholder={
                      placeholder ||
                      (submitType === 'shiftEnter'
                        ? runtimeComponentText('enterAQuestionShiftEnterSendsEnter')
                        : runtimeComponentText('enterAQuestionShiftEnterAddsA'))
                    }
                    onSubmit={(value) => {
                      if (!disabled && !inputDisabled && !submitDisabled) onSubmit(value);
                    }}
                    onPasteFile={(files) => {
                      if (allowPasteUpload && canUpload) void attach(Array.from(files));
                    }}
                    prefix={allowUpload ? uploadButton : undefined}
                    suffix={(actions, { components: { SendButton } }) => (
                      <>
                        {modelPicker && (
                          <span className="locode-agent-model-control">{modelPicker}</span>
                        )}
                        {submitDisabled && !requesting ? <SendButton disabled /> : actions}
                      </>
                    )}
                    header={
                      allowUpload &&
                      (attachments.length > 0 || attachmentDisplay === 'dropzone' || fileError) ? (
                        <div style={{ padding: token.paddingSM }}>
                          {attachments.length > 0 ? (
                            <FileCard.List
                              overflow="scrollX"
                              styles={{
                                root: { padding: 4 },
                                file: { padding: 8, width: 220 },
                                icon: { fontSize: 20 },
                                description: {
                                  margin: 0,
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  whiteSpace: 'nowrap',
                                },
                              }}
                              removable={!disabled}
                              onRemove={(item) => onRemoveAttachment(String(item.key))}
                              items={attachments.map((file) => ({
                                key: file.id,
                                'aria-label': file.name,
                                name: file.name,
                                type: 'file' as const,
                                loading: file.status === 'uploading',
                                description: file.error ? (
                                  <span
                                    role="alert"
                                    title={file.error}
                                    style={{
                                      color:
                                        file.status === 'error'
                                          ? token.colorError
                                          : token.colorWarning,
                                    }}
                                  >
                                    {file.error}
                                  </span>
                                ) : file.status === 'uploading' ? (
                                  runtimeComponentText('uploading')
                                ) : file.url ? (
                                  <a href={file.url} target="_blank" rel="noreferrer">
                                    {runtimeComponentText('addedViewFile')}
                                  </a>
                                ) : (
                                  runtimeComponentText('added')
                                ),
                                ...(file.url ? { src: file.url } : {}),
                              }))}
                            />
                          ) : attachmentDisplay === 'dropzone' ? (
                            <button
                              type="button"
                              disabled={!canUpload}
                              onClick={() => inputRef.current?.click()}
                              style={{
                                width: '100%',
                                minHeight: 80,
                                padding: token.paddingXS,
                                border: `1px dashed ${token.colorBorder}`,
                                borderRadius: token.borderRadius,
                                background: token.colorFillQuaternary,
                                color: token.colorText,
                                cursor: canUpload ? 'pointer' : 'not-allowed',
                              }}
                            >
                              <PaperClipOutlined /> {uploadTitle}
                              <div
                                style={{
                                  color: token.colorTextSecondary,
                                  fontSize: token.fontSizeSM,
                                }}
                              >
                                {uploadDescription}
                              </div>
                            </button>
                          ) : null}
                          {fileError && (
                            <div
                              role="alert"
                              style={{ color: token.colorError, marginTop: token.marginXS }}
                            >
                              {fileError}
                            </div>
                          )}
                        </div>
                      ) : (
                        false
                      )
                    }
                  />
                </div>
              </div>
            </ConversationBody>
            <Drawer
              title={runtimeComponentText('currentConversation')}
              placement="left"
              size={sidebarWidth}
              open={showConversationList && narrow && drawerOpen}
              onClose={() => setDrawerOpen(false)}
              getContainer={false}
              rootStyle={{ position: 'absolute' }}
              styles={conversationWorkbench ? { body: { paddingInline: token.paddingXS } } : {}}
            >
              {showConversationList && narrow && drawerOpen && conversationNotice && (
                <div style={{ marginBottom: token.marginSM }}>{conversationNotice}</div>
              )}
              {conversations}
            </Drawer>
            {dragging && canUpload && allowDragUpload && (
              <div
                role="status"
                style={{
                  position: 'absolute',
                  inset: 0,
                  pointerEvents: 'none',
                  background: token.colorBgMask,
                  display: 'grid',
                  placeContent: 'center',
                  zIndex: 1100,
                }}
              >
                <div
                  style={{
                    padding: token.paddingLG,
                    borderRadius: token.borderRadiusLG,
                    background: token.colorBgElevated,
                  }}
                >
                  <PaperClipOutlined /> {runtimeComponentText('dropFilesToAddAttachments')}
                  <div>{uploadDescription}</div>
                </div>
              </div>
            )}
          </div>
        )}
        {displayMode === 'floating' && (
          <Tooltip title={title}>
            <Button
              ref={launcherRef}
              aria-label={runtimeComponentText('openAIAssistant')}
              shape="circle"
              type="primary"
              size="large"
              icon={<MessageOutlined />}
              onPointerDown={launcherDrag.onPointerDown}
              onClickCapture={launcherDrag.onClickCapture}
              onClick={() => setOpen((value) => !value)}
              style={
                preview
                  ? { marginTop: token.marginSM }
                  : {
                      position: 'fixed',
                      zIndex: 1000,
                      width: 56,
                      height: 56,
                      transform: launcherDrag.transform,
                      cursor: launcherDrag.cursor,
                      transitionProperty: 'background-color, color, border-color, box-shadow',
                      [position.startsWith('left') ? 'left' : 'right']: 24,
                      [position.endsWith('top') ? 'top' : 'bottom']: `calc(24px + ${bottomOffset})`,
                    }
              }
            />
          </Tooltip>
        )}
      </XProvider>
    </div>
  );
}
