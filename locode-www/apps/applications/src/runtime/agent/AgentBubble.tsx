import { useCallback, useContext, useMemo, useRef, useState } from 'react';
import { Sources, type BubbleItemType } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';
import {
  AgentChatView,
  type AgentChatOptions,
  type AgentChatAttachment,
} from '@shenbi/locode-runtime-components';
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

export interface AgentBubbleProps extends AgentChatOptions {
  agentProfileId?: string;
  modelSelection?: string;
  knowledgeBaseId?: string;
  knowledgeFileIds?: string[];
  toolSetId?: string;
  welcomeMessage?: string;
  showSources?: boolean;
  onToolSuccess?: (event: AgentBubbleToolSuccessEvent) => void | Promise<void>;
}

export interface AgentBubbleToolSuccessEvent extends AgentRuntimeToolSuccess {
  sessionId: string;
}

interface ChatMessage {
  createdAt?: number;
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  loading?: boolean;
  streaming?: boolean;
  sources?: AgentRuntimeSource[];
}

interface UploadedAttachment extends AgentChatAttachment {
  fileId?: string;
}

let localMessageCounter = 0;

export function AgentBubble({
  agentProfileId,
  modelSelection,
  knowledgeBaseId,
  knowledgeFileIds,
  toolSetId,
  welcomeMessage = '您好，请问有什么可以帮您？',
  showSources = true,
  onToolSuccess,
  allowUpload = true,
  disabled = false,
  ...viewProps
}: AgentBubbleProps) {
  const { fetcher, basePath, applicationId } = useAgentRuntimeContext();
  const fileUploadContext = useContext(FileUploadRuntimeContext);
  const client = useMemo(
    () => createAgentRuntimeClient({ fetcher, ...(basePath ? { basePath } : {}) }),
    [basePath, fetcher],
  );
  const [input, setInput] = useState('');
  const [requesting, setRequesting] = useState(false);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const sessionPromiseRef = useRef<Promise<string> | undefined>(undefined);
  const nextAttachmentId = useRef(0);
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
    if (sessionPromiseRef.current) return sessionPromiseRef.current;
    const pending = (async () => {
      const session = await client.createSession({
        profileId: agentProfileId,
        ...(applicationId ? { applicationId } : {}),
        ...parseAgentRuntimeModelSelection(modelSelection),
        ...buildKnowledgeSessionInput(knowledgeBaseId, knowledgeFileIds),
        ...buildToolSessionInput(toolSetId),
      });
      sessionIdRef.current = session.sessionId;
      return session.sessionId;
    })();
    sessionPromiseRef.current = pending;
    try {
      return await pending;
    } finally {
      sessionPromiseRef.current = undefined;
    }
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
      if (!files || !allowUpload || disabled) {
        return;
      }
      const selected = Array.from(files);
      if (selected.length === 0) {
        return;
      }
      const pending = selected.map((file) => ({
        file,
        localId: `local-${++nextAttachmentId.current}`,
      }));
      setAttachments((items) => [
        ...items,
        ...pending.map(
          ({ file, localId }): UploadedAttachment => ({
            id: localId,
            name: file.name,
            status: 'uploading',
          }),
        ),
      ]);
      let activeSessionId: string;
      try {
        activeSessionId = await ensureSession();
      } catch (error) {
        const ids = new Set(pending.map((item) => item.localId));
        setAttachments((items) =>
          items.map((item) =>
            ids.has(item.id) ? { ...item, status: 'error', error: errorToMessage(error) } : item,
          ),
        );
        return;
      }
      for (const { file, localId } of pending) {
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
      disabled,
      client,
      ensureSession,
      fileUploadContext.apiPrefix,
      fileUploadContext.applicationId,
      fileUploadContext.topUnit,
    ],
  );

  const handleSubmit = useCallback(
    async (rawMessage: string) => {
      const message = rawMessage.trim();
      if (!message || requesting || disabled) {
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
          .filter((attachment) => allowUpload && attachment.status === 'done')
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
    [allowUpload, disabled, attachments, client, ensureSession, onToolSuccess, requesting],
  );

  const messageItems = messages.map(
    (message): BubbleItemType & { createdAt?: number | undefined } => ({
      key: message.id,
      createdAt: message.createdAt,
      role: message.role === 'user' ? 'user' : 'ai',
      content:
        message.role === 'user' ? (
          message.content
        ) : (
          <XMarkdown
            content={message.content}
            streaming={{
              hasNextChunk: Boolean(message.streaming),
              tail: Boolean(message.streaming),
              enableAnimation: true,
            }}
            openLinksInNewTab
            escapeRawHtml
          />
        ),
      loading: Boolean(message.loading && !message.content),
      streaming: Boolean(message.streaming),
      ...(showSources && message.sources?.length
        ? {
            footer: (
              <Sources
                inline
                title="来源"
                items={message.sources.map((source) => ({
                  key: source.id,
                  title: source.title ?? source.id,
                  ...(source.snippet ? { description: source.snippet } : {}),
                }))}
              />
            ),
          }
        : {}),
    }),
  );
  return (
    <AgentChatView
      {...viewProps}
      allowUpload={allowUpload}
      disabled={disabled}
      messages={messageItems}
      input={input}
      requesting={requesting}
      attachments={attachments}
      onInputChange={setInput}
      onSubmit={handleSubmit}
      onAttachFiles={handleFiles}
      onRemoveAttachment={(id) => setAttachments((items) => items.filter((item) => item.id !== id))}
    />
  );
}

function createMessage(role: ChatMessage['role'], content: string, loading = false): ChatMessage {
  localMessageCounter += 1;
  return {
    id: `${role}-${localMessageCounter}`,
    createdAt: Date.now(),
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

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

export default AgentBubble;
