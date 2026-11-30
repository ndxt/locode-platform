import { applicationsText } from '../../i18n';
import { useCurrentLocale } from '@shenbi/i18n';
import {
  useCallback,
  useContext,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ComponentType,
  type ReactNode,
} from 'react';
import { Alert, Button, Select, Space } from 'antd';
import { Sources, type BubbleItemType } from '@ant-design/x';
import XMarkdown from '@ant-design/x-markdown';
import { ResizableSplitPane } from '@shenbi/editor-ui/resizable-split-pane';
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
  type AgentNavigationTarget,
  type AgentRuntimeSource,
  type AgentRuntimeStreamEvent,
  type AgentRuntimeToolSuccess,
  type CreateAgentRuntimeSessionInput,
  type AgentRuntimeSession,
} from './agent-runtime-client';
import { runAssistantPageAction } from './run-assistant-page-action';
import { useAgentRuntimeContext } from './agent-runtime-context';
import { useAgentComposerModel } from './useAgentComposerModel';
import { getConversationDraft } from './conversation-draft';
import {
  createLocalChatHistory,
  localHistoryContext,
  mergeChatHistory,
} from './local-chat-history';
import { buildFileDownloadUrl, buildFilePreviewUrl, uploadLocodeFile } from '../file-upload-api';
import { FileUploadRuntimeContext } from '../file-upload-context';
import { useRuntimeAccessGuard } from '../access-feedback/RuntimeAccessBoundary';
import { classifyRuntimeAccessError } from '../access-feedback/access-error';
import { accessFeedbackText } from '../access-feedback/access-feedback-text';
import { AgentNavigationCard } from './AgentNavigationCard';
import type { AssistantPageWorkspace } from './assistant-page-workspace';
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
  workspaceForm?: ComponentType<AgentWorkspaceFormProps>;
}

export interface AgentWorkspaceFormProps {
  id: string;
  title: string;
  openRequest: number;
  flush(): Promise<boolean>;
  close(): Promise<boolean>;
  children: ReactNode;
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
  plainText?: boolean;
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
  workspaceForm: WorkspaceForm,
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
  const {
    fetcher,
    basePath,
    applicationId,
    capabilityStore,
    navigate,
    pageInstanceId,
    pageWorkspace: hostPageWorkspace,
    openActionPage,
  } = useAgentRuntimeContext();
  const pageWorkspace = openActionPage ? hostPageWorkspace : undefined;
  const restoredMessages = useCallback(
    (...history: Parameters<typeof mergeChatHistory>) =>
      mergeChatHistory(...history).map((row) =>
        row.navigation && pageWorkspace
          ? { ...row, navigation: pageWorkspace.distinctCurrentQueries(row.navigation) }
          : row,
      ),
    [pageWorkspace],
  );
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
  const historyScope =
    capabilityStore?.scope.applicationId === applicationId ? capabilityStore?.scope : undefined;
  const history = useMemo(
    () => createLocalChatHistory(historyScope, agentProfileId, basePath),
    [historyScope, agentProfileId, basePath],
  );
  const [historyNotice, setHistoryNotice] = useState<
    'agentLocalHistoryEmpty' | 'agentLocalHistoryUnavailable' | 'agentLocalDeleteFailed'
  >();
  const [offlineSessionId, setOfflineSessionId] = useState<string>();
  const offlineHistory = Boolean(offlineSessionId);
  // An outage must not turn a known authorization failure into offline access.
  const deniedHistory = useRef({ scope: false, sessions: new Set<string>() });
  const withLocalTitles = useCallback(
    async (sessions: AgentRuntimeSession[]) => {
      if (!history || deniedHistory.current.scope) return sessions;
      // The application-wide cleanup list may also contain another assistant's conversations.
      const currentProfile = sessions.filter(
        (s) =>
          (!s.profileId || s.profileId === agentProfileId) &&
          !deniedHistory.current.sessions.has(s.sessionId),
      );
      const titles = new Map(
        (await history.withTitles(currentProfile)).map((s) => [s.sessionId, s]),
      );
      return sessions.map((s) => titles.get(s.sessionId) ?? s);
    },
    [history, agentProfileId],
  );
  const sessionModeRef = useRef<'dynamic' | undefined>(undefined);
  const sessionIdRef = useRef<string | undefined>(undefined);
  const composerModel = useAgentComposerModel(
    client,
    capabilityStore?.scope,
    applicationId,
    agentProfileId,
    modelSelection,
    disabled || requesting || restoring || managerOpen,
  );
  const { model } = composerModel;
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
  const [workspaceFormSelection, setWorkspaceFormSelection] = useState<{
    id: string;
    openRequest: number;
  }>();
  const workspaceOpenRequest = useRef(0);

  const scopeGeneration = useRef(0);
  const switchingRef = useRef(false);
  const restoreSequence = useRef(0);
  const clearDeniedView = useCallback(() => {
    sessionIdRef.current = undefined;
    sessionModeRef.current = undefined;
    setOfflineSessionId(undefined);
    setHistoryNotice(undefined);
    setMessages([]);
    setFormReference(undefined);
    setWorkspaceFormSelection(undefined);
    setAttachments([]);
    setInput('');
  }, []);
  useLayoutEffect(() => {
    scopeGeneration.current++;
    deniedHistory.current = { scope: false, sessions: new Set() };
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
    setWorkspaceFormSelection(undefined);
    setConversations([]);
    setNextCursor(undefined);
    setListingMore(false);
    setWorkFilter('all');
    setWorkListError(false);
    setManagerOpen(false);
    setRestoreFailure(undefined);
    setHistoryNotice(undefined);
    setOfflineSessionId(undefined);
    listSequence.current++;
    restoreConversationRef.current = undefined;
    setInput(draft?.input ?? '');
    if (!capabilityStore || !applicationId || !agentProfileId) return;
    const generation = scopeGeneration.current;
    let timer: ReturnType<typeof setTimeout> | undefined;
    let showingOfflineText = false;
    setRestoring(true);
    const restore = async (id?: string) => {
      let targetId = id ?? draft?.sessionId;
      let targetTitle: string | undefined;
      let listAuthorized = false;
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
        listAuthorized = true;
        deniedHistory.current.scope = false;
        const visible = list.sessions.filter(
          (s) => !deniedHistory.current.sessions.has(s.sessionId),
        );
        const sessions = history ? await history.withTitles(visible) : visible;
        if (!current()) return;
        if (listing === listSequence.current) {
          setConversations(sessions);
          setNextCursor(list.nextCursor);
          setWorkListError(false);
        }
        const sessionId = id ?? draft?.sessionId ?? sessions[0]?.sessionId;
        targetId = sessionId;
        targetTitle = sessions.find((item) => item.sessionId === sessionId)?.title;
        if (!current()) return;
        if (!sessionId) {
          setOfflineSessionId(undefined);
          if (showingOfflineText) setMessages([]);
          showingOfflineText = false;
          setHistoryNotice(undefined);
          setRestoreFailure(undefined);
          return;
        }
        const saved = await client.getConversation(sessionId);
        if (
          saved.session.sessionId !== sessionId ||
          (saved.session.profileId && saved.session.profileId !== agentProfileId)
        ) {
          throw new Error(applicationsText('signInApplicationOrConversationHasChanged'));
        }
        const local = (await history?.read(sessionId)) ?? [];
        if (!current()) return;
        deniedHistory.current.sessions.delete(sessionId);
        showingOfflineText = false;
        setOfflineSessionId(undefined);
        setHistoryNotice(
          !local.length && !saved.busy && !saved.messages.some((row) => row.content.trim())
            ? 'agentLocalHistoryEmpty'
            : undefined,
        );
        setConversations((items) =>
          items.some((item) => item.sessionId === saved.session.sessionId)
            ? items
            : [...items, saved.session],
        );
        const previousId = sessionIdRef.current;
        setRestoreFailure(undefined);
        sessionIdRef.current = saved.session.sessionId;
        if (previousId !== saved.session.sessionId) {
          setWorkspaceFormSelection(undefined);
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
        setMessages(restoredMessages(saved.messages, local));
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
        if (
          history &&
          !deniedHistory.current.scope &&
          (!targetId || !deniedHistory.current.sessions.has(targetId)) &&
          error instanceof AgentRuntimeRequestError &&
          (error.status === 0 || error.status >= 500)
        ) {
          const summaries = (await history.offlineSessions()).filter(
            (s) => !deniedHistory.current.sessions.has(s.sessionId),
          );
          const offlineId = targetId ?? summaries[0]?.sessionId;
          const local = offlineId ? await history.read(offlineId) : [];
          if (!current()) return;
          if (offlineId && local.length) {
            setConversations(summaries);
            setNextCursor(undefined);
            sessionIdRef.current = undefined;
            sessionModeRef.current = undefined;
            setFormReference(undefined);
            setWorkspaceFormSelection(undefined);
            setAttachments([]);
            setInput(draft?.inputs.get(offlineId) ?? '');
            setMessages(local);
            showingOfflineText = true;
            setOfflineSessionId(offlineId);
            setRestoreFailure(undefined);
            setRequesting(false);
            return;
          }
        }
        if (error instanceof AgentRuntimeRequestError && [401, 403, 404].includes(error.status)) {
          if (!listAuthorized || error.status === 401 || !targetId) {
            deniedHistory.current.scope = true;
            setConversations([]);
            setNextCursor(undefined);
          } else {
            deniedHistory.current.sessions.add(targetId);
            setConversations((rows) => rows.filter((s) => s.sessionId !== targetId));
          }
          if (
            deniedHistory.current.scope ||
            showingOfflineText ||
            sessionIdRef.current === targetId
          ) {
            showingOfflineText = false;
            clearDeniedView();
          }
          targetTitle = undefined;
        }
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
    history,
    restoredMessages,
    clearDeniedView,
  ]);

  const refreshConversations = useCallback(
    async (cursor?: string) => {
      if (!applicationId || !agentProfileId || !capabilityStore) return;
      const generation = scopeGeneration.current;
      const listing = ++listSequence.current;
      setListingMore(true);
      try {
        const list = await client.listSessions(applicationId, agentProfileId, cursor);
        if (generation !== scopeGeneration.current || listing !== listSequence.current) return;
        deniedHistory.current.scope = false;
        const visible = list.sessions.filter(
          (s) => !deniedHistory.current.sessions.has(s.sessionId),
        );
        const sessions = history ? await history.withTitles(visible) : visible;
        if (generation === scopeGeneration.current && listing === listSequence.current) {
          setConversations((items) => {
            const retained = cursor
              ? items
              : items.filter((item) => item.sessionId === sessionIdRef.current);
            return [
              ...new Map([...retained, ...sessions].map((item) => [item.sessionId, item])).values(),
            ];
          });
          setNextCursor(list.nextCursor);
          setWorkListError(false);
        }
      } catch (error) {
        if (generation === scopeGeneration.current && listing === listSequence.current) {
          if (error instanceof AgentRuntimeRequestError && [401, 403, 404].includes(error.status)) {
            deniedHistory.current.scope = true;
            setConversations([]);
            setNextCursor(undefined);
            clearDeniedView();
            setRestoreFailure({ message: errorToMessage(error) });
          }
          setWorkListError(true);
        }
      } finally {
        if (generation === scopeGeneration.current && listing === listSequence.current)
          setListingMore(false);
      }
    },
    [applicationId, agentProfileId, capabilityStore, client, history, clearDeniedView],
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
        ...model,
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
  }, [agentProfileId, applicationId, client, knowledgeBaseId, knowledgeFileIds, model, draft]);

  const handleFiles = useCallback(
    async (files: File[] | FileList | null | undefined) => {
      if (!files || !allowUpload || disabled || composerModel.submitDisabled) {
        return;
      }
      const selected = Array.from(files);
      if (selected.length === 0) {
        return;
      }
      const generation = scopeGeneration.current;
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
        if (generation !== scopeGeneration.current) return;
        const ids = new Set(pending.map((item) => item.localId));
        setAttachments((items) =>
          items.map((item) =>
            ids.has(item.id) ? { ...item, status: 'error', error: errorToMessage(error) } : item,
          ),
        );
        return;
      }
      for (const [index, { file, localId }] of pending.entries()) {
        if (generation !== scopeGeneration.current) return;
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
          if (generation !== scopeGeneration.current) return;
          fileUploadPending = false;
          if (!locodeFile.fileId) {
            throw new Error(applicationsText('theLocodeUploadAPIDidNotReturn'));
          }
          const uploaded = await client.attachLocodeFile(activeSessionId, {
            fileId: locodeFile.fileId,
            ...model,
          });
          if (generation !== scopeGeneration.current) return;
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
          if (generation !== scopeGeneration.current) return;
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
      composerModel.submitDisabled,
      model,
      client,
      ensureSession,
      fileUploadContext.apiPrefix,
      fileUploadContext.applicationId,
      fileUploadContext.topUnit,
    ],
  );

  const actionsInFlight = useRef(new Set<string>());
  const runPageAction = useCallback(
    async (sessionId: string, target: AgentNavigationTarget) => {
      const id = target.navigationId;
      if (!id || !pageWorkspace || !openActionPage)
        throw new Error(applicationsText('assistantPageChanged'));
      const key = sessionId + ':' + id;
      if (actionsInFlight.current.has(key)) return;
      const generation = scopeGeneration.current;
      const sequence = restoreSequence.current;
      const current = () =>
        scopeGeneration.current === generation &&
        restoreSequence.current === sequence &&
        sessionIdRef.current === sessionId &&
        !switchingRef.current;
      actionsInFlight.current.add(key);
      try {
        const result = await runAssistantPageAction(
          client,
          pageWorkspace,
          openActionPage,
          sessionId,
          target,
          current,
        );
        if (!current()) return;
        setMessages((items) =>
          items.map((item) =>
            item.navigation?.some((nav) => nav.navigationId === id)
              ? {
                  ...item,
                  navigation: item.navigation.map((nav) =>
                    nav.navigationId === id && nav.pageAction
                      ? {
                          ...nav,
                          pageAction: {
                            ...nav.pageAction,
                            receipt: {
                              status: result.status,
                              completedAt: new Date().toISOString(),
                            },
                          },
                        }
                      : nav,
                  ),
                }
              : item,
          ),
        );
        if (result.message)
          setMessages((items) => [
            ...items,
            { ...createMessage('assistant', result.message), plainText: true },
          ]);
      } finally {
        actionsInFlight.current.delete(key);
      }
    },
    [client, pageWorkspace, openActionPage],
  );
  const handleSubmit = useCallback(
    async (rawMessage: string) => {
      const message = rawMessage.trim();
      if (
        !message ||
        offlineHistory ||
        requesting ||
        restoring ||
        disabled ||
        composerModel.submitDisabled ||
        switchingRef.current ||
        managerOpen ||
        (restoreFailure && !sessionIdRef.current)
      ) {
        return;
      }
      const generation = scopeGeneration.current;
      const activePage = pageWorkspace?.capture();
      const workspaceVersion = pageWorkspace?.version;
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
      let responseId = assistantMessage.id;
      try {
        activeSessionId = await ensureSession();
        if (generation !== scopeGeneration.current) return;
        if (
          sessionModeRef.current === 'dynamic' &&
          (!capabilityStore || capabilityStore.scope.applicationId !== applicationId)
        ) {
          throw new Error(applicationsText('openTheBusinessAssistantInASigned'));
        }
        const hints =
          sessionModeRef.current === 'dynamic'
            ? await capabilityStore!.explicitLookup(message).catch(() => ({}))
            : {};
        if (generation !== scopeGeneration.current) return;
        const attachmentIds = attachments
          .filter((attachment) => allowUpload && attachment.status === 'done')
          .map((attachment) => attachment.id);

        const automaticTargets: AgentNavigationTarget[] = [];
        const previousText = (await history?.read(activeSessionId, 12)) ?? [];
        if (generation !== scopeGeneration.current) return;
        const localHistory = localHistoryContext(previousText);
        let messageIds: Extract<AgentRuntimeStreamEvent, { type: 'message_start' }> | undefined;
        let responseText = '';
        let ordinary = !attachmentIds.length;
        let completed = false;
        for await (const event of client.streamMessage(activeSessionId, {
          message,
          ...hints,
          ...(localHistory.length ? { localHistory } : {}),
          ...(pageWorkspace && sessionModeRef.current === 'dynamic'
            ? { supportsPageActions: true, ...(activePage ? { activePage } : {}) }
            : {}),
          ...model,
          ...(attachmentIds.length > 0 ? { attachmentIds } : {}),
        })) {
          if (generation !== scopeGeneration.current) break;
          if (event.type === 'message_start') {
            messageIds = event;
            responseId = event.assistantMessageId;
            setMessages((items) =>
              items.map((item) =>
                item.id === userMessage.id
                  ? { ...item, id: event.userMessageId }
                  : item.id === assistantMessage.id
                    ? { ...item, id: event.assistantMessageId }
                    : item,
              ),
            );
          }
          if (event.type === 'message_delta') responseText += event.text;
          if (
            [
              'navigation',
              'source',
              'analysis',
              'form_ready',
              'tool_success',
              'tool_confirmation',
              'error',
            ].includes(event.type)
          )
            ordinary = false;
          if (event.type === 'message_done') {
            completed = true;
            if (
              ordinary &&
              history &&
              messageIds &&
              event.messageId === messageIds.assistantMessageId &&
              event.localHistoryEligible &&
              responseText.trim()
            ) {
              const durable = await history.saveTurn(
                activeSessionId,
                {
                  id: messageIds.userMessageId,
                  role: 'user',
                  content: message,
                  createdAt: userMessage.createdAt!,
                },
                {
                  id: event.messageId,
                  role: 'assistant',
                  content: responseText,
                  createdAt: Date.now(),
                },
              );
              if (generation !== scopeGeneration.current) break;
              setHistoryNotice(durable ? undefined : 'agentLocalHistoryUnavailable');
            }
          }
          if (
            event.type === 'navigation' &&
            event.navigation.pageAction?.mode === 'open' &&
            event.navigation.pageAction.autoOpen
          )
            automaticTargets.push(event.navigation);
          if (event.type === 'form_ready') {
            const saved = await client.getConversation(activeSessionId);
            if (generation !== scopeGeneration.current) break;
            setFormReference(saved.session.formReference);
            setMessages((items) => {
              const live = new Map(items.map((item) => [item.id, item]));
              for (const row of restoredMessages(saved.messages, previousText)) {
                const existing = live.get(row.id);
                live.set(row.id, {
                  ...existing,
                  ...row,
                  content: row.content || existing?.content || '',
                });
              }
              return [...live.values()];
            });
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
          applyStreamEvent(responseId, event, setMessages, pageWorkspace);
        }
        if (
          completed &&
          automaticTargets.length === 1 &&
          generation === scopeGeneration.current &&
          sessionIdRef.current === activeSessionId &&
          pageWorkspace?.allowsAutomaticOpen &&
          pageWorkspace.version === workspaceVersion &&
          (!activePage || pageWorkspace?.unchanged(activePage.bindingId))
        ) {
          try {
            await runPageAction(activeSessionId, automaticTargets[0]!);
          } catch (error) {
            if (generation === scopeGeneration.current && sessionIdRef.current === activeSessionId)
              setMessages((items) => [...items, createMessage('assistant', errorToMessage(error))]);
          }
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
            item.id === responseId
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
      composerModel.submitDisabled,
      model,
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
      pageWorkspace,
      restoredMessages,
      runPageAction,
      restoreFailure,
      managerOpen,
      history,
      offlineHistory,
      t,
    ],
  );

  const resetConversation = () => {
    setHistoryNotice(undefined);
    setOfflineSessionId(undefined);
    restoreSequence.current++;
    setRestoreFailure(undefined);
    setFormReference(undefined);
    setWorkspaceFormSelection(undefined);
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
  const forgetDeletedConversation = async (id: string, profileId?: string) => {
    const generation = scopeGeneration.current;
    const selectedHistory =
      profileId && profileId !== agentProfileId
        ? createLocalChatHistory(historyScope, profileId, basePath)
        : history;
    const cleared = await selectedHistory?.remove(id);
    if (generation !== scopeGeneration.current) return;
    // Ignore list pages requested before the deletion; their results may still contain this row.
    listSequence.current++;
    setListingMore(false);
    setConversations((items) => items.filter((item) => item.sessionId !== id));
    draft?.inputs.delete(id);
    if (
      offlineSessionId === id ||
      sessionIdRef.current === id ||
      (!sessionIdRef.current && !offlineSessionId && draft?.sessionId === id)
    ) {
      resetConversation();
    } else {
      setRestoreFailure((failure) => (failure?.sessionId === id ? undefined : failure));
    }
    if (cleared === false) setHistoryNotice('agentLocalDeleteFailed');
  };
  const prepareConversationDelete = async (id: string) => {
    const generation = scopeGeneration.current;
    const summary = await client.getSessionSummary(id).catch(() => {
      throw new Error(t('businessAssistant.cleanup.loadFailed'));
    });
    if (summary.sessionId !== id || !summary.revision)
      throw new Error(t('businessAssistant.cleanup.loadFailed'));
    if (!summary.canDelete)
      throw new Error(t(`businessAssistant.cleanup.${summary.reason ?? 'unknown'}`));
    return async () => {
      if (generation !== scopeGeneration.current)
        throw new Error(applicationsText('signInOrApplicationStateHasChanged'));
      if (switchingRef.current) throw new Error(t('businessAssistant.cleanup.busy'));
      switchingRef.current = true;
      setRestoring(true);
      try {
        await client.deleteSession(summary);
        if (generation === scopeGeneration.current) await forgetDeletedConversation(id);
      } catch (error) {
        throw new Error(
          error instanceof AgentRuntimeRequestError && error.status === 409
            ? t('businessAssistant.cleanup.changed')
            : t('businessAssistant.cleanup.deleteFailed'),
        );
      } finally {
        if (generation === scopeGeneration.current) {
          switchingRef.current = false;
          setRestoring(false);
        }
      }
    };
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
        pageWorkspace={pageWorkspace}
        busy={requesting || restoring}
        onSave={
          target.navigationId && !target.pageAction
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
          const current = () =>
            navigationGeneration === scopeGeneration.current &&
            navigationSessionId === sessionIdRef.current &&
            !switchingRef.current;
          try {
            if (!current() || !navigationSessionId) return;
            if (formPanelRef.current && !(await formPanelRef.current.flush())) return;
            if (!current()) return;
            if (prepared.pageAction) {
              await runPageAction(navigationSessionId, prepared);
              return;
            }
            const verified = await client.resolveNavigation(navigationSessionId, prepared);
            if (!current()) return;
            if (!navigate) throw new Error(applicationsText('theCurrentHostDoesNotSupportPage'));
            await navigate(verified);
          } catch (error) {
            if (!current()) return;
            capabilityStore?.invalidate();
            setMessages((items) => [...items, createMessage('assistant', errorToMessage(error))]);
          }
        }}
      />
    ));
  const formSessionId = sessionIdRef.current;
  const formKey =
    formSessionId && formReference && capabilityStore
      ? `form-${formSessionId}-${formReference.formId}`
      : undefined;
  const openedWorkspaceForm =
    WorkspaceForm && workspaceFormSelection?.id === formKey ? workspaceFormSelection : undefined;
  const activeWorkspaceForm = useRef(openedWorkspaceForm);
  useLayoutEffect(() => {
    activeWorkspaceForm.current = openedWorkspaceForm;
    return () => {
      activeWorkspaceForm.current = undefined;
    };
  }, [openedWorkspaceForm]);
  const flushWorkspaceForm = useCallback(async () => {
    if (!openedWorkspaceForm || openedWorkspaceForm !== activeWorkspaceForm.current) return true;
    return (await formPanelRef.current?.flush()) ?? true;
  }, [openedWorkspaceForm]);
  const closeWorkspaceForm = useCallback(async () => {
    if (!(await flushWorkspaceForm())) return false;
    setWorkspaceFormSelection((current) => (current === openedWorkspaceForm ? undefined : current));
    return true;
  }, [flushWorkspaceForm, openedWorkspaceForm]);
  const formPanel =
    formKey && formReference && formSessionId && capabilityStore ? (
      <AgentFormPanel
        key={WorkspaceForm ? formKey : `${formKey}-${formReference.revision}`}
        client={client}
        scope={capabilityStore}
        sessionId={formSessionId}
        fallbackRevision={formReference.revision}
        {...(WorkspaceForm ? { workspaceFormId: formReference.formId } : {})}
        busy={requesting || restoring || Boolean(WorkspaceForm && (disabled || managerOpen))}
        panelRef={formPanelRef}
        onChanged={refreshConversations}
        onDismissed={() => {
          if (formSessionId !== sessionIdRef.current) return;
          setFormReference(undefined);
          setWorkspaceFormSelection(undefined);
          void restoreConversationRef.current?.(formSessionId);
        }}
      />
    ) : undefined;
  const formNavigationMessage = formReference ? messages.at(-1) : undefined;
  const messageItems = messages.map(
    (message): BubbleItemType & { createdAt?: number | undefined } => ({
      key: message.id,
      createdAt:
        message.role === 'assistant' && !message.content.trim() ? undefined : message.createdAt,
      role: message.role === 'user' ? 'user' : 'ai',
      content:
        message.role === 'user' || message.plainText ? (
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
  if (formKey)
    messageItems.push({
      key: formKey,
      role: 'ai',
      footer: formNavigationMessage ? renderNavigation(formNavigationMessage) : undefined,
      content: WorkspaceForm ? (
        <Button
          disabled={disabled || requesting || restoring || managerOpen}
          onClick={() => {
            if (switchingRef.current) return;
            setWorkspaceFormSelection({ id: formKey, openRequest: ++workspaceOpenRequest.current });
          }}
        >
          {t('businessAssistant.form.openWorkspace')}
        </Button>
      ) : (
        formPanel
      ),
    });
  return (
    <>
      <AgentChatView
        {...viewProps}
        conversationSplitPane={viewProps.displayMode === 'inline' ? ResizableSplitPane : undefined}
        {...(capabilityStore
          ? {
              conversationWorkbench: {
                refreshDisabled: restoring || listingMore,
                onRefresh: () => void refreshConversations(),
              },
              conversationToolbar: (
                <Space orientation="vertical" size={8} style={{ width: '100%', marginBottom: 12 }}>
                  {workListError && (
                    <Alert type="warning" title={t('businessAssistant.workbench.refreshFailed')} />
                  )}
                  <Select
                    aria-label={t('businessAssistant.workbench.filter')}
                    value={workFilter}
                    onChange={(value) => {
                      if (value === 'manage') setManagerOpen(true);
                      else setWorkFilter(value);
                    }}
                    style={{ width: '100%' }}
                    options={[
                      ...['all', 'pending', 'receipts'].map((value) => ({
                        value,
                        label: t(`businessAssistant.workbench.${value}`),
                      })),
                      {
                        value: 'manage',
                        label: t('businessAssistant.cleanup.title'),
                        disabled: disabled || restoring || requesting,
                      },
                    ]}
                  />
                  {nextCursor && (
                    <Button
                      size="small"
                      disabled={restoring || listingMore}
                      onClick={() => void refreshConversations(nextCursor)}
                    >
                      {t('businessAssistant.workbench.loadMore')}
                    </Button>
                  )}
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
              activeConversationId: offlineSessionId ?? sessionIdRef.current,
              onConversationSelect: (id: string) => {
                if (id !== sessionIdRef.current) void selectConversation(id);
              },
              onNewConversation: newConversation,
              ...(!offlineHistory && { onPrepareConversationDelete: prepareConversationDelete }),
            }
          : {})}
        allowUpload={allowUpload && !offlineHistory}
        modelPicker={composerModel.picker}
        disabled={disabled || restoring || managerOpen}
        messages={messageItems}
        input={input}
        submitDisabled={composerModel.submitDisabled}
        inputDisabled={offlineHistory || (!!restoreFailure && !sessionIdRef.current)}
        conversationNotice={
          offlineHistory ? (
            <Alert
              type="warning"
              title={applicationsText('agentLocalHistoryOffline')}
              action={
                <Button onClick={() => void selectConversation(offlineSessionId)}>
                  {t('businessAssistant.form.retryRestore')}
                </Button>
              }
            />
          ) : restoreFailure ? (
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
          ) : historyNotice ? (
            <Alert
              type={historyNotice === 'agentLocalHistoryEmpty' ? 'info' : 'warning'}
              title={applicationsText(historyNotice)}
            />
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
      {WorkspaceForm && openedWorkspaceForm && formPanel && (
        <WorkspaceForm
          key={openedWorkspaceForm.id}
          id={openedWorkspaceForm.id}
          title={applicationsText('additionalParameters')}
          openRequest={openedWorkspaceForm.openRequest}
          flush={flushWorkspaceForm}
          close={closeWorkspaceForm}
        >
          {formPanel}
        </WorkspaceForm>
      )}
      {managerOpen && capabilityStore && applicationId && (
        <AgentConversationManager
          key={JSON.stringify(capabilityStore.scope)}
          client={client}
          applicationId={applicationId}
          withLocalTitles={withLocalTitles}
          currentSessionId={offlineSessionId ?? sessionIdRef.current}
          onClearLocal={async (id, profile) => {
            const generation = scopeGeneration.current;
            const local =
              profile && profile !== agentProfileId
                ? createLocalChatHistory(historyScope, profile, basePath)
                : history;
            if (!local) return false;
            const lineIds = new Set((await local.read(id)).map((line) => line.id));
            if (!(await local.remove(id))) return false;
            if (generation !== scopeGeneration.current) return true;
            if (offlineSessionId === id) {
              const remaining = await local.offlineSessions();
              if (generation !== scopeGeneration.current) return true;
              resetConversation();
              setConversations(remaining);
            } else if (sessionIdRef.current === id) {
              setMessages((items) => items.filter((item) => !lineIds.has(item.id)));
              await restoreConversationRef.current?.(id);
            } else {
              void refreshConversations();
            }
            return true;
          }}
          onClose={() => setManagerOpen(false)}
          onDeleted={async (id, deletedProfile) => {
            const generation = scopeGeneration.current;
            await forgetDeletedConversation(id, deletedProfile);
            if (generation !== scopeGeneration.current) return;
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
  pageWorkspace?: AssistantPageWorkspace,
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
      if (event.type === 'navigation') {
        const targets = [...(item.navigation ?? []), event.navigation];
        return {
          ...item,
          navigation: pageWorkspace?.distinctCurrentQueries(targets) ?? targets,
          loading: false,
        };
      }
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
