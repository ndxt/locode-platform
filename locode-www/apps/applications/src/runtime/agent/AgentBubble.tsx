import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Sources, type BubbleItemType } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';
import {
  AgentChatView,
  type AgentChatOptions,
  type AgentChatAttachment,
} from '@shenbi/locode-runtime-components';
import {
  createAgentRuntimeClient,
  AgentRuntimeRequestError,
  parseAgentRuntimeModelSelection,
  type AgentNavigationTarget,
  type AgentRuntimeSource,
  type AgentRuntimeStreamEvent,
  type AgentRuntimeToolSuccess,
  type CreateAgentRuntimeSessionInput,
  type AgentRuntimeSession,
} from './agent-runtime-client';
import { useAgentRuntimeContext } from './agent-runtime-context';
import { getConversationDraft } from './conversation-draft';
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
  navigation?: AgentNavigationTarget[];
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
  toolSetId: _legacyToolSetId,
  welcomeMessage = '您好，请问有什么可以帮您？',
  showSources = true,
  onToolSuccess,
  allowUpload = true,
  disabled = false,
  ...viewProps
}: AgentBubbleProps) {
  const { fetcher, basePath, applicationId, capabilityStore, navigate } = useAgentRuntimeContext();
  const fileUploadContext = useContext(FileUploadRuntimeContext);
  const client = useMemo(
    () => createAgentRuntimeClient({ fetcher, ...(basePath ? { basePath } : {}) }),
    [basePath, fetcher],
  );
  const [input, setInput] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [conversations, setConversations] = useState<AgentRuntimeSession[]>([]);
  const restoreConversationRef = useRef<((id: string) => Promise<void>) | undefined>(undefined);
  const draftKey = JSON.stringify([
    agentProfileId,
    modelSelection,
    knowledgeBaseId,
    knowledgeFileIds,
  ]);
  const draft = getConversationDraft(capabilityStore, draftKey);
  const sessionModeRef = useRef<'dynamic' | undefined>(undefined);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const sessionPromiseRef = useRef<Promise<string> | undefined>(undefined);
  const nextAttachmentId = useRef(0);
  const [messages, setMessages] = useState<ChatMessage[]>(() =>
    welcomeMessage ? [{ id: 'welcome', role: 'assistant', content: welcomeMessage }] : [],
  );
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);

  const scopeGeneration = useRef(0);
  useLayoutEffect(() => {
    scopeGeneration.current++;
    setRequesting(false);
    sessionIdRef.current = undefined;
    sessionModeRef.current = undefined;
    sessionPromiseRef.current = undefined;
    setMessages(
      welcomeMessage ? [{ id: 'welcome', role: 'assistant', content: welcomeMessage }] : [],
    );
    setAttachments([]);
    setConversations([]);
    restoreConversationRef.current = undefined;
    setInput(draft?.input ?? '');
    if (!capabilityStore || !applicationId || !agentProfileId) return;
    const generation = scopeGeneration.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setRestoring(true);
    const restore = async (id?: string) => {
      if (generation === scopeGeneration.current) setRestoring(true);
      try {
        const list = await client.listSessions(applicationId, agentProfileId);
        if (generation !== scopeGeneration.current) return;
        setConversations(list.sessions);
        const sessionId = id ?? draft?.sessionId ?? list.sessions[0]?.sessionId;
        if (generation !== scopeGeneration.current || !sessionId) return;
        const saved = await client.getConversation(sessionId);
        if (generation !== scopeGeneration.current) return;
        sessionIdRef.current = saved.session.sessionId;
        sessionModeRef.current = saved.session.capabilityMode;
        if (draft) draft.sessionId = saved.session.sessionId;
        setMessages(
          saved.messages.map((item) => ({ ...item, createdAt: Date.parse(item.createdAt) })),
        );
        if (saved.interrupted)
          setMessages((items) => [
            ...items,
            createMessage('assistant', '上次回复已中断，已恢复保存的消息；可重新提问。'),
          ]);
        setRequesting(saved.busy);
        if (saved.busy) timer = setTimeout(() => void restore(sessionId), 1500);
      } catch (error) {
        if (generation !== scopeGeneration.current) return;
        if (draft) delete draft.sessionId;
        sessionIdRef.current = undefined;
        sessionModeRef.current = undefined;
        setRequesting(false);
        setMessages((items) => [
          ...items,
          createMessage('assistant', `会话恢复失败：${errorToMessage(error)}`),
        ]);
      } finally {
        if (generation === scopeGeneration.current) setRestoring(false);
      }
    };
    restoreConversationRef.current = restore;
    void restore();
    return () => {
      scopeGeneration.current++;
      if (timer) clearTimeout(timer);
    };
  }, [capabilityStore, applicationId, welcomeMessage, agentProfileId, client, draft]);

  const ensureSession = useCallback(async () => {
    if (sessionIdRef.current) {
      return sessionIdRef.current;
    }
    if (!agentProfileId) {
      throw new Error('请先配置 Agent Profile');
    }
    if (sessionPromiseRef.current) return sessionPromiseRef.current;
    const generation = scopeGeneration.current;
    const pending = (async () => {
      const session = await client.createSession({
        profileId: agentProfileId,
        ...(applicationId ? { applicationId } : {}),
        ...parseAgentRuntimeModelSelection(modelSelection),
        ...buildKnowledgeSessionInput(knowledgeBaseId, knowledgeFileIds),
      });
      if (generation !== scopeGeneration.current) throw new Error('登录或应用状态已变化，请重试');
      sessionIdRef.current = session.sessionId;
      if (draft) draft.sessionId = session.sessionId;
      sessionModeRef.current = session.capabilityMode;
      setConversations((items) => [
        session,
        ...items.filter((item) => item.sessionId !== session.sessionId),
      ]);
      return session.sessionId;
    })();
    sessionPromiseRef.current = pending;
    try {
      return await pending;
    } finally {
      if (generation === scopeGeneration.current) sessionPromiseRef.current = undefined;
    }
  }, [
    agentProfileId,
    applicationId,
    client,
    knowledgeBaseId,
    knowledgeFileIds,
    modelSelection,
    draft,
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
      if (!message || requesting || restoring || disabled) {
        return;
      }
      const generation = scopeGeneration.current;
      const userMessage = createMessage('user', message);
      const assistantMessage = createMessage('assistant', '', true);
      setInput('');
      if (draft) draft.input = '';
      setRequesting(true);
      setMessages((items) => [...items, userMessage, assistantMessage]);

      try {
        const activeSessionId = await ensureSession();
        if (generation !== scopeGeneration.current) return;
        if (
          sessionModeRef.current === 'dynamic' &&
          (!capabilityStore || capabilityStore.scope.applicationId !== applicationId)
        ) {
          throw new Error('请在已登录的应用中打开业务助手');
        }
        const candidates =
          sessionModeRef.current === 'dynamic'
            ? await capabilityStore!.candidates(message)
            : undefined;
        if (generation !== scopeGeneration.current) return;
        const navigationCandidates =
          sessionModeRef.current === 'dynamic'
            ? await capabilityStore!.navigationCandidates(message)
            : undefined;
        if (generation !== scopeGeneration.current) return;
        const attachmentIds = attachments
          .filter((attachment) => allowUpload && attachment.status === 'done')
          .map((attachment) => attachment.id);

        for await (const event of client.streamMessage(activeSessionId, {
          message,
          ...(candidates ? { candidates: candidates.slice(0, 5) } : {}),
          ...(navigationCandidates ? { navigationCandidates } : {}),
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        })) {
          if (generation !== scopeGeneration.current) break;
          if (event.type === 'error') {
            capabilityStore?.invalidate();
            if (event.status === 409 || event.status === 413) {
              sessionIdRef.current = undefined;
              sessionModeRef.current = undefined;
              if (draft) delete draft.sessionId;
            }
          }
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
        if (generation !== scopeGeneration.current) return;
        capabilityStore?.invalidate();
        if (error instanceof AgentRuntimeRequestError && error.status === 409) {
          sessionIdRef.current = undefined;
          sessionModeRef.current = undefined;
        }
        const text = errorToMessage(error);
        setMessages((items) =>
          items.map((item) =>
            item.id === assistantMessage.id ? { ...item, content: text, loading: false } : item,
          ),
        );
      } finally {
        if (generation === scopeGeneration.current) setRequesting(false);
      }
    },
    [
      allowUpload,
      disabled,
      attachments,
      client,
      ensureSession,
      onToolSuccess,
      requesting,
      restoring,
      draft,
      capabilityStore,
      applicationId,
    ],
  );

  const resetConversation = () => {
    sessionIdRef.current = undefined;
    sessionModeRef.current = undefined;
    if (draft) {
      draft.sessionId = '';
      draft.input = '';
    }
    setInput('');
    setAttachments([]);
    setMessages(
      welcomeMessage ? [{ id: 'welcome', role: 'assistant', content: welcomeMessage }] : [],
    );
  };
  const deleteConversation = async () => {
    const id = sessionIdRef.current;
    if (!id || requesting || restoring) return;
    const generation = scopeGeneration.current;
    setRestoring(true);
    try {
      await client.deleteSession(id);
      if (generation !== scopeGeneration.current) return;
      setConversations((items) => items.filter((item) => item.sessionId !== id));
      resetConversation();
    } catch (error) {
      if (generation === scopeGeneration.current)
        setMessages((items) => [...items, createMessage('assistant', errorToMessage(error))]);
    } finally {
      if (generation === scopeGeneration.current) setRestoring(false);
    }
  };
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
      footer: (
        <>
          {message.navigation?.map((target, index) => (
            <button
              key={`${target.source}:${target.id}`}
              type="button"
              onClick={async () => {
                const generation = scopeGeneration.current;
                try {
                  const sessionId = await ensureSession();
                  const verified = await client.resolveNavigation(sessionId, target);
                  if (generation !== scopeGeneration.current) return;
                  if (!navigate) throw new Error('当前宿主不支持页面导航');
                  navigate(verified);
                } catch (error) {
                  if (generation !== scopeGeneration.current) return;
                  capabilityStore?.invalidate();
                  setMessages((items) => [
                    ...items,
                    createMessage('assistant', errorToMessage(error)),
                  ]);
                }
              }}
            >
              打开：{target.title}
              {message.navigation!.filter((item) => item.title === target.title).length > 1
                ? `（选项 ${index + 1}）`
                : ''}
              {target.description ? ` — ${target.description}` : ''}
              （进入页面后办理）
            </button>
          ))}
          {showSources && !!message.sources?.length && (
            <Sources
              inline
              title="来源"
              items={message.sources.map((source) => ({
                key: source.id,
                title: source.title ?? source.id,
                ...(source.snippet ? { description: source.snippet } : {}),
              }))}
            />
          )}
        </>
      ),
    }),
  );
  return (
    <AgentChatView
      {...viewProps}
      {...(capabilityStore
        ? {
            conversationItems: conversations.map((session) => ({
              key: session.sessionId,
              label: session.title || '业务会话',
            })),
            activeConversationId: sessionIdRef.current,
            onConversationSelect: (id: string) => {
              if (requesting || restoring) return;
              setAttachments([]);
              setInput('');
              if (draft) draft.input = '';
              void restoreConversationRef.current?.(id);
            },
            onNewConversation: () => {
              if (!requesting && !restoring) resetConversation();
            },
            onDeleteConversation: deleteConversation,
          }
        : {})}
      allowUpload={allowUpload}
      disabled={disabled || restoring}
      messages={messageItems}
      input={input}
      requesting={requesting}
      attachments={attachments}
      onInputChange={(value) => {
        setInput(value);
        if (draft) draft.input = value;
      }}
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
      if (event.type === 'navigation')
        return {
          ...item,
          navigation: [...(item.navigation ?? []), event.navigation],
          loading: false,
        };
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
