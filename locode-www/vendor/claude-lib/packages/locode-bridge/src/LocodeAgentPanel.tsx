import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  AgentTraceLevel,
  AgentStreamEvent,
  PermissionDecision,
  RuntimeAttachment,
  RuntimeMessage,
  SubagentRun,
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
import type { PluginContext } from '@shenbi/editor-plugin-api';
import {
  ChatPanel,
  appendLocalContextTimelineItem,
  appendLocalSystemTimelineItem,
  appendUserTimelineItem,
  applyCommandSuggestionText,
  buildAtSuggestions,
  buildCommandSuggestions,
  createRuntimeEventRecord,
  createWebUiEventBus,
  findAtMention,
  findCommandMatch,
  formatContextUsage,
  getCommandArgumentHint,
  getLatestContextUsage,
  insertAtMention,
  modelContextForSelection,
  normalizeModelOptions,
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
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  LOCODE_DB_READ_TABLE_DATA_TOOL_NAME,
  LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME,
  LOCODE_DICTIONARY_CREATE_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_DICTIONARY_UPDATE_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
  LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
  LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
  LOCODE_FLOW_LIST_LOGS_TOOL_NAME,
  LOCODE_GATEWAY_RUN_TOOL_NAME,
  LOCODE_APPLICATION_MAP_GET_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_BEGIN_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_CONTROL_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_GET_TOOL_NAME,
  LOCODE_APPLICATION_MAP_PLAN_STAGE_TOOL_NAME,
  LOCODE_APPLICATION_MAP_STAGE_TOOL_NAME,
  LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME,
  LOCODE_ID_GENERATE_TOOL_NAME,
  LocodeArtifactService,
} from '@local/claude-code-agent-locode-mcp/browser';
import {
  createLocodeWorkspaceAdapter,
  type LocodeWorkspaceAdapter,
  type LocodeWorkspaceChange,
} from './locodeWorkspaceAdapter.js';
import { LatestWorkspaceRefresh } from './workspaceRefresh.js';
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
import { resolveAgentApiPath } from './agentApi.js';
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
import {
  controlActiveApplicationMapPlan,
  settleActiveApplicationMapPlanRun,
  setActiveApplicationMapPlanRunInterrupt,
  setActiveApplicationMapPlanRunResume,
  setActiveApplicationMapPlanService,
} from './applicationMapPlanBridge.js';
import {
  LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME,
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  LOCODE_DB_PUBLISH_TABLE_TOOL_NAME,
  LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME,
  LOCODE_DB_SYNC_METADATA_TOOL_NAME,
} from './locodeDatabaseMcpTools.js';
import {
  LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
  LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME,
} from './locodeMenuMcpTools.js';
import {
  LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME,
  type LocodeSavedTestCaseRunInput,
} from './locodeTestRuntimeTools.js';
import {
  autoHydrateLocodeDatabaseContext,
  isLocodeDatabaseActiveFile,
  resolveLocodeDatabaseMcpActiveFile,
  type LocodeAutoHydratedDatabaseContext,
} from './locodeDatabaseAutoHydrate.js';
import { MobileAgentPairingControl } from './MobileAgentPairingControl.js';
import type { MobileAgentSnapshot } from './mobileRemoteTypes.js';
import {
  describeRemovedWorkspaceAttachments,
  filterKnownExistingWorkspaceAttachments,
  filterWorkspaceAttachmentHistory,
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
  isLocodeAgentDebugCommand,
  type LocodeAgentDebugCommand,
} from './agentDebugCommands.js';
import { subagentRunView } from './subagentRunView.js';
import {
  isConfirmedDictionaryWrite,
  publishConfirmedDictionaryWriteRefresh,
} from './dictionaryWriteRefresh.js';

const DEFAULT_MODEL_OPTIONS = normalizeModelOptions({});
const TITLE_METADATA_KEY = 'locodeAgentTitle';
const TITLE_SOURCE_METADATA_KEY = 'locodeAgentTitleSource';
const TITLE_PROMPT_HASH_METADATA_KEY = 'locodeAgentTitlePromptHash';
const PLAN_FILE_PATH_METADATA_KEY = 'locodeAgentPlanFilePath';
const SUBAGENT_ROLES: AgentSubagentRole[] = [
  'explore',
  'review',
  'test',
  'writer',
  'plan',
  'general-purpose',
];
const SESSION_TITLE_ENDPOINT = resolveAgentApiPath('/api/agent/session/title');
const HIDDEN_DATABASE_CONTEXT_PROMPT_HINT =
  'activeFileDbContext: DB resource or hidden DB AI context; read by activeFilePath or activeFileId even if workspace listings omit hidden DB files';
const DATABASE_METADATA_TOOL_PROMPT_HINT =
  `dbMetadataTools: use ${LOCODE_DB_LIST_RESOURCES_TOOL_NAME} and ` +
  `${LOCODE_DB_READ_CONTEXT_TOOL_NAME} before generating APIs/pages that depend on tables, ` +
  `${LOCODE_DB_READ_TABLE_DATA_TOOL_NAME} only for small sample validation, ` +
  `${LOCODE_DB_UPDATE_METADATA_COLUMNS_TOOL_NAME} to preview and then explicitly confirm metadata field behavior changes, ` +
  `${LOCODE_DB_CREATE_DRAFT_TABLE_TOOL_NAME} for new ER draft tables, ` +
  `${LOCODE_DB_SAVE_DRAFT_TABLE_COLUMNS_TOOL_NAME} to save draft columns, ` +
  `${LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME} before publishing SQL, ` +
  `${LOCODE_DB_PUBLISH_TABLE_TOOL_NAME} to publish confirmed drafts, and ` +
  `${LOCODE_DB_SYNC_METADATA_TOOL_NAME} only for physical_only metadata sync`;
const MENU_SYNC_TOOL_PROMPT_HINT =
  `menuSyncTools: in live backend mode, use ${LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME} before ` +
  `menu changes and ${LOCODE_MENU_SYNC_GENERATED_MENUS_TOOL_NAME} to sync ModuleInfo/RolePower; ` +
  'do not write a .menu.json file for live backend menus';
const DESIGN_DATABASE_CONTEXT_TOOL_PROMPT_HINT =
  `dbMetadataTools: design mode may read hidden DB context, use ` +
  `${LOCODE_DB_LIST_RESOURCES_TOOL_NAME}/${LOCODE_DB_READ_CONTEXT_TOOL_NAME}, and use ` +
  `${LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME} for SQL preview only; do not sync metadata, ` +
  'read table data samples, create drafts, save draft columns, or publish tables';
const DICTIONARY_TOOL_PROMPT_HINT =
  `dictionaryTools: use ${LOCODE_DICTIONARY_LIST_TOOL_NAME}/${LOCODE_DICTIONARY_READ_TOOL_NAME} ` +
  `to inspect catalogs and entries; use ${LOCODE_DICTIONARY_CREATE_TOOL_NAME}/` +
  `${LOCODE_DICTIONARY_UPDATE_TOOL_NAME} to preview changes first and write only after explicit confirmation`;
const DESIGN_DICTIONARY_TOOL_PROMPT_HINT =
  `dictionaryTools: design mode may use ${LOCODE_DICTIONARY_LIST_TOOL_NAME}/` +
  `${LOCODE_DICTIONARY_READ_TOOL_NAME} for read-only dictionary context; do not create or update dictionaries`;
const DESIGN_MENU_CONTEXT_TOOL_PROMPT_HINT =
  `menuContextTools: design mode may use ${LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME} to read live ` +
  'menu context only; do not sync generated menus or write backend menu resources';
const LOCODE_ARTIFACT_TOOL_PROMPT_HINT =
  `artifactTools: use ${LOCODE_CONTEXT_GET_TOOL_NAME}, ${LOCODE_FILE_SEARCH_TOOL_NAME}, and ` +
  `${LOCODE_FILE_READ_TOOL_NAME} to inspect existing page/api/flow drafts; use ` +
  `${LOCODE_ARTIFACT_VALIDATE_TOOL_NAME} and ${LOCODE_ARTIFACT_DIFF_TOOL_NAME} before ` +
  `${LOCODE_ARTIFACT_STAGE_TOOL_NAME}; only after confirmation use ${LOCODE_ARTIFACT_COMMIT_TOOL_NAME}; ` +
  `use ${LOCODE_GATEWAY_RUN_TOOL_NAME} for confirmed Gateway runtime validation, and ` +
  `${LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME}/${LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME}/` +
  `${LOCODE_FLOW_LIST_LOGS_TOOL_NAME} for workflow diagnosis`;
const LOCODE_APPLICATION_MAP_TOOL_PROMPT_HINT =
  `applicationMapTools: inspect the confirmed baseline with ${LOCODE_APPLICATION_MAP_GET_TOOL_NAME} ` +
  `before generating menus/pages/APIs; use ${LOCODE_APPLICATION_MAP_STAGE_TOOL_NAME} for review ` +
  `and only ${LOCODE_APPLICATION_MAP_COMMIT_TOOL_NAME} after explicit confirmation. Map commit ` +
  'updates the draft only and never confirms a baseline';
const APPLICATION_MAP_PLAN_EXECUTION_POLICY = {
  preloadSkills: ['locode-application-map'],
  allowedTools: [
    'ListAttachments',
    'ReadAttachment',
    'SearchAttachments',
    'ReadSkillResource',
    LOCODE_CONTEXT_GET_TOOL_NAME,
    LOCODE_APPLICATION_MAP_GET_TOOL_NAME,
    LOCODE_ID_GENERATE_TOOL_NAME,
    LOCODE_APPLICATION_MAP_PLAN_BEGIN_TOOL_NAME,
    LOCODE_APPLICATION_MAP_PLAN_GET_TOOL_NAME,
    LOCODE_APPLICATION_MAP_PLAN_APPLY_PATCH_TOOL_NAME,
    LOCODE_APPLICATION_MAP_PLAN_CONTROL_TOOL_NAME,
    LOCODE_APPLICATION_MAP_PLAN_STAGE_TOOL_NAME,
  ],
} as const;
const LOCODE_TEST_GENERATION_PROMPT_HINT =
  'testCaseGeneration: for API tests cover static structure, normal request, request parameter ' +
  'placement, list/detail response shape, negative parameter validation, and write lifecycle with ' +
  'AI_TEST cleanup; for page tests cover static structure, visibility, query/reset, table ' +
  'pagination/sorting, modal/drawer, form validation/submission, delete confirmation, and Gateway ' +
  'payload. Save page behavior cases with concrete locators, values for fill/select/check, and ' +
  'expected data for key assertions';
const LOCODE_TEST_RUN_PROMPT_HINT =
  `testRunWorkflow: after saving Locode API/page test cases, inspect the returned testRun; ` +
  `if failures remain, read the related page/API and failure details, fix the draft, then call ` +
  `${LOCODE_TEST_RUN_SAVED_TEST_CASES_TOOL_NAME} to rerun saved cases. Continue repair/rerun for ` +
  `最多 3 轮, then report any remaining failures explicitly instead of stopping silently`;
const TEST_CENTER_RUN_TARGETS_COMMAND_ID = 'testCenter.runTargets';
const DEFAULT_CHAT_MODE: LocodeChatMode = 'assistant';
const DEFAULT_THINKING_EFFORT = 'medium';
const AGENT_PREFERENCES_NAMESPACE = 'ai-agents';
const AGENT_RUNTIME_PREFERENCES_KEY = 'runtime-preferences';
const LOCODE_AGENT_MAX_INPUT_TOKENS = 200_000;
const DEFAULT_AUTO_COMPACT_BUFFER_TOKENS = 13_000;
const DOCUMENT_STREAM_FLUSH_INTERVAL_MS = 800;
const DOCUMENT_STREAM_MAX_STALE_MS = 2400;
const DOCUMENT_STREAM_MIN_DELTA_CHARS = 96;
const DESIGN_PLAN_FILE_NAME_MAX_LENGTH = 64;

type ThinkingEffort = 'low' | 'medium' | 'high';

interface ImportMetaWithOptionalLocodeEnv extends ImportMeta {
  env?: {
    DEV?: boolean;
    VITE_LOCODE_API_PREFIX?: string;
  };
}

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

function warnAgentDatabaseAutoHydrate(message: string, details: Record<string, unknown>): void {
  if (typeof console === 'undefined') return;
  console.warn(`[LocodeAgentDatabaseAutoHydrate] ${message}`, details);
}

function isLocodePersistenceDebugEnabled(): boolean {
  if (typeof localStorage === 'undefined') return false;
  try {
    return localStorage.getItem('locode.persistenceDebug') === '1';
  } catch {
    return false;
  }
}

function readLocodeAccessToken(): string | undefined {
  if (typeof localStorage === 'undefined') return undefined;
  try {
    const cache = JSON.parse(localStorage.getItem('locode2_store') || '{}') as {
      accessToken?: unknown;
    };
    return typeof cache.accessToken === 'string' && cache.accessToken.trim()
      ? cache.accessToken.trim()
      : undefined;
  } catch {
    return undefined;
  }
}

function resolveBrowserLocodeApiPrefix(): string {
  const configuredPrefix = (import.meta as ImportMetaWithOptionalLocodeEnv).env
    ?.VITE_LOCODE_API_PREFIX;
  if (configuredPrefix?.trim()) {
    return configuredPrefix.trim();
  }
  if (typeof window === 'undefined') {
    return '/apis/locode';
  }
  const hostname = window.location.hostname;
  const devHost = hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '::1';
  return devHost ? '/apis/locode' : '/locode2/api';
}

interface AgentRuntimePreferences {
  activeEngineId?: AgentEngineId;
  modelSelectionByEngine?: Partial<Record<AgentEngineId, Partial<ModelSelection>>>;
  /** Legacy single-engine preference retained for migration. */
  modelSelection?: Partial<ModelSelection>;
  chatMode?: ChatModeOption;
  subagentsEnabled?: boolean;
  subagentRoleModelsByEngine?: Partial<
    Record<AgentEngineId, Partial<Record<AgentSubagentRole, string>>>
  >;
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
  fileType: 'md';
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
}

export function LocodeAgentPanel({ options, pluginContext }: LocodeAgentPanelProps) {
  const bus = useMemo(() => createWebUiEventBus(), []);
  const stageRepository = useMemo(() => new IndexedDbStageRepository(), []);
  const projectId = options.getProjectId();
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
  const hostCacheRef = useRef<
    Map<AgentEngineId, { configurationKey: string; host: LocodeRuntimeHost }>
  >(new Map());
  const hostInitializationGenerationRef = useRef(0);
  const hostCacheProjectIdRef = useRef<string | undefined>(projectId);
  const stopRequestedRef = useRef(false);
  const runActiveStartedAtRef = useRef<number | undefined>(undefined);
  const runElapsedOffsetMsRef = useRef(0);
  const pendingTitleRequestsRef = useRef<Set<string>>(new Set());
  const pendingResourceOpenQueueRef = useRef<Map<string, PendingResourceOpen>>(new Map());
  const pendingResourceOpenFlushRef = useRef<Promise<void>>(Promise.resolve());
  const pendingResourceOpenTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const workspaceChangeRefreshTimerRef = useRef<ReturnType<typeof setTimeout> | undefined>(
    undefined,
  );
  const autoHydratedDatabaseContextRef = useRef<LocodeAutoHydratedDatabaseContext | undefined>(
    undefined,
  );
  const autoHydratedDatabaseProjectRef = useRef<string | undefined>(undefined);
  const autoHydratingDatabaseProjectRef = useRef<string | undefined>(undefined);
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
  const [modelOptions, setModelOptions] = useState<ModelOptions>(DEFAULT_MODEL_OPTIONS);
  const [modelOptionsLoaded, setModelOptionsLoaded] = useState(false);
  const [preferencesLoaded, setPreferencesLoaded] = useState(false);
  const [runtimePreferencesReady, setRuntimePreferencesReady] = useState(false);
  const [storedPreferences, setStoredPreferences] = useState<AgentRuntimePreferences>();
  const [appliedRuntimeConfig, setAppliedRuntimeConfig] = useState<AppliedRuntimeConfig>();
  const [activeEngineId, setActiveEngineId] = useState<AgentEngineId>(defaultAgentEngineId);
  const [modelSelectionByEngine, setModelSelectionByEngine] = useState<
    Record<AgentEngineId, ModelSelection>
  >(() => {
    const selection = normalizeSelection({}, DEFAULT_MODEL_OPTIONS);
    return { claude: selection, pi: selection };
  });
  const [modelSelection, setModelSelection] = useState<ModelSelection>(() =>
    normalizeSelection({}, DEFAULT_MODEL_OPTIONS),
  );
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
  const [agentDebugRuns, setAgentDebugRuns] = useState<AgentTraceRunView[]>([]);
  const [agentDebugEvents, setAgentDebugEvents] = useState<AgentTraceEventView[]>([]);
  const [agentDebugSelectedTraceId, setAgentDebugSelectedTraceId] = useState<string>();
  const [agentDebugSelectedRunId, setAgentDebugSelectedRunId] = useState<string>();
  const [agentDebugActiveTraceId, setAgentDebugActiveTraceId] = useState<string>();
  const [agentDebugLoading, setAgentDebugLoading] = useState(false);
  const [agentDebugWarning, setAgentDebugWarning] = useState<string>();
  const [agentDebugMirror, setAgentDebugMirror] =
    useState<NonNullable<AgentDebugSnapshot['mirror']>>();
  const [agentDebugRuntime, setAgentDebugRuntime] =
    useState<NonNullable<AgentDebugSnapshot['runtime']>>();
  const [prompt, setPrompt] = useState('');
  const [composeTask, setComposeTask] = useState<LocodeAgentComposeRequest>();
  const composeTaskRef = useRef<LocodeAgentComposeRequest | undefined>(undefined);
  const lastStructuredTaskRef = useRef<LocodeAgentComposeRequest | undefined>(undefined);
  const [attachments, setAttachments] = useState<RuntimeAttachment[]>([]);
  const [attachmentHistory, setAttachmentHistory] = useState<WebAttachmentRecord[]>([]);
  const [workspaceFiles, setWorkspaceFiles] = useState<
    Awaited<ReturnType<LocodeWorkspaceAdapter['listFiles']>>
  >([]);
  const attachmentsRef = useRef<RuntimeAttachment[]>([]);
  const workspaceFilesRef = useRef<Awaited<ReturnType<LocodeWorkspaceAdapter['listFiles']>>>([]);
  const workspaceFilesRefreshRef = useRef(new LatestWorkspaceRefresh());
  const [timelineItems, setTimelineItems] = useState<TimelineItem[]>([]);
  useEffect(
    () =>
      subscribeLocodeAgentCompose((request) => {
        composeTaskRef.current = request;
        setComposeTask(request);
        setPrompt(request.prompt);
        if (request.taskKind) {
          appendLocalSystemMessageToState(
            setTimelineItems,
            request.taskKind === 'application-map-plan' ? '网站地图规划任务' : '节点实现任务',
            [
              request.mode ? `模式：${request.mode}` : undefined,
              request.applicationMapRevision !== undefined
                ? `地图 revision：${request.applicationMapRevision}`
                : undefined,
              request.selectedNodeIds?.length
                ? `节点：${request.selectedNodeIds.join('、')}`
                : undefined,
              '任务已放入输入框，确认或补充要求后发送。',
            ]
              .filter(Boolean)
              .join('\n'),
          );
        }
      }),
    [],
  );
  const [rawEvents, setRawEvents] = useState<RuntimeEventRecord[]>([]);
  const [pendingPermissions, setPendingPermissions] = useState<PermissionRequestEvent[]>([]);
  const pendingPermissionsRef = useRef<PermissionRequestEvent[]>([]);
  const closedPermissionRequestIdsRef = useRef<Set<string>>(new Set());
  const terminalPermissionRunIdsRef = useRef<Set<string>>(new Set());
  const subagentRunsRef = useRef<AgentSubagentRunView[]>([]);
  const [running, setRunning] = useState(false);
  useEffect(() => {
    setActiveApplicationMapPlanRunResume(async (session) => {
      if (running || !hostRef.current) return;
      const previous = lastStructuredTaskRef.current;
      const resumedTask: LocodeAgentComposeRequest = {
        ...(previous?.taskKind === 'application-map-plan' ? previous : { prompt: '' }),
        prompt: [
          `继续已有网站地图方案 ${session.planId}，禁止重新 plan_begin。`,
          `先 plan_get 并从 activeNodeId=${session.activeNodeId ?? '无'}、proposalRevision=${session.proposalRevision} 继续。`,
          '严格逐节点 apply_patch；全部节点完成后执行 plan_stage。',
        ].join('\n'),
        taskKind: 'application-map-plan',
        mode: session.mode,
        applicationId: session.applicationId,
        applicationMapRevision: session.baseRevision,
        proposalRevision: session.proposalRevision,
        selectedNodeIds: session.activeNodeId ? [session.activeNodeId] : [],
        context: { ...(previous?.context ?? {}), planId: session.planId, resume: true },
      };
      composeTaskRef.current = resumedTask;
      lastStructuredTaskRef.current = resumedTask;
      await submitToRuntime('继续当前网站地图逐节点规划', {
        autoTitle: false,
        attachments: [],
      });
    });
    return () => setActiveApplicationMapPlanRunResume(undefined);
  }, [running]);
  const [runStartedAt, setRunStartedAt] = useState<number>();
  const [runElapsedOffsetMs, setRunElapsedOffsetMs] = useState(0);
  const [sessions, setSessions] = useState<ChatSessionSummary[]>([]);
  const [sessionTarget, setSessionTarget] = useState<{
    sessionId?: string;
    resume?: boolean;
    engineId?: AgentEngineId;
  }>({});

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

  useEffect(
    () => () => {
      hostInitializationGenerationRef.current += 1;
      const cachedHosts = [...hostCacheRef.current.values()];
      hostCacheRef.current.clear();
      for (const cached of cachedHosts) {
        void cached.host.session.dispose().finally(() => cached.host.dispose());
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
        void cached.host.session.dispose().finally(() => cached.host.dispose());
      }
      setHost(undefined);
      setAppliedRuntimeConfig((current) => (current ? { ...current } : current));
    };
    globalThis.addEventListener?.(LOCODE_RUNTIME_INVALIDATED_EVENT, invalidateRuntime);
    return () =>
      globalThis.removeEventListener?.(LOCODE_RUNTIME_INVALIDATED_EVENT, invalidateRuntime);
  }, []);

  useEffect(() => {
    if (!running || !host) return;
    const timer = window.setInterval(() => {
      void refreshAgentDebug(host);
    }, 2_000);
    return () => window.clearInterval(timer);
  }, [host, running]);

  useEffect(() => {
    if (hostCacheProjectIdRef.current !== projectId) {
      hostInitializationGenerationRef.current += 1;
      const staleHosts = [...hostCacheRef.current.values()];
      hostCacheRef.current.clear();
      for (const cached of staleHosts) {
        void cached.host.session.dispose().finally(() => cached.host.dispose());
      }
      hostCacheProjectIdRef.current = projectId;
    }
    autoHydratedDatabaseContextRef.current = undefined;
    autoHydratedDatabaseProjectRef.current = undefined;
    autoHydratingDatabaseProjectRef.current = undefined;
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
    return () => adapter.dispose();
  }, [handleWorkspaceDidChange, options.vfs, projectId]);
  const workspace =
    workspaceState && workspaceState.projectId === projectId && workspaceState.vfs === options.vfs
      ? workspaceState.adapter
      : undefined;
  const activeWorkspaceRef = useRef(workspace);
  activeWorkspaceRef.current = workspace;

  const runSavedTestCasesThroughTestCenter = useCallback(
    async (input: LocodeSavedTestCaseRunInput) => {
      const targetIds = Array.from(
        new Set(
          input.targetIds
            .map((targetId) => targetId.trim())
            .filter((targetId) => targetId.length > 0),
        ),
      );
      if (targetIds.length === 0) {
        throw new Error('No test target ids provided.');
      }
      const execute = pluginContextRef.current.commands?.execute;
      if (!execute) {
        throw new Error('Locode command service is unavailable.');
      }
      return execute(TEST_CENTER_RUN_TARGETS_COMMAND_ID, {
        targetIds,
        activate: input.activate !== false,
        waitForCompletion: input.waitForCompletion !== false,
        timeoutMs: input.timeoutMs ?? 120_000,
      });
    },
    [],
  );

  const activeFilePath = useMemo(() => {
    const activeFile = options.getActiveFile?.();
    return activeFile?.filePath ?? activeFile?.fileName;
  }, [options]);

  const latestContextUsage = useMemo(
    () => getLatestContextUsage(timelineItems, rawEvents),
    [rawEvents, timelineItems],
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
    void loadModelOptions(resolveAgentApiPath('/api/agent/model/options'))
      .then((options) => {
        if (disposed) return;
        debugAgentPreferences('model options loaded', {
          projectId,
          defaultSelection: normalizeSelection({}, options),
          providerCount: options.providers.length,
        });
        setModelOptions(options);
        setModelOptionsLoaded(true);
      })
      .catch((error) => {
        if (disposed) return;
        warnAgentPreferences('model options load failed', { projectId, error });
        setModelOptionsLoaded(true);
        appendLocalSystemMessageToState(
          setTimelineItems,
          'Model options unavailable',
          errorToMessage(error),
        );
      });
    return () => {
      disposed = true;
    };
  }, []);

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
    const nextSubagentRoleModels: Record<
      AgentEngineId,
      Partial<Record<AgentSubagentRole, string>>
    > = {
      claude: normalizeSubagentRoleModels(
        storedPreferences?.subagentRoleModelsByEngine?.claude,
        modelOptions,
        nextSelections.claude,
      ),
      pi: normalizeSubagentRoleModels(
        storedPreferences?.subagentRoleModelsByEngine?.pi,
        modelOptions,
        nextSelections.pi,
      ),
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
        modelSelectionByEngine,
        modelSelection,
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
    setHostStatus('loading');
    setHost(undefined);
    clearPendingPermissions();
    setSubagentThread(undefined);
    setRunning(false);
    clearRunTimer();
    const configurationKey = runtimeHostConfigurationKey(projectId, appliedRuntimeConfig);
    const createHost = () =>
      createLocodeRuntimeHost({
        engineId: appliedRuntimeConfig.engineId,
        projectId,
        workspace,
        provider: appliedRuntimeConfig.modelSelection.provider,
        model: appliedRuntimeConfig.modelSelection.model,
        sessionId: sessionTarget.sessionId,
        resume:
          sessionTarget.engineId && sessionTarget.engineId !== appliedRuntimeConfig.engineId
            ? false
            : (sessionTarget.resume ?? true),
        chatMode: appliedRuntimeConfig.chatMode,
        subagentsEnabled: appliedRuntimeConfig.subagentsEnabled,
        subagentRoleModels: appliedRuntimeConfig.subagentRoleModels,
        subagentAvailableModels: appliedRuntimeConfig.subagentAvailableModels,
        thinking: resolveThinkingOptions(
          appliedRuntimeConfig.thinkingEnabled,
          appliedRuntimeConfig.thinkingEffort,
        ),
        context: runtimeContextOptions(modelOptions, appliedRuntimeConfig.modelSelection),
        locodeContext,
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
          getActiveFile: () =>
            resolveLocodeDatabaseMcpActiveFile(
              optionsRef.current.getActiveFile?.(),
              autoHydratedDatabaseContextRef.current,
            ),
          refreshWorkspace: async ({ fileId }) => {
            const refreshedDraft = await pluginContextRef.current.commands?.execute?.(
              'locode.database.openResourceDraft',
              {
                fileId,
                openTab: false,
              },
            );
            if (isDatabaseResourceDraftOpenResult(refreshedDraft)) {
              await pluginContextRef.current.commands?.execute?.('tab.reloadFromVfs', {
                fileId: refreshedDraft.fileId,
                content: refreshedDraft.document,
                source: 'agent',
                force: true,
              });
            }
            optionsRef.current.refreshWorkspace?.();
            await refreshWorkspaceFiles();
            return refreshedDraft;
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
          refreshWorkspace: async () => {
            optionsRef.current.refreshWorkspace?.();
            await refreshWorkspaceFiles();
          },
        },
        locodeArtifactService: locodeContext?.applicationId
          ? (() => {
              const service = new LocodeArtifactService({
                applicationId: locodeContext.applicationId,
                ...(locodeContext.moduleId ? { moduleId: locodeContext.moduleId } : {}),
                baseUrl:
                  typeof window !== 'undefined' && window.location?.origin
                    ? window.location.origin
                    : undefined,
                apiPrefix: resolveBrowserLocodeApiPrefix(),
                authToken: readLocodeAccessToken(),
                fetchImpl:
                  typeof window !== 'undefined' && typeof window.fetch === 'function'
                    ? window.fetch.bind(window)
                    : undefined,
                credentials: 'include',
                stageRepository,
                onApplicationMapPlanUpdate: async (session) => {
                  await pluginContextRef.current.commands?.execute?.(
                    'applicationMap.planSessionUpdated',
                    session,
                  );
                },
              });
              setActiveApplicationMapPlanService(service);
              void service.getApplicationMapPlan().then((result) => {
                if (!result.session) return;
                return pluginContextRef.current.commands?.execute?.(
                  'applicationMap.planSessionUpdated',
                  result.session,
                );
              });
              return service;
            })()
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
        runSavedTestCases: runSavedTestCasesThroughTestCenter,
        allowAllPermissions: (request) =>
          shouldAutoAllowPermission(allowedPermissionScopesRef.current, request),
        runtimeIdentity: createLocodeRuntimeIdentity(),
      });
    void (async () => {
      const previousHost = hostRef.current;
      if (previousHost) {
        await previousHost.session.dispose();
      }
      const cached = hostCacheRef.current.get(appliedRuntimeConfig.engineId);
      let nextHost: LocodeRuntimeHost;
      let createdRuntime = false;
      if (cached?.configurationKey === configurationKey) {
        const nextSession = await cached.host.createSession({
          sessionId: sessionTarget.sessionId,
          resume:
            sessionTarget.engineId && sessionTarget.engineId !== appliedRuntimeConfig.engineId
              ? false
              : (sessionTarget.resume ?? true),
        });
        nextHost = { ...cached.host, session: nextSession };
      } else {
        if (cached) {
          hostCacheRef.current.delete(appliedRuntimeConfig.engineId);
          await cached.host.session.dispose();
          await cached.host.dispose();
        }
        nextHost = await createHost();
        createdRuntime = true;
      }
      if (disposed || initializationGeneration !== hostInitializationGenerationRef.current) {
        await nextHost.session.dispose();
        if (createdRuntime) {
          await nextHost.dispose();
        }
        return;
      }
      hostCacheRef.current.set(appliedRuntimeConfig.engineId, {
        configurationKey,
        host: nextHost,
      });
      setHost(nextHost);
      setHostStatus('ready');
      await Promise.all([
        refreshWorkspaceFiles(nextHost),
        refreshAttachmentHistory(nextHost),
        refreshSessions(nextHost),
        restoreConversation(nextHost),
        refreshAgentDebug(nextHost),
      ]);
      void autoHydrateDefaultDatabaseContext(nextHost, projectId);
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
    projectId,
    runSavedTestCasesThroughTestCenter,
    runtimePreferencesReady,
    sessionTarget,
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
    void refreshSubagentRuns(host);
    const unsubscribe = host.session.subscribeSubagents((update) => {
      if (update.run.background) {
        setTimelineItems((current) =>
          reduceBackgroundSubagentRunUpdate(current, update.run, update.event),
        );
      }
      void persistSubagentRun(host, update.run).then((view) => {
        if (disposed || !view) return;
        setSubagentRuns((current) => upsertSubagentRunView(current, view));
      });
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
    };
  }, [host]);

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
    if (nextResult.removed.length === 0) return nextResult.attachments;
    attachmentsRef.current = nextResult.attachments;
    setAttachments(nextResult.attachments);
    if (options.notify !== false) {
      notifyRemovedWorkspaceAttachments(nextResult.removed);
    }
    return nextResult.attachments;
  }

  function pruneDeletedWorkspaceAttachments(path: string | undefined) {
    const result = pruneWorkspaceAttachmentsForDeletedPath(attachmentsRef.current, path);
    if (result.removed.length === 0) return;
    attachmentsRef.current = result.attachments;
    setAttachments(result.attachments);
    notifyRemovedWorkspaceAttachments(result.removed);
  }

  function notifyRemovedWorkspaceAttachments(removed: RuntimeAttachment[]) {
    const detail = describeRemovedWorkspaceAttachments(removed);
    appendLocalSystemMessageToState(setTimelineItems, '已移除不存在的上下文', detail || undefined);
  }

  async function autoHydrateDefaultDatabaseContext(
    nextHost: LocodeRuntimeHost,
    expectedProjectId: string,
  ) {
    try {
      const execute = pluginContextRef.current.commands?.execute;
      if (
        autoHydratedDatabaseProjectRef.current === expectedProjectId ||
        autoHydratingDatabaseProjectRef.current === expectedProjectId ||
        !execute
      ) {
        return;
      }
      autoHydratingDatabaseProjectRef.current = expectedProjectId;
      const databaseContext = await autoHydrateLocodeDatabaseContext({
        executeCommand: (commandId, payload) => execute(commandId, payload),
        getActiveFile: () => optionsRef.current.getActiveFile?.(),
        refreshWorkspace: () => optionsRef.current.refreshWorkspace?.(),
        refreshWorkspaceFiles: async () => {
          await refreshWorkspaceFiles(nextHost);
        },
      });
      if (
        databaseContext &&
        hostRef.current === nextHost &&
        optionsRef.current.getProjectId() === expectedProjectId
      ) {
        autoHydratedDatabaseContextRef.current = databaseContext;
        autoHydratedDatabaseProjectRef.current = expectedProjectId;
      }
    } catch (error) {
      warnAgentDatabaseAutoHydrate('default database context hydrate failed', {
        projectId: expectedProjectId,
        error,
      });
    } finally {
      if (autoHydratingDatabaseProjectRef.current === expectedProjectId) {
        autoHydratingDatabaseProjectRef.current = undefined;
      }
    }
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
      state = {
        toolUseId: event.toolUseId,
        filePath: event.filePath,
        fileId: actualFileId ?? streamingDocumentFileId(event.filePath),
        fileName: streamingDocumentFileName(event.filePath),
        fileType: 'md',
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
            fileType: state.fileType,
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

  async function refreshAttachmentHistory(nextHost = hostRef.current) {
    if (!nextHost) return;
    setAttachmentHistory(await listRuntimeAttachmentHistory(nextHost));
  }

  async function refreshSessions(nextHost = hostRef.current) {
    if (!nextHost) return;
    const records = await nextHost.db.sessions.toArray();
    setSessions(
      records
        .filter(
          (record) =>
            record.metadata?.locodeProjectId === nextHost.projectId &&
            record.visibility !== 'internal' &&
            enabledAgentEngineSet.has(record.engineId ?? 'claude'),
        )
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
    const liveRuns = nextHost.session.listSubagents();
    if (liveRuns.length > 0) {
      await Promise.all(liveRuns.map((run) => persistSubagentRun(nextHost, run)));
    }
    const records = await nextHost.subagentStore.list({
      projectId: nextHost.projectId,
      sessionId: nextHost.session.id,
      newestFirst: true,
      limit: 100,
    });
    setSubagentRuns(records.map(subagentRunView));
  }

  async function persistSubagentRun(
    nextHost: LocodeRuntimeHost,
    run: SubagentRun,
  ): Promise<AgentSubagentRunView | undefined> {
    try {
      const record = await nextHost.subagentStore.upsertSnapshot(run, {
        projectId: nextHost.projectId,
        sessionId: nextHost.session.id,
        rootSessionId: nextHost.session.id,
        engineId: nextHost.engineId,
        provider: nextHost.provider,
        clientBuildId: nextHost.runtimeIdentity.clientBuildId,
        hostInstanceId: nextHost.runtimeIdentity.hostInstanceId,
        pageWorkflowProtocolVersion: nextHost.runtimeIdentity.pageWorkflowProtocolVersion,
        toolRegistryFingerprint: nextHost.runtimeIdentity.toolRegistryFingerprint,
      });
      return subagentRunView(record);
    } catch (error) {
      console.warn('[agent-subagent-store] failed to persist run', error);
      return undefined;
    }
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

  async function refreshAgentDebug(
    nextHost = hostRef.current,
    requestedTraceId?: string,
    requestedRunId?: string,
  ): Promise<void> {
    if (!nextHost) return;
    setAgentDebugLoading(true);
    try {
      await nextHost.traceRecorder.flush();
      const records = await nextHost.traceRecorder.listRuns({
        projectId: nextHost.projectId,
        limit: 200,
        newestFirst: true,
      });
      const requestRecords = await nextHost.db.aiRequestLogs
        .where('projectId')
        .equals(nextHost.projectId)
        .toArray();
      const subagentRecords = await nextHost.subagentStore.list({
        projectId: nextHost.projectId,
        limit: 500,
      });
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
      const requestedRun = requestedRunId
        ? runs.find(
            (run) =>
              run.runId === requestedRunId &&
              (!requestedTraceId || run.traceId === requestedTraceId),
          )
        : undefined;
      const currentRun = agentDebugSelectedRunId
        ? runs.find((run) => run.runId === agentDebugSelectedRunId)
        : undefined;
      const preferredTraceId =
        requestedTraceId ??
        requestedRun?.traceId ??
        currentRun?.traceId ??
        agentDebugSelectedTraceId ??
        agentDebugActiveTraceId;
      const traceId =
        preferredTraceId && runs.some((run) => run.traceId === preferredTraceId)
          ? preferredTraceId
          : runs[0]?.traceId;
      const selectedRun =
        requestedRun ??
        (currentRun?.traceId === traceId ? currentRun : undefined) ??
        runs.find((run) => run.traceId === traceId && run.runId === run.rootRunId) ??
        runs.find((run) => run.traceId === traceId);
      let eventRecords: WebAgentTraceEventRecord[] = [];
      let totalEventRecords = 0;
      if (traceId) {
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
      setAgentDebugRuns(runs);
      setAgentDebugSelectedTraceId(traceId);
      setAgentDebugSelectedRunId(selectedRun?.runId);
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
      setAgentDebugWarning(`Trace 读取失败：${errorToMessage(error)}`);
    } finally {
      setAgentDebugLoading(false);
    }
  }

  async function restoreConversation(nextHost: LocodeRuntimeHost) {
    const messages = await nextHost.session.getMessages();
    setTimelineItems(transcriptToTimelineItems(messages));
    setRawEvents([]);
    clearPendingPermissions();
  }

  async function preparePageWorkflowMigration(
    nextHost: LocodeRuntimeHost,
    userText: string,
  ): Promise<{ prompt?: string; count: number }> {
    if (!subagentsEnabled || !isPageWorkflowContinuation(userText)) return { count: 0 };
    const [messages, sessionRecord, records] = await Promise.all([
      nextHost.session.getMessages(),
      nextHost.db.sessions.get(nextHost.session.id),
      nextHost.subagentStore.list({
        projectId: nextHost.projectId,
        sessionId: nextHost.session.id,
        includeTerminal: true,
        limit: 100,
      }),
    ]);
    const attempts = stringRecord(sessionRecord?.metadata?.pageWorkflowMigrationAttempts);
    const analysis = analyzeLegacyPageMigration({
      messages,
      subagentRuns: records,
      resumedProtocolVersion: nextHost.resumedPageWorkflowProtocolVersion,
      currentProtocolVersion: LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
      attempts,
    });
    const candidates = [];
    for (const candidate of analysis.candidates) {
      const resolved = await nextHost.workspace.resolvePath(
        candidate.targetPath,
        nextHost.workspace.cwd(),
      );
      const target = await nextHost.workspace.readTextWithMetadata(resolved).catch(() => undefined);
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
    const nextAttempts = { ...attempts };
    for (const candidate of candidates) nextAttempts[candidate.attemptKey] = now;
    await nextHost.db.sessions.update(nextHost.session.id, {
      metadata: {
        ...(sessionRecord?.metadata ?? {}),
        pageWorkflowMigrationAttempts: nextAttempts,
        pageWorkflowProtocolVersion: LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
      },
    });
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
      const title = await requestGeneratedSessionTitle({
        prompt: userPrompt,
        provider: selection.provider,
        model: selection.model,
      });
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
      await nextHost.db.sessions.update(sessionId, {
        updatedAt: new Date().toISOString(),
        metadata: {
          ...(latest.metadata ?? {}),
          [TITLE_METADATA_KEY]: title,
          [TITLE_SOURCE_METADATA_KEY]: 'auto',
          [TITLE_PROMPT_HASH_METADATA_KEY]: promptHash,
        },
      });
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
  ): Promise<string> {
    const sessionId = nextHost.session.id;
    const record = await nextHost.db.sessions.get(sessionId);
    const storedPath = normalizeStoredPlanFilePath(record?.metadata?.[PLAN_FILE_PATH_METADATA_KEY]);
    const targetPath = storedPath ?? (await resolveNewDesignPlanFilePath(nextHost, userPrompt));
    const resolvedPath = await nextHost.session.updatePlanFilePath(targetPath);
    nextHost.session.enterPlanMode();
    if (storedPath === resolvedPath) {
      return resolvedPath;
    }
    await nextHost.db.sessions.update(sessionId, {
      updatedAt: new Date().toISOString(),
      metadata: {
        ...(record?.metadata ?? {}),
        [PLAN_FILE_PATH_METADATA_KEY]: resolvedPath,
      },
    });
    await refreshSessions(nextHost);
    return resolvedPath;
  }

  async function resolveNewDesignPlanFilePath(
    nextHost: LocodeRuntimeHost,
    userPrompt: string,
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
    return await resolveUniqueRootMarkdownPath(nextHost, baseName);
  }

  async function resolveUniqueRootMarkdownPath(
    nextHost: LocodeRuntimeHost,
    baseName: string,
  ): Promise<string> {
    for (let index = 0; index < 100; index += 1) {
      const suffix = index === 0 ? '' : `_${index + 1}`;
      const path = `/${baseName}${suffix}.md`;
      const existing = await nextHost.workspace.readTextWithMetadata(path).catch(() => undefined);
      if (!existing?.exists) {
        return path;
      }
    }
    return `/${baseName}_${Date.now()}.md`;
  }

  async function handleWebUiEvent(event: WebUiEvent) {
    switch (event.type) {
      case 'chat.prompt.change':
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
          setSessionTarget({ engineId: event.engineId, resume: false });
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
          else delete nextRoleModels[event.role];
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
        await refreshAgentDebug();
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
    const nextAttachments = await runtimeAttachmentsFromFiles(files, source);
    setAttachments((current) => [...current, ...nextAttachments]);
  }

  function selectAtSuggestion(suggestion: AtSuggestion, match: AtMentionMatch) {
    setPrompt((current) => insertAtMention(current, match, suggestion.label));
    setAttachments((current) => [...current, suggestion.attachment]);
  }

  function selectCommandSuggestion(suggestion: CommandSuggestion, match: CommandMatch) {
    if (suggestion.disabled) return;
    setPrompt((current) => applyCommandSuggestionText(current, match, suggestion));
  }

  function completeCommand() {
    if (!commandMatch) return;
    const suggestion = commandSuggestions.find((item) => !item.disabled);
    if (suggestion) selectCommandSuggestion(suggestion, commandMatch);
  }

  async function sendPrompt() {
    await sendPromptText(prompt, { clearPrompt: true });
  }

  async function sendRemotePrompt(text: string) {
    await sendPromptText(text, { clearPrompt: false });
  }

  async function sendPromptText(textValue: string, options: { clearPrompt: boolean }) {
    const text = textValue.trim();
    if (!text) return;
    try {
      const command = parseWebCommand(text);
      if (command.type !== 'message') {
        if (options.clearPrompt) setPrompt('');
        const result = await runWebCommand(command, createCommandRunnerContext());
        if (result.type === 'runtime' || result.type === 'prompt') {
          await submitToRuntime(result.input, { autoTitle: false });
        }
        return;
      }
      if (options.clearPrompt) setPrompt('');
      await submitToRuntime(text, { autoTitle: true });
    } catch (error) {
      addRuntimeError('Send failed', error);
    }
  }

  async function retryLastError() {
    if (running || !hostRef.current) return;
    if (lastStructuredTaskRef.current?.taskKind === 'application-map-plan') {
      const resumed = await controlActiveApplicationMapPlan('resume').catch(() => undefined);
      if (resumed?.accepted) return;
      composeTaskRef.current = lastStructuredTaskRef.current;
    }
    await submitToRuntime('继续', { autoTitle: false, attachments: [] });
  }

  async function submitToRuntime(
    text: string,
    options: { autoTitle: boolean; attachments?: RuntimeAttachment[] },
  ) {
    const nextHost = hostRef.current;
    if (!nextHost || running) return;
    const structuredTask = composeTaskRef.current;
    if (structuredTask) lastStructuredTaskRef.current = structuredTask;
    composeTaskRef.current = undefined;
    setComposeTask(undefined);
    let inputAttachments = options.attachments ?? attachments;
    if (inputAttachments.length > 0) {
      const pruned = await pruneMissingWorkspaceAttachments(
        inputAttachments,
        workspaceFilesRef.current,
        nextHost.workspace,
      );
      if (pruned.removed.length > 0) {
        inputAttachments = pruned.attachments;
        if (options.attachments === undefined) {
          attachmentsRef.current = pruned.attachments;
          setAttachments(pruned.attachments);
        }
        notifyRemovedWorkspaceAttachments(pruned.removed);
      }
    }
    if (options.attachments === undefined) {
      attachmentsRef.current = [];
      setAttachments([]);
    }
    const messageCreatedAt = Date.now();
    setTimelineItems((current) => appendUserTimelineItem(current, text, inputAttachments, messageCreatedAt));
    setRunning(true);
    startRunTimer();
    stopRequestedRef.current = false;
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
    setAgentDebugSelectedTraceId(trace.traceId);
    const migration: { prompt?: string; count: number } = await preparePageWorkflowMigration(
      nextHost,
      text,
    ).catch((error) => {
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
    if (options.autoTitle) void maybeGenerateSessionTitle(nextHost, text, modelSelection);
    const runtimeChatMode = appliedRuntimeConfig?.chatMode ?? chatMode;
    const isApplicationMapPlanTask = structuredTask?.taskKind === 'application-map-plan';
    let applicationMapPlanRunError: string | undefined;
    if (isApplicationMapPlanTask) {
      setActiveApplicationMapPlanRunInterrupt((reason) => nextHost.session.interrupt(reason));
    }
    try {
      const designPlanFilePath =
        runtimeChatMode === 'design' ? await ensureDesignPlanFilePath(nextHost, text) : undefined;
      const baseLocodePrompt = buildLocodePrompt(
        text,
        optionsRef.current,
        pluginContextRef.current,
        autoHydratedDatabaseContextRef.current,
        runtimeChatMode,
        designPlanFilePath,
        nextHost.engineId,
      );
      const locodePrompt = structuredTask
        ? `${baseLocodePrompt}\n\n<locode_structured_task>\n${JSON.stringify(structuredTask)}\n</locode_structured_task>`
        : baseLocodePrompt;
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
      };
      const executionPolicy = isApplicationMapPlanTask
        ? {
            preloadSkills: [...APPLICATION_MAP_PLAN_EXECUTION_POLICY.preloadSkills],
            allowedTools: [...APPLICATION_MAP_PLAN_EXECUTION_POLICY.allowedTools],
          }
        : undefined;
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
      for await (const event of nextHost.session.send(input)) {
        addRuntimeEvent(event);
        if (event.type === 'runtime_error') applicationMapPlanRunError = event.message;
        if (event.type === 'result' && event.isError) {
          applicationMapPlanRunError = event.errors?.[0] ?? event.text;
        }
        if (isDesignExitPlanModeResult(runtimeChatMode, event)) {
          break;
        }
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
      applicationMapPlanRunError = errorToMessage(error);
      if (stopRequestedRef.current) {
        appendLocalSystemMessageToState(setTimelineItems, 'Run stopped', 'Interrupted by user.');
      } else {
        addRuntimeError('Run failed', error);
      }
    } finally {
      if (isApplicationMapPlanTask) {
        await settleActiveApplicationMapPlanRun({
          ...(applicationMapPlanRunError ? { error: applicationMapPlanRunError } : {}),
          manualPause: stopRequestedRef.current,
        }).catch(() => undefined);
        setActiveApplicationMapPlanRunInterrupt(undefined);
      }
      setRunning(false);
      clearRunTimer();
      stopRequestedRef.current = false;
      await resetStreamingDocuments();
      await refreshAttachmentHistory(nextHost);
      await refreshSessions(nextHost);
      await refreshAgentDebug(nextHost, trace.traceId);
    }
  }

  function handleAgentDebugCommand(command: LocodeAgentDebugCommand): void {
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
      window.confirm(agentDebugSelectedTraceId ? '清理当前 Trace？' : '清理全部本地 Trace？')
    ) {
      bus.publish({ type: 'chat.debug.clear', traceId: agentDebugSelectedTraceId });
    }
  }

  async function exportAgentTrace(traceId = agentDebugSelectedTraceId ?? agentDebugActiveTraceId) {
    const nextHost = hostRef.current;
    if (!nextHost || !traceId) {
      setAgentDebugWarning('尚无可导出的 Trace。');
      return;
    }
    setAgentDebugLoading(true);
    try {
      const rootRun =
        agentDebugRuns.find((run) => run.traceId === traceId && run.runId === run.rootRunId) ??
        agentDebugRuns.find((run) => run.traceId === traceId);
      const sessionId = rootRun?.rootSessionId ?? rootRun?.sessionId;
      const sessionRecord = sessionId ? await nextHost.db.sessions.get(sessionId) : undefined;
      const result = await nextHost.traceRecorder.exportTrace(traceId, {
        includeDetail: true,
        session: sessionRecord?.messages,
      });
      downloadBlob(result.blob, result.fileName);
      const warnings = [
        ...result.warnings,
        ...(!sessionId
          ? ['该 Trace 没有关联的会话 ID，导出包未包含 session.json 正文。']
          : !sessionRecord
            ? [`找不到 Trace 关联会话 ${sessionId}，导出包未包含会话正文。`]
            : []),
      ];
      setAgentDebugWarning(warnings.length ? warnings.join('\n') : undefined);
    } catch (error) {
      setAgentDebugWarning(`Trace 导出失败：${errorToMessage(error)}`);
    } finally {
      setAgentDebugLoading(false);
    }
  }

  async function clearAgentTrace(traceId?: string): Promise<void> {
    const nextHost = hostRef.current;
    if (!nextHost) return;
    setAgentDebugLoading(true);
    try {
      await nextHost.traceRecorder.clear({
        projectId: nextHost.projectId,
        ...(traceId ? { traceId } : {}),
        includeAiRequests: true,
      });
      let sidecarWarning: string | undefined;
      try {
        const response = await fetch(
          traceId
            ? resolveAgentApiPath(`/api/agent-traces/${encodeURIComponent(traceId)}`)
            : resolveAgentApiPath('/api/agent-traces'),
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
      if (traceId === agentDebugActiveTraceId) setAgentDebugActiveTraceId(undefined);
      setAgentDebugSelectedTraceId(undefined);
      setAgentDebugSelectedRunId(undefined);
      await refreshAgentDebug(nextHost);
      if (sidecarWarning) {
        setAgentDebugWarning((current) =>
          current ? `${current}\n${sidecarWarning}` : sidecarWarning,
        );
      }
    } catch (error) {
      setAgentDebugWarning(`Trace 清理失败：${errorToMessage(error)}`);
    } finally {
      setAgentDebugLoading(false);
    }
  }

  function addRuntimeEvent(event: AgentStreamEvent) {
    if (event.type === 'file_write_stream' && !event.complete) {
      return;
    }
    const record = createRuntimeEventRecord(event);
    setRawEvents((current) => [...current, record].slice(-300));
    const permissionEvent = unwrapPermissionEvent(event);
    if (!permissionEvent || event.type === 'subagent_event') {
      setTimelineItems((current) => reduceTimelineEvent(current, event));
    }
    if (
      event.type === 'subagent_start' ||
      event.type === 'subagent_event' ||
      event.type === 'subagent_result'
    ) {
      const nextHost = hostRef.current;
      const trace = activeTraceContextRef.current;
      if (nextHost) {
        void nextHost.subagentStore
          .recordStreamEvent(event, {
            projectId: nextHost.projectId,
            sessionId: nextHost.session.id,
            rootSessionId: nextHost.session.id,
            engineId: nextHost.engineId,
            provider: nextHost.provider,
            traceId: trace?.traceId,
            rootRunId: trace?.rootRunId,
            parentRunId: trace?.runId,
            clientBuildId: nextHost.runtimeIdentity.clientBuildId,
            hostInstanceId: nextHost.runtimeIdentity.hostInstanceId,
            pageWorkflowProtocolVersion: nextHost.runtimeIdentity.pageWorkflowProtocolVersion,
            toolRegistryFingerprint: nextHost.runtimeIdentity.toolRegistryFingerprint,
          })
          .then((next) => {
            if (!next) return;
            setSubagentRuns((current) => upsertSubagentRunView(current, subagentRunView(next)));
          });
      }
    }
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

  async function resolveRemotePermission(requestId: string, decision: PermissionDecision) {
    const pendingPermission = pendingPermissionsRef.current.find(
      (request) => request.requestId === requestId,
    );
    if (!pendingPermission) {
      appendLocalSystemMessageToState(
        setTimelineItems,
        'Remote permission ignored',
        'Permission request is no longer pending.',
      );
      return;
    }
    await resolvePermission(requestId, decision);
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
    void controlActiveApplicationMapPlan('pause')
      .then((result) => {
        if (!result.accepted) nextHost.session.interrupt('Stopped by user.');
      })
      .catch(() => nextHost.session.interrupt('Stopped by user.'));
  }

  async function createNewSession() {
    setSessionTarget({ sessionId: undefined, resume: false, engineId: activeEngineId });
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
    const record = await nextHost.db.sessions.get(sessionId);
    if (!record) return;
    const nextTitle = title.trim();
    await nextHost.db.sessions.update(sessionId, {
      updatedAt: new Date().toISOString(),
      metadata: {
        ...(record.metadata ?? {}),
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
    setSessionTarget({ sessionId, resume: false, engineId: nextHost.engineId });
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
        clearConversation: () => {
          setTimelineItems([]);
          setRawEvents([]);
          clearPendingPermissions();
        },
        applyModelSelection: (selection: ModelSelection) =>
          setModelSelection(normalizeSelection(selection, modelOptions)),
        openModelSelector: () => setModelSelectorFocusToken((value) => value + 1),
        openFile: openWorkspaceFile,
      },
    };
  }

  const canSend = useMemo(() => {
    const text = prompt.trim();
    if (!text) return false;
    const parsed = parseWebCommand(text);
    if (parsed.type === 'message') return Boolean(host && !running);
    if (parsed.type === 'unknown') return true;
    if (parsed.definition.runPolicy === 'idle') return Boolean(host && !running);
    return true;
  }, [host, prompt, running]);
  const remoteCanSend = Boolean(host && !running);

  const contextUsage = latestContextUsage
    ? {
        status: latestContextUsage.status,
        messageCount: latestContextUsage.messageCount,
        inputTokensEstimate: latestContextUsage.inputTokensEstimate,
        maxInputTokens: latestContextUsage.maxInputTokens,
        warnAt: latestContextUsage.warnAt,
        compactAt: latestContextUsage.compactAt,
        blockAt: latestContextUsage.blockAt,
        mode: latestContextUsage.mode,
      }
    : undefined;
  const currentSessionTitle = host ? titleFromSessionId(host.session.id, sessions) : '';
  const locodeContext = options.getLocodeContext?.();
  const mobilePendingPermission = pendingPermissions[0];
  const mobileSnapshot = useMemo<MobileAgentSnapshot>(() => {
    const snapshot: MobileAgentSnapshot = {
      projectId: projectId ?? '',
      sessionId: host?.session.id ?? '',
      sessionTitle: currentSessionTitle,
      items: sanitizeMobileTimelineItems(timelineItems),
      running,
      canSend: remoteCanSend,
    };
    if (contextUsage) snapshot.contextUsage = contextUsage;
    if (mobilePendingPermission) snapshot.pendingPermission = mobilePendingPermission;
    return snapshot;
  }, [
    contextUsage,
    currentSessionTitle,
    host?.session.id,
    mobilePendingPermission,
    projectId,
    remoteCanSend,
    running,
    timelineItems,
  ]);

  if (!projectId) {
    return (
      <AgentPanelPlaceholder title="AI Agents" detail="Open or create a Locode project first." />
    );
  }

  return (
    <div className="locode-agent-panel">
      <ChatPanel
        bus={bus}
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
          modelSelection,
          modelSelectorFocusToken,
          chatMode,
          subagentsEnabled,
          subagentSquad: {
            runs: subagentRuns,
            availableModels: providerModels(modelOptions, modelSelection.provider),
            primaryModel: modelSelection.model,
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
            composeTask?.taskKind === 'application-map-plan'
              ? '网站地图规划待确认'
              : composeTask?.taskKind === 'application-map-realize'
                ? '节点实现待确认'
                : '',
            descriptorForAgentEngine(activeEngineId).label,
            options.getProjectName?.() ?? projectId,
            `${workspaceFiles.length} files`,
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
        headerActionSlot={
          host ? (
            <MobileAgentPairingControl
              projectId={projectId}
              sessionId={host.session.id}
              sessionTitle={currentSessionTitle}
              userCode={locodeContext?.userCode}
              userName={locodeContext?.userName}
              snapshot={mobileSnapshot}
              onRemoteSendText={sendRemotePrompt}
              onRemoteStopRun={stopCurrentRun}
              onRemoteResolvePermission={resolveRemotePermission}
            />
          ) : undefined
        }
      />
    </div>
  );
}

function AgentPanelPlaceholder({ title, detail }: { title: string; detail: string }) {
  return (
    <div className="locode-agent-panel locode-agent-panel--placeholder">
      <div>
        <div className="locode-agent-panel__placeholder-title">{title}</div>
        <div className="locode-agent-panel__placeholder-detail">{detail}</div>
      </div>
    </div>
  );
}

function sanitizeMobileTimelineItems(items: TimelineItem[]): TimelineItem[] {
  return items.map((item) => {
    if (item.type !== 'user') return item;
    return {
      ...item,
      attachments: item.attachments.map((attachment) => {
        const { data: _data, ...metadata } = attachment;
        return metadata;
      }),
    };
  });
}

async function loadModelOptions(endpoint: string): Promise<ModelOptions> {
  const response = await fetch(endpoint);
  if (!response.ok) throw new Error(`Failed to load model options: ${response.status}`);
  return normalizeModelOptions(await response.json());
}

function normalizeStoredRoleModels(
  value: Partial<Record<AgentSubagentRole, string>> | undefined,
): Partial<Record<AgentSubagentRole, string>> {
  if (!value || typeof value !== 'object') return {};
  const result: Partial<Record<AgentSubagentRole, string>> = {};
  for (const role of SUBAGENT_ROLES) {
    const model = value[role];
    if (typeof model === 'string' && model.trim()) result[role] = model.trim();
  }
  return result;
}

function normalizeSubagentRoleModels(
  value: Partial<Record<AgentSubagentRole, string>> | undefined,
  options: ModelOptions,
  selection: ModelSelection,
): Partial<Record<AgentSubagentRole, string>> {
  const availableModels = new Set(providerModels(options, selection.provider));
  const stored = normalizeStoredRoleModels(value);
  return Object.fromEntries(
    Object.entries(stored).filter((entry): entry is [AgentSubagentRole, string] =>
      availableModels.has(entry[1]),
    ),
  );
}

function upsertSubagentRunView(
  current: AgentSubagentRunView[],
  next: AgentSubagentRunView,
): AgentSubagentRunView[] {
  const index = current.findIndex((run) => run.runId === next.runId);
  if (index === -1) return [next, ...current];
  if (current[index]?.updatedAt > next.updatedAt) return current;
  const updated = current.slice();
  updated[index] = next;
  return updated;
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
            claude: normalizeStoredRoleModels(value.subagentRoleModelsByEngine.claude),
            pi: normalizeStoredRoleModels(value.subagentRoleModelsByEngine.pi),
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
  return (import.meta as ImportMetaWithOptionalLocodeEnv).env?.DEV === true ? 'metadata' : 'off';
}

function isAgentTraceLevel(value: unknown): value is AgentTraceLevel {
  return value === 'off' || value === 'metadata' || value === 'detailed';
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

function runtimeHostConfigurationKey(projectId: string, config: AppliedRuntimeConfig): string {
  return JSON.stringify({
    clientBuildId: LOCODE_RUNTIME_IDENTITY_SEED.clientBuildId,
    runtimeModuleGeneration: LOCODE_RUNTIME_IDENTITY_SEED.runtimeModuleGeneration,
    pageWorkflowProtocolVersion: LOCODE_RUNTIME_IDENTITY_SEED.pageWorkflowProtocolVersion,
    projectId,
    engineId: config.engineId,
    provider: config.modelSelection.provider,
    model: config.modelSelection.model,
    chatMode: config.chatMode,
    subagentsEnabled: config.subagentsEnabled,
    subagentRoleModels: config.subagentRoleModels,
    subagentAvailableModels: config.subagentAvailableModels,
    thinkingEnabled: config.thinkingEnabled,
    thinkingEffort: config.thinkingEffort,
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
  const modelMaxInputTokens = context?.contextWindowTokens
    ? Math.max(1, context.contextWindowTokens - (context.outputReserveTokens ?? 0))
    : LOCODE_AGENT_MAX_INPUT_TOKENS;
  const maxInputTokens = Math.min(modelMaxInputTokens, LOCODE_AGENT_MAX_INPUT_TOKENS);
  return {
    maxInputTokens,
    warnAt: Math.floor(maxInputTokens * 0.75),
    compactAt: Math.max(
      1,
      maxInputTokens - (context?.autoCompactBufferTokens ?? DEFAULT_AUTO_COMPACT_BUFFER_TOKENS),
    ),
    mode: 'compact' as const,
    compact: { summaryMode: 'model-first' as const },
  };
}

export function buildLocodePrompt(
  userText: string,
  options: CreateLocodeAgentPluginOptions,
  pluginContext: PluginContext,
  defaultDatabaseContext?: LocodeAutoHydratedDatabaseContext | undefined,
  chatMode: ChatModeOption = DEFAULT_CHAT_MODE,
  designPlanFilePath?: string | undefined,
  engineId: AgentEngineId = 'claude',
): string {
  const locode = options.getLocodeContext?.();
  const activeFile = options.getActiveFile?.();
  const designMode = chatMode === 'design';
  const leanPiContext = engineId === 'pi';
  const shouldIncludeDefaultDatabaseContext =
    Boolean(defaultDatabaseContext) && !isLocodeDatabaseActiveFile(activeFile);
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
    activeFile?.filePath ? `activeFilePath: ${activeFile.filePath}` : undefined,
    activeFile?.fileType ? `activeFileType: ${activeFile.fileType}` : undefined,
    locode?.applicationId
      ? designMode
        ? DESIGN_DICTIONARY_TOOL_PROMPT_HINT
        : DICTIONARY_TOOL_PROMPT_HINT
      : undefined,
    !leanPiContext && pluginContext.commands?.execute
      ? designMode
        ? DESIGN_MENU_CONTEXT_TOOL_PROMPT_HINT
        : MENU_SYNC_TOOL_PROMPT_HINT
      : undefined,
    !leanPiContext && locode?.applicationId ? LOCODE_ARTIFACT_TOOL_PROMPT_HINT : undefined,
    !leanPiContext && locode?.applicationId ? LOCODE_APPLICATION_MAP_TOOL_PROMPT_HINT : undefined,
    !leanPiContext && locode?.applicationId ? LOCODE_TEST_GENERATION_PROMPT_HINT : undefined,
    !leanPiContext && locode?.applicationId && pluginContext.commands?.execute
      ? LOCODE_TEST_RUN_PROMPT_HINT
      : undefined,
    !leanPiContext && isLocodeDatabaseActiveFile(activeFile)
      ? HIDDEN_DATABASE_CONTEXT_PROMPT_HINT
      : undefined,
    !leanPiContext && isLocodeDatabaseActiveFile(activeFile) && pluginContext.commands?.execute
      ? designMode
        ? DESIGN_DATABASE_CONTEXT_TOOL_PROMPT_HINT
        : DATABASE_METADATA_TOOL_PROMPT_HINT
      : undefined,
    shouldIncludeDefaultDatabaseContext && defaultDatabaseContext?.fileId
      ? `defaultDatabaseContextFileId: ${defaultDatabaseContext.fileId}`
      : undefined,
    shouldIncludeDefaultDatabaseContext && defaultDatabaseContext?.fileName
      ? `defaultDatabaseContextFileName: ${defaultDatabaseContext.fileName}`
      : undefined,
    shouldIncludeDefaultDatabaseContext && defaultDatabaseContext?.filePath
      ? `defaultDatabaseContextFilePath: ${defaultDatabaseContext.filePath}`
      : undefined,
    !leanPiContext && shouldIncludeDefaultDatabaseContext
      ? 'defaultDatabaseContext: hidden DB AI context; read it when DB metadata is needed and the active file is not DB'
      : undefined,
    !leanPiContext && shouldIncludeDefaultDatabaseContext && pluginContext.commands?.execute
      ? designMode
        ? DESIGN_DATABASE_CONTEXT_TOOL_PROMPT_HINT
        : DATABASE_METADATA_TOOL_PROMPT_HINT
      : undefined,
    selectedNodeId ? `selectedNodeId: ${selectedNodeId}` : undefined,
    selectedNode && typeof selectedNode === 'object' && 'type' in selectedNode
      ? `selectedNodeType: ${String((selectedNode as { type?: unknown }).type ?? '')}`
      : undefined,
    leanPiContext
      ? 'specializedTools: use ToolSearch only when database, menu, gateway, workflow, test, or artifact capabilities are needed'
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
    '本轮处于 Locode 设计模式。',
    planFilePath ? `planFilePath: ${planFilePath}` : undefined,
    '计划文件会写入根目录的 runtime 当前 plan file；必须只生成或更新该 Markdown 计划文档。',
    '禁止生成实现代码，禁止修改源码、JSON、配置、页面、接口、菜单、数据库草稿或任何后台资源。',
    '禁止调用会写后台状态的工具，包括菜单同步、元数据同步、建表、保存草稿、发布表等。',
    '可以读取当前 Locode 上下文、工作区文件目录、相关页面/接口/菜单文件、隐藏 DB 上下文、菜单同步上下文，以及只读 SQL 预览。',
    '计划文档必须结合当前系统上下文，覆盖：目标与边界、系统现状（应用信息、租户、元数据/数据库、菜单、文件目录）、页面功能点、接口调用说明、接口实现方式、实施步骤、验收标准。',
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

async function requestGeneratedSessionTitle(input: {
  prompt: string;
  provider?: string;
  model?: string;
}): Promise<string> {
  const response = await fetch(SESSION_TITLE_ENDPOINT, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(input),
  });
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
  const normalized = path?.replace(/\\/g, '/') ?? '';
  return (
    normalized === '/workspace/.agent-runtime' ||
    normalized.startsWith('/workspace/.agent-runtime/') ||
    normalized === '/.agent-runtime' ||
    normalized.startsWith('/.agent-runtime/')
  );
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

function isDesignExitPlanModeResult(chatMode: ChatModeOption, event: AgentStreamEvent): boolean {
  return (
    chatMode === 'design' &&
    event.type === 'tool_result' &&
    event.toolName === 'ExitPlanMode' &&
    !event.isError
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

function isDatabaseResourceDraftOpenResult(
  value: unknown,
): value is { fileId: string; document: Record<string, unknown> } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return false;
  }
  const record = value as Record<string, unknown>;
  return typeof record.fileId === 'string' && isPlainRecord(record.document);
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
