import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import { useCallback, useContext, useLayoutEffect, useMemo, useRef, useState } from 'react';
import { Alert, Button, Select, Space } from 'antd';
import { Sources, type BubbleItemType } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';
import { useTranslation } from '@shenbi/i18n';
import type { AgentAnalysisView } from '@shenbi/schema';
import { AgentAnalysisCard } from './AgentAnalysisCard';
import { AgentConversationManager } from './AgentConversationManager';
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
import { useRuntimeAccessGuard } from '../access-feedback/RuntimeAccessBoundary';
import { classifyRuntimeAccessError } from '../access-feedback/access-error';
import { accessFeedbackText } from '../access-feedback/access-feedback-text';
import { AgentNavigationCard } from './AgentNavigationCard';
import { AgentFormPanel, type AgentFormPanelHandle } from './AgentFormPanel';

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
  analyses?: AgentAnalysisView[];
  createdAt?: number;
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  platformWelcome?: boolean;
  interruptionReason?: string | undefined;
  loading?: boolean;
  streaming?: boolean;
  progress?: 'working' | 'responding' | undefined;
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
  welcomeMessage: configuredWelcomeMessage,
  showSources = true,
  onToolSuccess,
  allowUpload = true,
  disabled = false,
  ...viewProps
}: AgentBubbleProps) {
  useCurrentLocale();
  // Locale changes only project the default welcome; they must not restart conversation restore.
  const welcomeMessage = useMemo(
    () => configuredWelcomeMessage ?? applicationsText('helloHowCanIHelpYou'),
    [configuredWelcomeMessage],
  );
  const { t } = useTranslation('agentChat');
  const { fetcher, basePath, applicationId, capabilityStore, navigate, pageInstanceId } =
    useAgentRuntimeContext();
  const fileUploadContext = useContext(FileUploadRuntimeContext);
  const accessGuard = useRuntimeAccessGuard();
  const client = useMemo(
    () => createAgentRuntimeClient({ fetcher, ...(basePath ? { basePath } : {}) }),
    [basePath, fetcher],
  );
  const [input, setInput] = useState('');
  const [requesting, setRequesting] = useState(false);
  const [restoring, setRestoring] = useState(false);
  const [workFilter, setWorkFilter] = useState('all');
  const [workListError, setWorkListError] = useState(false);
  const [managerOpen, setManagerOpen] = useState(false);
  const [nextCursor, setNextCursor] = useState<string>();
  const [listingMore, setListingMore] = useState(false);
  const [restoreFailure, setRestoreFailure] = useState<{
    sessionId?: string | undefined;
    title?: string | undefined;
    message: string;
  }>();
  const listSequence = useRef(0);
  const [conversations, setConversations] = useState<AgentRuntimeSession[]>([]);
  const restoreConversationRef = useRef<((id?: string) => Promise<void>) | undefined>(undefined);
  const draftKey = JSON.stringify([
    ...(pageInstanceId ? [pageInstanceId] : []),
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
    welcomeMessage
      ? [
          {
            id: 'welcome',
            role: 'assistant',
            content: welcomeMessage,
            platformWelcome: configuredWelcomeMessage === undefined,
          },
        ]
      : [],
  );
  const [attachments, setAttachments] = useState<UploadedAttachment[]>([]);
  const [formReference, setFormReference] = useState<AgentRuntimeSession['formReference']>();
  const formPanelRef = useRef<AgentFormPanelHandle>(null);

  const scopeGeneration = useRef(0);
  const switchingRef = useRef(false);
  const restoreSequence = useRef(0);
  useLayoutEffect(() => {
    scopeGeneration.current++;
    setRequesting(false);
    switchingRef.current = false;
    sessionIdRef.current = undefined;
    sessionModeRef.current = undefined;
    sessionPromiseRef.current = undefined;
    setMessages(
      welcomeMessage
        ? [
            {
              id: 'welcome',
              role: 'assistant',
              content: welcomeMessage,
              platformWelcome: configuredWelcomeMessage === undefined,
            },
          ]
        : [],
    );
    setAttachments([]);
    setFormReference(undefined);
    setConversations([]);
    setNextCursor(undefined);
    setListingMore(false);
    setWorkFilter('all');
    setWorkListError(false);
    setManagerOpen(false);
    setRestoreFailure(undefined);
    listSequence.current++;
    restoreConversationRef.current = undefined;
    setInput(draft?.input ?? '');
    if (!capabilityStore || !applicationId || !agentProfileId) return;
    const generation = scopeGeneration.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    setRestoring(true);
    const restore = async (id?: string) => {
      let targetId = id ?? draft?.sessionId;
      let targetTitle: string | undefined;
      const sequence = ++restoreSequence.current;
      if (timer) clearTimeout(timer);
      const current = () =>
        generation === scopeGeneration.current && sequence === restoreSequence.current;
      if (current()) setRestoring(true);
      try {
        const listing = ++listSequence.current;
        setListingMore(false);
        const list = await client.listSessions(applicationId, agentProfileId);
        if (!current()) return;
        if (listing === listSequence.current) {
          setConversations(list.sessions);
          setNextCursor(list.nextCursor);
          setWorkListError(false);
        }
        const sessionId = id ?? draft?.sessionId ?? list.sessions[0]?.sessionId;
        targetId = sessionId;
        targetTitle = list.sessions.find((item) => item.sessionId === sessionId)?.title;
        if (!current()) return;
        if (!sessionId) {
          setRestoreFailure(undefined);
          return;
        }
        const saved = await client.getConversation(sessionId);
        if (!current()) return;
        setConversations((items) =>
          items.some((item) => item.sessionId === saved.session.sessionId)
            ? items
            : [...items, saved.session],
        );
        const previousId = sessionIdRef.current;
        setRestoreFailure(undefined);
        sessionIdRef.current = saved.session.sessionId;
        if (previousId !== saved.session.sessionId) {
          setAttachments([]);
          const restoredInput =
            draft?.inputs.get(saved.session.sessionId) ??
            (draft?.sessionId === saved.session.sessionId ? draft.input : '');
          setInput(restoredInput);
          if (draft) draft.input = restoredInput;
        }
        sessionModeRef.current = saved.session.capabilityMode;
        setFormReference(saved.session.formReference);
        if (draft) draft.sessionId = saved.session.sessionId;
        setMessages(
          saved.messages.map((item) => ({ ...item, createdAt: Date.parse(item.createdAt) })),
        );
        if (saved.interrupted)
          setMessages((items) => [
            ...items,
            createMessage(
              'assistant',
              applicationsText('thePreviousReplyWasInterruptedSavedMessages'),
            ),
          ]);
        setRequesting(saved.busy);
        if (saved.busy) timer = setTimeout(() => void restore(sessionId), 1500);
      } catch (error) {
        if (!current()) return;
        // Retain the saved pointer and the active conversation. A failed read is not a new item.
        setRequesting(false);
        setRestoreFailure({
          sessionId: targetId,
          title: targetTitle,
          message: errorToMessage(error),
        });
      } finally {
        if (current()) setRestoring(false);
      }
    };
    restoreConversationRef.current = restore;
    void restore();
    return () => {
      scopeGeneration.current++;
      if (timer) clearTimeout(timer);
    };
  }, [
    capabilityStore,
    applicationId,
    welcomeMessage,
    configuredWelcomeMessage,
    agentProfileId,
    client,
    draft,
  ]);

  const refreshConversations = useCallback(
    async (cursor?: string) => {
      if (!applicationId || !agentProfileId || !capabilityStore) return;
      const generation = scopeGeneration.current;
      const listing = ++listSequence.current;
      setListingMore(true);
      try {
        const list = await client.listSessions(applicationId, agentProfileId, cursor);
        if (generation === scopeGeneration.current && listing === listSequence.current) {
          setConversations((items) => {
            const retained = cursor
              ? items
              : items.filter((item) => item.sessionId === sessionIdRef.current);
            return [
              ...new Map(
                [...retained, ...list.sessions].map((item) => [item.sessionId, item]),
              ).values(),
            ];
          });
          setNextCursor(list.nextCursor);
          setWorkListError(false);
        }
      } catch {
        if (generation === scopeGeneration.current && listing === listSequence.current)
          setWorkListError(true);
      } finally {
        if (generation === scopeGeneration.current && listing === listSequence.current)
          setListingMore(false);
      }
    },
    [applicationId, agentProfileId, capabilityStore, client],
  );

  const ensureSession = useCallback(async () => {
    if (sessionIdRef.current) {
      return sessionIdRef.current;
    }
    if (!agentProfileId) {
      throw new Error(applicationsText('configureAnAgentProfileFirst'));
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
      if (generation !== scopeGeneration.current)
        throw new Error(applicationsText('signInOrApplicationStateHasChanged'));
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
      for (const [index, { file, localId }] of pending.entries()) {
        let fileUploadPending = true;
        try {
          const locodeFile = await uploadLocodeFile(file, {
            fetcher: accessGuard.operationFetcher,
            apiPrefix: fileUploadContext.apiPrefix,
            applicationId: fileUploadContext.applicationId ?? applicationId,
            topUnit: fileUploadContext.topUnit,
            folderPath: 'agent-runtime',
            uploadMode: 'whole',
          });
          fileUploadPending = false;
          if (!locodeFile.fileId) {
            throw new Error(applicationsText('theLocodeUploadAPIDidNotReturn'));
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
          if (fileUploadPending && accessGuard.reportError(error, 'operation')) {
            const pendingIds = new Set(pending.slice(index).map((item) => item.localId));
            const errorMessage = accessFeedbackText(
              classifyRuntimeAccessError(error) === 'login'
                ? 'operationLogin'
                : 'operationForbidden',
            );
            setAttachments((items) =>
              items.map((item) =>
                pendingIds.has(item.id) ? { ...item, status: 'error', error: errorMessage } : item,
              ),
            );
            return;
          }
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
      accessGuard,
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
      if (
        !message ||
        requesting ||
        restoring ||
        disabled ||
        switchingRef.current ||
        managerOpen ||
        (restoreFailure && !sessionIdRef.current)
      ) {
        return;
      }
      const generation = scopeGeneration.current;
      if (formPanelRef.current && !(await formPanelRef.current.flush())) return;
      if (generation !== scopeGeneration.current) return;
      const userMessage = createMessage('user', message);
      const assistantMessage = createMessage('assistant', '', true);
      assistantMessage.progress = 'working';
      setInput('');
      if (draft) {
        draft.input = '';
        draft.inputs.delete(sessionIdRef.current ?? '');
      }
      setRequesting(true);
      setMessages((items) => [...items, userMessage, assistantMessage]);

      let activeSessionId: string | undefined;
      try {
        activeSessionId = await ensureSession();
        if (generation !== scopeGeneration.current) return;
        if (
          sessionModeRef.current === 'dynamic' &&
          (!capabilityStore || capabilityStore.scope.applicationId !== applicationId)
        ) {
          throw new Error(applicationsText('openTheBusinessAssistantInASigned'));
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
        const formCandidates =
          sessionModeRef.current === 'dynamic'
            ? await capabilityStore!.candidates(message, 'all')
            : undefined;
        if (generation !== scopeGeneration.current) return;
        const attachmentIds = attachments
          .filter((attachment) => allowUpload && attachment.status === 'done')
          .map((attachment) => attachment.id);

        for await (const event of client.streamMessage(activeSessionId, {
          message,
          ...(candidates ? { candidates: candidates.slice(0, 4) } : {}),
          ...(navigationCandidates
            ? { navigationCandidates: navigationCandidates.slice(0, 3) }
            : {}),
          ...(formCandidates ? { formCandidates: formCandidates.slice(0, 3) } : {}),
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        })) {
          if (generation !== scopeGeneration.current) break;
          if (event.type === 'form_ready') {
            const saved = await client.getConversation(activeSessionId);
            if (generation !== scopeGeneration.current) break;
            setFormReference(saved.session.formReference);
            setMessages((items) => [
              ...saved.messages.map((item) => ({ ...item, createdAt: Date.parse(item.createdAt) })),
              ...(saved.busy ? items.filter((item) => item.id === assistantMessage.id) : []),
            ]);
          }
          if (event.type === 'error') {
            capabilityStore?.invalidate();
            if (!formReference && (event.status === 409 || event.status === 413)) {
              sessionIdRef.current = undefined;
              sessionModeRef.current = undefined;
              if (draft) delete draft.sessionId;
              setRestoreFailure({
                sessionId: activeSessionId,
                message:
                  event.status === 409
                    ? 'Assistant configuration changed; create a new session.'
                    : event.error,
              });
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
        if (!formReference && error instanceof AgentRuntimeRequestError && error.status === 409) {
          sessionIdRef.current = undefined;
          sessionModeRef.current = undefined;
          if (draft) delete draft.sessionId;
          setRestoreFailure({
            sessionId: activeSessionId,
            message: 'Assistant configuration changed; create a new session.',
          });
        }
        const text = errorToMessage(error);
        setMessages((items) =>
          items.map((item) =>
            item.id === assistantMessage.id
              ? {
                  ...item,
                  content: item.content || text,
                  interruptionReason: item.content ? text : undefined,
                  loading: false,
                  streaming: false,
                  progress: undefined,
                }
              : item,
          ),
        );
      } finally {
        if (generation === scopeGeneration.current) {
          setRequesting(false);
          void refreshConversations();
        }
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
      formReference,
      refreshConversations,
      restoreFailure,
      managerOpen,
      t,
    ],
  );

  const resetConversation = () => {
    restoreSequence.current++;
    setRestoreFailure(undefined);
    setFormReference(undefined);
    sessionIdRef.current = undefined;
    sessionModeRef.current = undefined;
    if (draft) {
      draft.sessionId = '';
      draft.input = '';
    }
    setInput('');
    setAttachments([]);
    setMessages(
      welcomeMessage
        ? [
            {
              id: 'welcome',
              role: 'assistant',
              content: welcomeMessage,
              platformWelcome: configuredWelcomeMessage === undefined,
            },
          ]
        : [],
    );
  };
  const deleteConversation = async () => {
    const id = sessionIdRef.current;
    if (!id || requesting || restoring || switchingRef.current) return;
    if (formReference) {
      setMessages((items) => [
        ...items,
        createMessage('assistant', applicationsText('cancelTheCurrentDraftBeforeDeletingThe')),
      ]);
      return;
    }
    const generation = scopeGeneration.current;
    setRestoring(true);
    try {
      await client.deleteSession(id);
      if (generation !== scopeGeneration.current) return;
      setConversations((items) => items.filter((item) => item.sessionId !== id));
      draft?.inputs.delete(id);
      resetConversation();
    } catch (error) {
      if (generation === scopeGeneration.current)
        setMessages((items) => [...items, createMessage('assistant', errorToMessage(error))]);
    } finally {
      if (generation === scopeGeneration.current) setRestoring(false);
    }
  };
  const selectConversation = async (id?: string) => {
    const generation = scopeGeneration.current;
    if (
      requesting ||
      restoring ||
      disabled ||
      attachments.some((item) => item.status === 'uploading') ||
      switchingRef.current
    )
      return;
    switchingRef.current = true;
    try {
      if (formPanelRef.current && !(await formPanelRef.current.flush())) return;
      if (generation !== scopeGeneration.current) return;
      if (draft && sessionIdRef.current) draft.inputs.set(sessionIdRef.current, draft.input);
      await restoreConversationRef.current?.(id);
    } finally {
      if (generation === scopeGeneration.current) switchingRef.current = false;
    }
  };
  const newConversation = async () => {
    const generation = scopeGeneration.current;
    if (
      requesting ||
      restoring ||
      disabled ||
      attachments.some((item) => item.status === 'uploading') ||
      switchingRef.current
    )
      return;
    switchingRef.current = true;
    try {
      if (formPanelRef.current && !(await formPanelRef.current.flush())) return;
      if (generation === scopeGeneration.current) {
        if (draft) draft.inputs.set(sessionIdRef.current ?? draft.sessionId ?? '', draft.input);
        resetConversation();
      }
    } finally {
      if (generation === scopeGeneration.current) switchingRef.current = false;
    }
  };
  const navigationSessionId = sessionIdRef.current;
  const navigationGeneration = scopeGeneration.current;
  const navigationScopeKey = JSON.stringify(capabilityStore?.scope);
  const renderNavigation = (message: ChatMessage) =>
    message.navigation?.map((target, index) => (
      <AgentNavigationCard
        key={`${navigationScopeKey}:${navigationSessionId}:${target.source}:${target.navigationId ?? target.id}:${target.definitionDigest}:${target.parameterRevision ?? ''}`}
        target={target}
        scope={capabilityStore}
        sessionId={navigationSessionId}
        busy={requesting || restoring}
        onSave={
          target.navigationId
            ? async (prepared) => {
                if (
                  !navigationSessionId ||
                  navigationSessionId !== sessionIdRef.current ||
                  navigationGeneration !== scopeGeneration.current
                )
                  throw new Error(applicationsText('signInApplicationOrConversationHasChanged'));
                const saved = await client.saveNavigation(navigationSessionId, prepared);
                if (
                  navigationSessionId !== sessionIdRef.current ||
                  navigationGeneration !== scopeGeneration.current
                )
                  throw new Error(applicationsText('signInApplicationOrConversationHasChanged'));
                return saved;
              }
            : undefined
        }
        option={
          message.navigation!.filter((item) => item.title === target.title).length > 1
            ? index + 1
            : undefined
        }
        onOpen={async (prepared) => {
          const generation = scopeGeneration.current;
          try {
            if (formPanelRef.current && !(await formPanelRef.current.flush())) return;
            if (generation !== scopeGeneration.current) return;
            const sessionId = await ensureSession();
            const verified = await client.resolveNavigation(sessionId, prepared);
            if (generation !== scopeGeneration.current) return;
            if (!navigate) throw new Error(applicationsText('theCurrentHostDoesNotSupportPage'));
            navigate(verified);
          } catch (error) {
            if (generation !== scopeGeneration.current) return;
            capabilityStore?.invalidate();
            setMessages((items) => [...items, createMessage('assistant', errorToMessage(error))]);
          }
        }}
      />
    ));
  const formNavigationMessage = formReference ? messages.at(-1) : undefined;
  const messageItems = messages.map(
    (message): BubbleItemType & { createdAt?: number | undefined } => ({
      key: message.id,
      createdAt:
        message.role === 'assistant' && !message.content.trim() ? undefined : message.createdAt,
      role: message.role === 'user' ? 'user' : 'ai',
      content:
        message.role === 'user' ? (
          message.content
        ) : (
          <XMarkdown
            content={getAgentMessageDisplayContent(message).replace(
              /\n?\[Response interrupted; no business completion is implied\.\]$/,
              () => `\n\n${t('businessAssistant.responseInterrupted')}`,
            )}
            streaming={{
              hasNextChunk: Boolean(message.streaming),
              tail: Boolean(message.streaming),
              enableAnimation: true,
            }}
            openLinksInNewTab
            escapeRawHtml
          />
        ),
      // Waiting text and tool cards live in the footer; do not draw an empty content bubble.
      ...(message.role === 'assistant' && !message.content.trim()
        ? { styles: { content: { display: 'none' } } }
        : {}),
      loading: false,
      streaming: Boolean(message.streaming),
      footer: (
        <>
          {message.progress && (
            <div role="status">{t(`businessAssistant.${message.progress}`)}</div>
          )}
          {message.analyses?.map((view) => (
            <AgentAnalysisCard key={view.id} view={view} />
          ))}
          {message !== formNavigationMessage && renderNavigation(message)}
          {showSources && !!message.sources?.length && (
            <Sources
              inline
              title={applicationsText('sources')}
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
  if (formReference && sessionIdRef.current && capabilityStore)
    messageItems.push({
      key: `form-${sessionIdRef.current}-${formReference.formId}`,
      role: 'ai',
      footer: formNavigationMessage ? renderNavigation(formNavigationMessage) : undefined,
      content: (
        <AgentFormPanel
          key={`${sessionIdRef.current}-${formReference.formId}-${formReference.revision}`}
          client={client}
          scope={capabilityStore}
          sessionId={sessionIdRef.current}
          fallbackRevision={formReference.revision}
          busy={requesting || restoring}
          panelRef={formPanelRef}
          onChanged={refreshConversations}
          onCancelled={() => {
            setFormReference(undefined);
            if (sessionIdRef.current) void restoreConversationRef.current?.(sessionIdRef.current);
          }}
        />
      ),
    });
  return (
    <>
      <AgentChatView
        {...viewProps}
        {...(capabilityStore
          ? {
              conversationToolbar: (
                <Space orientation="vertical" size={8} style={{ width: '100%', marginBottom: 12 }}>
                  <strong>{t('businessAssistant.workbench.title')}</strong>
                  {workListError && (
                    <Alert type="warning" title={t('businessAssistant.workbench.refreshFailed')} />
                  )}
                  <small>{t('businessAssistant.workbench.loadedOnly')}</small>
                  <Select
                    aria-label={t('businessAssistant.workbench.filter')}
                    value={workFilter}
                    onChange={setWorkFilter}
                    style={{ width: '100%' }}
                    options={['all', 'pending', 'receipts'].map((value) => ({
                      value,
                      label: t(`businessAssistant.workbench.${value}`),
                    }))}
                  />
                  <Button
                    size="small"
                    disabled={restoring || listingMore}
                    onClick={() => void refreshConversations()}
                  >
                    {t('businessAssistant.workbench.refresh')}
                  </Button>
                  {nextCursor && (
                    <Button
                      size="small"
                      disabled={restoring || listingMore}
                      onClick={() => void refreshConversations(nextCursor)}
                    >
                      {t('businessAssistant.workbench.loadMore')}
                    </Button>
                  )}
                  <Button
                    size="small"
                    disabled={disabled || restoring || requesting}
                    onClick={() => setManagerOpen(true)}
                  >
                    {t('businessAssistant.cleanup.title')}
                  </Button>
                </Space>
              ),
              conversationItems: conversations
                .filter((session) => {
                  if (session.sessionId === sessionIdRef.current || workFilter === 'all')
                    return true;
                  const status = session.workStatus ?? 'history';
                  return workFilter === 'receipts'
                    ? ['receipt', 'accepted', 'rejected', 'unknown'].includes(status)
                    : !['conversation', 'history', 'receipt'].includes(status);
                })
                .map((session) => ({
                  key: session.sessionId,
                  label: session.title || applicationsText('businessConversation'),
                  description: t(`businessAssistant.work.${session.workStatus || 'history'}`, {
                    defaultValue: t('businessAssistant.work.history'),
                  }),
                })),
              activeConversationId: sessionIdRef.current,
              onConversationSelect: (id: string) => {
                if (id !== sessionIdRef.current) void selectConversation(id);
              },
              onNewConversation: newConversation,
              onDeleteConversation: deleteConversation,
            }
          : {})}
        allowUpload={allowUpload}
        disabled={disabled || restoring || managerOpen}
        messages={messageItems}
        input={input}
        inputDisabled={!!restoreFailure && !sessionIdRef.current}
        conversationNotice={
          restoreFailure ? (
            <>
              {restoreFailure && (
                <Alert
                  type="warning"
                  title={t('businessAssistant.workbench.restoreFailed', {
                    title:
                      restoreFailure.title || t('businessAssistant.workbench.savedConversation'),
                  })}
                  description={
                    <Space orientation="vertical">
                      <span>
                        {restoreFailure.message ===
                        'Assistant configuration changed; create a new session.'
                          ? t('businessAssistant.workbench.configurationChanged')
                          : restoreFailure.message}
                      </span>
                      <span>
                        {t(
                          sessionIdRef.current
                            ? 'businessAssistant.workbench.activePreserved'
                            : 'businessAssistant.workbench.chooseRecovery',
                        )}
                      </span>
                      <Space wrap>
                        <Button
                          disabled={disabled || restoring || requesting}
                          onClick={() => void selectConversation(restoreFailure.sessionId)}
                        >
                          {t('businessAssistant.form.retryRestore')}
                        </Button>
                        <Button
                          disabled={disabled || restoring || requesting}
                          onClick={() => void newConversation()}
                        >
                          {t('businessAssistant.workbench.startNew')}
                        </Button>
                        <Button
                          disabled={disabled || restoring || requesting}
                          onClick={() => setManagerOpen(true)}
                        >
                          {t('businessAssistant.cleanup.title')}
                        </Button>
                      </Space>
                    </Space>
                  }
                />
              )}
            </>
          ) : undefined
        }
        requesting={requesting}
        attachments={attachments}
        onInputChange={(value) => {
          setInput(value);
          if (draft) {
            draft.input = value;
            draft.inputs.set(sessionIdRef.current ?? '', value);
          }
        }}
        onSubmit={handleSubmit}
        onAttachFiles={handleFiles}
        onRemoveAttachment={(id) =>
          setAttachments((items) => items.filter((item) => item.id !== id))
        }
      />
      {managerOpen && capabilityStore && applicationId && (
        <AgentConversationManager
          key={JSON.stringify(capabilityStore.scope)}
          client={client}
          applicationId={applicationId}
          onClose={() => setManagerOpen(false)}
          onDeleted={(id) => {
            draft?.inputs.delete(id);
            if (sessionIdRef.current === id || draft?.sessionId === id) resetConversation();
            else if (restoreFailure?.sessionId === id) setRestoreFailure(undefined);
            setConversations((items) => items.filter((item) => item.sessionId !== id));
            setManagerOpen(false);
            void refreshConversations();
          }}
        />
      )}
    </>
  );
}

export function getAgentMessageDisplayContent(message: ChatMessage): string {
  const content = message.platformWelcome
    ? applicationsText('helloHowCanIHelpYou')
    : message.content;
  return message.interruptionReason
    ? applicationsText('agent.responseInterruptedWithReason', {
        content,
        reason: message.interruptionReason,
      })
    : content;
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
      if (event.type === 'progress') {
        return {
          ...item,
          loading: false,
          progress: event.phase,
        };
      }
      if (event.type === 'analysis') {
        return { ...item, analyses: [...(item.analyses ?? []), event.analysis], loading: false };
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
          progress: undefined,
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
        return { ...item, loading: false, streaming: false, progress: undefined };
      }
      if (event.type === 'error') {
        return {
          ...item,
          content: item.content || event.error,
          interruptionReason: item.content ? event.error : undefined,
          loading: false,
          streaming: false,
          progress: undefined,
        };
      }
      if (event.type === 'tool_confirmation') {
        return {
          ...item,
          content: item.content ? `${item.content}\n\n${event.message}` : event.message,
          loading: false,
          streaming: false,
          progress: undefined,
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
