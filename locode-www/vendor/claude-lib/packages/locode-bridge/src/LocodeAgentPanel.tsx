import { useCurrentLocale } from '@shenbi/i18n';
import { i18n } from '@shenbi/i18n/core';
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentExecutionPolicy,
  AgentTraceLevel,
  AgentStreamEvent,
  PermissionDecision,
  RuntimeAttachment,
  RuntimeMessage,
  QueuedUserInput,
  ThinkingRuntimeOptions,
} from '@local/claude-code-agent-runtime/browser';
import { createAgentTraceContext, emitAgentTrace } from '@local/claude-code-agent-runtime/browser';
import {
  CLAUDE_AGENT_DESCRIPTOR,
  DEFAULT_AGENT_ENGINE_ID,
  PI_AGENT_DESCRIPTOR,
  descriptorForAgentEngine,
  isAgentEngineId,
  type AgentEngineId,
} from '@shenbi/agent-runtime';
import type { FileProblemsPage, PluginContext } from '@shenbi/editor-plugin-api';
import { toWorkspaceRelativePath } from '@shenbi/editor-core';
import {
  ChatPanel,
  appendLocalContextTimelineItem,
  appendLocalSystemTimelineItem,
  appendUserTimelineItem,
  applyCommandSuggestionText,
  buildAtSuggestions,
  buildCommandSuggestions,
  appendRuntimeEvents,
  createWebUiEventBus,
  fileToSuggestion,
  findAtMention,
  findCommandMatch,
  formatContextUsage,
  getCommandArgumentHint,
  getLatestContextUsage,
  insertAtMention,
  modelContextForSelection,
  normalizeSelection,
  parseWebCommand,
  providerModels,
  reduceBackgroundSubagentRunUpdate,
  reduceTimelineEvent,
  resolveTimelinePermission,
  runWebCommand,
  transcriptToTimelineItems,
  type AtMentionMatch,
  type AgentDebugSnapshot,
  type AgentSubagentRole,
  type AgentSubagentRunView,
  type AgentSubagentThreadView,
  type AgentTraceEventView,
  type AgentTraceRunView,
  type AtSuggestion,
  type ChatModeOption,
  type ChatSessionSummary,
  type CommandMatch,
  type CommandSuggestion,
  type LatestContextUsage,
  type ModelOptions,
  type ModelSelection,
  type PermissionRequestEvent,
  type RuntimeEventRecord,
  type TimelineItem,
  type WebUiEvent,
} from '@local/claude-code-agent-web-ui';
import type {
  WebAgentTraceEventRecord,
  WebAgentTraceRunRecord,
  WebAiRequestLogRecord,
  WebAttachmentRecord,
  WebSessionRecord,
  WebSubagentRunRecord,
} from '@local/claude-code-agent-web';
import {
  createLocodeResearchPlatformFileReader,
  createLocodeResearchRuntimeSearchProvider,
} from '@local/claude-code-agent-locode-mcp/browser';
import {
  createLocodeBrowserArtifactService,
  readLocodeAccessToken,
  resolveBrowserLocodeApiPrefix,
} from './locodeBrowserArtifactService.js';
import {
  createLocodeWorkspaceAdapter,
  type LocodeWorkspaceAdapter,
  type LocodeWorkspaceChange,
} from './locodeWorkspaceAdapter.js';
import { LatestWorkspaceRefresh } from './workspaceRefresh.js';
import { SubagentPersistenceQueue } from './subagentPersistenceQueue.js';
import {
  LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY,
  prepareLocodeDesignPlanFilePath,
} from './designPlanFilePath.js';
import {
  LocodeRuntimeLifecycle,
  LocodeSubmissionScope,
  changedLocodeRuntimeConfigurationKeys,
  sameLocodeHostInitializationIntent,
  type LocodeHostInitializationIntent,
  type LocodeRuntimeDisposalOrigin,
} from './locodeRuntimeLifecycle.js';
import {
  createLocodeRuntimeHost,
  listRuntimeAttachmentHistory,
  runtimeAttachmentsFromFiles,
  type LocodeChatMode,
  type LocodeRuntimeHost,
} from './runtimeHost.js';
import {
  permissionScopeForTool,
  shouldAutoAllowPermission,
  type LocodePermissionScope,
} from './permissions.js';
import {
  partitionPendingPermissionsByRunIds,
  reconcilePendingPermissions,
  resolvePendingTimelinePermissionsForRuns,
  unwrapPermissionEvent,
  type PermissionRunIdentity,
  type RuntimePermissionEvent,
} from './permissionEvents.js';
import { resolveAgentApiPath, resolveApplicationAgentApiPath } from './agentApi.js';
import { EMPTY_AGENT_MODEL_OPTIONS, useAgentModelOptions } from './useAgentModelOptions.js';
import { isPersonalModel, usePersonalModelOptions } from './personalModels.js';
import {
  filterLocodeUserSessions,
  resolveLocodeSessionResearchOwner,
} from './locodeSessionOwner.js';
import {
  forgetCurrentSession,
  forgetSessionModel,
  readCurrentSessionId,
  readSessionModel,
  rememberCurrentSession,
  rememberSessionModel,
  scopedSessionTarget,
  sessionInitializationRequest,
  type ScopedSessionTarget,
} from './currentSessionSelection.js';
import {
  analyzeLegacyPageMigration,
  buildPageMigrationPrompt,
  isPageWorkflowContinuation,
} from './pageWorkflowMigration.js';
import {
  LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
  LOCODE_RUNTIME_IDENTITY_SEED,
  LOCODE_RUNTIME_INVALIDATED_EVENT,
  LOCODE_TRACE_SCHEMA_VERSION,
  createLocodeRuntimeIdentity,
} from './runtimeIdentity.js';
import type { CreateLocodeAgentPluginOptions } from './plugin.js';
import { subscribeLocodeAgentCompose, type LocodeAgentComposeRequest } from './composeBridge.js';
import { IndexedDbStageRepository } from './indexedDbStageRepository.js';
import { readLocodeRunOutcome } from './locodeRunOutcome.js';
import {
  QueuedInputSubmission,
  mergeQueuedUserInputs,
  sameAttachmentReferences,
} from './queuedInputSubmission.js';
import type {} from '@local/claude-code-agent-locode-mcp/runtime-tools';
import {
  isLocodeDatabaseActiveFile,
  isLocodeSelectedDatabaseContext,
  resolveLocodeDatabaseMcpActiveFile,
  type LocodeDatabaseAutoHydrateResult,
} from './locodeDatabaseAutoHydrate.js';
import {
  describeRemovedWorkspaceAttachments,
  filterKnownExistingWorkspaceAttachments,
  filterWorkspaceAttachmentHistory,
  getWorkspaceAttachmentPath,
  textWithoutFileMentions,
  normalizeWorkspaceAttachment,
  pruneMissingWorkspaceAttachments,
  pruneWorkspaceAttachmentsForDeletedPath,
} from './workspaceAttachmentPruning.js';
import {
  drainPendingResourceOpens,
  enqueuePendingResourceOpen,
  processPendingResourceOpenBatch,
  type PendingResourceOpen,
} from './pendingResourceOpen.js';
import {
  LOCODE_AGENT_DEBUG_COMMAND_EVENT,
  armLocodeAgentExecutionPolicy,
  clearLocodeAgentExecutionPolicy,
  consumeLocodeAgentExecutionPolicy,
  isLocodeAgentDebugCommand,
  type LocodeAgentDebugCommand,
} from './agentDebugCommands.js';
import {
  mergeSubagentRunViews,
  subagentRunView,
  upsertSubagentRunView,
} from './subagentRunView.js';
import {
  isConfirmedDictionaryWrite,
  publishConfirmedDictionaryWriteRefresh,
} from './dictionaryWriteRefresh.js';

import {
  retainSubagentRoleModels,
  projectSubagentRoleModels,
  previousSubagentRoleModels,
} from './subagentRoleModels.js';

const TITLE_METADATA_KEY = 'locodeAgentTitle';
const TITLE_SOURCE_METADATA_KEY = 'locodeAgentTitleSource';
const TITLE_PROMPT_HASH_METADATA_KEY = 'locodeAgentTitlePromptHash';
const SUBAGENT_ROLES: AgentSubagentRole[] = ['analyze', 'implement', 'verify'];
const HIDDEN_DATABASE_CONTEXT_PROMPT_HINT =
  'activeFileDbContext: DB resource or hidden DB AI context; read by activeFilePath or activeFileId even if workspace listings omit hidden DB files';
const LOCODE_WORKFLOW_PROMPT_HINT =
  'workflow: use visible tools directly; ToolSearch discovers missing capabilities. Before artifact work, load locode and matching domain Skills; read only applicable references. Read-only discovery within the task needs no additional user confirmation. Reuse existing scope authorization; honor tool previews, permission gates and action-specific confirmation. Ask only for missing authorization or unresolved decisions. Follow the requested answer format and length.';
const DEFAULT_CHAT_MODE: LocodeChatMode = 'assistant';
const DEFAULT_THINKING_EFFORT = 'medium';
const AGENT_PREFERENCES_NAMESPACE = 'ai-agents';
const AGENT_RUNTIME_PREFERENCES_KEY = 'runtime-preferences';
const DEFAULT_LOCODE_AGENT_MAX_INPUT_TOKENS = 200_000;
const DEFAULT_AUTO_COMPACT_BUFFER_TOKENS = 13_000;
const DOCUMENT_STREAM_FLUSH_INTERVAL_MS = 800;
const DOCUMENT_STREAM_MAX_STALE_MS = 2400;
const DOCUMENT_STREAM_MIN_DELTA_CHARS = 96;
const DESIGN_PLAN_FILE_NAME_MAX_LENGTH = 64;

type ThinkingEffort = 'low' | 'medium' | 'high';

function debugAgentPreferences(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined' || !isLocodePersistenceDebugEnabled()) return;
  console.info(`[LocodeAgentPreferences] ${message}`, details);
}

function warnAgentPreferences(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined') return;
  console.warn(`[LocodeAgentPreferences] ${message}`, details);
}

function debugAgentTitle(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined' || !isLocodePersistenceDebugEnabled()) return;
  console.info(`[LocodeAgentTitle] ${message}`, details);
}

function warnAgentTitle(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined') return;
  console.warn(`[LocodeAgentTitle] ${message}`, details);
}

function isLocodePersistenceDebugEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem('locode.persistenceDebug') === '1';
  } catch {
    return false;
  }
}

interface AgentRuntimePreferences {
  activeEngineId?: AgentEngineId;
  modelSelectionByEngine?: Partial<Record<AgentEngineId, Partial<ModelSelection>>>;
  /** Legacy single-engine preference retained for migration. */
  modelSelection?: Partial<ModelSelection>;
  chatMode?: ChatModeOption;
  subagentsEnabled?: boolean;
  subagentRoleModelsByEngine?: Partial<Record<AgentEngineId, Record<string, string>>>;
  thinkingEnabled?: boolean;
  thinkingEffort?: ThinkingEffort;
  traceLevel?: AgentTraceLevel;
  traceConsoleMirror?: boolean;
}

interface AppliedRuntimeConfig {
  engineId: AgentEngineId;
  modelSelection: ModelSelection;
  chatMode: ChatModeOption;
  subagentsEnabled: boolean;
  subagentRoleModels: Partial<Record<AgentSubagentRole, string>>;
  subagentAvailableModels: string[];
  thinkingEnabled: boolean;
  thinkingEffort: ThinkingEffort;
}

interface StreamingDocumentState {
  toolUseId: string;
  filePath: string;
  fileId: string;
  fileName: string;
  docType: 'requirement' | 'plan';
  transient: boolean;
  content: string;
  complete: boolean;
  opened: boolean;
  flushing: boolean;
  needsFlush: boolean;
  lastFlushAt: number;
  lastFlushedContent: string;
  timer?: ReturnType<typeof setTimeout> | undefined;
}

export interface LocodeAgentPanelProps {
  options: CreateLocodeAgentPluginOptions;
  pluginContext: PluginContext;
  headerActionsContainer?: HTMLElement | null | undefined;
}

export function LocodeAgentPanel({
  options,
  pluginContext,
  headerActionsContainer,
}: LocodeAgentPanelProps) {
  useCurrentLocale();
  const bus = useMemo(() => createWebUiEventBus(), []);
  const stageRepository = useMemo(() => new IndexedDbStageRepository(), []);
  const projectId = options.getProjectId();
  const currentLocodeContext = options.getLocodeContext?.();
  const nativeUserCode = currentLocodeContext?.userCode;
  const applicationId = currentLocodeContext?.applicationId;
  const workspaceReady = options.isWorkspaceReady?.() ?? true;
  const enabledAgentEngineIds = useMemo(
    () => resolveEnabledAgentEngines(options.enabledAgentEngines),
    [options.enabledAgentEngines],
  );
  const enabledAgentEngineSet = useMemo(
    () => new Set(enabledAgentEngineIds),
    [enabledAgentEngineIds],
  );
  const defaultAgentEngineId = enabledAgentEngineSet.has(options.defaultAgentEngineId ?? 'claude')
    ? (options.defaultAgentEngineId ?? 'claude')
    : enabledAgentEngineIds[0]!;
  const optionsRef = useRef(options);
  const pluginContextRef = useRef(pluginContext);
  const allowedPermissionScopesRef = useRef<Set<LocodePermissionScope>>(new Set());
  const hostRef = useRef<LocodeRuntimeHost | undefined>(undefined);
  const visibleSessionIds = useRef(new WeakMap<LocodeRuntimeHost, Set<string>>());
  const hostCacheRef = useRef<
    Map<AgentEngineId, { configurationKey: string; host: LocodeRuntimeHost }>
  >(new Map());
  const hostInitializationGenerationRef = useRef(0);
  const runtimeLifecycleRef = useRef(new LocodeRuntimeLifecycle());
  const publishedHostIntentRef = useRef<LocodeHostInitializationIntent | undefined>(undefined);
  const hostCacheProjectIdRef = useRef<string | undefined>(projectId);
  const stopRequestedRef = useRef(false);
  const submissionScopeRef = useRef<LocodeSubmissionScope | undefined>(undefined);
  const runActiveStartedAtRef = useRef<number | undefined>(undefined);
  const runElapsedOffsetMsRef = useRef(0);
  const pendingTitleRequestsRef = useRef<Set<string>>(new Set());
  const pendingResourceOpenQueueRef = useRef<Map<string, PendingResourceOpen>>(new Map());
  const pendingResourceOpenFlushRef = useRef<Promise<void>>(Promise.resolve());
  const pendingResourceOpenTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const workspaceChangeRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const streamingDocumentsRef = useRef<Map<string, StreamingDocumentState>>(new Map());
  const traceSettingsRef = useRef<{ level: AgentTraceLevel; consoleMirror: boolean }>({
    level: defaultAgentTraceLevel(),
    consoleMirror: false,
  });
  const activeTraceContextRef = useRef<ReturnType<typeof createAgentTraceContext> | undefined>(
    undefined,
  );
  const [host, setHost] = useState<LocodeRuntimeHost>();
  const [hostStatus, setHostStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const {
    options: sharedModelOptions,
    status: sharedModelOptionsStatus,
    ready: sharedModelOptionsLoaded,
    retry: retryModelOptions,
  } = useAgentModelOptions(
    resolveApplicationAgentApiPath('/api/agent/model/options', applicationId),
    Boolean(applicationId),
  );
  const personalIntegration = options.personalModels;
  const personalConnection = useMemo(
    () =>
      applicationId && nativeUserCode
        ? personalIntegration?.connect(nativeUserCode, applicationId)
        : undefined,
    [personalIntegration, applicationId, nativeUserCode],
  );
  const [personalSettingsOpen, setPersonalSettingsOpen] = useState(false);
  useEffect(() => {
    setPersonalSettingsOpen(false);
    return () => personalConnection?.lock();
  }, [personalConnection]);
  const personalOptions = usePersonalModelOptions(personalConnection);
  const modelOptions = useMemo(
    () => ({
      ...sharedModelOptions,
      providers: [...sharedModelOptions.providers, ...personalOptions],
    }),
    [sharedModelOptions, personalOptions],
  );
  const modelOptionsLoaded = sharedModelOptionsLoaded || personalOptions.length > 0;
  const modelOptionsStatus = modelOptionsLoaded ? 'ready' : sharedModelOptionsStatus;
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [runtimePreferencesReady, setRuntimePreferencesReady] = useState(false);
  const [storedPreferences, setStoredPreferences] = useState<AgentRuntimePreferences>();
  const [appliedRuntimeConfig, setAppliedRuntimeConfig] = useState<AppliedRuntimeConfig>();
  const [activeEngineId, setActiveEngineId] = useState<AgentEngineId>(defaultAgentEngineId);
  const [modelSelectionByEngine, setModelSelectionByEngine] = useState<
    Record<AgentEngineId, ModelSelection>
  >(() => {
    const selection = normalizeSelection({}, EMPTY_AGENT_MODEL_OPTIONS);
    return { claude: selection, pi: selection };
  });
  const [legacyModelSelection, setModelSelection] = useState<ModelSelection>(() =>
    normalizeSelection({}, EMPTY_AGENT_MODEL_OPTIONS),
  );
  const [modelChoiceRevision, setModelChoiceRevision] = useState(0);
  const [modelSelectorFocusToken, setModelSelectorFocusToken] = useState(0);
  const [chatMode, setChatMode] = useState<ChatModeOption>(DEFAULT_CHAT_MODE);
  const [subagentsEnabled, setSubagentsEnabled] = useState(false);
  const [subagentRoleModelsByEngine, setSubagentRoleModelsByEngine] = useState<
    Record<AgentEngineId, Partial<Record<AgentSubagentRole, string>>>
  >({ claude: {}, pi: {} });
  const [subagentRuns, setSubagentRuns] = useState<AgentSubagentRunView[]>([]);
  const [subagentThread, setSubagentThread] = useState<AgentSubagentThreadView>();
  const [thinkingEnabled, setThinkingEnabled] = useState(true);
  const [thinkingEffort, setThinkingEffort] = useState<ThinkingEffort>(DEFAULT_THINKING_EFFORT);
  const [traceLevel, setTraceLevel] = useState<AgentTraceLevel>(() => defaultAgentTraceLevel());
  const [traceConsoleMirror, setTraceConsoleMirror] = useState(false);
  const [agentDebugOpenToken, setAgentDebugOpenToken] = useState(0);
  const [agentDebugVisible, setAgentDebugVisible] = useState(false);
  const [agentDebugRuns, setAgentDebugRuns] = useState<AgentTraceRunView[]>([]);
  const [agentDebugEvents, setAgentDebugEvents] = useState<AgentTraceEventView[]>([]);
  const [agentDebugSelection, setAgentDebugSelection] = useState<{
    traceId?: string;
    runId?: string;
  }>({});
  const agentDebugSelectionRef = useRef(agentDebugSelection);
  const agentDebugReadGenerationRef = useRef(0);
  const { traceId: agentDebugSelectedTraceId, runId: agentDebugSelectedRunId } =
    agentDebugSelection;
  const [agentDebugActiveTraceId, setAgentDebugActiveTraceId] = useState<string>();
  const [agentDebugLoading, setAgentDebugLoading] = useState(false);
  const [agentDebugExporting, setAgentDebugExporting] = useState(false);
  const agentDebugExportingRef = useRef(false);
  const [agentDebugWarning, setAgentDebugWarning] = useState<string>();
  const [agentDebugMirror, setAgentDebugMirror] =
    useState<NonNullable<AgentDebugSnapshot['mirror']>>();
  const [agentDebugRuntime, setAgentDebugRuntime] =
    useState<NonNullable<AgentDebugSnapshot['runtime']>>();
  const [prompt, setPrompt] = useState('');
  const promptRevisionRef = useRef(0);
  const queuedInputSubmissionRef = useRef(new QueuedInputSubmission());
  const queuedInputSubmittingRef = useRef(false);
  const [queuedInputSubmitting, setQueuedInputSubmitting] = useState(false);
  const [queuedInputs, setQueuedInputs] = useState<QueuedUserInput[]>([]);
  const [queuedInputError, setQueuedInputError] = useState<string>();
  const composeTaskRef = useRef<LocodeAgentComposeRequest | undefined>(undefined);
  const [attachments, setAttachments] = useState<RuntimeAttachment[]>([]);
  const [attachmentHistory, setAttachmentHistory] = useState<WebAttachmentRecord[]>([]);
  const [workspaceFiles, setWorkspaceFiles] = useState<
    Awaited<ReturnType<LocodeWorkspaceAdapter['listFiles']>>
  >([]);
  const attachmentsRef = useRef<RuntimeAttachment[]>([]);
  const workspaceFilesRef = useRef<Awaited<ReturnType<LocodeWorkspaceAdapter['listFiles']>>>([]);
  const workspaceFilesRefreshRef = useRef(new LatestWorkspaceRefresh());
  const [timelineItems, setTimelineItems] = useState<TimelineItem[]>([]);
  const addMentions = useCallback(
    (mentions: Pick<AtSuggestion, 'label' | 'attachment'>[], match?: AtMentionMatch) => {
      if (!mentions.length) return;
      setPrompt((current) =>
        mentions.reduce((value, mention, index) => {
          if (index === 0 && match) return insertAtMention(value, match, mention.label);
          const prefix = value && !/\s$/.test(value) ? value + ' ' : value;
          return insertAtMention(
            prefix,
            { query: '', start: prefix.length, end: prefix.length },
            mention.label,
          );
        }, current),
      );
      setAttachments((current) => {
        const next = [...current];
        const paths = new Set(current.map(getWorkspaceAttachmentPath));
        for (const mention of mentions) {
          const attachment = normalizeWorkspaceAttachment(mention.attachment);
          const path = getWorkspaceAttachmentPath(attachment);
          if (path && paths.has(path)) continue;
          if (path) paths.add(path);
          next.push(attachment);
        }
        return next;
      });
    },
    [],
  );
  const [rawEvents, setRawEvents] = useState<RuntimeEventRecord[]>([]);
  const [pendingPermissions, setPendingPermissions] = useState<PermissionRequestEvent[]>([]);
  const pendingPermissionsRef = useRef<PermissionRequestEvent[]>([]);
  const closedPermissionRequestIdsRef = useRef<Set<string>>(new Set());
  const terminalPermissionRunIdsRef = useRef<Set<string>>(new Set());
  const subagentRunsRef = useRef<AgentSubagentRunView[]>([]);
  const [running, setRunning] = useState(false);
  const [runStartedAt, setRunStartedAt] = useState<number>();
  const [runElapsedOffsetMs, setRunElapsedOffsetMs] = useState(0);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionTarget, setSessionTarget] = useState<ScopedSessionTarget>({});
  const currentSessionTarget = scopedSessionTarget(sessionTarget, {
    userCode: nativeUserCode,
    projectId: projectId ?? '',
    engineId: appliedRuntimeConfig?.engineId ?? activeEngineId,
  });
  const modelScope = useMemo(
    () => ({
      userCode: nativeUserCode,
      projectId: projectId ?? '',
      engineId: activeEngineId,
    }),
    [nativeUserCode, projectId, activeEngineId],
  );
  const modelTarget = scopedSessionTarget(sessionTarget, modelScope);
  const currentModelSession =
    modelTarget.resume === false &&
    modelTarget !== publishedHostIntentRef.current?.sessionTarget &&
    !modelTarget.sessionId
      ? undefined
      : (modelTarget.sessionId ?? readCurrentSessionId(modelScope));
  const modelSelection = useMemo(() => {
    if (!applicationId) return legacyModelSelection;
    const saved = currentModelSession
      ? readSessionModel(modelScope, currentModelSession)
      : undefined;
    return saved ?? normalizeSelection({}, modelOptions);
  }, [
    applicationId,
    currentModelSession,
    legacyModelSelection,
    modelScope,
    modelOptions,
    modelChoiceRevision,
  ]);
  const modelReady =
    !applicationId ||
    (modelOptionsLoaded &&
      providerModels(modelOptions, modelSelection.provider).includes(modelSelection.model));

  hostRef.current = host;
  attachmentsRef.current = attachments;
  workspaceFilesRef.current = workspaceFiles;
  pendingPermissionsRef.current = pendingPermissions;
  subagentRunsRef.current = subagentRuns;
  traceSettingsRef.current = { level: traceLevel, consoleMirror: traceConsoleMirror };

  useEffect(() => {
    optionsRef.current = options;
    pluginContextRef.current = pluginContext;
  }, [options, pluginContext]);

  useEffect(() => {
    activeTraceContextRef.current = undefined;
    selectAgentDebugTrace();
    setAgentDebugActiveTraceId(undefined);
    setAgentDebugRuns([]);
    setAgentDebugMirror(undefined);
    setAgentDebugRuntime(undefined);
    setAgentDebugLoading(false);
  }, [nativeUserCode, projectId]);

  useEffect(() => {
    promptRevisionRef.current++;
    composeTaskRef.current = undefined;
    setPrompt('');
    setAttachments([]);
    attachmentsRef.current = [];
    setWorkspaceFiles([]);
    workspaceFilesRef.current = [];
    const foreignHosts = [...hostCacheRef.current.values()].filter(
      ({ host: cachedHost }) => cachedHost.userCode !== nativeUserCode,
    );
    if (!foreignHosts.length) return;
    hostInitializationGenerationRef.current += 1;
    for (const { host: cachedHost } of foreignHosts) {
      hostCacheRef.current.delete(cachedHost.engineId);
      void disposeRuntimeHost(cachedHost, 'configuration-change').catch(reportRuntimeCleanupError);
    }
    hostRef.current = undefined;
    setHost(undefined);
    setTimelineItems([]);
    setRawEvents([]);
    setSessions([]);
    setAttachmentHistory([]);
    setSubagentRuns([]);
    setSubagentThread(undefined);
    clearPendingPermissions();
    setSessionTarget({});
  }, [nativeUserCode, projectId]);

  useEffect(
    () => () => {
      hostInitializationGenerationRef.current += 1;
      const cachedHosts = [...hostCacheRef.current.values()];
      hostCacheRef.current.clear();
      for (const cached of cachedHosts) {
        void disposeRuntimeHost(cached.host, 'panel-unmount').catch(reportRuntimeCleanupError);
      }
    },
    [],
  );

  useEffect(() => {
    const invalidateRuntime = () => {
      hostInitializationGenerationRef.current += 1;
      const staleHosts = [...hostCacheRef.current.values()];
      hostCacheRef.current.clear();
      for (const cached of staleHosts) {
        void disposeRuntimeHost(cached.host, 'runtime-invalidated').catch(
          reportRuntimeCleanupError,
        );
      }
      setHost(undefined);
      setAppliedRuntimeConfig((current) => (current ? { ...current } : current));
    };
    globalThis.addEventListener?.(LOCODE_RUNTIME_INVALIDATED_EVENT, invalidateRuntime);
    return () =>
      globalThis.removeEventListener?.(LOCODE_RUNTIME_INVALIDATED_EVENT, invalidateRuntime);
  }, []);

  useEffect(() => {
    if (!running || !host || !agentDebugVisible) return;
    let disposed = false;
    let timer: ReturnType<typeof setTimeout>;
    const poll = async () => {
      await refreshAgentDebug(host, undefined, undefined, () => !disposed);
      if (!disposed) timer = setTimeout(() => void poll(), 2_000);
    };
    timer = setTimeout(() => void poll(), 2_000);
    return () => {
      disposed = true;
      clearTimeout(timer);
    };
  }, [host, running, agentDebugVisible]);

  useEffect(() => {
    if (hostCacheProjectIdRef.current !== projectId) {
      hostInitializationGenerationRef.current += 1;
      const staleHosts = [...hostCacheRef.current.values()];
      hostCacheRef.current.clear();
      for (const cached of staleHosts) {
        void disposeRuntimeHost(cached.host, 'project-change').catch(reportRuntimeCleanupError);
      }
      hostCacheProjectIdRef.current = projectId;
    }
  }, [projectId]);

  const handleWorkspaceDidChange = useCallback(async (change?: LocodeWorkspaceChange) => {
    if (change) {
      await syncWorkspaceChangeToEditor(change);
    }
    optionsRef.current.refreshWorkspace?.();
    await refreshWorkspaceFiles(hostRef.current);
  }, []);

  const [workspaceState, setWorkspaceState] = useState<{
    projectId: string;
    vfs: CreateLocodeAgentPluginOptions['vfs'];
    adapter: LocodeWorkspaceAdapter;
  }>();
  useEffect(() => {
    if (!projectId) {
      setWorkspaceState(undefined);
      return;
    }
    const adapter = createLocodeWorkspaceAdapter({
      projectId,
      vfs: options.vfs,
      onDidChange: handleWorkspaceDidChange,
    });
    setWorkspaceState({ projectId, vfs: options.vfs, adapter });
    return () => {
      void runtimeLifecycleRef.current
        .consumerSettledForWorkspace(adapter)
        .then(() => adapter.dispose());
    };
  }, [handleWorkspaceDidChange, options.vfs, projectId]);
  const workspace =
    workspaceState && workspaceState.projectId === projectId && workspaceState.vfs === options.vfs
      ? workspaceState.adapter
      : undefined;
  const activeWorkspaceRef = useRef(workspace);
  activeWorkspaceRef.current = workspace;

  useEffect(() => {
    if (projectId && !workspace) return;
    let active = true;
    const unsubscribe = subscribeLocodeAgentCompose(
      async (request) => {
        const current = () =>
          active &&
          activeWorkspaceRef.current === workspace &&
          optionsRef.current.getProjectId() === projectId &&
          optionsRef.current.getLocodeContext?.()?.userCode === nativeUserCode;
        try {
          const paths = [
            ...new Set(request.workspacePaths?.map(toWorkspaceRelativePath).filter(Boolean)),
          ];
          const entries = paths.length && workspace ? await workspace.listFiles() : [];
          if (!current()) return;
          if (request.taskId || request.mode || request.context) composeTaskRef.current = request;
          else if (!request.append) composeTaskRef.current = undefined;
          if (request.prompt !== undefined) {
            const value = request.prompt;
            setPrompt((previous) =>
              request.append && previous ? previous + '\n\n' + value : value,
            );
          }
          if (paths.length) {
            const files = new Map(
              entries
                .filter((file) => file.isFile && !isAgentRuntimeWorkspacePath(file.path))
                .map((file) => [file.path, file]),
            );
            const missing: string[] = [];
            const mentions = paths.flatMap((path) => {
              const file = files.get(path);
              if (file) return [fileToSuggestion(file)];
              missing.push(path);
              return [];
            });
            addMentions(mentions);
            if (missing.length) notifyUnavailableWorkspaceFiles(missing.join('、'));
          }
          promptRevisionRef.current++;
        } catch (error) {
          if (current()) notifyUnavailableWorkspaceFiles(errorToMessage(error));
        }
      },
      applicationId ?? projectId,
      nativeUserCode,
    );
    return () => {
      active = false;
      unsubscribe();
    };
  }, [projectId, workspace, applicationId, nativeUserCode, addMentions]);
  const activeFilePath = useMemo(() => {
    const activeFile = options.getActiveFile?.();
    const path = activeFile?.filePath ?? activeFile?.fileName;
    return path ? toWorkspaceRelativePath(path) : undefined;
  }, [options]);

  const latestContextUsage = useMemo(
    () => getLatestContextUsage(timelineItems, rawEvents, host?.session.id),
    [host?.session.id, rawEvents, timelineItems],
  );
  const atMatch = useMemo(() => findAtMention(prompt, prompt.length), [prompt]);
  const commandMatch = useMemo(() => findCommandMatch(prompt, prompt.length), [prompt]);
  const visibleAttachmentHistory = useMemo(
    () => filterWorkspaceAttachmentHistory(attachmentHistory, workspaceFiles),
    [attachmentHistory, workspaceFiles],
  );
  const visibleCurrentAttachments = useMemo(
    () => filterKnownExistingWorkspaceAttachments(attachments, workspaceFiles),
    [attachments, workspaceFiles],
  );
  const atSuggestions = useMemo(
    () =>
      atMatch
        ? buildAtSuggestions({
            files: workspaceFiles,
            attachments: visibleAttachmentHistory,
            currentAttachments: visibleCurrentAttachments,
            query: atMatch.query,
          })
        : [],
    [atMatch, visibleAttachmentHistory, visibleCurrentAttachments, workspaceFiles],
  );
  const commandSuggestions = useMemo(
    () => (commandMatch ? buildCommandSuggestions(commandMatch.query, running) : []),
    [commandMatch, running],
  );

  useEffect(() => {
    let disposed = false;
    const persistence = pluginContext.persistence;
    if (!persistence) {
      debugAgentPreferences('load skipped: persistence unavailable', { projectId });
      setPreferencesLoaded(true);
      return;
    }
    void persistence
      .getJSON<AgentRuntimePreferences>(AGENT_PREFERENCES_NAMESPACE, AGENT_RUNTIME_PREFERENCES_KEY)
      .then((preferences) => {
        if (disposed) return;
        const normalizedPreferences = normalizeAgentRuntimePreferences(preferences);
        debugAgentPreferences('loaded preferences', {
          projectId,
          raw: preferences,
          normalized: normalizedPreferences,
        });
        setStoredPreferences(normalizedPreferences);
        setPreferencesLoaded(true);
      })
      .catch((error) => {
        if (disposed) return;
        warnAgentPreferences('load preferences failed', { projectId, error });
        setPreferencesLoaded(true);
      });
    return () => {
      disposed = true;
    };
  }, [pluginContext.persistence]);

  useEffect(() => {
    if (!modelOptionsLoaded || !preferencesLoaded || runtimePreferencesReady) return;
    const legacySelection = storedPreferences?.modelSelection ?? {};
    const storedEngineId = storedPreferences?.activeEngineId ?? DEFAULT_AGENT_ENGINE_ID;
    const nextEngineId = enabledAgentEngineSet.has(storedEngineId)
      ? storedEngineId
      : defaultAgentEngineId;
    const nextSelections: Record<AgentEngineId, ModelSelection> = {
      claude: normalizeSelection(
        storedPreferences?.modelSelectionByEngine?.claude ?? legacySelection,
        modelOptions,
      ),
      pi: normalizeSelection(
        storedPreferences?.modelSelectionByEngine?.pi ?? legacySelection,
        modelOptions,
      ),
    };
    const nextSubagentRoleModels = {
      claude: retainSubagentRoleModels(storedPreferences?.subagentRoleModelsByEngine?.claude),
      pi: retainSubagentRoleModels(storedPreferences?.subagentRoleModelsByEngine?.pi),
    };
    const normalizedSelection = nextSelections[nextEngineId];
    debugAgentPreferences('apply preferences', {
      projectId,
      storedPreferences,
      normalizedSelection,
      activeEngineId: nextEngineId,
      chatMode: storedPreferences?.chatMode ?? DEFAULT_CHAT_MODE,
      subagentsEnabled: storedPreferences?.subagentsEnabled ?? false,
      subagentRoleModels: nextSubagentRoleModels[nextEngineId],
      thinkingEnabled: storedPreferences?.thinkingEnabled ?? true,
      thinkingEffort: storedPreferences?.thinkingEffort ?? DEFAULT_THINKING_EFFORT,
      traceLevel: storedPreferences?.traceLevel ?? defaultAgentTraceLevel(),
      traceConsoleMirror: storedPreferences?.traceConsoleMirror ?? false,
    });
    setActiveEngineId(nextEngineId);
    setModelSelectionByEngine(nextSelections);
    setModelSelection(normalizedSelection);
    setChatMode(storedPreferences?.chatMode ?? DEFAULT_CHAT_MODE);
    setSubagentsEnabled(storedPreferences?.subagentsEnabled ?? false);
    setSubagentRoleModelsByEngine(nextSubagentRoleModels);
    setThinkingEnabled(storedPreferences?.thinkingEnabled ?? true);
    setThinkingEffort(storedPreferences?.thinkingEffort ?? DEFAULT_THINKING_EFFORT);
    setTraceLevel(storedPreferences?.traceLevel ?? defaultAgentTraceLevel());
    setTraceConsoleMirror(storedPreferences?.traceConsoleMirror ?? false);
    setRuntimePreferencesReady(true);
  }, [
    modelOptions,
    modelOptionsLoaded,
    preferencesLoaded,
    runtimePreferencesReady,
    storedPreferences,
    defaultAgentEngineId,
    enabledAgentEngineSet,
  ]);

  useEffect(() => {
    if (!runtimePreferencesReady) return;
    persistRuntimePreferences(
      {
        activeEngineId,
        ...(!applicationId ? { modelSelectionByEngine, modelSelection } : {}),
        chatMode,
        subagentsEnabled,
        subagentRoleModelsByEngine,
        thinkingEnabled,
        thinkingEffort,
        traceLevel: traceSettingsRef.current.level,
        traceConsoleMirror: traceSettingsRef.current.consoleMirror,
      },
      'state-effect',
    );
  }, [
    activeEngineId,
    applicationId,
    chatMode,
    modelSelection,
    modelSelectionByEngine,
    pluginContext.persistence,
    runtimePreferencesReady,
    subagentsEnabled,
    subagentRoleModelsByEngine,
    thinkingEffort,
    thinkingEnabled,
    traceLevel,
    traceConsoleMirror,
  ]);

  useEffect(() => {
    hostRef.current?.traceRecorder.setLevel(traceLevel);
    hostRef.current?.traceRecorder.setConsoleMirror(traceConsoleMirror);
  }, [traceConsoleMirror, traceLevel]);

  useEffect(() => {
    if (!runtimePreferencesReady || running || hasActiveSubagentRuns(subagentRuns)) return;
    const nextConfig: AppliedRuntimeConfig = {
      engineId: activeEngineId,
      modelSelection,
      chatMode,
      subagentsEnabled,
      subagentRoleModels: normalizeSubagentRoleModels(
        subagentRoleModelsByEngine[activeEngineId],
        modelOptions,
        modelSelection,
      ),
      subagentAvailableModels: providerModels(modelOptions, modelSelection.provider),
      thinkingEnabled,
      thinkingEffort,
    };
    setAppliedRuntimeConfig((current) =>
      current && appliedRuntimeConfigEquals(current, nextConfig) ? current : nextConfig,
    );
  }, [
    activeEngineId,
    chatMode,
    modelOptions,
    modelSelection,
    runtimePreferencesReady,
    running,
    subagentsEnabled,
    subagentRoleModelsByEngine,
    subagentRuns,
    thinkingEffort,
    thinkingEnabled,
  ]);

  useEffect(() => {
    // Keep the latest effect inputs pending until the entire UI consumer finally ends.
    if (runtimeLifecycleRef.current.isActiveForProject(projectId)) return;
    if (
      !projectId ||
      !workspaceReady ||
      !workspace ||
      !modelOptionsLoaded ||
      !runtimePreferencesReady ||
      !appliedRuntimeConfig
    ) {
      setHostStatus('loading');
      return;
    }
    let disposed = false;
    const initializationGeneration = ++hostInitializationGenerationRef.current;
    const locodeContext = optionsRef.current.getLocodeContext?.();
    const activeDocument = optionsRef.current.getActiveFile?.();
    const projectName = optionsRef.current.getProjectName?.();
    const selectedModelContext = modelContextForSelection(
      modelOptions,
      appliedRuntimeConfig.modelSelection,
    );
    const context = runtimeContextOptions(modelOptions, appliedRuntimeConfig.modelSelection);
    const apiFormat = modelOptions.providers.find(
      (provider) => provider.provider === appliedRuntimeConfig.modelSelection.provider,
    )?.apiFormat;
    const selected = appliedRuntimeConfig.modelSelection;
    const personalModel = isPersonalModel(selected.provider)
      ? (personalConnection?.transport(selected.provider, selected.model) ?? null)
      : undefined;
    const configurationKey = runtimeHostConfigurationKey(
      projectId,
      appliedRuntimeConfig,
      context,
      apiFormat,
      locodeContext?.userCode,
    );
    const intent = {
      configurationKey:
        personalModel !== undefined
          ? JSON.stringify([configurationKey, personalModel?.baseUrl])
          : configurationKey,
      workspace,
      sessionTarget: currentSessionTarget,
    };
    const currentHost = hostRef.current;
    const currentCached = hostCacheRef.current.get(appliedRuntimeConfig.engineId);
    if (
      currentHost &&
      currentCached?.host === currentHost &&
      sameLocodeHostInitializationIntent(publishedHostIntentRef.current, intent)
    )
      return;
    // An explicit New/Clear request applies once. Later host rebuilds restore its published session.
    const requestedSession = sessionInitializationRequest(
      currentSessionTarget,
      publishedHostIntentRef.current?.sessionTarget,
    );
    setHostStatus('loading');
    setHost(undefined);
    if (currentHost && currentHost.userCode !== locodeContext?.userCode) {
      setTimelineItems([]);
      setRawEvents([]);
      setSessions([]);
      setAttachmentHistory([]);
      setSubagentRuns([]);
    }
    clearPendingPermissions();
    setSubagentThread(undefined);
    const isCurrentInitialization = () =>
      !disposed && initializationGeneration === hostInitializationGenerationRef.current;
    const platformMaterialToken = readLocodeAccessToken();
    const platformMaterialReader =
      platformMaterialToken && typeof window !== 'undefined' && window.location?.origin
        ? createLocodeResearchPlatformFileReader({
            baseUrl: window.location.origin,
            apiPrefix: resolveBrowserLocodeApiPrefix(),
            auth: { kind: 'session', token: platformMaterialToken },
            fetchImpl: window.fetch.bind(window),
            credentials: 'include',
          })
        : undefined;
    const createHost = () =>
      createLocodeRuntimeHost({
        engineId: appliedRuntimeConfig.engineId,
        projectId,
        workspace,
        provider: appliedRuntimeConfig.modelSelection.provider,
        apiFormat,
        personalModel,
        model: appliedRuntimeConfig.modelSelection.model,
        ...requestedSession,
        chatMode: appliedRuntimeConfig.chatMode,
        subagentsEnabled: appliedRuntimeConfig.subagentsEnabled,
        subagentRoleModels: appliedRuntimeConfig.subagentRoleModels,
        subagentAvailableModels: appliedRuntimeConfig.subagentAvailableModels,
        thinking: resolveThinkingOptions(
          appliedRuntimeConfig.thinkingEnabled,
          appliedRuntimeConfig.thinkingEffort,
        ),
        context,
        locodeContext,
        researchPlatformFileReader: platformMaterialReader,
        researchSearchProvider:
          platformMaterialToken && typeof window !== 'undefined' && window.location?.origin
            ? createLocodeResearchRuntimeSearchProvider({
                endpoint: new URL(
                  resolveAgentApiPath('/api/agent/research/search'),
                  window.location.origin,
                ).href,
                auth: { kind: 'session', token: platformMaterialToken },
                fetchImpl: window.fetch.bind(window),
              })
            : undefined,
        applicationName: locodeContext?.applicationName ?? projectName,
        creditMultiplier: selectedModelContext?.creditMultiplier ?? 1,
        pricing: selectedModelContext?.pricing,
        traceLevel,
        traceConsoleMirror,
        onTraceLevelChange: (effectiveLevel) => setTraceLevel(effectiveLevel),
        metadata: {
          ...locodeContext,
          ...(activeDocument ? { activeDocument } : {}),
          projectName,
          chatMode: appliedRuntimeConfig.chatMode,
          engineId: appliedRuntimeConfig.engineId,
        },
        locodeDatabaseMcpTools: {
          executeCommand: (commandId, payload) => {
            const execute = pluginContextRef.current.commands?.execute;
            if (!execute) {
              throw new Error('Locode command service is unavailable.');
            }
            return execute(commandId, payload);
          },
        },
        locodeMenuMcpTools: {
          executeCommand: (commandId, payload) => {
            const execute = pluginContextRef.current.commands?.execute;
            if (!execute) {
              throw new Error('Locode command service is unavailable.');
            }
            return execute(commandId, payload);
          },
        },
        createArtifactService: locodeContext?.applicationId
          ? (researchSourceFactory) =>
              createLocodeBrowserArtifactService(
                locodeContext,
                stageRepository,
                researchSourceFactory,
                undefined,
                { projectId, vfs: optionsRef.current.vfs },
              )
          : undefined,
        refreshWorkspace: async () => {
          await workspace.refreshAfterRemoteWrite();
          if (
            activeWorkspaceRef.current !== workspace ||
            optionsRef.current.getProjectId() !== projectId
          )
            return;
          optionsRef.current.refreshWorkspace?.();
          await refreshWorkspaceFiles();
        },
        prepareArtifactStage: (scope) => workspace.prepareArtifactStage(scope),
        commands: pluginContextRef.current.commands,
        readFileProblems: async (request) => {
          const execute = pluginContextRef.current.commands?.execute;
          if (!execute) throw new Error('Locode command service is unavailable.');
          return (await execute('workspace.readProblems', request)) as FileProblemsPage;
        },
        reconcileCommittedArtifacts: (fileIds) => workspace.reconcileCommittedArtifacts(fileIds),
        resolveArtifactReference: (path, source, requireSynced) =>
          workspace.resolveArtifactReference(path, source, requireSynced),
        onConfirmedWriteSuccess: async (event) => {
          if (
            activeWorkspaceRef.current !== workspace ||
            optionsRef.current.getProjectId() !== projectId
          )
            return;
          if (!isConfirmedDictionaryWrite(event)) return;
          const execute = pluginContextRef.current.commands?.execute;
          if (!execute) return;
          const results = await publishConfirmedDictionaryWriteRefresh(
            event,
            async (commandId, payload) => await execute(commandId, payload),
          );
          for (const result of results) {
            if (result.status === 'rejected') {
              console.warn('[locode-agent] dictionary view refresh degraded', result.reason);
            }
          }
        },
        allowAllPermissions: (request) =>
          shouldAutoAllowPermission(allowedPermissionScopesRef.current, request),
        runtimeIdentity: createLocodeRuntimeIdentity(),
      });
    void (async () => {
      await runtimeLifecycleRef.current.waitForCleanup();
      if (!isCurrentInitialization()) return;
      const previousHost = currentHost;
      if (previousHost) {
        traceRuntimeDisposal(
          previousHost,
          previousHost.workspace !== workspace
            ? 'workspace-change'
            : currentCached?.configurationKey !== configurationKey
              ? 'configuration-change'
              : 'session-selection',
          currentCached
            ? changedLocodeRuntimeConfigurationKeys(
                currentCached.configurationKey,
                configurationKey,
              )
            : [],
        );
        await runtimeLifecycleRef.current.retireSession(previousHost);
        if (!isCurrentInitialization()) return;
      }
      const cached = hostCacheRef.current.get(appliedRuntimeConfig.engineId);
      let nextHost: LocodeRuntimeHost;
      let createdRuntime = false;
      if (cached?.configurationKey === configurationKey && cached.host.workspace === workspace) {
        const nextSession = await cached.host.createSession(requestedSession);
        nextHost = { ...cached.host, session: nextSession };
      } else {
        if (cached) {
          hostCacheRef.current.delete(appliedRuntimeConfig.engineId);
          await disposeRuntimeHost(
            cached.host,
            cached.host.workspace !== workspace ? 'workspace-change' : 'configuration-change',
          );
          if (!isCurrentInitialization()) return;
        }
        nextHost = await createHost();
        createdRuntime = true;
      }
      if (!isCurrentInitialization()) {
        await nextHost.session.dispose();
        if (createdRuntime) {
          await disposeRuntimeHost(nextHost, 'stale-initialization');
        }
        return;
      }
      hostCacheRef.current.set(appliedRuntimeConfig.engineId, {
        configurationKey,
        host: nextHost,
      });
      publishedHostIntentRef.current = intent;
      rememberCurrentSession(nextHost, nextHost.session.id);
      setHost(nextHost);
      setHostStatus('ready');
      await Promise.all([
        refreshWorkspaceFiles(nextHost),
        refreshAttachmentHistory(nextHost, isCurrentInitialization),
        refreshSessions(nextHost, isCurrentInitialization).then(() =>
          refreshAgentDebug(nextHost, undefined, undefined, isCurrentInitialization),
        ),
        restoreConversation(nextHost, isCurrentInitialization),
      ]);
      if (!isCurrentInitialization()) return;
    })().catch((error) => {
      if (!disposed) {
        setHostStatus('error');
        appendLocalSystemMessageToState(
          setTimelineItems,
          'Agent runtime failed',
          errorToMessage(error),
        );
      }
    });
    return () => {
      disposed = true;
    };
  }, [
    appliedRuntimeConfig,
    modelOptions,
    modelOptionsLoaded,
    nativeUserCode,
    personalConnection,
    projectId,

    runtimePreferencesReady,
    running,
    currentSessionTarget,
    workspace,
    workspaceReady,
  ]);

  useEffect(() => {
    if (!host) {
      setSubagentRuns([]);
      setSubagentThread(undefined);
      return;
    }
    let disposed = false;
    const session = host.session;
    setSubagentThread(undefined);
    const context = subagentPersistenceContext(host);
    const persistence = new SubagentPersistenceQueue(
      (run) => host.subagentStore.upsertSnapshot(run, context),
      (error) => console.warn('[agent-subagent-store] failed to persist run', error),
    );
    // Explicit history selection replaces the current session. Project its native
    // runs before any storage wait, replacing the previous session's squad.
    const liveRuns = session.listSubagents();
    setSubagentRuns(
      liveRuns.map((run) => subagentRunView(host.subagentStore.projectSnapshot(run, context))),
    );
    for (const run of liveRuns) persistence.enqueue(run);
    void refreshSubagentRuns(host);
    const unsubscribe = session.subscribeSubagents((update) => {
      if (
        disposed ||
        hostRef.current !== host ||
        host.session !== session ||
        !hostHasCurrentOwner(host)
      )
        return;
      if (update.run.background || isTerminalSubagentState(update.run.state)) {
        setTimelineItems((current) =>
          reduceBackgroundSubagentRunUpdate(current, update.run, update.event),
        );
      }
      // Native state is authoritative even while IndexedDB is busy. This is a
      // display projection, not a durable-save acknowledgement.
      const view = subagentRunView(host.subagentStore.projectSnapshot(update.run, context));
      setSubagentRuns((current) => upsertSubagentRunView(current, view));
      persistence.enqueue(update.run);
      applyRuntimePermissionEvent(update.event, permissionRunIdentity(update.run));
      if (isTerminalSubagentState(update.run.state)) {
        finalizePendingPermissionsForRun(
          update.run.runId,
          terminalPermissionDecision(update.run.state),
        );
      }
    });
    return () => {
      disposed = true;
      unsubscribe();
      persistence.close();
    };
  }, [host, host?.session]);

  useEffect(() => {
    return bus.subscribe((event) => {
      void handleWebUiEvent(event);
    });
  });

  useEffect(() => {
    const listener = (event: Event) => {
      const command = (event as CustomEvent<unknown>).detail;
      if (!isLocodeAgentDebugCommand(command)) return;
      handleAgentDebugCommand(command);
    };
    globalThis.addEventListener?.(LOCODE_AGENT_DEBUG_COMMAND_EVENT, listener);
    return () => globalThis.removeEventListener?.(LOCODE_AGENT_DEBUG_COMMAND_EVENT, listener);
  });

  useEffect(() => {
    return () => {
      if (host) clearLocodeAgentExecutionPolicy(host.session.id);
    };
  }, [host]);

  useEffect(() => {
    const unsubscribe = options.subscribeWorkspaceChanges?.((change) => {
      if (change?.operation === 'delete') {
        pruneDeletedWorkspaceAttachments(change.path);
      }
      if (workspaceChangeRefreshTimerRef.current !== undefined) {
        clearTimeout(workspaceChangeRefreshTimerRef.current);
      }
      workspaceChangeRefreshTimerRef.current = setTimeout(() => {
        workspaceChangeRefreshTimerRef.current = undefined;
        void refreshWorkspaceFiles(hostRef.current);
      }, 150);
    });
    return () => {
      if (workspaceChangeRefreshTimerRef.current !== undefined) {
        clearTimeout(workspaceChangeRefreshTimerRef.current);
        workspaceChangeRefreshTimerRef.current = undefined;
      }
      unsubscribe?.();
    };
  }, [options.subscribeWorkspaceChanges]);

  useEffect(() => {
    return () => {
      if (pendingResourceOpenTimerRef.current !== undefined) {
        clearTimeout(pendingResourceOpenTimerRef.current);
      }
      pendingResourceOpenQueueRef.current.clear();
      if (workspaceChangeRefreshTimerRef.current !== undefined) {
        clearTimeout(workspaceChangeRefreshTimerRef.current);
      }
      clearStreamingDocumentTimers();
    };
  }, []);

  async function refreshWorkspaceFiles(nextHost = hostRef.current) {
    if (!nextHost) return;
    return await workspaceFilesRefreshRef.current.run(
      () =>
        activeWorkspaceRef.current === nextHost.workspace &&
        optionsRef.current.getProjectId() === nextHost.projectId,
      () => nextHost.workspace.listFiles(),
      async (files, isCurrent) => {
        const visibleFiles = files.filter((file) => !isAgentRuntimeWorkspacePath(file.path));
        workspaceFilesRef.current = visibleFiles;
        setWorkspaceFiles(visibleFiles);
        await pruneCurrentWorkspaceAttachments(visibleFiles, nextHost, { isCurrent });
        return visibleFiles;
      },
    );
  }

  async function pruneCurrentWorkspaceAttachments(
    files = workspaceFilesRef.current,
    nextHost = hostRef.current,
    options: { notify?: boolean; isCurrent?: () => boolean } = {},
  ) {
    const current = attachmentsRef.current;
    const result = await pruneMissingWorkspaceAttachments(current, files, nextHost?.workspace);
    const nextResult =
      attachmentsRef.current === current
        ? result
        : await pruneMissingWorkspaceAttachments(
            attachmentsRef.current,
            files,
            nextHost?.workspace,
          );
    if (
      (options.isCurrent && !options.isCurrent()) ||
      (nextHost && activeWorkspaceRef.current !== nextHost.workspace)
    )
      return attachmentsRef.current;
    if (nextResult.attachments === attachmentsRef.current) return nextResult.attachments;
    attachmentsRef.current = nextResult.attachments;
    setAttachments(nextResult.attachments);
    if (options.notify !== false && nextResult.removed.length > 0) {
      notifyUnavailableWorkspaceFiles(describeRemovedWorkspaceAttachments(nextResult.removed));
    }
    return nextResult.attachments;
  }

  function pruneDeletedWorkspaceAttachments(path: string | undefined) {
    const result = pruneWorkspaceAttachmentsForDeletedPath(attachmentsRef.current, path);
    if (result.removed.length === 0) return;
    attachmentsRef.current = result.attachments;
    setAttachments(result.attachments);
    notifyUnavailableWorkspaceFiles(describeRemovedWorkspaceAttachments(result.removed));
  }

  function notifyUnavailableWorkspaceFiles(detail: string) {
    appendLocalSystemMessageToState(
      setTimelineItems,
      i18n.t('composer.workspaceFilesUnavailable', { ns: 'agentChat' }),
      detail || undefined,
    );
  }

  async function syncWorkspaceChangeToEditor(change: LocodeWorkspaceChange) {
    if (change.operation === 'delete' || change.operation === 'move') {
      return;
    }
    await pluginContextRef.current.commands?.execute?.('tab.reloadFromVfs', {
      fileId: change.fileId,
      ...(change.content !== undefined ? { content: change.content } : {}),
      source: 'agent',
      force: true,
    });
  }

  async function syncWorkspaceEventToEditor(nextHost: LocodeRuntimeHost, event: AgentStreamEvent) {
    if (event.type !== 'file_write_applied' && event.type !== 'file_edit_applied') {
      return;
    }
    const fileId = await nextHost.workspace.fileIdForPath(event.filePath);
    if (!fileId) {
      return;
    }
    await pluginContextRef.current.commands?.execute?.('tab.reloadFromVfs', {
      fileId,
      source: 'agent',
      force: true,
    });
  }

  async function handleFileWriteStream(nextHost: LocodeRuntimeHost, event: AgentStreamEvent) {
    if (event.type !== 'file_write_stream' || !isMarkdownDocumentPath(event.filePath)) {
      return;
    }
    let state = streamingDocumentsRef.current.get(event.toolUseId);
    if (!state) {
      const actualFileId = await nextHost.workspace
        .fileIdForPath(event.filePath)
        .catch(() => undefined);
      const actualNode = actualFileId
        ? await optionsRef.current.vfs.getNode(nextHost.projectId, actualFileId)
        : undefined;
      state = {
        toolUseId: event.toolUseId,
        filePath: event.filePath,
        fileId: actualFileId ?? streamingDocumentFileId(event.filePath),
        fileName: streamingDocumentFileName(event.filePath),
        docType: actualNode?.docType === 'plan' ? 'plan' : 'requirement',
        transient: !actualFileId,
        content: event.content,
        complete: event.complete,
        opened: false,
        flushing: false,
        needsFlush: false,
        lastFlushAt: 0,
        lastFlushedContent: '',
      };
      streamingDocumentsRef.current.set(event.toolUseId, state);
    } else {
      state.content = event.content;
      state.complete = event.complete;
    }
    scheduleStreamingDocumentFlush(state, !state.opened || event.complete);
  }

  function scheduleStreamingDocumentFlush(state: StreamingDocumentState, immediate = false) {
    if (state.timer !== undefined) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }
    const elapsed = Date.now() - state.lastFlushAt;
    if (immediate || elapsed >= DOCUMENT_STREAM_FLUSH_INTERVAL_MS) {
      void flushStreamingDocument(state);
      return;
    }
    state.timer = setTimeout(() => {
      state.timer = undefined;
      void flushStreamingDocument(state);
    }, DOCUMENT_STREAM_FLUSH_INTERVAL_MS - elapsed);
  }

  async function flushStreamingDocument(state: StreamingDocumentState) {
    if (state.flushing) {
      state.needsFlush = true;
      return;
    }
    state.flushing = true;
    state.needsFlush = false;
    const generationUpdatedAt = Date.now();
    try {
      if (shouldSkipStreamingDocumentFlush(state, generationUpdatedAt)) {
        return;
      }
      const readOnlyReason = state.complete ? 'AI 正在保存文档' : 'AI 正在写入文档';
      if (!state.opened) {
        if (state.transient) {
          await pluginContextRef.current.commands?.execute?.('tab.openStreamingDocument', {
            fileId: state.fileId,
            filePath: state.filePath,
            fileName: state.fileName,
            docType: state.docType,
            content: state.content,
            activate: true,
            preview: true,
            isGenerating: true,
            readOnlyReason,
            generationUpdatedAt,
          });
        } else {
          await pluginContextRef.current.commands?.execute?.('tab.open', {
            fileId: state.fileId,
            preview: true,
          });
          await pluginContextRef.current.commands?.execute?.('tab.syncState', {
            fileId: state.fileId,
            schema: state.content,
            isDirty: false,
            isGenerating: true,
            readOnlyReason,
            generationUpdatedAt,
          });
        }
        state.opened = true;
      } else {
        await pluginContextRef.current.commands?.execute?.('tab.syncState', {
          fileId: state.fileId,
          schema: state.content,
          isDirty: false,
          isGenerating: true,
          readOnlyReason,
          generationUpdatedAt,
        });
      }
      state.lastFlushAt = Date.now();
      state.lastFlushedContent = state.content;
    } finally {
      state.flushing = false;
      if (state.needsFlush) {
        scheduleStreamingDocumentFlush(state, false);
      }
    }
  }

  function shouldSkipStreamingDocumentFlush(state: StreamingDocumentState, now: number): boolean {
    if (!state.opened || state.complete) {
      return false;
    }
    if (state.content === state.lastFlushedContent) {
      return true;
    }
    const changedChars = Math.abs(state.content.length - state.lastFlushedContent.length);
    const staleMs = now - state.lastFlushAt;
    return changedChars < DOCUMENT_STREAM_MIN_DELTA_CHARS && staleMs < DOCUMENT_STREAM_MAX_STALE_MS;
  }

  async function completeStreamingDocument(event: AgentStreamEvent) {
    if (event.type !== 'file_write_applied') {
      return;
    }
    const state = streamingDocumentsRef.current.get(event.toolUseId);
    if (!state) {
      return;
    }
    if (state.timer !== undefined) {
      clearTimeout(state.timer);
      state.timer = undefined;
    }
    await pluginContextRef.current.commands?.execute?.('tab.syncState', {
      fileId: state.fileId,
      isGenerating: false,
      readOnlyReason: null,
      generationUpdatedAt: Date.now(),
    });
    streamingDocumentsRef.current.delete(event.toolUseId);
  }

  async function resetStreamingDocuments() {
    const states = [...streamingDocumentsRef.current.values()];
    clearStreamingDocumentTimers();
    for (const state of states) {
      await pluginContextRef.current.commands?.execute?.('tab.syncState', {
        fileId: state.fileId,
        isGenerating: false,
        readOnlyReason: null,
        generationUpdatedAt: Date.now(),
      });
    }
  }

  function clearStreamingDocumentTimers() {
    for (const state of streamingDocumentsRef.current.values()) {
      if (state.timer !== undefined) {
        clearTimeout(state.timer);
      }
    }
    streamingDocumentsRef.current.clear();
  }

  async function refreshAttachmentHistory(nextHost = hostRef.current, canApply = () => true) {
    if (!nextHost || !hostHasCurrentOwner(nextHost)) return;
    const history = await listRuntimeAttachmentHistory(nextHost);
    if (canApply() && hostHasCurrentOwner(nextHost)) setAttachmentHistory(history);
  }

  async function refreshSessions(nextHost = hostRef.current, canApply = () => true) {
    if (!nextHost || !hostHasCurrentOwner(nextHost)) return;
    const records = await filterLocodeUserSessions(
      nextHost.userCode,
      await nextHost.db.sessions.toArray(),
    );
    if (!canApply() || !hostHasCurrentOwner(nextHost)) return;
    const visible = records.filter(
      (record) =>
        record.metadata?.locodeProjectId === nextHost.projectId &&
        record.visibility !== 'internal' &&
        enabledAgentEngineSet.has(record.engineId ?? 'claude'),
    );
    visibleSessionIds.current.set(nextHost, new Set(visible.map((record) => record.sessionId)));
    setSessions(
      visible
        .sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
        .map((record) => ({
          sessionId: record.sessionId,
          engineId: record.engineId ?? 'claude',
          title: titleFromSessionRecord(record),
          updatedAt: record.updatedAt,
          messageCount: record.messageCount,
          active: record.sessionId === nextHost.session.id,
        })),
    );
  }

  async function refreshSubagentRuns(nextHost = hostRef.current) {
    if (!nextHost) return;
    const session = nextHost.session;
    const records = await nextHost.subagentStore.list({
      projectId: nextHost.projectId,
      sessionId: session.id,
      newestFirst: true,
      limit: 100,
    });
    if (
      hostRef.current !== nextHost ||
      nextHost.session !== session ||
      !hostHasCurrentOwner(nextHost)
    )
      return;
    setSubagentRuns((current) => mergeSubagentRunViews(current, records.map(subagentRunView)));
  }

  async function openSubagentThread(runId: string) {
    const nextHost = hostRef.current;
    const run = subagentRunsRef.current.find((item) => item.runId === runId);
    if (!nextHost || !run) return;
    setSubagentThread({
      runId,
      displayName: run.displayName,
      role: run.role,
      loading: true,
      messages: [],
    });
    try {
      const messages = await nextHost.session.readSubagentTranscript(run.agentId);
      setSubagentThread((current) =>
        current?.runId === runId
          ? {
              runId,
              displayName: run.displayName,
              role: run.role,
              messages: messages.map(subagentThreadMessageView),
            }
          : current,
      );
    } catch (error) {
      setSubagentThread((current) =>
        current?.runId === runId
          ? {
              ...current,
              loading: false,
              error: `无法读取子 Agent 线程：${errorToMessage(error)}`,
            }
          : current,
      );
    }
  }

  function cancelSubagent(runId: string) {
    const nextHost = hostRef.current;
    if (!nextHost) return;
    if (nextHost.session.cancelSubagent(runId, 'Stopped by user.')) {
      finalizePendingPermissionsForRun(runId, {
        behavior: 'deny',
        message: 'Sub-agent was stopped before permission was resolved.',
      });
    }
  }

  function cancelAllSubagents() {
    const nextHost = hostRef.current;
    if (!nextHost) return;
    const canceledRunIds = new Set(
      nextHost.session
        .listSubagents()
        .filter((run) => !isTerminalSubagentState(run.state))
        .map((run) => run.runId),
    );
    nextHost.session.cancelAllSubagents(undefined, 'Stopped by user.');
    finalizePendingPermissionsForRuns(canceledRunIds, {
      behavior: 'deny',
      message: 'Sub-agent was stopped before permission was resolved.',
    });
  }

  function selectAgentDebugTrace(traceId?: string, runId?: string): void {
    const selection = { traceId, runId };
    agentDebugSelectionRef.current = selection;
    agentDebugReadGenerationRef.current += 1;
    setAgentDebugSelection(selection);
    setAgentDebugEvents([]);
    setAgentDebugWarning(undefined);
  }

  async function refreshAgentDebug(
    nextHost = hostRef.current,
    requestedTraceId?: string,
    requestedRunId?: string,
    canApply = () => true,
  ): Promise<void> {
    if (!nextHost) return;
    const isScopeCurrent = () =>
      canApply() &&
      hostHasCurrentOwner(nextHost) &&
      (hostRef.current === nextHost ||
        hostCacheRef.current.get(nextHost.engineId)?.host === nextHost);
    if (!isScopeCurrent()) return;
    const current = agentDebugSelectionRef.current;
    const selection = requestedTraceId
      ? {
          traceId: requestedTraceId,
          runId:
            requestedRunId ?? (current.traceId === requestedTraceId ? current.runId : undefined),
        }
      : current;
    const generation = ++agentDebugReadGenerationRef.current;
    const isCurrent = () => generation === agentDebugReadGenerationRef.current && isScopeCurrent();
    setAgentDebugLoading(true);
    try {
      // Read the committed local snapshot. Full flush also waits for a moving
      // event chain and the sidecar mirror; export keeps that stronger barrier.
      const { runs: ownedRuns, sessionsByTrace } = await readOwnedTraceRuns(
        nextHost,
        visibleSessionIds.current.get(nextHost),
      );
      if (!isCurrent()) return;
      const records = ownedRuns.slice(0, 200);
      const traceIds = [...new Set(records.map((record) => record.traceId))];
      const [requestRecords, subagentRecords] = traceIds.length
        ? await Promise.all([
            nextHost.db.aiRequestLogs.where('traceId').anyOf(traceIds).toArray(),
            nextHost.db.subagentRuns.where('traceId').anyOf(traceIds).toArray(),
          ])
        : [[], []];
      if (!isCurrent()) return;
      const subagentsByRunId = new Map(subagentRecords.map((record) => [record.runId, record]));
      const requestSummaries = aggregateTraceRequestRecords(requestRecords);
      const runs = records.map((record) =>
        traceRunView(
          record,
          requestSummaries.get(`run:${record.runId}`) ??
            requestSummaries.get(`trace:${record.traceId}`),
          subagentsByRunId.get(record.runId),
        ),
      );
      const activeTrace =
        activeTraceContextRef.current?.sessionId === nextHost.session.id
          ? activeTraceContextRef.current
          : undefined;
      const traceId =
        selection.traceId &&
        (sessionsByTrace.has(selection.traceId) || selection.traceId === activeTrace?.traceId)
          ? selection.traceId
          : (activeTrace?.traceId ?? runs[0]?.traceId);
      const selectedRun =
        runs.find((run) => run.traceId === traceId && run.runId === selection.runId) ??
        runs.find((run) => run.traceId === traceId && run.runId === run.rootRunId) ??
        runs.find((run) => run.traceId === traceId);
      let eventRecords: WebAgentTraceEventRecord[] = [];
      let totalEventRecords = 0;
      if (traceId && sessionsByTrace.has(traceId)) {
        [eventRecords, totalEventRecords] = await Promise.all([
          nextHost.traceRecorder.listEvents({
            traceId,
            includeDetail: true,
            newestFirst: true,
            limit: 5_000,
          }),
          nextHost.db.agentTraceEvents.where('traceId').equals(traceId).count(),
        ]);
      }
      if (!isCurrent()) return;
      setAgentDebugRuns(runs);
      const resolvedSelection = {
        traceId,
        runId:
          selectedRun?.runId ?? (traceId === activeTrace?.traceId ? activeTrace?.runId : undefined),
      };
      agentDebugSelectionRef.current = resolvedSelection;
      setAgentDebugSelection(resolvedSelection);
      setAgentDebugEvents(dedupeTraceEventRecords(eventRecords).map(traceEventView));
      const mirror = nextHost.traceRecorder.getMirrorStatus();
      const serverBuildId = nextHost.traceRecorder.getServerBuildId();
      const clientBuildId = nextHost.runtimeIdentity.clientBuildId;
      setAgentDebugMirror(mirror);
      setAgentDebugRuntime({
        clientBuildId,
        hostInstanceId: nextHost.runtimeIdentity.hostInstanceId,
        pageWorkflowProtocolVersion: nextHost.runtimeIdentity.pageWorkflowProtocolVersion,
        toolRegistryFingerprint: nextHost.runtimeIdentity.toolRegistryFingerprint,
        ...(serverBuildId ? { serverBuildId } : {}),
        ...(serverBuildId &&
        serverBuildId !== 'development' &&
        !clientBuildId.startsWith(serverBuildId.slice(0, 8))
          ? { versionMismatch: true }
          : {}),
      });
      setAgentDebugWarning(
        totalEventRecords > eventRecords.length
          ? `该 Trace 共 ${totalEventRecords} 条本地记录，仅显示最新 ${eventRecords.length} 条。导出包仍包含完整保留范围。`
          : undefined,
      );
    } catch (error) {
      if (isCurrent()) setAgentDebugWarning(`Trace 读取失败：${errorToMessage(error)}`);
    } finally {
      if (isCurrent()) setAgentDebugLoading(false);
    }
  }

  async function restoreConversation(nextHost: LocodeRuntimeHost, canApply = () => true) {
    if (!hostHasCurrentOwner(nextHost)) return;
    const restorationTrace = activeTraceContextRef.current;
    const messages = await nextHost.session.getMessages();
    if (
      !canApply() ||
      !hostHasCurrentOwner(nextHost) ||
      activeTraceContextRef.current !== restorationTrace
    )
      return;
    setTimelineItems(transcriptToTimelineItems(messages));
    setRawEvents([]);
    clearPendingPermissions();
    setQueuedInputs([]);
    await refreshQueuedUserInputs(
      nextHost,
      () => canApply() && activeTraceContextRef.current === restorationTrace,
    );
    // Transcripts keep partial failures, but a normal run terminal is stored in Trace.
    // Append the exact current root outcome so an older error is not mistaken for it.
    const outcome = await readLocodeRunOutcome(
      nextHost.traceRecorder,
      nextHost.session.id,
      nextHost.projectId,
      messages,
    ).catch(() => undefined);
    if (
      !outcome ||
      !canApply() ||
      !hostHasCurrentOwner(nextHost) ||
      activeTraceContextRef.current !== restorationTrace
    )
      return;
    setTimelineItems((items) =>
      items.some(
        (item) =>
          item.type === 'result' &&
          item.runId === outcome.runId &&
          item.stopReason === outcome.stopReason,
      )
        ? items
        : [...items, outcome],
    );
  }

  async function refreshQueuedUserInputs(nextHost: LocodeRuntimeHost, canApply = () => true) {
    try {
      const entries = await nextHost.session.listUserInputQueue();
      if (
        !canApply() ||
        !hostHasCurrentOwner(nextHost) ||
        hostRef.current?.session.id !== nextHost.session.id
      )
        return;
      const owned = entries.filter(
        (entry) => entry.sessionId === nextHost.session.id && entry.engineId === nextHost.engineId,
      );
      setQueuedInputs((current) => mergeQueuedUserInputs(current, owned));
      setTimelineItems((current) =>
        owned.reduce(
          (items, entry) =>
            entry.status === 'queued' ||
            items.some((item) => item.id === `queued_input_${entry.id}`)
              ? reduceTimelineEvent(items, { type: 'user_input_status', ...entry })
              : items,
          current,
        ),
      );
      setQueuedInputError(undefined);
    } catch (error) {
      if (canApply() && hostHasCurrentOwner(nextHost))
        setQueuedInputError(
          i18n.t('composer.inputQueueReadFailed', {
            ns: 'agentChat',
            reason: errorToMessage(error),
          }),
        );
    }
  }

  async function preparePageWorkflowMigration(
    nextHost: LocodeRuntimeHost,
    userText: string,
    scope: LocodeSubmissionScope,
  ): Promise<{ prompt?: string; count: number }> {
    if (!subagentsEnabled || !isPageWorkflowContinuation(userText)) return { count: 0 };
    const [messages, sessionRecord, records] = await scope.waitRead(
      Promise.all([
        nextHost.session.getMessages(),
        nextHost.db.sessions.get(nextHost.session.id),
        nextHost.subagentStore.list({
          projectId: nextHost.projectId,
          sessionId: nextHost.session.id,
          includeTerminal: true,
          limit: 100,
        }),
      ]),
    );
    scope.assertActive();
    const attempts = stringRecord(sessionRecord?.metadata?.pageWorkflowMigrationAttempts);
    const analysis = analyzeLegacyPageMigration({
      messages,
      subagentRuns: records,
      resumedProtocolVersion: nextHost.resumedPageWorkflowProtocolVersion,
      currentProtocolVersion: LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
      attempts,
    });
    const candidates: Array<(typeof analysis.candidates)[number]> = [];
    for (const candidate of analysis.candidates) {
      scope.assertActive();
      const resolved = await scope.waitRead(
        nextHost.workspace.resolvePath(candidate.targetPath, nextHost.workspace.cwd()),
      );
      scope.assertActive();
      const target = await scope.waitRead(
        nextHost.workspace.readTextWithMetadata(resolved).catch(() => undefined),
      );
      scope.assertActive();
      if (!target) continue;
      if (candidate.workOrder.page.mode === 'create' && target.exists) continue;
      if (candidate.workOrder.page.mode === 'edit' && !target.exists) continue;
      candidates.push(candidate);
    }
    if (candidates.length === 0) {
      if (analysis.invalidWorkOrders.length > 0) {
        appendLocalSystemMessageToState(
          setTimelineItems,
          '旧页面任务无法自动迁移',
          `有 ${analysis.invalidWorkOrders.length} 个历史工作订单缺少必需字段，系统没有猜测路径或页面标识。`,
        );
      }
      return { count: 0 };
    }
    const now = new Date().toISOString();
    scope.assertActive();
    await scope.waitRead(
      nextHost.db.updateSessionInfo(nextHost.session.id, (current) => {
        scope.assertActive();
        const nextAttempts = { ...stringRecord(current.metadata?.pageWorkflowMigrationAttempts) };
        for (const candidate of candidates) nextAttempts[candidate.attemptKey] = now;
        return {
          metadata: {
            pageWorkflowMigrationAttempts: nextAttempts,
            pageWorkflowProtocolVersion: LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
          },
        };
      }),
    );
    scope.assertActive();
    appendLocalSystemMessageToState(
      setTimelineItems,
      '正在迁移旧版本页面任务',
      `检测到 ${candidates.length} 个旧 Runtime 中断的页面任务，已标记旧权限结论为历史，并要求当前 ${LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION} 工作流重新委派。`,
    );
    return {
      prompt: buildPageMigrationPrompt(candidates, LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION),
      count: candidates.length,
    };
  }

  function persistRuntimePreferences(patch: AgentRuntimePreferences, reason: string) {
    const nextPreferences: AgentRuntimePreferences = {
      activeEngineId,
      modelSelectionByEngine,
      modelSelection,
      chatMode,
      subagentsEnabled,
      subagentRoleModelsByEngine,
      thinkingEnabled,
      thinkingEffort,
      traceLevel,
      traceConsoleMirror,
      ...patch,
    };
    const persistence = pluginContextRef.current.persistence;
    if (!persistence) {
      debugAgentPreferences('save skipped: persistence unavailable', {
        projectId,
        reason,
        preferences: nextPreferences,
      });
      return;
    }
    debugAgentPreferences('save preferences requested', {
      projectId,
      reason,
      preferences: nextPreferences,
    });
    void persistence
      .setJSON<AgentRuntimePreferences>(
        AGENT_PREFERENCES_NAMESPACE,
        AGENT_RUNTIME_PREFERENCES_KEY,
        nextPreferences,
      )
      .then(() => {
        debugAgentPreferences('save preferences succeeded', {
          projectId,
          reason,
          preferences: nextPreferences,
        });
      })
      .catch((error) => {
        warnAgentPreferences('save preferences failed', {
          projectId,
          reason,
          preferences: nextPreferences,
          error,
        });
      });
  }

  function startRunTimer() {
    const now = Date.now();
    runActiveStartedAtRef.current = now;
    runElapsedOffsetMsRef.current = 0;
    setRunStartedAt(now);
    setRunElapsedOffsetMs(0);
  }

  function pauseRunTimer() {
    const activeStartedAt = runActiveStartedAtRef.current;
    if (activeStartedAt === undefined) return;
    const elapsedMs = runElapsedOffsetMsRef.current + Math.max(0, Date.now() - activeStartedAt);
    runActiveStartedAtRef.current = undefined;
    runElapsedOffsetMsRef.current = elapsedMs;
    setRunElapsedOffsetMs(elapsedMs);
    setRunStartedAt(undefined);
  }

  function resumeRunTimer() {
    if (runActiveStartedAtRef.current !== undefined) return;
    const now = Date.now();
    runActiveStartedAtRef.current = now;
    setRunElapsedOffsetMs(runElapsedOffsetMsRef.current);
    setRunStartedAt(now);
  }

  function clearRunTimer() {
    runActiveStartedAtRef.current = undefined;
    runElapsedOffsetMsRef.current = 0;
    setRunStartedAt(undefined);
    setRunElapsedOffsetMs(0);
  }

  async function maybeGenerateSessionTitle(
    nextHost: LocodeRuntimeHost,
    userPrompt: string,
    selection: ModelSelection,
  ) {
    const sessionId = nextHost.session.id;
    const promptHash = hashSessionTitlePrompt(userPrompt);
    const requestKey = `${sessionId}:${promptHash}`;
    if (pendingTitleRequestsRef.current.has(requestKey)) return;
    pendingTitleRequestsRef.current.add(requestKey);
    try {
      const record = await nextHost.db.sessions.get(sessionId);
      if (!record || !canRequestAutoSessionTitle(record)) return;
      debugAgentTitle('request title', {
        projectId: nextHost.projectId,
        sessionId,
        promptHash,
        provider: selection.provider,
        model: selection.model,
      });
      const title = isPersonalModel(selection.provider)
        ? Array.from(userPrompt.trim().replace(/\s+/g, ' ')).slice(0, 32).join('')
        : await requestGeneratedSessionTitle(
            {
              prompt: userPrompt,
              provider: selection.provider,
              model: selection.model,
              sessionId,
            },
            applicationId,
          );
      if (!title) return;
      const latest = await nextHost.db.sessions.get(sessionId);
      if (!latest || !canApplyAutoSessionTitle(latest, promptHash)) return;
      const currentHost = hostRef.current;
      if (
        !currentHost ||
        currentHost.projectId !== nextHost.projectId ||
        currentHost.session.id !== sessionId
      ) {
        return;
      }
      const applied = await nextHost.db.updateSessionInfo(sessionId, (current) => {
        if (!canApplyAutoSessionTitle(current, promptHash)) return;
        return {
          updatedAt: new Date().toISOString(),
          metadata: {
            [TITLE_METADATA_KEY]: title,
            [TITLE_SOURCE_METADATA_KEY]: 'auto',
            [TITLE_PROMPT_HASH_METADATA_KEY]: promptHash,
          },
        };
      });
      if (!applied) return;
      await refreshSessions(currentHost);
      debugAgentTitle('title applied', {
        projectId: nextHost.projectId,
        sessionId,
        promptHash,
        title,
      });
    } catch (error) {
      warnAgentTitle('title generation failed', {
        projectId: nextHost.projectId,
        sessionId,
        promptHash,
        provider: selection.provider,
        model: selection.model,
        error,
      });
    } finally {
      pendingTitleRequestsRef.current.delete(requestKey);
    }
  }

  async function ensureDesignPlanFilePath(
    nextHost: LocodeRuntimeHost,
    userPrompt: string,
    scope: LocodeSubmissionScope,
  ): Promise<string> {
    const sessionId = nextHost.session.id;
    const record = await scope.waitRead(nextHost.db.sessions.get(sessionId));
    scope.assertActive();
    const storedPath = normalizeStoredPlanFilePath(
      record?.metadata?.[LOCODE_AGENT_PLAN_FILE_PATH_METADATA_KEY],
    );
    const activeFileId = optionsRef.current.getActiveFile?.()?.fileId;
    const activeNode = activeFileId
      ? await scope.waitRead(optionsRef.current.vfs.getNode(nextHost.projectId, activeFileId))
      : undefined;
    const activePlan = activeNode?.docType === 'plan' ? activeNode : undefined;
    const targetPath =
      storedPath ??
      (activePlan ? toWorkspaceRelativePath(activePlan.path) : undefined) ??
      (await resolveNewDesignPlanFilePath(nextHost, userPrompt, scope));
    scope.assertActive();
    const path = await scope.waitRead(
      prepareLocodeDesignPlanFilePath(nextHost, targetPath, record, scope.signal),
    );
    scope.assertActive();
    await refreshSessions(nextHost);
    return path;
  }

  async function resolveNewDesignPlanFilePath(
    nextHost: LocodeRuntimeHost,
    userPrompt: string,
    scope: LocodeSubmissionScope,
  ): Promise<string> {
    const activeFile = optionsRef.current.getActiveFile?.();
    const locode = optionsRef.current.getLocodeContext?.();
    const baseName = buildDesignPlanBaseName({
      userPrompt,
      activeFileName: activeFile?.fileName,
      activeFilePath: activeFile?.filePath,
      applicationName: locode?.applicationName,
      projectName: optionsRef.current.getProjectName?.(),
    });
    return await resolveUniqueRootMarkdownPath(nextHost, baseName, scope);
  }

  async function resolveUniqueRootMarkdownPath(
    nextHost: LocodeRuntimeHost,
    baseName: string,
    scope: LocodeSubmissionScope,
  ): Promise<string> {
    for (let index = 0; index < 100; index += 1) {
      scope.assertActive();
      const suffix = index === 0 ? '' : `_${index + 1}`;
      const path = `${baseName}${suffix}.md`;
      const existing = await scope.waitRead(
        nextHost.workspace.readTextWithMetadata(path).catch(() => undefined),
      );
      scope.assertActive();
      if (!existing?.exists) {
        return path;
      }
    }
    return `${baseName}_${Date.now()}.md`;
  }

  async function handleWebUiEvent(event: WebUiEvent) {
    switch (event.type) {
      case 'chat.prompt.change':
        promptRevisionRef.current++;
        setPrompt(event.value);
        return;
      case 'chat.mode.select':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        debugAgentPreferences('event chat mode select', {
          projectId,
          mode: event.mode,
          runtimePreferencesReady,
        });
        if (hostRef.current?.session.id) {
          setSessionTarget({
            projectId,
            userCode: nativeUserCode,
            sessionId: hostRef.current.session.id,
            resume: true,
            engineId: hostRef.current.engineId,
          });
        }
        setChatMode(event.mode);
        if (runtimePreferencesReady) {
          persistRuntimePreferences({ chatMode: event.mode }, 'chat-mode-select');
        }
        return;
      case 'chat.engine.select':
        if (
          running ||
          hasActiveSubagentRuns(subagentRuns) ||
          pendingPermissions.length > 0 ||
          event.engineId === activeEngineId ||
          !enabledAgentEngineSet.has(event.engineId)
        )
          return;
        {
          const nextSelections = {
            ...modelSelectionByEngine,
            [activeEngineId]: modelSelection,
          };
          const nextSelection = nextSelections[event.engineId];
          setModelSelectionByEngine(nextSelections);
          setActiveEngineId(event.engineId);
          setModelSelection(nextSelection);
          setSessionTarget({ projectId, userCode: nativeUserCode, engineId: event.engineId });
          setTimelineItems([]);
          setRawEvents([]);
          clearPendingPermissions();
          setSubagentRuns([]);
          setSubagentThread(undefined);
          clearRunTimer();
          if (runtimePreferencesReady) {
            persistRuntimePreferences(
              {
                activeEngineId: event.engineId,
                modelSelectionByEngine: nextSelections,
                modelSelection: nextSelection,
              },
              'engine-select',
            );
          }
        }
        return;
      case 'chat.model.select':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        if (applicationId) {
          applySessionModel(event.selection);
          return;
        }
        {
          const nextSelection = normalizeSelection(event.selection, modelOptions);
          debugAgentPreferences('event model select', {
            projectId,
            selection: event.selection,
            normalizedSelection: nextSelection,
            runtimePreferencesReady,
          });
          setModelSelection(nextSelection);
          setModelSelectionByEngine((current) => ({
            ...current,
            [activeEngineId]: nextSelection,
          }));
          if (runtimePreferencesReady) {
            persistRuntimePreferences(
              {
                modelSelection: nextSelection,
                modelSelectionByEngine: {
                  ...modelSelectionByEngine,
                  [activeEngineId]: nextSelection,
                },
              },
              'model-select',
            );
          }
        }
        return;
      case 'chat.subagents.toggle':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        debugAgentPreferences('event subagents toggle', {
          projectId,
          enabled: event.enabled,
          runtimePreferencesReady,
        });
        setSubagentsEnabled(event.enabled);
        if (runtimePreferencesReady) {
          persistRuntimePreferences({ subagentsEnabled: event.enabled }, 'subagents-toggle');
        }
        return;
      case 'chat.subagents.roleModel':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        {
          const allowedModels = providerModels(modelOptions, modelSelection.provider);
          if (event.model && !allowedModels.includes(event.model)) return;
          const currentRoleModels = subagentRoleModelsByEngine[activeEngineId];
          const nextRoleModels = { ...currentRoleModels };
          if (event.model) nextRoleModels[event.role] = event.model;
          else nextRoleModels[event.role] = '';
          const nextByEngine = {
            ...subagentRoleModelsByEngine,
            [activeEngineId]: nextRoleModels,
          };
          setSubagentRoleModelsByEngine(nextByEngine);
          if (runtimePreferencesReady) {
            persistRuntimePreferences(
              { subagentRoleModelsByEngine: nextByEngine },
              'subagent-role-model',
            );
          }
        }
        return;
      case 'chat.subagent.open':
        await openSubagentThread(event.runId);
        return;
      case 'chat.subagent.close':
        setSubagentThread(undefined);
        return;
      case 'chat.subagent.cancel':
        cancelSubagent(event.runId);
        return;
      case 'chat.subagent.cancelAll':
        cancelAllSubagents();
        return;
      case 'chat.thinking.toggle':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        debugAgentPreferences('event thinking toggle', {
          projectId,
          enabled: event.enabled,
          runtimePreferencesReady,
        });
        setThinkingEnabled(event.enabled);
        if (runtimePreferencesReady) {
          persistRuntimePreferences({ thinkingEnabled: event.enabled }, 'thinking-toggle');
        }
        return;
      case 'chat.thinkingEffort.select':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        debugAgentPreferences('event thinking effort select', {
          projectId,
          effort: event.effort,
          runtimePreferencesReady,
        });
        setThinkingEffort(event.effort);
        if (runtimePreferencesReady) {
          persistRuntimePreferences({ thinkingEffort: event.effort }, 'thinking-effort-select');
        }
        return;
      case 'chat.attachFiles':
        await attachFiles(event.files, event.source);
        return;
      case 'chat.attachment.clear':
        setAttachments((current) => current.filter((_item, index) => index !== event.index));
        return;
      case 'chat.atSuggestion.select':
        selectAtSuggestion(event.suggestion, event.match);
        return;
      case 'chat.commandSuggestion.select':
        selectCommandSuggestion(event.suggestion, event.match);
        return;
      case 'chat.command.complete':
        completeCommand();
        return;
      case 'chat.send':
        await sendPrompt();
        return;
      case 'chat.retryLastError':
        await retryLastError();
        return;
      case 'chat.stop':
        stopCurrentRun();
        return;
      case 'chat.debug.open':
        setAgentDebugOpenToken((value) => value + 1);
        return;
      case 'chat.debug.visibility':
        setAgentDebugVisible(event.open);
        if (event.open && hostRef.current) {
          const currentHost = hostRef.current;
          await refreshSessions(currentHost, () => hostRef.current === currentHost);
          await refreshAgentDebug(currentHost);
        }
        return;
      case 'chat.debug.level':
        hostRef.current?.traceRecorder.setLevel(event.level);
        {
          const effectiveLevel = hostRef.current?.traceRecorder.getLevel() ?? event.level;
          setTraceLevel(effectiveLevel);
          if (runtimePreferencesReady) {
            persistRuntimePreferences({ traceLevel: effectiveLevel }, 'trace-level');
          }
        }
        return;
      case 'chat.debug.consoleMirror':
        setTraceConsoleMirror(event.enabled);
        hostRef.current?.traceRecorder.setConsoleMirror(event.enabled);
        if (runtimePreferencesReady) {
          persistRuntimePreferences({ traceConsoleMirror: event.enabled }, 'trace-console-mirror');
        }
        return;
      case 'chat.debug.trace.select':
        await refreshAgentDebug(undefined, event.traceId, event.runId);
        return;
      case 'chat.debug.export':
        await exportAgentTrace(event.traceId);
        return;
      case 'chat.debug.clear':
        await clearAgentTrace(event.traceId);
        return;
      case 'permission.resolve':
        await resolvePermission(event.requestId, event.decision, event.options);
        return;
      case 'chat.session.new':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        await createNewSession();
        return;
      case 'chat.session.select':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        {
          const selected = sessions.find((session) => session.sessionId === event.sessionId);
          const targetEngineId = selected?.engineId ?? 'claude';
          if (!enabledAgentEngineSet.has(targetEngineId)) return;
          setActiveEngineId(targetEngineId);
          setModelSelection(modelSelectionByEngine[targetEngineId]);
          setSessionTarget({
            projectId,
            userCode: nativeUserCode,
            sessionId: event.sessionId,
            resume: true,
            engineId: targetEngineId,
          });
        }
        return;
      case 'chat.session.rename':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        await renameSession(event.sessionId, event.title);
        return;
      case 'chat.session.delete':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        await deleteSession(event.sessionId);
        return;
      case 'chat.clearSessionHistory':
        if (running || hasActiveSubagentRuns(subagentRuns)) return;
        await clearSessionHistory();
        return;
      case 'file.open':
        await openWorkspaceFile(event.path);
        return;
      default:
        return;
    }
  }

  async function attachFiles(
    files: FileList | File[] | null,
    source: 'uploaded' | 'pasted' = 'uploaded',
  ) {
    if (!files || files.length === 0) return;
    const workspace = activeWorkspaceRef.current;
    const owner = optionsRef.current.getLocodeContext?.()?.userCode;
    const nextAttachments = await runtimeAttachmentsFromFiles(files, source);
    if (
      workspace !== activeWorkspaceRef.current ||
      owner !== optionsRef.current.getLocodeContext?.()?.userCode
    )
      return;
    setAttachments((current) => [...current, ...nextAttachments]);
  }

  function selectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch) {
    promptRevisionRef.current += 1;
    addMentions([suggestion], match);
  }

  function selectCommandSuggestion(suggestion: CommandSuggestion, match: CommandMatch) {
    if (suggestion.disabled) return;
    promptRevisionRef.current += 1;
    setPrompt((current) => applyCommandSuggestionText(current, match, suggestion));
  }

  function completeCommand() {
    if (!commandMatch) return;
    const suggestion = commandSuggestions.find((item) => !item.disabled);
    if (suggestion) selectCommandSuggestion(suggestion, commandMatch);
  }

  async function sendPrompt() {
    const text = prompt.trim();
    if (!text) return;
    try {
      const command = parseWebCommand(text);
      if (queuedInputSubmittingRef.current && command.type === 'message') return;
      if (
        command.type === 'message' &&
        applicationId &&
        (!modelReady ||
          hostRef.current?.provider !== modelSelection.provider ||
          hostRef.current?.model !== modelSelection.model)
      )
        return;
      if (command.type === 'message' && (running || isUnconfirmedSupplement(text))) {
        await queuePrompt(text);
        return;
      }
      if (command.type !== 'message') {
        setPrompt('');
        const result = await runWebCommand(command, createCommandRunnerContext());
        if (result.type === 'runtime' || result.type === 'prompt') {
          await submitToRuntime(result.input, { autoTitle: false });
        }
        return;
      }
      const draftRevision = promptRevisionRef.current;
      const submittedHost = hostRef.current;
      const submittedSessionId = submittedHost?.session.id;
      setPrompt('');
      const unacceptedInput = await submitToRuntime(text, { autoTitle: true });
      if (
        unacceptedInput &&
        submittedHost &&
        hostRef.current === submittedHost &&
        submittedHost.session.id === submittedSessionId &&
        hostHasCurrentOwner(submittedHost) &&
        promptRevisionRef.current === draftRevision &&
        attachmentsRef.current.length === 0
      ) {
        setPrompt((current) => (current === '' ? text : current));
        attachmentsRef.current = unacceptedInput.attachments;
        setAttachments(unacceptedInput.attachments);
      }
    } catch (error) {
      addRuntimeError('Send failed', error);
    }
  }

  function isUnconfirmedSupplement(text: string): boolean {
    const nextHost = hostRef.current;
    return Boolean(
      nextHost &&
      hostHasCurrentOwner(nextHost) &&
      queuedInputSubmissionRef.current.hasUnconfirmedInput({
        session: nextHost.session,
        engineId: nextHost.engineId,
        revision: promptRevisionRef.current,
        text,
        attachments: attachmentsRef.current,
      }),
    );
  }

  async function queuePrompt(text: string) {
    const nextHost = hostRef.current;
    if (!nextHost || !hostHasCurrentOwner(nextHost) || queuedInputSubmittingRef.current) return;
    const session = nextHost.session;
    const revision = promptRevisionRef.current;
    const inputAttachments = [...attachmentsRef.current];
    const originatingRun = submissionScopeRef.current;
    queuedInputSubmittingRef.current = true;
    setQueuedInputSubmitting(true);
    setQueuedInputError(undefined);
    try {
      const receipt = await queuedInputSubmissionRef.current.submit({
        session,
        engineId: nextHost.engineId,
        revision,
        text,
        attachments: inputAttachments,
      });
      if (
        !hostHasCurrentOwner(nextHost) ||
        hostRef.current !== nextHost ||
        nextHost.session.id !== session.id
      )
        return;
      if (originatingRun && submissionScopeRef.current === originatingRun) {
        nextHost.specialty?.supplement(
          session.id,
          textWithoutFileMentions(text, inputAttachments, workspaceFilesRef.current),
        );
      }
      addRuntimeEvent({ type: 'user_input_status', ...receipt });
      if (
        promptRevisionRef.current === revision &&
        sameAttachmentReferences(attachmentsRef.current, inputAttachments)
      ) {
        composeTaskRef.current = undefined;
        setPrompt((current) => (current.trim() === text ? '' : current));
        attachmentsRef.current = [];
        setAttachments([]);
      }
    } catch (error) {
      if (hostHasCurrentOwner(nextHost) && hostRef.current?.session.id === session.id)
        setQueuedInputError(
          i18n.t('composer.inputQueueSaveFailed', {
            ns: 'agentChat',
            reason: errorToMessage(error),
          }),
        );
    } finally {
      queuedInputSubmittingRef.current = false;
      setQueuedInputSubmitting(false);
    }
  }

  async function retryLastError() {
    if (running || !hostRef.current) return;
    await submitToRuntime('继续', { autoTitle: false, attachments: [] });
  }

  function reportRuntimeCleanupError(error: unknown): void {
    console.error('[locode-agent] runtime cleanup failed', error);
  }

  function traceRuntimeDisposal(
    nextHost: LocodeRuntimeHost,
    origin: LocodeRuntimeDisposalOrigin,
    changedKeys: string[] = [],
  ): void {
    const context = activeTraceContextRef.current;
    if (!context || context.hostInstanceId !== nextHost.runtimeIdentity.hostInstanceId) return;
    emitAgentTrace(nextHost.traceRecorder, {
      source: 'locode.bridge',
      level: 'info',
      category: 'run',
      name: 'locode.runtime.disposing',
      context,
      data: { origin, changedKeys, hostInstanceId: nextHost.runtimeIdentity.hostInstanceId },
    });
  }

  function disposeRuntimeHost(nextHost: LocodeRuntimeHost, origin: LocodeRuntimeDisposalOrigin) {
    return runtimeLifecycleRef.current.disposeHost(nextHost, () =>
      traceRuntimeDisposal(nextHost, origin),
    );
  }

  async function submitToRuntime(
    text: string,
    options: { autoTitle: boolean; attachments?: RuntimeAttachment[] },
  ) {
    const nextHost = hostRef.current;
    if (!nextHost || running || !hostHasCurrentOwner(nextHost)) return;
    if (
      applicationId &&
      (!modelReady ||
        nextHost.provider !== modelSelection.provider ||
        nextHost.model !== modelSelection.model)
    ) {
      return;
    }
    const finishConsumer = runtimeLifecycleRef.current.beginConsumer(nextHost);
    if (!finishConsumer) return;
    const scope = new LocodeSubmissionScope();
    submissionScopeRef.current = scope;
    stopRequestedRef.current = false;
    setRunning(true);
    try {
      const executionPolicy = consumeLocodeAgentExecutionPolicy(nextHost.session.id);
      return await consumeRuntimeSubmission(nextHost, text, {
        ...options,
        executionPolicy,
        scope,
      });
    } catch (error) {
      if (stopRequestedRef.current) {
        appendLocalSystemMessageToState(setTimelineItems, 'Run stopped', 'Interrupted by user.');
      } else {
        addRuntimeError('Run failed', error);
      }
    } finally {
      nextHost.specialty?.finish();
      finishConsumer();
      if (submissionScopeRef.current === scope) submissionScopeRef.current = undefined;
      setRunning(false);
      clearRunTimer();
      stopRequestedRef.current = false;
    }
  }

  async function consumeRuntimeSubmission(
    nextHost: LocodeRuntimeHost,
    text: string,
    options: {
      autoTitle: boolean;
      attachments?: RuntimeAttachment[];
      executionPolicy?: AgentExecutionPolicy;
      scope: LocodeSubmissionScope;
    },
  ) {
    const scope = options.scope;
    scope.assertActive();
    const structuredTask = composeTaskRef.current;
    composeTaskRef.current = undefined;
    const previous = [...timelineItems]
      .reverse()
      .find((item) => item.type === 'assistant' || item.type === 'user');
    nextHost.specialty?.begin(
      nextHost.session.id,
      textWithoutFileMentions(text, options.attachments ?? attachments, workspaceFilesRef.current),
      previous?.type === 'assistant' ? previous.text : '',
    );
    const { executionPolicy } = options;
    let inputAttachments = options.attachments ?? attachments;
    if (inputAttachments.length > 0) {
      const pruned = await scope.waitRead(
        pruneMissingWorkspaceAttachments(
          inputAttachments,
          workspaceFilesRef.current,
          nextHost.workspace,
        ),
      );
      scope.assertActive();
      inputAttachments = pruned.attachments;
      if (pruned.removed.length > 0) {
        if (options.attachments === undefined) {
          attachmentsRef.current = pruned.attachments;
          setAttachments(pruned.attachments);
        }
        notifyUnavailableWorkspaceFiles(describeRemovedWorkspaceAttachments(pruned.removed));
      }
    }
    if (options.attachments === undefined) {
      attachmentsRef.current = [];
      setAttachments([]);
    }
    const messageCreatedAt = Date.now();
    setTimelineItems((current) =>
      appendUserTimelineItem(current, text, inputAttachments, messageCreatedAt),
    );
    startRunTimer();
    const trace = createAgentTraceContext({
      sessionId: nextHost.session.id,
      rootSessionId: nextHost.session.id,
      agentId: 'main',
      clientBuildId: nextHost.runtimeIdentity.clientBuildId,
      hostInstanceId: nextHost.runtimeIdentity.hostInstanceId,
      pageWorkflowProtocolVersion: nextHost.runtimeIdentity.pageWorkflowProtocolVersion,
      toolRegistryFingerprint: nextHost.runtimeIdentity.toolRegistryFingerprint,
      level: traceLevel,
    });
    activeTraceContextRef.current = trace;
    setAgentDebugActiveTraceId(trace.traceId);
    selectAgentDebugTrace(trace.traceId, trace.runId);
    const migration: { prompt?: string; count: number } = await preparePageWorkflowMigration(
      nextHost,
      text,
      scope,
    ).catch((error) => {
      scope.assertActive();
      appendLocalSystemMessageToState(
        setTimelineItems,
        '旧页面任务迁移检查失败',
        `本轮仍可继续，但不会猜测或自动重试历史工作订单：${errorToMessage(error)}`,
      );
      return { count: 0 };
    });
    emitAgentTrace(nextHost.traceRecorder, {
      source: 'locode.bridge',
      level: 'info',
      category: 'run',
      name: 'locode.run.started',
      context: trace,
      data: {
        traceSchemaVersion: LOCODE_TRACE_SCHEMA_VERSION,
        clientBuildId: nextHost.runtimeIdentity.clientBuildId,
        hostInstanceId: nextHost.runtimeIdentity.hostInstanceId,
        pageWorkflowProtocolVersion: nextHost.runtimeIdentity.pageWorkflowProtocolVersion,
        toolRegistryFingerprint: nextHost.runtimeIdentity.toolRegistryFingerprint,
        subagentsEnabled,
        delegationMode: subagentsEnabled ? 'auto' : 'disabled',
        delegateToolAvailable: subagentsEnabled,
        migrationCandidateCount: migration.count,
      },
    });
    emitAgentTrace(nextHost.traceRecorder, {
      source: 'locode.page-workflow',
      level: 'info',
      category: 'subagent',
      name: 'page.delegate.decision',
      context: trace,
      data: {
        subagentsEnabled,
        delegateToolAvailable: subagentsEnabled,
        delegationMode: subagentsEnabled ? 'auto' : 'disabled',
        migrationCandidateCount: migration.count,
        decision: migration.count > 0 ? 'migration_required' : 'model_decides',
        clientBuildId: nextHost.runtimeIdentity.clientBuildId,
        hostInstanceId: nextHost.runtimeIdentity.hostInstanceId,
        pageWorkflowProtocolVersion: nextHost.runtimeIdentity.pageWorkflowProtocolVersion,
        toolRegistryFingerprint: nextHost.runtimeIdentity.toolRegistryFingerprint,
      },
    });
    scope.assertActive();
    if (options.autoTitle) void maybeGenerateSessionTitle(nextHost, text, modelSelection);
    const runtimeChatMode = appliedRuntimeConfig?.chatMode ?? chatMode;
    let runtimeEventObserved = false;
    let preflightFailed = false;
    try {
      const designPlanFilePath =
        runtimeChatMode === 'design'
          ? await ensureDesignPlanFilePath(nextHost, text, scope)
          : undefined;
      scope.assertActive();
      const baseLocodePrompt = buildLocodePrompt(
        text,
        optionsRef.current,
        pluginContextRef.current,
        undefined,
        runtimeChatMode,
        designPlanFilePath,
      );
      const locodePrompt = [
        baseLocodePrompt,
        structuredTask
          ? '<locode_structured_task>\n' +
            JSON.stringify(structuredTask) +
            '\n</locode_structured_task>'
          : '',
      ]
        .filter(Boolean)
        .join('\n\n');
      const inputText = migration.prompt ? `${migration.prompt}\n\n${locodePrompt}` : locodePrompt;
      const inputMetadata = {
        source: 'locode',
        chatMode: runtimeChatMode,
        clientBuildId: nextHost.runtimeIdentity.clientBuildId,
        hostInstanceId: nextHost.runtimeIdentity.hostInstanceId,
        pageWorkflowProtocolVersion: nextHost.runtimeIdentity.pageWorkflowProtocolVersion,
        toolRegistryFingerprint: nextHost.runtimeIdentity.toolRegistryFingerprint,
        pageWorkflowMigrationCount: migration.count,
        ...(structuredTask ? { structuredTask } : {}),
        ...(executionPolicy ? { executionPolicy } : {}),
      };
      const input =
        inputAttachments.length > 0
          ? {
              text: inputText,
              createdAt: messageCreatedAt,
              attachments: inputAttachments,
              metadata: inputMetadata,
              trace,
              ...(executionPolicy ? { executionPolicy } : {}),
            }
          : {
              text: inputText,
              createdAt: messageCreatedAt,
              metadata: inputMetadata,
              trace,
              ...(executionPolicy ? { executionPolicy } : {}),
            };
      scope.assertActive();
      for await (const event of nextHost.session.send(input)) {
        runtimeEventObserved = true;
        if (!hostHasCurrentOwner(nextHost)) break;
        addRuntimeEvent(event);
        if (event.type === 'file_write_stream') {
          await handleFileWriteStream(nextHost, event);
        }
        if (isWorkspaceChangeEvent(event)) {
          const streamingState =
            event.type === 'file_write_applied'
              ? streamingDocumentsRef.current.get(event.toolUseId)
              : undefined;
          const streamedMarkdownWrite = Boolean(
            event.type === 'file_write_applied' &&
            streamingState &&
            isMarkdownDocumentPath(event.filePath),
          );
          if (!streamedMarkdownWrite || streamingState?.transient) {
            await syncWorkspaceEventToEditor(nextHost, event);
          }
          await completeStreamingDocument(event);
          if (!streamedMarkdownWrite) {
            await refreshWorkspaceFiles(nextHost);
            optionsRef.current.refreshWorkspace?.();
          }
          if (!streamedMarkdownWrite || streamingState?.transient) {
            scheduleResourceOpen(event);
          }
        }
      }
    } catch (error) {
      if (!runtimeEventObserved && !scope.signal.aborted) {
        preflightFailed = await scope
          .waitRead(recordPreflightFailure(nextHost, trace, error, messageCreatedAt), 15_000)
          .catch(() => true);
      }
      if (!hostHasCurrentOwner(nextHost)) return;
      if (stopRequestedRef.current) {
        appendLocalSystemMessageToState(setTimelineItems, 'Run stopped', 'Interrupted by user.');
      } else {
        addRuntimeError('Run failed', error);
      }
    } finally {
      const canApply = () => !scope.signal.aborted && submissionScopeRef.current === scope;
      try {
        await scope.waitRead(resetStreamingDocuments(), 15_000);
        if (hostHasCurrentOwner(nextHost) && canApply()) {
          await scope.waitRead(
            Promise.all([
              refreshAttachmentHistory(nextHost, canApply),
              refreshSessions(nextHost, canApply),
              refreshQueuedUserInputs(nextHost, canApply),
              refreshAgentDebug(nextHost, undefined, undefined, canApply),
            ]),
            15_000,
          );
        }
      } catch {
        if (!stopRequestedRef.current && hostHasCurrentOwner(nextHost)) {
          appendLocalSystemMessageToState(
            setTimelineItems,
            '视图刷新未完成',
            '运行后的视图刷新超时。已保留原会话和工件回执，可刷新页面后继续核对。',
          );
        }
      }
    }
    return preflightFailed ? { attachments: inputAttachments } : undefined;
  }

  async function recordPreflightFailure(
    nextHost: LocodeRuntimeHost,
    trace: ReturnType<typeof createAgentTraceContext>,
    error: unknown,
    startedAt: number,
  ): Promise<boolean> {
    try {
      const ownsSubmission = () =>
        hostRef.current === nextHost &&
        hostHasCurrentOwner(nextHost) &&
        trace.sessionId === nextHost.session.id;
      if (trace.level === 'off' || nextHost.traceRecorder.getLevel() === 'off' || !ownsSubmission())
        return false;
      await nextHost.traceRecorder.flush();
      const engineEvents = await Promise.all(
        ['core.runtime', 'pi-runtime'].map((source) =>
          nextHost.traceRecorder.listEvents({
            traceId: trace.traceId,
            runId: trace.runId,
            sessionId: nextHost.session.id,
            source,
            includeDetail: false,
            limit: 1,
          }),
        ),
      );
      // An engine that already entered its run owns all subsequent terminal outcomes.
      if (
        !ownsSubmission() ||
        nextHost.traceRecorder.getLevel() === 'off' ||
        engineEvents.some((events) => events.length > 0)
      )
        return false;
      emitAgentTrace(nextHost.traceRecorder, {
        source: 'locode.bridge',
        level: 'error',
        category: 'run',
        name: 'locode.run.preflight_failed',
        context: trace,
        durationMs: Math.max(0, Date.now() - startedAt),
        data: {
          phase: 'preflight',
          engineId: nextHost.engineId,
          stopReason: 'error',
          errors: [errorToMessage(error)],
        },
        error: error instanceof Error ? error : { message: errorToMessage(error) },
      });
      await nextHost.traceRecorder.flush();
      return true;
    } catch {
      // Diagnostics must not replace the original error or infer an unobserved run state.
      return false;
    }
  }

  function hostHasCurrentOwner(nextHost: LocodeRuntimeHost): boolean {
    return (
      nextHost.userCode === optionsRef.current.getLocodeContext?.()?.userCode &&
      nextHost.projectId === optionsRef.current.getProjectId()
    );
  }

  function handleAgentDebugCommand(command: LocodeAgentDebugCommand): void {
    if (typeof command === 'object') {
      armLocodeAgentExecutionPolicy(
        command,
        hostRef.current?.session.id,
        running,
        hostRef.current?.session.engineId,
      );
      return;
    }
    if (command === 'open') {
      bus.publish({ type: 'chat.debug.open' });
      return;
    }
    if (command === 'toggle-capture') {
      bus.publish({
        type: 'chat.debug.level',
        level: traceLevel === 'off' ? 'metadata' : 'off',
      });
      return;
    }
    if (command === 'toggle-detailed') {
      bus.publish({
        type: 'chat.debug.level',
        level: traceLevel === 'detailed' ? 'metadata' : 'detailed',
      });
      return;
    }
    if (command === 'toggle-console') {
      bus.publish({ type: 'chat.debug.consoleMirror', enabled: !traceConsoleMirror });
      return;
    }
    if (command === 'export') {
      bus.publish({
        type: 'chat.debug.export',
        traceId: agentDebugSelectedTraceId ?? agentDebugActiveTraceId,
      });
      return;
    }
    if (
      command === 'clear' &&
      window.confirm(
        i18n.t(agentDebugSelectedTraceId ? 'debug.clearCurrentConfirm' : 'debug.clearAllConfirm', {
          ns: 'agentChat',
        }),
      )
    ) {
      bus.publish({ type: 'chat.debug.clear', traceId: agentDebugSelectedTraceId });
    }
  }

  async function exportAgentTrace(traceId = agentDebugSelectedTraceId ?? agentDebugActiveTraceId) {
    if (agentDebugExportingRef.current) return;
    const nextHost = hostRef.current;
    if (!nextHost || !traceId || !hostHasCurrentOwner(nextHost)) {
      setAgentDebugWarning('尚无可导出的 Trace。');
      return;
    }
    agentDebugExportingRef.current = true;
    setAgentDebugExporting(true);
    try {
      const { sessionsByTrace } = await readOwnedTraceRuns(
        nextHost,
        visibleSessionIds.current.get(nextHost),
        traceId,
      );
      const sessionId = sessionsByTrace.get(traceId);
      const session = sessionId ? await nextHost.db.sessions.get(sessionId) : undefined;
      if (hostRef.current !== nextHost || !hostHasCurrentOwner(nextHost)) return;
      if (!session || session.metadata?.locodeProjectId !== nextHost.projectId) {
        setAgentDebugWarning(i18n.t('debug.traceUnavailable', { ns: 'agentChat' }));
        return;
      }
      await resolveLocodeSessionResearchOwner(nextHost.userCode, session);
      if (hostRef.current !== nextHost || !hostHasCurrentOwner(nextHost)) return;
      const result = await nextHost.traceRecorder.exportTrace(traceId, {
        includeDetail: true,
        session: session.messages,
      });
      if (hostRef.current !== nextHost || !hostHasCurrentOwner(nextHost)) return;
      downloadBlob(result.blob, result.fileName);
      setAgentDebugWarning(
        result.warnings.length
          ? result.warnings.join('\n')
          : i18n.t('debug.exportReady', { ns: 'agentChat' }),
      );
    } catch (error) {
      if (hostRef.current === nextHost)
        setAgentDebugWarning(`Trace 导出失败：${errorToMessage(error)}`);
    } finally {
      agentDebugExportingRef.current = false;
      setAgentDebugExporting(false);
    }
  }

  async function clearAgentTrace(traceId?: string): Promise<void> {
    const nextHost = hostRef.current;
    if (!nextHost || !hostHasCurrentOwner(nextHost)) return;
    const isCurrent = () => hostRef.current === nextHost && hostHasCurrentOwner(nextHost);
    setAgentDebugLoading(true);
    try {
      const { sessionsByTrace } = await readOwnedTraceRuns(
        nextHost,
        visibleSessionIds.current.get(nextHost),
        traceId,
      );
      if (!isCurrent()) return;
      const activeTraceId = activeTraceContextRef.current?.traceId;
      const runningTraceId = submissionScopeRef.current ? activeTraceId : undefined;
      if (runningTraceId) {
        sessionsByTrace.delete(runningTraceId);
        if (traceId === runningTraceId) {
          setAgentDebugWarning(i18n.t('debug.clearRunningTrace', { ns: 'agentChat' }));
          return;
        }
      }
      if (traceId && !sessionsByTrace.has(traceId)) {
        setAgentDebugWarning(i18n.t('debug.traceUnavailable', { ns: 'agentChat' }));
        return;
      }
      let sidecarWarning: string | undefined;
      for (const id of sessionsByTrace.keys()) {
        if (!isCurrent()) return;
        await nextHost.traceRecorder.clear({
          projectId: nextHost.projectId,
          traceId: id,
          includeAiRequests: true,
        });
        if (!isCurrent()) return;
        if (activeTraceContextRef.current?.traceId === id) {
          activeTraceContextRef.current = undefined;
          setAgentDebugActiveTraceId(undefined);
        }
        if (agentDebugSelectionRef.current.traceId === id) selectAgentDebugTrace();
        try {
          const response = await fetch(
            resolveAgentApiPath(`/api/agent-traces/${encodeURIComponent(id)}`),
            { method: 'DELETE' },
          );
          if (!response.ok) {
            let failure = `HTTP ${response.status}`;
            try {
              const payload = (await response.json()) as { code?: unknown; error?: unknown };
              const details = [payload.code, payload.error]
                .filter((value): value is string => typeof value === 'string' && value.length > 0)
                .join(': ');
              if (details) failure = `${failure} ${details}`;
            } catch {
              // The HTTP status remains enough to explain that sidecar cleanup failed.
            }
            sidecarWarning = `浏览器本地 Trace 已清理，但 sidecar 清理失败（${failure}），服务端 JSONL 可能仍有残留。`;
          }
        } catch (error) {
          sidecarWarning = `浏览器本地 Trace 已清理，但无法连接 sidecar 完成清理（${errorToMessage(error)}），服务端 JSONL 可能仍有残留。`;
        }
      }
      if (!isCurrent()) return;
      await refreshAgentDebug(nextHost);
      if (isCurrent() && sidecarWarning) {
        setAgentDebugWarning((current) =>
          current ? `${current}\n${sidecarWarning}` : sidecarWarning,
        );
      }
    } catch (error) {
      if (isCurrent()) setAgentDebugWarning(`Trace 清理失败：${errorToMessage(error)}`);
    } finally {
      if (isCurrent()) setAgentDebugLoading(false);
    }
  }

  function addRuntimeEvent(event: AgentStreamEvent) {
    if (event.type === 'user_input_status') {
      const nextHost = hostRef.current;
      if (
        !nextHost ||
        event.sessionId !== nextHost.session.id ||
        event.engineId !== nextHost.engineId ||
        !hostHasCurrentOwner(nextHost)
      )
        return;
      setQueuedInputs((current) => mergeQueuedUserInputs(current, [event]));
      setQueuedInputError(undefined);
    }
    if (event.type === 'file_write_stream' && !event.complete) {
      return;
    }
    setRawEvents((current) => appendRuntimeEvents(current, [event]));
    const permissionEvent = unwrapPermissionEvent(event);
    if (!permissionEvent || event.type === 'subagent_event') {
      setTimelineItems((current) => reduceTimelineEvent(current, event));
    }
    // Current Max/Mini sessions expose subscribeSubagents(). Persist its
    // authoritative snapshots once; streamed events still feed the transcript,
    // raw-event view and permission queue without a second IndexedDB write.
    const run =
      event.type === 'subagent_event'
        ? subagentRunsRef.current.find((item) => item.agentId === event.agentId)
        : undefined;
    applyRuntimePermissionEvent(event, run ? permissionRunIdentity(run) : undefined);
  }

  function applyRuntimePermissionEvent(
    event: AgentStreamEvent | undefined,
    runIdentity?: PermissionRunIdentity,
  ) {
    const permissionEvent = unwrapPermissionEvent(event, runIdentity);
    if (!permissionEvent) return;
    if (
      permissionEvent.type === 'permission_request' &&
      reconcilePendingPermissions([], permissionEvent, permissionTombstones()).length === 0
    ) {
      return;
    }
    applyPermissionEvent(permissionEvent);
  }

  function applyPermissionEvent(event: RuntimePermissionEvent) {
    const queued = syncPermissionQueue(event);
    if (event.type === 'permission_request' && !queued.changed) return;
    setTimelineItems((current) => reduceTimelineEvent(current, queued.event));
  }

  function syncPermissionQueue(event: RuntimePermissionEvent): {
    changed: boolean;
    event: RuntimePermissionEvent;
  } {
    const current = pendingPermissionsRef.current;
    const blockedRootTimer = hasBlockingRootPermission(current);
    if (event.type === 'permission_resolved') {
      rememberPermissionTombstone(closedPermissionRequestIdsRef.current, event.requestId);
    }
    const next = reconcilePendingPermissions(current, event, permissionTombstones());
    const queuedEvent =
      event.type === 'permission_request'
        ? (next.find((request) => request.requestId === event.requestId) ?? event)
        : event;
    if (next === current) return { changed: false, event: queuedEvent };
    pendingPermissionsRef.current = next;
    setPendingPermissions(next);
    const blocksRootTimer = hasBlockingRootPermission(next);
    if (!blockedRootTimer && blocksRootTimer) pauseRunTimer();
    if (blockedRootTimer && !blocksRootTimer) resumeRunTimer();
    return { changed: true, event: queuedEvent };
  }

  function clearPendingPermissions() {
    const blockedRootTimer = hasBlockingRootPermission(pendingPermissionsRef.current);
    pendingPermissionsRef.current = [];
    setPendingPermissions([]);
    if (blockedRootTimer) resumeRunTimer();
  }

  function finalizePendingPermissionsForRun(runId: string, decision: PermissionDecision) {
    finalizePendingPermissionsForRuns(new Set([runId]), decision);
  }

  function finalizePendingPermissionsForRuns(
    runIds: ReadonlySet<string>,
    decision: PermissionDecision,
  ) {
    if (runIds.size === 0) return;
    for (const runId of runIds) {
      rememberPermissionTombstone(terminalPermissionRunIdsRef.current, runId);
    }
    const current = pendingPermissionsRef.current;
    const blockedRootTimer = hasBlockingRootPermission(current);
    const { remaining, removed } = partitionPendingPermissionsByRunIds(current, runIds);
    for (const request of removed) {
      rememberPermissionTombstone(closedPermissionRequestIdsRef.current, request.requestId);
    }
    if (remaining !== current) {
      pendingPermissionsRef.current = remaining;
      setPendingPermissions(remaining);
      if (blockedRootTimer && !hasBlockingRootPermission(remaining)) resumeRunTimer();
    }
    setTimelineItems((items) => resolvePendingTimelinePermissionsForRuns(items, runIds, decision));
  }

  function permissionTombstones() {
    return {
      closedRequestIds: closedPermissionRequestIdsRef.current,
      terminalRunIds: terminalPermissionRunIdsRef.current,
    };
  }

  function hasBlockingRootPermission(requests: PermissionRequestEvent[]): boolean {
    return requests.some(
      (request) =>
        !request.displayName &&
        !subagentRunsRef.current.some((run) => request.runId && run.runId === request.runId),
    );
  }

  function addRuntimeError(title: string, error: unknown) {
    addRuntimeEvent({
      type: 'runtime_error',
      message: `${title}: ${errorToMessage(error)}`,
      error: serializeError(error),
    });
  }

  async function resolvePermission(
    requestId: string,
    decision: PermissionDecision,
    options: { allowAll?: boolean } = {},
  ) {
    const nextHost = hostRef.current;
    const pendingPermission = pendingPermissionsRef.current.find(
      (request) => request.requestId === requestId,
    );
    if (!nextHost || !pendingPermission) return;
    if (options.allowAll && decision.behavior === 'allow') {
      allowedPermissionScopesRef.current.add(permissionScopeForTool(pendingPermission.toolName));
    }
    await nextHost.session.resolvePermission(pendingPermission.requestId, decision);
    setTimelineItems((current) =>
      decision
        ? resolveTimelinePermission(current, pendingPermission.requestId, decision)
        : current,
    );
    syncPermissionQueue({ type: 'permission_resolved', requestId, decision });
  }

  function scheduleResourceOpen(event: AgentStreamEvent) {
    let pending: PendingResourceOpen;
    if (event.type === 'file_write_applied' || event.type === 'file_edit_applied') {
      pending = {
        kind: 'file',
        operation: 'write',
        path: event.filePath,
      };
    } else if (event.type === 'file_move_applied') {
      pending = {
        kind: event.sourceIsDirectory ? 'directory' : 'file',
        operation: 'move',
        path: event.destinationPath,
        previousPath: event.sourcePath,
      };
    } else if (event.type === 'directory_create_applied') {
      pending = {
        kind: 'directory',
        operation: 'mkdir',
        path: event.path,
      };
    } else {
      return;
    }
    enqueuePendingResourceOpen(pendingResourceOpenQueueRef.current, pending);
    if (pendingResourceOpenTimerRef.current !== undefined) {
      clearTimeout(pendingResourceOpenTimerRef.current);
    }
    pendingResourceOpenTimerRef.current = setTimeout(() => {
      pendingResourceOpenTimerRef.current = undefined;
      void flushPendingResourceOpen();
    }, 150);
  }

  async function flushPendingResourceOpen() {
    const pending = drainPendingResourceOpens(pendingResourceOpenQueueRef.current);
    if (pending.length === 0) return;
    const task = pendingResourceOpenFlushRef.current.then(() =>
      processPendingResourceOpenBatch(pending, openPendingResource),
    );
    pendingResourceOpenFlushRef.current = task.catch(() => undefined);
    await task;
  }

  async function openPendingResource(pending: PendingResourceOpen) {
    const commands = pluginContextRef.current.commands;
    const nextHost = hostRef.current;
    let fileId: string | undefined;
    let activityResult: unknown;
    try {
      fileId =
        pending.kind === 'file' ? await nextHost?.workspace.nodeIdForPath(pending.path) : undefined;
      activityResult = await commands?.execute?.('mcpActivity.ingestWorkspaceChange', {
        operation: pending.operation,
        path: pending.path,
        ...(pending.previousPath ? { previousPath: pending.previousPath } : {}),
        ...(fileId ? { fileId } : {}),
      });
    } catch {
      // Older or non-Locode hosts do not expose the activity command. Keep the
      // existing direct-open behavior as the compatibility path in those hosts.
    }
    if (
      activityResult &&
      typeof activityResult === 'object' &&
      !Array.isArray(activityResult) &&
      (activityResult as { handled?: unknown }).handled === true
    ) {
      return;
    }
    if (pending.kind === 'file') {
      await commands?.execute?.('engine.openResource', {
        path: pending.path,
        preview: true,
        reveal: true,
      });
      return;
    }
    const nodeId = await nextHost?.workspace.nodeIdForPath(pending.path);
    if (nodeId) {
      await commands?.execute?.('files.revealNode', { nodeId });
    }
  }

  function stopCurrentRun() {
    const nextHost = hostRef.current;
    if (!nextHost || !running) return;
    stopRequestedRef.current = true;
    nextHost.specialty?.finish();
    submissionScopeRef.current?.stop();
    const context = activeTraceContextRef.current;
    const decision: PermissionDecision = {
      behavior: 'deny',
      message: 'Run was stopped before permission was resolved.',
    };
    const canceledRunIds = new Set(
      pendingPermissionsRef.current.flatMap((request) => (request.runId ? [request.runId] : [])),
    );
    for (const run of subagentRunsRef.current) {
      if (!isTerminalSubagentState(run.state)) canceledRunIds.add(run.runId);
    }
    if (context?.hostInstanceId === nextHost.runtimeIdentity.hostInstanceId)
      canceledRunIds.add(context.runId);
    finalizePendingPermissionsForRuns(canceledRunIds, decision);
    // Sparse root requests may have no run ID. Close their existing cards via
    // the same resolution projection; runtime interruption never grants them.
    for (const request of pendingPermissionsRef.current)
      applyPermissionEvent({ type: 'permission_resolved', requestId: request.requestId, decision });
    if (context && context.hostInstanceId === nextHost.runtimeIdentity.hostInstanceId) {
      emitAgentTrace(nextHost.traceRecorder, {
        source: 'locode.bridge',
        level: 'info',
        category: 'run',
        name: 'locode.run.stop.requested',
        context,
        data: { origin: 'user-stop' },
      });
    }
    nextHost.session.interrupt('Stopped by user.');
  }

  async function createNewSession(previousTitle?: string) {
    if (running) return;
    if (applicationId) retryModelOptions();
    const previousHost = hostRef.current;
    if (previousTitle && previousHost) {
      await renameSession(previousHost.session.id, previousTitle);
    }
    // Detach the old runtime before accepting another prompt. Clearing the
    // timeline alone leaves its transcript in the next model request.
    hostRef.current = undefined;
    setHost(undefined);
    setHostStatus('loading');
    await previousHost?.session.dispose();
    setPrompt('');
    attachmentsRef.current = [];
    setAttachments([]);
    setAttachmentHistory([]);
    composeTaskRef.current = undefined;
    allowedPermissionScopesRef.current.clear();
    setSessionTarget({
      projectId,
      userCode: nativeUserCode,
      resume: false,
      engineId: activeEngineId,
    });
    setTimelineItems([]);
    setRawEvents([]);
    setSubagentRuns([]);
    setSubagentThread(undefined);
    clearPendingPermissions();
    clearRunTimer();
  }

  async function renameSession(sessionId: string, title: string) {
    const nextHost = hostRef.current;
    if (!nextHost) return;
    const nextTitle = title.trim();
    await nextHost.db.updateSessionInfo(sessionId, {
      updatedAt: new Date().toISOString(),
      metadata: {
        [TITLE_METADATA_KEY]: nextTitle,
        [TITLE_SOURCE_METADATA_KEY]: 'manual',
      },
    });
    await refreshSessions(nextHost);
  }

  async function deleteSession(sessionId: string) {
    const nextHost = hostRef.current;
    if (!nextHost) return;
    const deletedSessionIds = await nextHost.db.deleteSessionTree(sessionId);
    for (const engineId of ['claude', 'pi'] as const) {
      for (const deletedId of deletedSessionIds) {
        forgetCurrentSession({ ...nextHost, engineId }, deletedId);
        forgetSessionModel({ ...nextHost, engineId }, deletedId);
      }
    }
    if (deletedSessionIds.includes(nextHost.session.id)) {
      await createNewSession();
      return;
    }
    await refreshSessions(nextHost);
  }

  async function clearSessionHistory() {
    const nextHost = hostRef.current;
    if (!nextHost) return;
    const sessionId = nextHost.session.id;
    await nextHost.db.sessions.update(nextHost.session.id, {
      updatedAt: new Date().toISOString(),
      messageCount: 0,
      messages: [],
    });
    setTimelineItems([]);
    setRawEvents([]);
    clearPendingPermissions();
    clearRunTimer();
    await refreshSessions(nextHost);
    setSessionTarget({
      projectId,
      userCode: nativeUserCode,
      sessionId,
      resume: false,
      engineId: nextHost.engineId,
    });
  }

  async function openWorkspaceFile(path: string) {
    const nextHost = hostRef.current;
    if (!nextHost) return;
    const fileId = await nextHost.workspace.fileIdForPath(path);
    if (!fileId) {
      appendLocalSystemMessageToState(
        setTimelineItems,
        'Open file failed',
        `File not found: ${path}`,
      );
      return;
    }
    await pluginContext.commands?.execute?.('tab.open', { fileId });
  }

  function applySessionModel(selection: ModelSelection) {
    const nextSelection = normalizeSelection(selection, modelOptions);
    if (!applicationId) {
      setModelSelection(nextSelection);
      return;
    }
    const current = hostRef.current;
    if (
      !current ||
      current.projectId !== projectId ||
      current.userCode !== nativeUserCode ||
      current.engineId !== activeEngineId ||
      !providerModels(modelOptions, selection.provider).includes(selection.model)
    )
      return;
    rememberSessionModel(modelScope, current.session.id, selection);
    setModelChoiceRevision((revision) => revision + 1);
  }

  function createCommandRunnerContext() {
    const nextHost = hostRef.current;
    return {
      host: nextHost,
      hostReady: Boolean(nextHost),
      hostStatus,
      sessionId: nextHost?.session.id,
      running,
      provider: modelSelection.provider,
      model: modelSelection.model,
      modelOptions,
      attachmentCount: attachments.length,
      workspaceFileCount: workspaceFiles.length,
      workspaceFiles,
      selectedFile: activeFilePath,
      editorDirty: Boolean(optionsRef.current.getActiveFile?.()?.isDirty),
      latestContextUsage,
      timelineItems,
      rawEvents,
      confirm: (message: string) => window.confirm(message),
      actions: {
        addUserMessage: (text: string, files?: RuntimeAttachment[]) =>
          setTimelineItems((current) => appendUserTimelineItem(current, text, files)),
        addLocalSystemMessage: (title: string, detail?: string) =>
          appendLocalSystemMessageToState(setTimelineItems, title, detail),
        addLocalContextUsage: (usage: LatestContextUsage) =>
          setTimelineItems((current) => appendLocalContextTimelineItem(current, usage)),
        addRuntimeEvent,
        startNewSession: createNewSession,
        applyModelSelection: applySessionModel,
        openModelSelector: () => setModelSelectorFocusToken((value) => value + 1),
        openFile: openWorkspaceFile,
      },
    };
  }

  const canSend = useMemo(() => {
    const text = prompt.trim();
    if (!text) return false;
    const parsed = parseWebCommand(text);
    if (parsed.type === 'message')
      return Boolean(
        host &&
        !queuedInputSubmitting &&
        modelReady &&
        (!applicationId ||
          (host.provider === modelSelection.provider && host.model === modelSelection.model)),
      );
    if (parsed.type === 'unknown') return true;
    if (parsed.definition.runPolicy === 'idle') return Boolean(host && !running);
    return true;
  }, [host, prompt, running, queuedInputSubmitting, applicationId, modelReady, modelSelection]);
  const contextUsage = latestContextUsage;
  const currentSessionTitle = host ? titleFromSessionId(host.session.id, sessions) : '';

  if (!projectId) {
    return (
      <AgentPanelPlaceholder
        title={i18n.t('bridge.title', { ns: 'agentChat' })}
        detail={i18n.t('bridge.projectRequired', { ns: 'agentChat' })}
      />
    );
  }

  return (
    <div className="locode-agent-panel">
      <ChatPanel
        bus={bus}
        headerActionsContainer={headerActionsContainer}
        workspaceRoot={host?.workspace.cwd()}
        showContextSummary={false}
        showEventCount={false}
        snapshot={{
          engineId: activeEngineId,
          engineOptions: [CLAUDE_AGENT_DESCRIPTOR, PI_AGENT_DESCRIPTOR]
            .filter(({ id }) => enabledAgentEngineSet.has(id))
            .map(({ id, label, description }) => ({ id, label, description })),
          capabilities:
            host?.runtime.capabilities ?? descriptorForAgentEngine(activeEngineId).capabilities,
          items: timelineItems,
          rawEvents,
          agentDebug: {
            openToken: agentDebugOpenToken,
            level: traceLevel,
            consoleMirror: traceConsoleMirror,
            activeTraceId: agentDebugActiveTraceId,
            selectedTraceId: agentDebugSelectedTraceId,
            selectedRunId: agentDebugSelectedRunId,
            runs: agentDebugRuns,
            events: agentDebugEvents,
            loading: agentDebugLoading,
            exporting: agentDebugExporting,
            warning: agentDebugWarning,
            mirror: agentDebugMirror,
            runtime: agentDebugRuntime,
          } satisfies AgentDebugSnapshot,
          pendingPermissions,
          running,
          runStartedAt,
          runElapsedOffsetMs,
          hostStatus,
          modelOptions,
          modelOptionsStatus,
          modelSelection,
          modelSelectorFocusToken,
          chatMode,
          subagentsEnabled,
          subagentSquad: {
            runs: subagentRuns,
            availableModels: providerModels(modelOptions, modelSelection.provider),
            primaryModel: modelSelection.model,
            previousRoleModels: previousSubagentRoleModels(
              subagentRoleModelsByEngine[activeEngineId],
            ),
            roleModels: normalizeSubagentRoleModels(
              subagentRoleModelsByEngine[activeEngineId],
              modelOptions,
              modelSelection,
            ),
            thread: subagentThread,
          },
          thinkingEnabled,
          thinkingEffort,
          prompt,
          canQueueUserInput: Boolean(host),
          userInputQueue: {
            pendingCount: queuedInputs.filter(
              (entry) =>
                entry.status === 'queued' &&
                entry.sessionId === host?.session.id &&
                entry.engineId === host?.engineId,
            ).length,
            submitting: queuedInputSubmitting,
            unconfirmedDraft: isUnconfirmedSupplement(prompt.trim()),
            error: queuedInputError,
          },
          attachments,
          atQuery: atMatch?.query,
          atSuggestions,
          commandQuery: commandMatch?.query,
          commandSuggestions,
          commandArgumentHint: getCommandArgumentHint(prompt),
          commandCompletion: commandMatch
            ? commandSuggestions.find((item) => !item.disabled)?.command
            : undefined,
          commandPaletteTitle: commandMatch
            ? commandSuggestions.find((item) => !item.disabled)?.command
            : undefined,
          statusItems: [
            descriptorForAgentEngine(activeEngineId).label,
            options.getProjectName?.() ?? projectId,
            i18n.t('bridge.fileCount', { ns: 'agentChat', count: workspaceFiles.length }),
            latestContextUsage ? (formatContextUsage(latestContextUsage).split('\n')[1] ?? '') : '',
          ].filter(Boolean),
          contextUsage,
          canSend,
          canRetryLastError: Boolean(host && !running),
          canClearSessionHistory:
            timelineItems.length > 0 && !running && !hasActiveSubagentRuns(subagentRuns),
          currentSessionId: host?.session.id,
          currentSessionTitle,
          sessions,
          canManageSessions: Boolean(host && !running && !hasActiveSubagentRuns(subagentRuns)),
        }}
        onRetryModelOptions={retryModelOptions}
        onOpenModelSettings={personalConnection ? () => setPersonalSettingsOpen(true) : undefined}
        headerTrailingActionSlot={options.headerTrailingActionSlot}
      />
      {personalSettingsOpen &&
        personalConnection &&
        personalIntegration?.renderSettings(personalConnection, () =>
          setPersonalSettingsOpen(false),
        )}
    </div>
  );
}

function AgentPanelPlaceholder({ title, detail }: { title: string; detail: string }) {
  useCurrentLocale();
  return (
    <div className="locode-agent-panel locode-agent-panel--placeholder">
      <div>
        <div className="locode-agent-panel__placeholder-title">{title}</div>
        <div className="locode-agent-panel__placeholder-detail">{detail}</div>
      </div>
    </div>
  );
}

function subagentPersistenceContext(host: LocodeRuntimeHost) {
  return {
    projectId: host.projectId,
    sessionId: host.session.id,
    rootSessionId: host.session.id,
    engineId: host.engineId,
    provider: host.provider,
    clientBuildId: host.runtimeIdentity.clientBuildId,
    hostInstanceId: host.runtimeIdentity.hostInstanceId,
    pageWorkflowProtocolVersion: host.runtimeIdentity.pageWorkflowProtocolVersion,
    toolRegistryFingerprint: host.runtimeIdentity.toolRegistryFingerprint,
  };
}

function normalizeSubagentRoleModels(
  value: Partial<Record<AgentSubagentRole, string>> | undefined,
  options: ModelOptions,
  selection: ModelSelection,
): Partial<Record<AgentSubagentRole, string>> {
  const availableModels = new Set(providerModels(options, selection.provider));
  const stored = projectSubagentRoleModels(value);
  return Object.fromEntries(
    Object.entries(stored).filter((entry): entry is [AgentSubagentRole, string] =>
      availableModels.has(entry[1]),
    ),
  );
}

function isTerminalSubagentState(state: AgentSubagentRunView['state']): boolean {
  return (
    state === 'completed' ||
    state === 'incomplete' ||
    state === 'failed' ||
    state === 'conflicted' ||
    state === 'canceled' ||
    state === 'interrupted'
  );
}

function permissionRunIdentity(run: {
  agentId: string;
  runId: string;
  displayName: string;
}): PermissionRunIdentity {
  return {
    agentId: run.agentId,
    runId: run.runId,
    displayName: run.displayName,
  };
}

function terminalPermissionDecision(state: AgentSubagentRunView['state']): PermissionDecision {
  return {
    behavior: 'deny',
    message:
      state === 'canceled' || state === 'interrupted'
        ? 'Sub-agent stopped before permission was resolved.'
        : 'Sub-agent ended before permission was resolved.',
  };
}

function rememberPermissionTombstone(target: Set<string>, id: string) {
  target.delete(id);
  target.add(id);
  while (target.size > 512) {
    const oldest = target.values().next().value;
    if (!oldest) break;
    target.delete(oldest);
  }
}

function hasActiveSubagentRuns(runs: AgentSubagentRunView[]): boolean {
  return runs.some((run) => !isTerminalSubagentState(run.state));
}

function subagentThreadMessageView(
  message: RuntimeMessage,
  index: number,
): NonNullable<AgentSubagentThreadView['messages']>[number] {
  return {
    id: message.id || `subagent-message-${index}`,
    role: message.role,
    text: message.content,
    createdAt:
      typeof message.metadata?.createdAt === 'string' ? message.metadata.createdAt : undefined,
  };
}

function normalizeAgentRuntimePreferences(
  value: AgentRuntimePreferences | undefined,
): AgentRuntimePreferences | undefined {
  if (!value || typeof value !== 'object') return undefined;
  return {
    ...(isAgentEngineId(value.activeEngineId) ? { activeEngineId: value.activeEngineId } : {}),
    ...(value.modelSelectionByEngine && typeof value.modelSelectionByEngine === 'object'
      ? {
          modelSelectionByEngine: {
            ...(value.modelSelectionByEngine.claude &&
            typeof value.modelSelectionByEngine.claude === 'object'
              ? { claude: value.modelSelectionByEngine.claude }
              : {}),
            ...(value.modelSelectionByEngine.pi &&
            typeof value.modelSelectionByEngine.pi === 'object'
              ? { pi: value.modelSelectionByEngine.pi }
              : {}),
          },
        }
      : {}),
    ...(value.modelSelection && typeof value.modelSelection === 'object'
      ? { modelSelection: value.modelSelection }
      : {}),
    ...(isChatMode(value.chatMode) ? { chatMode: value.chatMode } : {}),
    ...(typeof value.subagentsEnabled === 'boolean'
      ? { subagentsEnabled: value.subagentsEnabled }
      : {}),
    ...(value.subagentRoleModelsByEngine && typeof value.subagentRoleModelsByEngine === 'object'
      ? {
          subagentRoleModelsByEngine: {
            claude: retainSubagentRoleModels(value.subagentRoleModelsByEngine.claude),
            pi: retainSubagentRoleModels(value.subagentRoleModelsByEngine.pi),
          },
        }
      : {}),
    ...(typeof value.thinkingEnabled === 'boolean'
      ? { thinkingEnabled: value.thinkingEnabled }
      : {}),
    ...(isThinkingEffort(value.thinkingEffort) ? { thinkingEffort: value.thinkingEffort } : {}),
    ...(isAgentTraceLevel(value.traceLevel) ? { traceLevel: value.traceLevel } : {}),
    ...(typeof value.traceConsoleMirror === 'boolean'
      ? { traceConsoleMirror: value.traceConsoleMirror }
      : {}),
  };
}

function defaultAgentTraceLevel(): AgentTraceLevel {
  return import.meta.env?.DEV === true ? 'metadata' : 'off';
}

function isAgentTraceLevel(value: unknown): value is AgentTraceLevel {
  return value === 'off' || value === 'metadata' || value === 'detailed';
}

/** The root run binds a whole Trace, including child runs, to its saved conversation. */
async function readOwnedTraceRuns(
  host: LocodeRuntimeHost,
  visibleSessions: ReadonlySet<string> | undefined,
  traceId?: string,
) {
  const runs = await host.traceRecorder.listRuns({
    projectId: host.projectId,
    traceId,
    newestFirst: true,
  });
  const sessionsByTrace = new Map<string, string>();
  for (const run of runs) {
    const sessionId = run.rootSessionId ?? run.sessionId;
    if (run.runId === run.rootRunId && sessionId && visibleSessions?.has(sessionId)) {
      sessionsByTrace.set(run.traceId, sessionId);
    }
  }
  return { sessionsByTrace, runs: runs.filter((run) => sessionsByTrace.has(run.traceId)) };
}

function aggregateTraceRequestRecords(
  records: WebAiRequestLogRecord[],
): Map<string, WebAiRequestLogRecord> {
  const summaries = new Map<string, WebAiRequestLogRecord>();
  const ordered = [...records].sort(
    (left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt),
  );
  for (const record of ordered) {
    const key = record.runId
      ? `run:${record.runId}`
      : record.traceId
        ? `trace:${record.traceId}`
        : undefined;
    if (!key) continue;
    const current = summaries.get(key);
    if (!current) {
      summaries.set(key, { ...record });
      continue;
    }
    const firstTokenAt = [current.firstTokenAt, record.firstTokenAt]
      .filter((value): value is string => Boolean(value))
      .sort((left, right) => Date.parse(left) - Date.parse(right))[0];
    const startedAt =
      Date.parse(current.startedAt) <= Date.parse(record.startedAt)
        ? current.startedAt
        : record.startedAt;
    summaries.set(key, {
      ...current,
      ...record,
      id: current.id,
      startedAt,
      firstTokenAt,
      firstTokenLatencyMs: firstTokenAt
        ? Math.max(0, Date.parse(firstTokenAt) - Date.parse(startedAt))
        : undefined,
      durationMs: current.durationMs + record.durationMs,
      inputTokens: current.inputTokens + record.inputTokens,
      inputMissTokens: (current.inputMissTokens ?? 0) + (record.inputMissTokens ?? 0),
      outputTokens: current.outputTokens + record.outputTokens,
      inputCacheTokens: current.inputCacheTokens + record.inputCacheTokens,
      totalTokens: current.totalTokens + record.totalTokens,
      credits: current.credits + record.credits,
      inputMissCost: (current.inputMissCost ?? 0) + (record.inputMissCost ?? 0),
      inputCacheCost: (current.inputCacheCost ?? 0) + (record.inputCacheCost ?? 0),
      outputCost: (current.outputCost ?? 0) + (record.outputCost ?? 0),
      totalCost: (current.totalCost ?? 0) + (record.totalCost ?? 0),
    });
  }
  return summaries;
}

function traceRunView(
  record: WebAgentTraceRunRecord,
  request?: WebAiRequestLogRecord,
  subagent?: WebSubagentRunRecord,
): AgentTraceRunView {
  return {
    traceId: record.traceId,
    runId: record.runId,
    rootRunId: record.rootRunId,
    parentRunId: record.parentRunId,
    sessionId: record.sessionId,
    rootSessionId: record.rootSessionId,
    agentId: record.agentId,
    displayName: subagent?.displayName,
    role: subagent?.role,
    subagentState: subagent?.state,
    engineId: record.engineId ?? request?.engineId,
    provider: request?.provider,
    model: request?.model,
    durationMs: record.endedAt
      ? Math.max(0, Date.parse(record.endedAt) - Date.parse(record.startedAt))
      : undefined,
    modelDurationMs: request?.durationMs,
    firstTokenLatencyMs: request?.firstTokenLatencyMs,
    inputTokens: request?.inputTokens,
    outputTokens: request?.outputTokens,
    transportEnd: request?.transportEnd,
    protocolOutcome: request?.protocolOutcome,
    errorCode: request?.errorCode ?? record.errorCode,
    startedAt: record.startedAt,
    endedAt: record.endedAt,
    status: record.status === 'completed' ? 'success' : record.status,
  };
}

function traceEventView(record: WebAgentTraceEventRecord): AgentTraceEventView {
  const payload = isPlainRecord(record.data?.data) ? record.data.data : undefined;
  const error = isPlainRecord(record.data?.error) ? record.data.error : undefined;
  const outcome =
    stringField(payload, 'protocolOutcome') ??
    stringField(payload, 'stopReason') ??
    stringField(payload, 'status') ??
    stringField(error, 'code');
  return {
    eventId: record.id,
    traceId: record.traceId,
    runId: record.runId,
    parentRunId: record.parentRunId,
    timestamp: record.timestamp,
    source: record.source,
    sourceSequence: record.sourceSequence,
    level: record.level,
    type: record.event,
    phase: traceEventPhase(record.event),
    outcome,
    agentId: record.agentId,
    turnId: record.turnId,
    modelRequestId: record.modelRequestId,
    toolUseId: record.toolUseId,
    spanId: record.spanId,
    parentSpanId: record.parentSpanId,
    toolName: stringField(payload, 'toolName'),
    model: stringField(payload, 'model'),
    data: record.data,
  };
}

function dedupeTraceEventRecords(records: WebAgentTraceEventRecord[]): WebAgentTraceEventRecord[] {
  const bySequence = new Map<string, WebAgentTraceEventRecord>();
  for (const record of records) {
    const key = `${record.traceId}:${record.runId}:${record.source}:${record.sourceSequence}`;
    const current = bySequence.get(key);
    if (!current || (record.detail && !current.detail)) bySequence.set(key, record);
  }
  return [...bySequence.values()].sort(
    (left, right) =>
      Date.parse(left.timestamp) - Date.parse(right.timestamp) ||
      left.source.localeCompare(right.source) ||
      left.sourceSequence - right.sourceSequence,
  );
}

function traceEventPhase(value: string): AgentTraceEventView['phase'] {
  if (/(^|[._])start(ed)?$/i.test(value)) return 'start';
  if (/(^|[._])(complete(d)?|stop(ped)?|failed|error|incomplete|aborted)$/i.test(value)) {
    return 'end';
  }
  return 'progress';
}

function stringField(value: Record<string, unknown> | undefined, key: string): string | undefined {
  const candidate = value?.[key];
  return typeof candidate === 'string' ? candidate : undefined;
}

function stringRecord(value: unknown): Record<string, string> {
  if (!isPlainRecord(value)) return {};
  return Object.fromEntries(
    Object.entries(value).filter(
      (entry): entry is [string, string] => typeof entry[1] === 'string',
    ),
  );
}

function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 0);
}

function isThinkingEffort(value: unknown): value is ThinkingEffort {
  return value === 'low' || value === 'medium' || value === 'high';
}

function isChatMode(value: unknown): value is ChatModeOption {
  return value === 'assistant' || value === 'design';
}

function resolveEnabledAgentEngines(configured: AgentEngineId[] | undefined): AgentEngineId[] {
  const defaults: AgentEngineId[] = ['claude', 'pi'];
  const enabled = [...new Set<AgentEngineId>(configured?.filter(isAgentEngineId) ?? defaults)];
  return enabled.length > 0 ? enabled : ['claude'];
}

function appliedRuntimeConfigEquals(
  left: AppliedRuntimeConfig,
  right: AppliedRuntimeConfig,
): boolean {
  return (
    left.engineId === right.engineId &&
    left.modelSelection.provider === right.modelSelection.provider &&
    left.modelSelection.model === right.modelSelection.model &&
    left.chatMode === right.chatMode &&
    left.subagentsEnabled === right.subagentsEnabled &&
    subagentRoleModelsEqual(left.subagentRoleModels, right.subagentRoleModels) &&
    stringArraysEqual(left.subagentAvailableModels, right.subagentAvailableModels) &&
    left.thinkingEnabled === right.thinkingEnabled &&
    left.thinkingEffort === right.thinkingEffort
  );
}

export function runtimeHostConfigurationKey(
  projectId: string,
  config: AppliedRuntimeConfig,
  context?: ReturnType<typeof runtimeContextOptions>,
  apiFormat?: 'openai' | 'anthropic',
  userCode?: string,
): string {
  return JSON.stringify({
    clientBuildId: LOCODE_RUNTIME_IDENTITY_SEED.clientBuildId,
    runtimeModuleGeneration: LOCODE_RUNTIME_IDENTITY_SEED.runtimeModuleGeneration,
    pageWorkflowProtocolVersion: LOCODE_RUNTIME_IDENTITY_SEED.pageWorkflowProtocolVersion,
    projectId,
    userCode,
    engineId: config.engineId,
    provider: config.modelSelection.provider,
    model: config.modelSelection.model,
    chatMode: config.chatMode,
    subagentsEnabled: config.subagentsEnabled,
    subagentRoleModels: config.subagentRoleModels,
    subagentAvailableModels: config.subagentAvailableModels,
    thinkingEnabled: config.thinkingEnabled,
    thinkingEffort: config.thinkingEffort,
    context,
    apiFormat,
  });
}

function subagentRoleModelsEqual(
  left: Partial<Record<AgentSubagentRole, string>>,
  right: Partial<Record<AgentSubagentRole, string>>,
): boolean {
  return SUBAGENT_ROLES.every((role) => left[role] === right[role]);
}

function stringArraysEqual(left: string[], right: string[]): boolean {
  return left.length === right.length && left.every((value, index) => value === right[index]);
}

function resolveThinkingOptions(enabled: boolean, effort: ThinkingEffort): ThinkingRuntimeOptions {
  return enabled
    ? { mode: 'provider-blocks', enabled: true, effort }
    : { mode: 'none', enabled: false, type: 'disabled' };
}

export function runtimeContextOptions(options: ModelOptions, selection: ModelSelection) {
  const context = modelContextForSelection(options, selection);
  const windowTokens = positiveContextInteger(context?.contextWindowTokens);
  const outputReserveTokens = nonNegativeContextInteger(context?.outputReserveTokens) ?? 20_000;
  const maxInputTokens = windowTokens
    ? Math.max(1, windowTokens - outputReserveTokens)
    : DEFAULT_LOCODE_AGENT_MAX_INPUT_TOKENS;
  const compactBufferTokens =
    nonNegativeContextInteger(context?.autoCompactBufferTokens) ??
    DEFAULT_AUTO_COMPACT_BUFFER_TOKENS;
  const compactAt = Math.max(
    1,
    Math.min(Math.floor(maxInputTokens * 0.8), maxInputTokens - compactBufferTokens),
  );
  return {
    maxInputTokens,
    warnAt: Math.max(1, Math.min(Math.floor(maxInputTokens * 0.7), compactAt)),
    compactAt,
    blockAt: Math.max(compactAt, Math.floor(maxInputTokens * 0.98)),
    mode: 'compact' as const,
    compact: {
      summaryMode: 'model-first' as const,
      targetInputTokens: Math.max(1, Math.min(Math.floor(maxInputTokens * 0.6), compactAt - 1)),
    },
  };
}

function positiveContextInteger(value: number | undefined): number | undefined {
  const integer = nonNegativeContextInteger(value);
  return integer !== undefined && integer > 0 ? integer : undefined;
}

function nonNegativeContextInteger(value: number | undefined): number | undefined {
  return value !== undefined && Number.isFinite(value) && value >= 0
    ? Math.floor(value)
    : undefined;
}

export function buildLocodePrompt(
  userText: string,
  options: CreateLocodeAgentPluginOptions,
  pluginContext: PluginContext,
  databaseContext?: LocodeDatabaseAutoHydrateResult | undefined,
  chatMode: ChatModeOption = DEFAULT_CHAT_MODE,
  designPlanFilePath?: string | undefined,
): string {
  const locode = options.getLocodeContext?.();
  const activeFile = options.getActiveFile?.();
  const designMode = chatMode === 'design';
  const selectedDatabaseContext =
    isLocodeSelectedDatabaseContext(databaseContext) &&
    resolveLocodeDatabaseMcpActiveFile(activeFile, databaseContext)
      ? databaseContext
      : undefined;
  const databaseSelectionRequired =
    databaseContext && 'selectionRequired' in databaseContext ? databaseContext : undefined;
  const selectedNodeId = pluginContext.selection?.getSelectedNodeId?.();
  const selectedNode = pluginContext.selection?.getSelectedNode?.();
  const contextLines = [
    '<locode-context>',
    locode?.applicationId ? `applicationId: ${locode.applicationId}` : undefined,
    locode?.applicationName ? `applicationName: ${locode.applicationName}` : undefined,
    locode?.topUnit ? `topUnit: ${locode.topUnit}` : undefined,
    locode?.userCode ? `userCode: ${locode.userCode}` : undefined,
    locode?.userName ? `userName: ${locode.userName}` : undefined,
    options.getProjectName?.() ? `projectName: ${options.getProjectName?.()}` : undefined,
    activeFile?.fileId ? `activeFileId: ${activeFile.fileId}` : undefined,
    activeFile?.fileName ? `activeFileName: ${activeFile.fileName}` : undefined,
    activeFile?.filePath
      ? `activeFilePath: ${toWorkspaceRelativePath(activeFile.filePath)}`
      : undefined,
    activeFile?.docType ? `activeDocType: ${activeFile.docType}` : undefined,
    activeFile?.docType ? `activeFileDocType: ${activeFile.docType}` : undefined,
    LOCODE_WORKFLOW_PROMPT_HINT,
    isLocodeDatabaseActiveFile(activeFile) ? HIDDEN_DATABASE_CONTEXT_PROMPT_HINT : undefined,
    selectedDatabaseContext
      ? `selectedDatabaseTarget: ${JSON.stringify({
          resourceId: selectedDatabaseContext.resourceId,
          docId: selectedDatabaseContext.docId,
          fileId: selectedDatabaseContext.fileId,
          source: selectedDatabaseContext.selectionSource,
        })}`
      : undefined,
    databaseSelectionRequired
      ? `databaseSelectionRequired: ${JSON.stringify(databaseSelectionRequired)}`
      : undefined,
    databaseSelectionRequired
      ? "Database resourceId and tableDesign docId are independent choices. Use db_host get_selection for fresh candidates and select_targets for an explicit session choice or the current native plan's documented choices. Reuse a valid confirmed choice; do not ask the developer to retype known plan IDs. Multiple candidates or an invalid prior choice require clarification and permission; neither a default flag nor an active ER tab chooses a database. If the document status is create-required, stage one empty native document with mcp__locode_db__stage_design_document({name,moduleId,expectedNoDesignDocuments:true}), then use the original artifact commit and independently read that same docId. Never create another document after an unknown receipt, or duplicate existing shared tables to fill an ER. Continue read-only discovery and unrelated tasks."
      : undefined,
    selectedNodeId ? `selectedNodeId: ${selectedNodeId}` : undefined,
    selectedNode && typeof selectedNode === 'object' && 'type' in selectedNode
      ? `selectedNodeType: ${String((selectedNode as { type?: unknown }).type ?? '')}`
      : undefined,
    '</locode-context>',
  ].filter(Boolean);
  return [
    contextLines.join('\n'),
    designMode ? buildLocodeDesignModeInstructions(designPlanFilePath) : undefined,
    userText,
  ]
    .filter(Boolean)
    .join('\n\n');
}

function buildLocodeDesignModeInstructions(planFilePath?: string | undefined): string {
  return [
    '<locode-design-mode>',
    'mode: design',
    '本轮处于 Locode 计划模式。',
    planFilePath ? `planFilePath: ${planFilePath}` : undefined,
    '必须只生成或更新 runtime 指定的该 Markdown 计划文档；允许文件树中的总体或子目录局部计划。',
    '禁止生成实现代码，禁止修改源码、JSON、配置、页面、接口、菜单、数据库草稿或任何后台资源。',
    '禁止调用会写后台状态的工具，包括字典创建/更新、菜单同步、元数据同步、建表、保存草稿、发布表等；也不读取业务表样本。',
    '可以读取当前 Locode 上下文、工作区文件目录、相关页面/接口/菜单文件、隐藏 DB 上下文、菜单同步上下文，以及只读 SQL 预览。',
    '按开发意向、规模、行业、熟悉度、具体风险和需求确定程度裁剪 SOP，建议可调整或跳过。普通 Markdown 记录目标与边界、研发、审核和进度更新任务、完成条件、下一步与待决问题；由开发者自行完成或明确交给 ShenBi 执行，只展开本次相关工作。按需读取 skill://locode/references/sop-plan-guidance.md 与 skill://locode/assets/plan-template.md。',
    '不要输出可直接落地的代码片段；如需表达实现方式，只写接口契约、数据流或伪代码级说明。',
    '计划完成后调用 ExitPlanMode，通过 plan mode 的退出机制提交给用户确认。',
    '</locode-design-mode>',
  ]
    .filter(Boolean)
    .join('\n');
}

function titleFromSessionId(sessionId: string, sessions: ChatSessionSummary[]): string {
  return sessions.find((session) => session.sessionId === sessionId)?.title ?? '';
}

function titleFromSessionRecord(record: WebSessionRecord): string {
  const metadataTitle = record.metadata?.[TITLE_METADATA_KEY];
  return normalizeStoredSessionTitle(metadataTitle);
}

function trimTitle(value: string): string {
  const normalized = value.replace(/\s+/g, ' ').trim();
  return normalized.length > 42 ? `${normalized.slice(0, 39)}...` : normalized;
}

function normalizeStoredSessionTitle(value: unknown): string {
  if (typeof value !== 'string') return '';
  if (/^\s*<locode-context>/i.test(value) || /^session[_-]/i.test(value.trim())) return '';
  const withoutLocodeContext = value.replace(/<locode-context>[\s\S]*?<\/locode-context>/g, '');
  return trimTitle(withoutLocodeContext);
}

export function canRequestAutoSessionTitle(record: WebSessionRecord): boolean {
  if (sessionTitleSource(record) === 'manual') return false;
  if (normalizeStoredSessionTitle(record.metadata?.[TITLE_METADATA_KEY])) return false;
  return true;
}

export function canApplyAutoSessionTitle(record: WebSessionRecord, promptHash: string): boolean {
  if (sessionTitleSource(record) === 'manual') return false;
  if (normalizeStoredSessionTitle(record.metadata?.[TITLE_METADATA_KEY])) return false;
  return Boolean(promptHash);
}

function sessionTitleSource(record: WebSessionRecord): 'auto' | 'manual' | undefined {
  const value = record.metadata?.[TITLE_SOURCE_METADATA_KEY];
  return value === 'auto' || value === 'manual' ? value : undefined;
}

async function requestGeneratedSessionTitle(
  input: {
    prompt: string;
    provider?: string;
    model?: string;
    sessionId?: string;
  },
  applicationId?: string,
): Promise<string> {
  const token = applicationId ? readLocodeAccessToken() : undefined;
  const response = await fetch(
    resolveApplicationAgentApiPath('/api/agent/session/title', applicationId),
    {
      method: 'POST',
      headers: { 'content-type': 'application/json', ...(token ? { 'x-auth-token': token } : {}) },
      body: JSON.stringify(input),
    },
  );
  const payload = (await response.json().catch(() => ({}))) as {
    title?: unknown;
    error?: unknown;
  };
  if (!response.ok) {
    throw new Error(
      typeof payload.error === 'string'
        ? payload.error
        : `Session title request failed: ${response.status}`,
    );
  }
  return normalizeStoredSessionTitle(payload.title);
}

export function hashSessionTitlePrompt(value: string): string {
  const normalized = stripLocodeContext(value).replace(/\s+/g, ' ').trim();
  let hash = 0x811c9dc5;
  for (let index = 0; index < normalized.length; index += 1) {
    hash ^= normalized.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function stripLocodeContext(value: string): string {
  return value.replace(/<locode-context>[\s\S]*?<\/locode-context>/g, '').trim();
}

function normalizeStoredPlanFilePath(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function buildDesignPlanBaseName(input: {
  userPrompt: string;
  activeFileName?: string | undefined;
  activeFilePath?: string | undefined;
  applicationName?: string | undefined;
  projectName?: string | undefined;
}): string {
  const subject =
    extractDesignSubjectFromPrompt(input.userPrompt) ??
    extractNameSubject(input.activeFileName) ??
    extractNameSubject(input.activeFilePath) ??
    extractNameSubject(input.applicationName) ??
    extractNameSubject(input.projectName) ??
    '设计';
  return ensureDesignPlanSuffix(sanitizeDesignPlanSubject(subject));
}

function extractDesignSubjectFromPrompt(value: string): string | undefined {
  const source = stripLocodeContext(value).replace(/```[\s\S]*?```/g, ' ');
  const quoted = source.match(/[《「“"']([^《》「」“”"']{2,60})[》」”"']/);
  if (quoted?.[1]) {
    return sanitizeDesignPlanSubject(quoted[1]);
  }
  const firstSentence = source
    .split(/[\n\r。！？!?；;]/)[0]
    ?.replace(/\s+/g, ' ')
    .trim();
  if (!firstSentence) {
    return undefined;
  }
  const withoutLeadingVerb = firstSentence
    .replace(/^(请|帮我|帮忙|麻烦|需要|我要|我想|现在|先|给我|为我)\s*/u, '')
    .replace(/^(设计|开发|实现|新增|创建|搭建|生成|编写|规划|做|完成|改造|优化|调整)\s*/u, '')
    .replace(/^(一个|一下|一份|这个|该)\s*/u, '')
    .replace(/(的)?(开发)?(计划|方案|文档)$/u, '')
    .trim();
  return sanitizeDesignPlanSubject(withoutLeadingVerb);
}

function extractNameSubject(value: string | undefined): string | undefined {
  if (!value) {
    return undefined;
  }
  const fileName = value.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? value;
  return sanitizeDesignPlanSubject(
    fileName
      .replace(/\.(?:page|mobile|api|flow|db|dict|menu)\.json$/i, '')
      .replace(/\.(?:md|markdown|json)$/i, '')
      .replace(/^PLAN[_\-\s]*/i, ''),
  );
}

function sanitizeDesignPlanSubject(value: string | undefined): string | undefined {
  const normalized = value
    // eslint-disable-next-line no-control-regex -- File names cannot contain control characters.
    ?.replace(/[<>:"/\\|?*\x00-\x1F]/g, '_')
    .replace(/[#*_`~[\](){}]/g, '')
    .replace(/\s+/g, '')
    .replace(/[._\-\s]+$/g, '')
    .replace(/^[._\-\s]+/g, '')
    .trim();
  if (!normalized) {
    return undefined;
  }
  return Array.from(normalized).slice(0, DESIGN_PLAN_FILE_NAME_MAX_LENGTH).join('');
}

function ensureDesignPlanSuffix(subject: string | undefined): string {
  const value = subject || '设计';
  if (/(开发|实施|设计)计划$/u.test(value)) {
    return value;
  }
  if (/开发$/u.test(value)) {
    return `${value}计划`;
  }
  return `${value}开发计划`;
}

function isAgentRuntimeWorkspacePath(path: string | undefined): boolean {
  const normalized = toWorkspaceRelativePath(path ?? '');
  return normalized === '.agent-runtime' || normalized.startsWith('.agent-runtime/');
}

function appendLocalSystemMessageToState(
  setItems: React.Dispatch<React.SetStateAction<TimelineItem[]>>,
  title: string,
  detail?: string,
) {
  setItems((current) => appendLocalSystemTimelineItem(current, title, detail));
}

function isWorkspaceChangeEvent(event: AgentStreamEvent): boolean {
  return (
    event.type === 'file_edit_applied' ||
    event.type === 'file_write_applied' ||
    event.type === 'file_delete_applied' ||
    event.type === 'file_move_applied' ||
    event.type === 'directory_create_applied'
  );
}

function isMarkdownDocumentPath(path: string): boolean {
  return /\.(?:md|markdown)$/i.test(path.trim());
}

function streamingDocumentFileName(path: string): string {
  const fileName = path.replace(/\\/g, '/').split('/').filter(Boolean).at(-1) ?? 'Markdown';
  return fileName.replace(/\.(?:md|markdown)$/i, '') || fileName;
}

function streamingDocumentFileId(path: string): string {
  return `stream:${hashPath(path)}`;
}

function hashPath(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(36);
}

function isPlainRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function serializeError(error: unknown): Record<string, unknown> {
  if (error instanceof Error) {
    return {
      name: error.name,
      message: error.message,
      stack: error.stack,
    };
  }
  return { message: errorToMessage(error), value: error };
}

function errorToMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
