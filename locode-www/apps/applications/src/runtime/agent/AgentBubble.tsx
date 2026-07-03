import {
  useCallback,
  useContext,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type HTMLAttributes,
} from 'react';
import { MessageOutlined, CloseOutlined, PaperClipOutlined } from '@ant-design/icons';
import { Attachments, Bubble, Conversations, Sender, Sources, XProvider } from '@ant-design/x';
import type { AttachmentsProps, BubbleItemType } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';
import Button from 'antd/es/button';
import Card from 'antd/es/card';
import Tooltip from 'antd/es/tooltip';
import Typography from 'antd/es/typography';
import {
  createAgentRuntimeClient,
  parseAgentRuntimeModelSelection,
  type AgentRuntimeSource,
  type AgentRuntimeStreamEvent,
  type AgentRuntimeToolSuccess,
  type CreateAgentRuntimeSessionInput,
} from './agent-runtime-client';
import { useAgentRuntimeContext } from './agent-runtime-context';
import { buildFileDownloadUrl, buildFilePreviewUrl, uploadLocodeFile } from '../file-upload-api';
import { FileUploadRuntimeContext } from '../file-upload-context';

type DisplayMode = 'floating' | 'inline';
type AgentBubblePosition = 'right-bottom' | 'right-top' | 'left-bottom' | 'left-top';

export interface AgentBubbleProps extends Omit<HTMLAttributes<HTMLDivElement>, 'children'> {
  agentProfileId?: string;
  displayMode?: DisplayMode;
  title?: string;
  modelSelection?: string;
  knowledgeBaseId?: string;
  knowledgeFileIds?: string[];
  toolSetId?: string;
  welcomeMessage?: string;
  placeholder?: string;
  defaultOpen?: boolean;
  position?: AgentBubblePosition;
  width?: number;
  height?: number;
  allowUpload?: boolean;
  maxFiles?: number;
  accept?: string;
  uploadTitle?: string;
  uploadDescription?: string;
  showSources?: boolean;
  showConversationList?: boolean;
  onToolSuccess?: (event: AgentBubbleToolSuccessEvent) => void | Promise<void>;
}

export interface AgentBubbleToolSuccessEvent extends AgentRuntimeToolSuccess {
  sessionId: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  loading?: boolean;
  streaming?: boolean;
  sources?: AgentRuntimeSource[];
}

interface UploadedAttachment {
  id: string;
  fileId?: string;
  name: string;
  status: 'uploading' | 'done' | 'error';
  error?: string;
  url?: string;
  thumbUrl?: string;
}

let localMessageCounter = 0;

export function AgentBubble({
  agentProfileId,
  displayMode = 'floating',
  title = 'AI 助手',
  modelSelection,
  knowledgeBaseId,
  knowledgeFileIds,
  toolSetId,
  welcomeMessage = '您好，请问有什么可以帮您？',
  placeholder = '输入问题，Shift + Enter 换行',
  defaultOpen = false,
  position = 'right-bottom',
  width = 420,
  height = 620,
  allowUpload = true,
  maxFiles = 5,
  accept = '.txt,.md,.json,.csv,.pdf,.doc,.docx',
  uploadTitle = '上传文件',
  uploadDescription = '支持文档、PDF 和文本文件',
  showSources = true,
  showConversationList = true,
  onToolSuccess,
  className,
  style,
  ...domProps
}: AgentBubbleProps) {
  const { fetcher, basePath, applicationId } = useAgentRuntimeContext();
  const fileUploadContext = useContext(FileUploadRuntimeContext);
  const client = useMemo(
    () => createAgentRuntimeClient({ fetcher, ...(basePath ? { basePath } : {}) }),
    [basePath, fetcher],
  );
  const [open, setOpen] = useState(defaultOpen || displayMode === 'inline');
  const [input, setInput] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [sessionId, setSessionId] = useState<string>();
  const sessionIdRef = useRef<string | undefined>(undefined);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    welcomeMessage ? [{ id: 'welcome', role: 'assistant', content: welcomeMessage }] : [],
  );
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);

  const ensureSession = useCallback(async () => {
    if (sessionIdRef.current) {
      return sessionIdRef.current;
    }
    if (!agentProfileId) {
      throw new Error('请先配置 Agent Profile');
    }
    const session = await client.createSession({
      profileId: agentProfileId,
      ...(applicationId ? { applicationId } : {}),
      ...parseAgentRuntimeModelSelection(modelSelection),
      ...buildKnowledgeSessionInput(knowledgeBaseId, knowledgeFileIds),
      ...buildToolSessionInput(toolSetId),
    });
    sessionIdRef.current = session.sessionId;
    setSessionId(session.sessionId);
    return session.sessionId;
  }, [
    agentProfileId,
    applicationId,
    client,
    knowledgeBaseId,
    knowledgeFileIds,
    modelSelection,
    toolSetId,
  ]);

  const handleFiles = useCallback(
    async (files: File[] | FileList | null | undefined) => {
      if (!files || !allowUpload) {
        return;
      }
      const selected = Array.from(files).slice(0, Math.max(0, maxFiles - attachments.length));
      if (selected.length === 0) {
        return;
      }
      const activeSessionId = await ensureSession();
      for (const file of selected) {
        const localId = `local-${Date.now()}-${file.name}`;
        setAttachments((items) => [
          ...items,
          { id: localId, name: file.name, status: 'uploading' },
        ]);
        try {
          const locodeFile = await uploadLocodeFile(file, {
            apiPrefix: fileUploadContext.apiPrefix,
            applicationId: fileUploadContext.applicationId ?? applicationId,
            topUnit: fileUploadContext.topUnit,
            folderPath: 'agent-runtime',
            uploadMode: 'whole',
          });
          if (!locodeFile.fileId) {
            throw new Error('Locode 上传接口未返回 fileId');
          }
          const uploaded = await client.attachLocodeFile(activeSessionId, {
            fileId: locodeFile.fileId,
          });
          const fileId = uploaded.fileId ?? locodeFile.fileId;
          setAttachments((items) =>
            items.map((item) =>
              item.id === localId
                ? ({
                    id: uploaded.attachmentId,
                    fileId,
                    name: uploaded.name ?? file.name,
                    status: 'done',
                    url: buildFileDownloadUrl(fileId, fileUploadContext.apiPrefix),
                    thumbUrl: buildFilePreviewUrl(fileId, fileUploadContext.apiPrefix),
                    ...(uploaded.error ? { error: uploaded.error } : {}),
                  } satisfies UploadedAttachment)
                : item,
            ),
          );
        } catch (error) {
          setAttachments((items) =>
            items.map((item) =>
              item.id === localId
                ? { ...item, status: 'error', error: errorToMessage(error) }
                : item,
            ),
          );
        }
      }
    },
    [
      allowUpload,
      applicationId,
      attachments.length,
      client,
      ensureSession,
      fileUploadContext.apiPrefix,
      fileUploadContext.applicationId,
      fileUploadContext.topUnit,
      maxFiles,
    ],
  );

  const handleSubmit = useCallback(
    async (rawMessage: string) => {
      const message = rawMessage.trim();
      if (!message || requesting) {
        return;
      }
      const userMessage = createMessage('user', message);
      const assistantMessage = createMessage('assistant', '', true);
      setInput('');
      setRequesting(true);
      setMessages((items) => [...items, userMessage, assistantMessage]);

      try {
        const activeSessionId = await ensureSession();
        const attachmentIds = attachments
          .filter((attachment) => attachment.status === 'done')
          .map((attachment) => attachment.id);

        for await (const event of client.streamMessage(activeSessionId, {
          message,
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        })) {
          if (event.type === 'tool_success') {
            await onToolSuccess?.({
              toolId: event.toolId,
              success: true,
              ...(event.input !== undefined ? { input: event.input } : {}),
              ...(event.result !== undefined ? { result: event.result } : {}),
              ...(event.message ? { message: event.message } : {}),
              sessionId: activeSessionId,
            });
          }
          applyStreamEvent(assistantMessage.id, event, setMessages);
        }
      } catch (error) {
        const text = errorToMessage(error);
        setMessages((items) =>
          items.map((item) =>
            item.id === assistantMessage.id ? { ...item, content: text, loading: false } : item,
          ),
        );
      } finally {
        setRequesting(false);
      }
    },
    [attachments, client, ensureSession, onToolSuccess, requesting],
  );

  const panel = (
    <AgentChatPanel
      accept={accept}
      allowUpload={allowUpload}
      attachments={attachments}
      height={height}
      input={input}
      maxFiles={maxFiles}
      messages={messages}
      onAttachFiles={handleFiles}
      onClose={displayMode === 'floating' ? () => setOpen(false) : undefined}
      onInputChange={setInput}
      onRemoveAttachment={(id) =>
        setAttachments((items) => items.filter((attachment) => attachment.id !== id))
      }
      onSubmit={handleSubmit}
      placeholder={placeholder}
      requesting={requesting}
      sessionId={sessionId}
      showConversationList={showConversationList}
      showSources={showSources}
      title={title}
      uploadDescription={uploadDescription}
      uploadTitle={uploadTitle}
      width={width}
    />
  );

  if (displayMode === 'inline') {
    return (
      <div {...domProps} className={className} style={style}>
        {panel}
      </div>
    );
  }

  return (
    <div {...domProps} className={className} style={style}>
      {open ? <div style={panelPositionStyle(position, width)}>{panel}</div> : null}
      <Tooltip title={title}>
        <Button
          aria-label="打开 AI 助手"
          shape="circle"
          type="primary"
          size="large"
          icon={<MessageOutlined />}
          onClick={() => setOpen((value) => !value)}
          style={bubbleButtonStyle(position)}
        />
      </Tooltip>
    </div>
  );
}

function AgentChatPanel({
  accept,
  allowUpload,
  attachments,
  height,
  input,
  maxFiles,
  messages,
  onAttachFiles,
  onClose,
  onInputChange,
  onRemoveAttachment,
  onSubmit,
  placeholder,
  requesting,
  sessionId,
  showConversationList,
  showSources,
  title,
  uploadDescription,
  uploadTitle,
  width,
}: {
  accept: string;
  allowUpload: boolean;
  attachments: UploadedAttachment[];
  height: number;
  input: string;
  maxFiles: number;
  messages: ChatMessage[];
  onAttachFiles: (files: File[] | FileList | null | undefined) => void;
  onClose?: (() => void) | undefined;
  onInputChange: (value: string) => void;
  onRemoveAttachment: (id: string) => void;
  onSubmit: (message: string) => void;
  placeholder: string;
  requesting: boolean;
  sessionId?: string | undefined;
  showConversationList: boolean;
  showSources: boolean;
  title: string;
  uploadDescription: string;
  uploadTitle: string;
  width: number;
}) {
  const attachmentItems = useMemo<NonNullable<AttachmentsProps['items']>>(
    () =>
      attachments.map((attachment) => ({
        uid: attachment.id,
        name: attachment.name,
        status: attachment.status === 'error' ? 'error' : attachment.status,
        description: attachment.error,
        ...(attachment.url ? { url: attachment.url } : {}),
        ...(attachment.thumbUrl ? { thumbUrl: attachment.thumbUrl } : {}),
      })),
    [attachments],
  );
  const attachmentWarnings = useMemo(
    () => attachments.filter((attachment) => attachment.status === 'done' && attachment.error),
    [attachments],
  );

  return (
    <XProvider>
      <Card
        data-agent-bubble-panel
        title={
          <div style={headerStyle}>
            <span>{title}</span>
            {sessionId ? <Typography.Text type="secondary">当前会话</Typography.Text> : null}
          </div>
        }
        extra={
          onClose ? (
            <Button
              aria-label="关闭 AI 助手"
              type="text"
              size="small"
              icon={<CloseOutlined />}
              onClick={onClose}
            />
          ) : null
        }
        styles={{
          body: {
            height: Math.max(360, height - 58),
            padding: 0,
            display: 'flex',
            overflow: 'hidden',
          },
        }}
        style={{
          width,
          maxWidth: 'calc(100vw - 32px)',
          height,
          maxHeight: 'calc(100vh - 32px)',
          boxShadow: '0 18px 48px rgba(15, 23, 42, 0.18)',
        }}
      >
        {showConversationList ? (
          <div style={conversationStyle}>
            <Conversations
              activeKey={sessionId ?? 'current'}
              items={[
                {
                  key: sessionId ?? 'current',
                  label: title,
                },
              ]}
            />
          </div>
        ) : null}
        <div style={chatStyle}>
          <Bubble.List
            autoScroll
            items={messages.map((message): BubbleItemType => {
              const waitingForFirstToken = Boolean(message.loading && !message.content);
              const sourcesFooter =
                showSources && message.sources?.length ? (
                  <Sources
                    inline
                    title="来源"
                    items={message.sources.map((source) => ({
                      key: source.id,
                      title: source.title ?? source.id,
                      ...(source.snippet ? { description: source.snippet } : {}),
                    }))}
                  />
                ) : undefined;
              return {
                key: message.id,
                role: message.role === 'user' ? 'user' : 'ai',
                content: message.content,
                loading: waitingForFirstToken,
                streaming: Boolean(message.streaming),
                ...(sourcesFooter ? { footer: sourcesFooter } : {}),
              };
            })}
            role={{
              user: { placement: 'end', variant: 'filled' },
              ai: (item) => ({
                placement: 'start',
                variant: 'outlined',
                contentRender: (content) => (
                  <XMarkdown
                    content={typeof content === 'string' ? content : String(content ?? '')}
                    streaming={{
                      hasNextChunk: Boolean(item.streaming),
                      tail: Boolean(item.streaming),
                      enableAnimation: true,
                    }}
                    openLinksInNewTab
                    escapeRawHtml
                  />
                ),
              }),
            }}
            style={{ flex: 1, padding: 16, minHeight: 0 }}
          />
          <div style={composerStyle}>
            <Sender
              value={input}
              loading={requesting}
              placeholder={placeholder}
              submitType="enter"
              onChange={onInputChange}
              onSubmit={onSubmit}
              onPasteFile={(files) => onAttachFiles(files)}
              header={
                allowUpload ? (
                  <div>
                    <Attachments
                      accept={accept}
                      maxCount={maxFiles}
                      items={attachmentItems}
                      overflow="scrollX"
                      beforeUpload={(file) => {
                        onAttachFiles([file as File]);
                        return false;
                      }}
                      onRemove={(file) => {
                        onRemoveAttachment(String(file.uid));
                        return true;
                      }}
                      placeholder={{
                        icon: <PaperClipOutlined />,
                        title: uploadTitle,
                        description: uploadDescription,
                      }}
                    />
                    {attachmentWarnings.length > 0 ? (
                      <div style={attachmentWarningStyle}>
                        {attachmentWarnings.map((attachment) => (
                          <Typography.Text
                            key={`${attachment.id}-warning`}
                            type="warning"
                            style={attachmentWarningTextStyle}
                          >
                            {attachment.error}
                          </Typography.Text>
                        ))}
                      </div>
                    ) : null}
                  </div>
                ) : (
                  false
                )
              }
            />
          </div>
        </div>
      </Card>
    </XProvider>
  );
}

function createMessage(role: ChatMessage['role'], content: string, loading = false): ChatMessage {
  localMessageCounter += 1;
  return {
    id: `${role}-${localMessageCounter}`,
    role,
    content,
    loading,
  };
}

function buildKnowledgeSessionInput(
  knowledgeBaseId: string | undefined,
  knowledgeFileIds: string[] | undefined,
): Pick<CreateAgentRuntimeSessionInput, 'knowledgeBaseId' | 'knowledgeFileIds'> {
  const normalizedKnowledgeBaseId = knowledgeBaseId?.trim();
  const normalizedKnowledgeFileIds = normalizeKnowledgeFileIds(knowledgeFileIds);
  return {
    ...(normalizedKnowledgeBaseId ? { knowledgeBaseId: normalizedKnowledgeBaseId } : {}),
    ...(normalizedKnowledgeFileIds.length > 0
      ? { knowledgeFileIds: normalizedKnowledgeFileIds }
      : {}),
  };
}

function buildToolSessionInput(
  toolSetId: string | undefined,
): Pick<CreateAgentRuntimeSessionInput, 'toolSetId'> {
  const normalizedToolSetId = toolSetId?.trim();
  return normalizedToolSetId ? { toolSetId: normalizedToolSetId } : {};
}

function normalizeKnowledgeFileIds(value: string[] | undefined): string[] {
  if (!Array.isArray(value)) {
    return [];
  }
  return Array.from(
    new Set(value.map((item) => (typeof item === 'string' ? item.trim() : '')).filter(Boolean)),
  );
}

function applyStreamEvent(
  messageId: string,
  event: AgentRuntimeStreamEvent,
  setMessages: (updater: (items: ChatMessage[]) => ChatMessage[]) => void,
): void {
  setMessages((items) =>
    items.map((item) => {
      if (item.id !== messageId) {
        return item;
      }
      if (event.type === 'message_delta') {
        if (!event.text) {
          return item;
        }
        return {
          ...item,
          content: `${item.content}${event.text}`,
          loading: false,
          streaming: true,
        };
      }
      if (event.type === 'source') {
        return { ...item, sources: [...(item.sources ?? []), event.source] };
      }
      if (event.type === 'message_done') {
        return { ...item, loading: false, streaming: false };
      }
      if (event.type === 'error') {
        return { ...item, content: event.error, loading: false, streaming: false };
      }
      if (event.type === 'tool_confirmation') {
        return {
          ...item,
          content: item.content ? `${item.content}\n\n${event.message}` : event.message,
          loading: false,
          streaming: false,
        };
      }
      return item;
    }),
  );
}

function bubbleButtonStyle(position: AgentBubblePosition): CSSProperties {
  return {
    position: 'fixed',
    zIndex: 1000,
    width: 56,
    height: 56,
    ...edgePosition(position, 24),
  };
}

function panelPositionStyle(position: AgentBubblePosition, width: number): CSSProperties {
  return {
    position: 'fixed',
    zIndex: 1000,
    ...edgePosition(position, 92),
    width,
    maxWidth: 'calc(100vw - 32px)',
  };
}

function edgePosition(position: AgentBubblePosition, offset: number): CSSProperties {
  return {
    [position.startsWith('left') ? 'left' : 'right']: 24,
    [position.endsWith('top') ? 'top' : 'bottom']: offset,
  };
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

const headerStyle: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'space-between',
  gap: 12,
};

const conversationStyle: CSSProperties = {
  width: 132,
  borderRight: '1px solid rgba(5, 5, 5, 0.08)',
  padding: 8,
  overflow: 'auto',
};

const chatStyle: CSSProperties = {
  flex: 1,
  minWidth: 0,
  display: 'flex',
  flexDirection: 'column',
};

const composerStyle: CSSProperties = {
  borderTop: '1px solid rgba(5, 5, 5, 0.08)',
  padding: 12,
};

const attachmentWarningStyle: CSSProperties = {
  marginTop: 6,
  display: 'grid',
  gap: 4,
};

const attachmentWarningTextStyle: CSSProperties = {
  fontSize: 12,
  lineHeight: 1.4,
};

export default AgentBubble;
