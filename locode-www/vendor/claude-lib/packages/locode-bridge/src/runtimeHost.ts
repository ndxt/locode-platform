import {
  ASK_USER_QUESTION_TOOL_NAME,
  createClaudeCodeAgentRuntime,
  createToolPool,
  type CreateRuntimeOptions,
  type ContextRuntimeOptions,
  type AgentTraceLevel,
  type PermissionAdapter,
  type SkillProvider,
  type McpAdapter,
  type RuntimeAttachment,
  type RuntimeTool,
  type ThinkingRuntimeOptions,
  type ToolRegistry,
  type ToolPermissionRequest,
  type ResearchSearchProvider,
} from '@local/claude-code-agent-runtime/browser';
import type {
  AgentEngineId,
  AgentRuntime,
  AgentSession,
  CreateSessionOptions,
} from '@shenbi/agent-runtime';
import type { PiSessionEntryStore } from '@shenbi/agent-pi';
import {
  ClaudeWebDatabase,
  createBrowserAgentTraceRecorder,
  createBrowserSubagentRunStore,
  createBrowserAgentProvider,
  createBrowserLspAdapter,
  createBrowserSkillProvider,
  createCompositeSkillProvider,
  createBrowserWorkspaceMemoryServiceFactory,
  createIndexedDbAttachmentServiceFactory,
  createIndexedDbStorageAdapter,
  createProxyMcpAdapter,
  createProxySkillProvider,
  createProxySkillResourceProvider,
  createProxyModelAdapter,
  createProxyWebFetchServiceFactory,
  runtimeAttachmentFromFile,
  type ModelPricingMetadata,
  type BrowserAgentTraceRecorder,
  type BrowserSubagentRunStore,
  type WebAttachmentRecord,
} from '@local/claude-code-agent-web';
import {
  LOCODE_ARTIFACT_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_PLAN_STAGE_TOOL_NAME,
  LOCODE_FILE_OPERATION_STAGE_TOOL_NAME,
  LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME,
  LOCODE_ONTOLOGY_SCOPE_TOOL_NAME,
  LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME,
  LOCODE_ONTOLOGY_TRANSITION_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_QUERY_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_SUMMARY_TOOL_NAME,
  LOCODE_ONTOLOGY_FULL_TOOL_NAME,
  LOCODE_ONTOLOGY_NEIGHBORHOOD_TOOL_NAME,
  LOCODE_ONTOLOGY_VALIDATE_TOOL_NAME,
  LOCODE_ONTOLOGY_DRIFT_TOOL_NAME,
  LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
  LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
  LOCODE_FLOW_LIST_LOGS_TOOL_NAME,
  LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
  type LocodeArtifactService,
  type LocodeArtifactServiceOptions,
  type LocodeResearchPlatformFileReader,
  artifactDiffDigest,
} from '@local/claude-code-agent-locode-mcp/browser';
import {
  createLocodeArtifactRuntimeTools,
  type LocodeSavedTestCaseRunInput,
  type LocodeSkillToolProvider,
  type LocodeArtifactStageScope,
} from '@local/claude-code-agent-locode-mcp/runtime-tools';
import { resolveAgentApiPath } from './agentApi.js';
import {
  LocodeBusinessProgressStore,
  createLocodePlanHostTools,
  withLocodePlanCheckpoint,
} from './locodeBusinessProgressStore.js';
import { createLocodeBrowserResearchSourceService } from './locodeResearchSourceService.js';
import { resolveLocodeSessionResearchOwner } from './locodeSessionOwner.js';
import { restoreCurrentSessionId } from './currentSessionSelection.js';
import type { LocodeWorkspaceAdapter } from './locodeWorkspaceAdapter.js';
import {
  createLocodePlanCreationTools,
  type LocodePlanDocumentCreator,
} from './locodePlanCreationTools.js';
import { normalizeWorkspaceAttachmentRecord } from './workspaceAttachmentPruning.js';
import type { LocodeAgentContext } from './plugin.js';
import {
  LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME,
  LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME,
  createLocodeDatabaseMcpTools,
  withLocodeDatabaseTargets,
  beforeLocodeDatabaseWrite,
  type LocodeDatabaseMcpToolBridge,
} from './locodeDatabaseMcpTools.js';
import { LocodeDatabaseTargetStore } from './locodeDatabaseTargetStore.js';
import type { LocodeDatabaseAutoHydrateResult } from './locodeDatabaseAutoHydrate.js';
import {
  LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
  createLocodeMenuMcpTools,
  type LocodeMenuMcpToolBridge,
} from './locodeMenuMcpTools.js';
import { createLocodePageWriterAgentProvider } from './locodePageWriterAgent.js';
import { createLocodeApiWriterAgentProvider } from './locodeApiWriterAgent.js';
import {
  LOCODE_API_DELEGATE_TOOL_NAME,
  createLocodeApiRuntimeToolFactory,
} from './locodeApiRuntimeTools.js';
import {
  LOCODE_PAGE_DELEGATE_TOOL_NAME,
  createLocodePageRuntimeToolFactory,
} from './locodePageRuntimeTools.js';
import {
  LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
  createLocodeRuntimeIdentity,
  instrumentLocodeToolRegistry,
  type LocodeRuntimeIdentity,
} from './runtimeIdentity.js';

export type LocodeChatMode = 'assistant' | 'design';

export interface LocodeConfirmedWriteSuccessEvent {
  toolName: string;
  input: unknown;
  result: unknown;
}

const DESIGN_MODE_ALLOWED_TOOL_NAMES = new Set([
  'Read',
  'Glob',
  'Grep',
  'TodoWrite',
  'Write',
  'Edit',
  'EnterPlanMode',
  'ExitPlanMode',
  'ListAttachments',
  'ReadAttachment',
  'SearchAttachments',
  'ListMcpResources',
  'ReadMcpResource',
  'LSP',
  LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
  LOCODE_DB_HOST_GET_SELECTION_TOOL_NAME,
  LOCODE_DB_HOST_LIST_DESIGN_DOCUMENTS_TOOL_NAME,
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_ONTOLOGY_SCHEMA_TOOL_NAME,
  LOCODE_ONTOLOGY_SCOPE_TOOL_NAME,
  LOCODE_ONTOLOGY_CANDIDATES_TOOL_NAME,
  LOCODE_ONTOLOGY_TRANSITION_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_APPROVAL_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_QUERY_DRAFT_TOOL_NAME,
  LOCODE_ONTOLOGY_SUMMARY_TOOL_NAME,
  LOCODE_ONTOLOGY_FULL_TOOL_NAME,
  LOCODE_ONTOLOGY_NEIGHBORHOOD_TOOL_NAME,
  LOCODE_ONTOLOGY_VALIDATE_TOOL_NAME,
  LOCODE_ONTOLOGY_DRIFT_TOOL_NAME,
  LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  LOCODE_DICTIONARY_LIST_TOOL_NAME,
  LOCODE_DICTIONARY_READ_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
  LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
  LOCODE_FLOW_LIST_LOGS_TOOL_NAME,
  LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
]);

export interface LocodeRuntimeHost {
  engineId: AgentEngineId;
  runtime: AgentRuntime;
  session: AgentSession;
  workspace: LocodeWorkspaceAdapter;
  db: ClaudeWebDatabase;
  provider?: string | undefined;
  model?: string | undefined;
  projectId: string;
  userCode?: string | undefined;
  traceRecorder: BrowserAgentTraceRecorder;
  subagentStore: BrowserSubagentRunStore;
  runtimeIdentity: LocodeRuntimeIdentity;
  resumedPageWorkflowProtocolVersion?: string;
  findPlanSession(planDocId: string): Promise<string | undefined>;
  hydrateDatabaseContext(sessionId: string): Promise<LocodeDatabaseAutoHydrateResult | undefined>;
  createSession(
    options?: Pick<CreateSessionOptions, 'sessionId' | 'resume'>,
  ): Promise<AgentSession>;
  dispose(): Promise<void>;
}

export interface LocodeRuntimeHostOptions {
  /** Explicit typed creation; never changes ordinary Markdown Write defaults. */
  createPlanDocument?: LocodePlanDocumentCreator | undefined;
  engineId?: AgentEngineId | undefined;
  projectId: string;
  workspace: LocodeWorkspaceAdapter;
  provider?: string | undefined;
  apiFormat?: 'openai' | 'anthropic' | undefined;
  model?: string | undefined;
  sessionId?: string | undefined;
  resume?: boolean | undefined;
  chatMode?: LocodeChatMode | undefined;
  subagentsEnabled?: boolean | undefined;
  subagentRoleModels?: NonNullable<CreateRuntimeOptions['subagents']>['roleModels'];
  subagentAvailableModels?: NonNullable<CreateRuntimeOptions['subagents']>['availableModels'];
  thinking?: ThinkingRuntimeOptions | undefined;
  context?: ContextRuntimeOptions | undefined;
  locodeContext?: LocodeAgentContext | undefined;
  applicationName?: string | undefined;
  creditMultiplier?: number | undefined;
  pricing?: ModelPricingMetadata | undefined;
  metadata?: Record<string, unknown> | undefined;
  locodeDatabaseMcpTools?: LocodeDatabaseMcpToolBridge | undefined;
  locodeMenuMcpTools?: LocodeMenuMcpToolBridge | undefined;
  locodeArtifactService?: LocodeArtifactService | undefined;
  researchPlatformFileReader?: LocodeResearchPlatformFileReader | undefined;
  /** Same authorized research endpoint as stdio; never the browser model collector. */
  researchSearchProvider?: ResearchSearchProvider | undefined;
  createArtifactService?:
    | ((
        researchSourceFactory: NonNullable<LocodeArtifactServiceOptions['researchSourceFactory']>,
      ) => LocodeArtifactService)
    | undefined;
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
  reconcileCommittedArtifacts?:
    | ((fileIds: readonly string[]) => Promise<unknown> | unknown)
    | undefined;
  prepareArtifactStage?: ((scope: LocodeArtifactStageScope) => Promise<void>) | undefined;
  resolveArtifactReference?: LocodeWorkspaceAdapter['resolveArtifactReference'] | undefined;
  onConfirmedWriteSuccess?:
    | ((event: LocodeConfirmedWriteSuccessEvent) => Promise<unknown> | unknown)
    | undefined;
  runSavedTestCases?:
    | ((input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown)
    | undefined;
  allowAllPermissions?: ((request: ToolPermissionRequest) => boolean) | undefined;
  traceLevel?: AgentTraceLevel | undefined;
  traceConsoleMirror?: boolean | undefined;
  onTraceLevelChange?: ((level: AgentTraceLevel) => void) | undefined;
  runtimeIdentity?: LocodeRuntimeIdentity | undefined;
}

export async function createLocodeRuntimeHost(
  options: LocodeRuntimeHostOptions,
): Promise<LocodeRuntimeHost> {
  const sessionUserCode = options.locodeContext?.userCode;
  const runtimeIdentity = options.runtimeIdentity ?? createLocodeRuntimeIdentity();
  const db = new ClaudeWebDatabase(`claude-code-agent-locode-${safeDbName(options.projectId)}`);
  await db.open();
  const subagentStore = createBrowserSubagentRunStore({
    db,
    onError(error) {
      console.warn('[agent-subagent-store] persistence degraded', error);
    },
  });
  await subagentStore
    .recoverInterrupted({
      projectId: options.projectId,
      ...(options.sessionId ? { sessionId: options.sessionId } : {}),
    })
    .catch((error) => {
      console.warn('[agent-subagent-store] interrupted-run recovery degraded', error);
    });
  const localStorage = createIndexedDbStorageAdapter({ db });
  const attachmentFactory = createIndexedDbAttachmentServiceFactory({
    db,
    serverExtractionEndpoint: resolveAgentApiPath('/api/agent/attachments/extract-text'),
  });
  const researchFetchFactory = createProxyWebFetchServiceFactory({
    fetchEndpoint: resolveAgentApiPath('/api/agent/webfetch/fetch'),
    applyEndpoint: resolveAgentApiPath('/api/agent/webfetch/apply'),
    includeDocumentBytes: true,
  });
  if (options.createArtifactService && options.locodeArtifactService)
    throw new Error('Configure one Locode artifact service source.');
  const artifactService =
    options.createArtifactService?.(async (scope) => {
      const fetchService = await researchFetchFactory({
        model: options.model,
        modelAdapter: sharedRuntimeOptions.adapters.model,
        options: { enabled: true },
      });
      return createLocodeBrowserResearchSourceService({
        scope,
        storage: localStorage,
        platformFileReader: options.researchPlatformFileReader,
        getSessionOwnerFingerprint: async () => {
          const record = await db.sessions.get(scope.sessionId);
          return typeof record?.metadata?.researchOwnerFingerprint === 'string'
            ? record.metadata.researchOwnerFingerprint
            : undefined;
        },
        attachmentService: await attachmentFactory({
          sessionId: scope.sessionId,
          cwd: options.workspace.cwd(),
          currentDirectory: options.workspace.cwd(),
          workspace: options.workspace,
          options: { enabled: true },
        }),
        fetchService,
        readFetchedDocument: async ({ result, maxBytes }) => ({
          bytes: fetchService.readFetchedBytes(result, maxBytes),
          name: new URL(result.finalUrl).pathname.split('/').at(-1) || 'material',
          mimeType: result.contentType,
        }),
        ...(options.researchSearchProvider
          ? { searchProvider: options.researchSearchProvider }
          : {}),
      });
    }) ?? options.locodeArtifactService;
  const progressStore =
    artifactService &&
    options.locodeContext?.applicationId &&
    options.locodeContext.topUnit &&
    options.locodeContext.userCode
      ? new LocodeBusinessProgressStore({
          storage: localStorage,
          service: artifactService,
          owner: {
            applicationId: options.locodeContext.applicationId,
            topUnit: options.locodeContext.topUnit,
            userCode: options.locodeContext.userCode,
          },
          engineId: options.engineId ?? 'claude',
          prepareStage: options.prepareArtifactStage,
          refreshWorkspace: options.refreshWorkspace,
          onSyncError: (_sessionId, error) =>
            console.warn('[agent-business-progress] shared plan synchronization stopped', error),
        })
      : undefined;
  const storage = progressStore?.storage ?? localStorage;
  const engineId = options.engineId ?? 'claude';
  // UI resource discovery can clean local bindings and document lists include local-only files.
  // Agent target decisions must use fresh native catalogs without those UI side effects.
  const databaseBridge: LocodeDatabaseMcpToolBridge | undefined = artifactService
    ? {
        async executeCommand(commandId) {
          if (commandId === 'locode.database.listResources')
            return { resources: (await artifactService.listDatabaseResources()).boundResources };
          if (commandId === 'locode.database.listTableDesignDocuments')
            return await artifactService.readNativeDesignDocuments();
          throw new Error('Database target discovery only supports native catalog reads.');
        },
      }
    : undefined;
  const databaseTargets =
    databaseBridge &&
    options.locodeContext?.applicationId &&
    options.locodeContext.topUnit &&
    options.locodeContext.userCode
      ? new LocodeDatabaseTargetStore({
          storage: localStorage,
          owner: {
            applicationId: options.locodeContext.applicationId,
            topUnit: options.locodeContext.topUnit,
            userCode: options.locodeContext.userCode,
          },
          engineId,
          bridge: databaseBridge,
          assertSession: async (sessionId) => {
            const record = await db.sessions.get(sessionId);
            await resolveLocodeSessionResearchOwner(sessionUserCode, record);
            if (
              !record ||
              record.engineId !== engineId ||
              record.parentSessionId ||
              record.visibility === 'internal' ||
              record.metadata?.locodeProjectId !== options.projectId ||
              record.cwd !== options.workspace.cwd()
            )
              throw new Error(
                'Database selection requires this owned root session, project and engine.',
              );
          },
          readPlanSource: async (sessionId, planDocId) => {
            const status = await progressStore?.status(sessionId);
            if (
              !status?.bound ||
              !('planDocId' in status) ||
              status.planDocId !== planDocId ||
              !['ready', 'synchronized'].includes(status.state ?? '') ||
              status.pendingPlanSync ||
              !artifactService
            )
              throw new Error('Plan target source requires the current ready plan binding.');
            const record = await artifactService.readBusinessProgressRecord(planDocId);
            if (
              record.snapshot.identity.applicationId !== options.locodeContext!.applicationId ||
              record.snapshot.identity.planDocId !== planDocId ||
              record.snapshot.identity.generation !== status.identity?.generation
            )
              throw new Error('Plan source native identity changed.');
            return {
              planDocId,
              digest: record.digest,
              intentDigest: await artifactDiffDigest({
                context: record.plan.context,
                tasks: status.selectedTaskIds?.map((id) => {
                  const task = record.plan.tasks.find((item) => item.id === id);
                  if (!task) throw new Error('Selected plan task is unavailable.');
                  return task.intentDigest;
                }),
              }),
            };
          },
        })
      : undefined;
  let activeSessionId = options.sessionId;
  const traceRecorder = createBrowserAgentTraceRecorder({
    db,
    projectId: options.projectId,
    sessionId: () => activeSessionId,
    endpoint: resolveAgentApiPath('/api/agent-traces'),
    level: options.traceLevel ?? 'metadata',
    consoleMirror: options.traceConsoleMirror ?? false,
    onLevelChange: options.onTraceLevelChange,
  });
  const chatMode = options.chatMode ?? 'assistant';
  const designMode = chatMode === 'design';
  const permissionAdapter: PermissionAdapter = {
    async decide(request) {
      if (
        request.toolName !== ASK_USER_QUESTION_TOOL_NAME &&
        options.allowAllPermissions?.(request)
      ) {
        return { behavior: 'allow' };
      }
      return {
        behavior: 'ask',
        message: request.message,
        suggestions: [
          { label: 'Allow', decision: { behavior: 'allow' } },
          { label: 'Deny', decision: { behavior: 'deny', message: 'Denied by user.' } },
        ],
      };
    },
  };

  const localSkillProvider = createBrowserSkillProvider();
  const sessionSkillReadiness = createLocodeSessionSkillReadiness();
  const skillsProvider = sessionSkillReadiness.trackSkillProvider(
    engineId === 'pi'
      ? createCompositeSkillProvider([
          localSkillProvider,
          createProxySkillProvider({
            listEndpoint: resolveAgentApiPath('/api/agent/skills'),
            loadEndpoint: resolveAgentApiPath('/api/agent/skill'),
          }),
        ])
      : localSkillProvider,
  );
  const mcpAdapter =
    engineId === 'claude'
      ? sessionSkillReadiness.trackMcpAdapter(
          createProxyMcpAdapter({
            listEndpoint: resolveAgentApiPath('/api/agent/mcp/resources'),
            readEndpoint: resolveAgentApiPath('/api/agent/mcp/resource'),
            listSkillsEndpoint: resolveAgentApiPath('/api/agent/mcp/skills'),
            loadSkillEndpoint: resolveAgentApiPath('/api/agent/mcp/skill'),
            enableSkills: true,
          }),
        )
      : undefined;
  const skillResources = createProxySkillResourceProvider({
    listEndpoint: resolveAgentApiPath('/api/agent/skill-resources'),
    readEndpoint: resolveAgentApiPath('/api/agent/skill-resource'),
  });
  const baseToolRegistry = createLocodeRuntimeToolRegistry({
    createPlanDocument: options.createPlanDocument ?? options.workspace.createPlanDocument,
    readSkillResource: (uri: string) => skillResources.readResource(uri),
    locodeDatabaseMcpTools: databaseBridge ?? options.locodeDatabaseMcpTools,
    locodeMenuMcpTools: options.locodeMenuMcpTools,
    locodeArtifactService: artifactService,
    refreshWorkspace: options.refreshWorkspace,
    reconcileCommittedArtifacts: options.reconcileCommittedArtifacts,
    prepareArtifactStage: options.prepareArtifactStage,
    planWriteWorkspace: options.workspace,
    resolveArtifactReference: options.resolveArtifactReference,
    onConfirmedWriteSuccess: options.onConfirmedWriteSuccess,
    runSavedTestCases: options.runSavedTestCases,
    chatMode,
    runtimeIdentity,
    skillProviderForSession: sessionSkillReadiness.providerForSession,
    progressStore,
    currentSessionId: () => activeSessionId,
    databaseTargets,
  });
  const sharedRuntimeOptions: CreateRuntimeOptions = {
    defaultModel: options.model,
    thinking: options.thinking ?? { mode: 'provider-blocks' },
    context: engineId === 'pi' ? piContextOptions(options.context) : options.context,
    attachments: { enabled: true },
    memory: {
      enabled: true,
      includeProject: true,
      includeRules: true,
      includeUser: false,
      includeLocal: false,
    },
    webFetch: { enabled: true },
    subagents: {
      enabled: options.subagentsEnabled === true,
      delegationMode: 'auto',
      maxConcurrent: 3,
      maxQueued: 8,
      maxTotalPerRoot: 12,
      maxDepth: 1,
      maxRunMs: 10 * 60_000,
      roleModels: options.subagentRoleModels,
      availableModels: options.subagentAvailableModels,
    },
    toolRegistry: instrumentLocodeToolRegistry(baseToolRegistry, runtimeIdentity),
    adapters: {
      model: createProxyModelAdapter({
        endpoint: resolveAgentApiPath('/api/agent/model/stream'),
        provider: options.provider,
        apiFormat: options.apiFormat,
        model: options.model,
        networkRetryPolicy: 'continuous-5-10-20',
        traceRecorder,
        traceLevel: options.traceLevel,
        usageLog: {
          db,
          projectId: options.projectId,
          applicationId: options.locodeContext?.applicationId,
          applicationName: options.locodeContext?.applicationName ?? options.applicationName,
          userCode: options.locodeContext?.userCode,
          userName: options.locodeContext?.userName,
          sessionId: () => activeSessionId,
          cwd: options.workspace.cwd(),
          engineId,
          creditMultiplier: options.creditMultiplier ?? 1,
          pricing: options.pricing,
        },
      }),
      workspace: options.workspace,
      trace: traceRecorder,
      permissions: permissionAdapter,
      storage,
      agents: createLocodeApiWriterAgentProvider(
        createLocodePageWriterAgentProvider(createBrowserAgentProvider()),
      ),
      skills: skillsProvider,
      ...(mcpAdapter ? { mcp: mcpAdapter } : {}),
      lsp: createBrowserLspAdapter({ workspace: options.workspace }),
    },
    services: {
      createAttachmentService: attachmentFactory,
      createMemoryService: createLocodeMemoryServiceFactory(),
      createWebFetchService: researchFetchFactory,
    },
  };
  let runtime: AgentRuntime | undefined;
  let resumedPageWorkflowProtocolVersion: string | undefined;
  try {
    runtime =
      engineId === 'pi'
        ? await import('@shenbi/agent-pi').then(({ createPiAgentRuntime }) =>
            createPiAgentRuntime({
              ...sharedRuntimeOptions,
              systemPrompt:
                'You are ShenBi Mini in the Locode visual development editor. Work against the provided virtual workspace and keep responses concise. Before Locode artifact work, load locode and the matching artifact Skill; load locode-ontology when using a business model. Use ToolSearch to discover platform tools for file IDs and current definitions. API writer pilot: discover mcp__locode_api__delegate and use its typed work order only when the developer explicitly requests this profile or pilot; ordinary API work stays with the parent until measured promotion. The parent must independently validate and diff each pilot result before staging or saving. For delegated PageSchema generation, discover mcp__locode_page__delegate and use its typed work order, including optional modelBasis, instead of Agent with a generic writer. Wait for the actual child result and successful validation/diff before staging. If the user explicitly requests the page writer, this also applies to local edits: use an edit work order and do not replace delegation with parent Write/Edit after a failure or timeout. Report the failure within the requested retry limit. Ordinary local edits and tasks without a model remain supported when delegation was not required. Keep tool call payloads small: build or update large JSON artifacts as a skeleton plus several targeted edits rather than one huge Edit/Write payload, because oversized streamed arguments are frequently corrupted. A file ID is not a filename: a Glob/Grep miss does not prove a platform artifact is absent. Preserve reviewed scope and distinguish a model action binding from a separately existing API.',
              skillResources,
              sessionEntryStore: createPiSessionEntryStore(db),
              toolActivation: { maxActivatedTools: 8 },
            }),
          )
        : await createClaudeCodeAgentRuntime(sharedRuntimeOptions);
    if (!runtime) throw new Error('Agent runtime initialization returned no runtime.');
    const activeRuntime: AgentRuntime = runtime;

    const createSession = async (
      sessionOptions: Pick<CreateSessionOptions, 'sessionId' | 'resume'> = {},
    ): Promise<AgentSession> => {
      const requestedSessionId =
        sessionOptions.sessionId ??
        (sessionOptions.resume !== false
          ? await restoreCurrentSessionId(
              { userCode: sessionUserCode, projectId: options.projectId, engineId },
              (id) => db.sessions.get(id),
            )
          : undefined) ??
        `locode-session-${globalThis.crypto.randomUUID()}`;
      const previousRecord = await db.sessions.get(requestedSessionId);
      const researchOwnerFingerprint = await resolveLocodeSessionResearchOwner(
        sessionUserCode,
        previousRecord,
      );
      const nextSession = await activeRuntime.createSession({
        cwd: options.workspace.cwd(),
        permissionMode: designMode ? 'plan' : 'default',
        planMode: designMode ? { enabled: true } : undefined,
        sessionId: requestedSessionId,
        resume: sessionOptions.resume ?? true,
        metadata: {
          ...(options.metadata ?? {}),
          userCode: sessionUserCode,
          researchOwnerFingerprint,
          locodeProjectId: options.projectId,
          engineId,
          provider: options.provider,
          model: options.model,
          chatMode,
          subagentsEnabled: options.subagentsEnabled,
          thinking: options.thinking,
          clientBuildId: runtimeIdentity.clientBuildId,
          hostInstanceId: runtimeIdentity.hostInstanceId,
          pageWorkflowProtocolVersion: runtimeIdentity.pageWorkflowProtocolVersion,
          toolRegistryFingerprint: runtimeIdentity.toolRegistryFingerprint,
        },
      });
      activeSessionId = nextSession.id;
      resumedPageWorkflowProtocolVersion = stringValue(
        previousRecord?.metadata?.pageWorkflowProtocolVersion,
      );
      await ensureSessionRecord({
        db,
        sessionId: nextSession.id,
        cwd: options.workspace.cwd(),
        provider: options.provider,
        model: options.model,
        metadata: {
          ...(options.metadata ?? {}),
          userCode: sessionUserCode,
          researchOwnerFingerprint,
          locodeProjectId: options.projectId,
          engineId,
          chatMode,
          clientBuildId: runtimeIdentity.clientBuildId,
          hostInstanceId: runtimeIdentity.hostInstanceId,
          pageWorkflowProtocolVersion: runtimeIdentity.pageWorkflowProtocolVersion,
          toolRegistryFingerprint: runtimeIdentity.toolRegistryFingerprint,
        },
      });
      await markLegacyPageRunsHistorical({
        db,
        sessionId: nextSession.id,
        currentProtocolVersion: LOCODE_PAGE_WORKFLOW_PROTOCOL_VERSION,
        currentBuildId: runtimeIdentity.clientBuildId,
      });
      return progressStore?.guardSession(nextSession) ?? nextSession;
    };

    const session = await createSession({
      sessionId: options.sessionId,
      resume: options.resume,
    });

    return {
      engineId,
      runtime: activeRuntime,
      session,
      workspace: options.workspace,
      db,
      provider: options.provider,
      model: options.model,
      projectId: options.projectId,
      userCode: sessionUserCode,
      traceRecorder,
      subagentStore,
      runtimeIdentity,
      get resumedPageWorkflowProtocolVersion() {
        return resumedPageWorkflowProtocolVersion;
      },
      createSession,
      findPlanSession: (planDocId) =>
        progressStore?.findPlanSession(planDocId) ?? Promise.resolve(undefined),
      hydrateDatabaseContext: (sessionId) =>
        databaseTargets?.hydrate(sessionId) ?? Promise.resolve(undefined),
      async dispose() {
        try {
          await activeRuntime.dispose();
        } finally {
          try {
            await traceRecorder.close();
          } finally {
            db.close();
          }
        }
      },
    };
  } catch (error) {
    try {
      await runtime?.dispose();
    } catch {
      // Preserve the original initialization error while still closing diagnostics resources.
    } finally {
      try {
        await traceRecorder.close();
      } catch {
        // Trace cleanup is diagnostic-only and must not replace the initialization error.
      } finally {
        db.close();
      }
    }
    throw error;
  }
}

export type LocodeRuntimeToolRegistryOptions = {
  databaseTargets?: LocodeDatabaseTargetStore;
  createPlanDocument?: LocodePlanDocumentCreator | undefined;
  progressStore?: LocodeBusinessProgressStore;
  currentSessionId?: (() => string | undefined) | undefined;
  planWriteWorkspace?: Pick<LocodeWorkspaceAdapter, 'nodeIdForPath' | 'pathForArtifactId'>;

  prepareArtifactStage?: ((scope: LocodeArtifactStageScope) => Promise<void>) | undefined;
  resolveArtifactReference?: LocodeWorkspaceAdapter['resolveArtifactReference'] | undefined;
  readSkillResource?: (uri: string) => Promise<unknown>;
  locodeDatabaseMcpTools?: LocodeDatabaseMcpToolBridge | undefined;
  locodeMenuMcpTools?: LocodeMenuMcpToolBridge | undefined;
  locodeArtifactService?: LocodeArtifactService | undefined;
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
  reconcileCommittedArtifacts?:
    | ((fileIds: readonly string[]) => Promise<unknown> | unknown)
    | undefined;
  onConfirmedWriteSuccess?:
    | ((event: LocodeConfirmedWriteSuccessEvent) => Promise<unknown> | unknown)
    | undefined;
  runSavedTestCases?:
    | ((input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown)
    | undefined;
  chatMode?: LocodeChatMode | undefined;
  runtimeIdentity?: LocodeRuntimeIdentity | undefined;
  skillProviderForSession?:
    | ((sessionId: string) => LocodeSkillToolProvider | undefined)
    | undefined;
};

export function createLocodeRuntimeToolRegistry(
  options?: LocodeDatabaseMcpToolBridge | LocodeRuntimeToolRegistryOptions | undefined,
): ToolRegistry {
  const registryOptions = isRuntimeToolRegistryOptions(options)
    ? options
    : { locodeDatabaseMcpTools: options };
  const pageTools = createLocodePageRuntimeToolFactory({
    runtimeIdentity: registryOptions.runtimeIdentity,
    readSkillResource: registryOptions.readSkillResource,
    ...(registryOptions.locodeArtifactService
      ? {
          readModelContext: async (applicationId: string, moduleId: string) => {
            const service = registryOptions.locodeArtifactService!;
            if (service.applicationId !== applicationId)
              throw new Error('Page model application scope mismatch.');
            return service.getOntologyGenerationContext(moduleId);
          },
        }
      : {}),
  });
  const apiTools = createLocodeApiRuntimeToolFactory({
    readSkillResource: registryOptions.readSkillResource,
    ...(registryOptions.locodeArtifactService
      ? {
          readContext: (order) =>
            registryOptions.locodeArtifactService!.readApiWriterContext(order),
        }
      : {}),
  });
  return {
    createTools(context) {
      const coreTools = createToolPool(context).map((tool) => {
        if (!['ListMcpResources', 'ReadMcpResource'].includes(tool.name)) return tool;
        // This host exposes one resource server. Skill names are not server identities.
        // Keep this platform contract out of the generic MCP runtime.
        return {
          ...tool,
          description: `${tool.description} This host serves skill:// resources; omit server (the only explicit server is locode-skills).`,
          inputSchema: {
            ...tool.inputSchema,
            properties: {
              ...(tool.inputSchema.properties as Record<string, unknown>),
              server: {
                type: 'string',
                enum: ['locode-skills'],
                description: 'Normally omit. Skill names such as locode-api are not MCP servers.',
              },
            },
          },
        };
      });
      const artifactTools = createLocodeArtifactRuntimeTools(
        registryOptions.locodeArtifactService,
        {
          // Locode's current virtual workspace stores JSON documents, not TSX sources.
          allowReactPageFiles: false,
          refreshWorkspace: registryOptions.refreshWorkspace,
          reconcileCommittedArtifacts: registryOptions.reconcileCommittedArtifacts,
          prepareArtifactStage: registryOptions.prepareArtifactStage,
          resolveArtifactReference: registryOptions.resolveArtifactReference,
          onConfirmedWriteSuccess: registryOptions.onConfirmedWriteSuccess,
          runSavedTestCases: registryOptions.runSavedTestCases,
          // A confirmed metadata write is allowed only after this exact session
          // successfully loads locode and locode-db through the real Skill provider.
          // Hosts without observable session Skill state fail closed.
          skillProviderForSession: registryOptions.skillProviderForSession,
          ...(registryOptions.progressStore && registryOptions.currentSessionId
            ? {
                planContentProjection: async (read) => {
                  const sessionId = registryOptions.currentSessionId!();
                  if (!sessionId || read.sessionId !== sessionId) return;
                  const projection = await registryOptions.progressStore!.planContentProjection(
                    sessionId,
                    read.identity,
                    read.source,
                  );
                  return registryOptions.currentSessionId!() === sessionId ? projection : undefined;
                },
              }
            : {}),
          ...(registryOptions.databaseTargets && registryOptions.locodeArtifactService
            ? {
                beforeConfirmedWrite: (name, input, execution) =>
                  beforeLocodeDatabaseWrite(
                    name,
                    input,
                    execution,
                    registryOptions.databaseTargets!,
                    registryOptions.locodeArtifactService!,
                  ),
              }
            : {}),
        },
      );
      const tools = dedupeRuntimeToolsByName([
        ...coreTools,
        ...pageTools.createTools(
          coreTools.find((tool) => tool.name === 'Write'),
          artifactTools.find((tool) => tool.name.endsWith('artifact__validate')),
          artifactTools.find((tool) => tool.name.endsWith('artifact__diff')),
        ),
        ...apiTools.createTools(
          artifactTools.find((tool) => tool.name === LOCODE_ARTIFACT_VALIDATE_TOOL_NAME),
          artifactTools.find((tool) => tool.name === LOCODE_ARTIFACT_DIFF_TOOL_NAME),
        ),
        ...createLocodeDatabaseMcpTools(
          registryOptions.locodeDatabaseMcpTools,
          !!registryOptions.locodeArtifactService,
          registryOptions.databaseTargets,
        ),
        ...createLocodeMenuMcpTools(registryOptions.locodeMenuMcpTools),
        ...createLocodePlanHostTools(registryOptions.progressStore),
        ...createLocodePlanCreationTools({
          createPlanDocument: registryOptions.createPlanDocument,
          ...(registryOptions.locodeArtifactService
            ? {
                readPlanDocument: (documentId) =>
                  registryOptions.locodeArtifactService!.readBusinessProgressRecord(documentId),
              }
            : {}),
        }),
        ...artifactTools,
      ]);
      const coreNames = new Set(coreTools.map((tool) => tool.name));
      const discoverableTools = tools
        .map((tool) => (coreNames.has(tool.name) ? tool : { ...tool, deferLoading: true }))
        .map((tool) =>
          registryOptions.databaseTargets
            ? withLocodeDatabaseTargets(
                tool,
                registryOptions.databaseTargets,
                registryOptions.resolveArtifactReference,
              )
            : tool,
        )
        .map((tool) =>
          registryOptions.progressStore
            ? withLocodePlanCheckpoint(
                tool,
                registryOptions.progressStore,
                (tool, input, context, pending) =>
                  protectPendingLocodePlanWrite(tool, input, context, pending, registryOptions),
              )
            : tool,
        );
      if (registryOptions.chatMode !== 'design') {
        return discoverableTools;
      }
      return discoverableTools.filter((tool) => DESIGN_MODE_ALLOWED_TOOL_NAMES.has(tool.name));
    },
  };
}

/** Protect only the native target of an unresolved plan write, not unrelated tool execution. */
export async function protectPendingLocodePlanWrite(
  tool: RuntimeTool,
  input: unknown,
  context: Parameters<RuntimeTool['execute']>[1],
  pending: { planDocId: string; stageId: string },
  options: LocodeRuntimeToolRegistryOptions,
): Promise<void> {
  const value =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : {};
  const deny = () => {
    throw new Error(
      'Original plan write remains unresolved; only this native plan target is protected. Read its original receipt before overwriting it.',
    );
  };
  const paths = [...(tool.effects?.workspaceWriteTargets?.(input) ?? [])];
  const nodeIds: string[] = [];
  if (tool.name === LOCODE_PLAN_STAGE_TOOL_NAME && value.planDocId === pending.planDocId) deny();
  if (tool.name === LOCODE_ARTIFACT_STAGE_TOOL_NAME && Array.isArray(value.paths)) {
    for (const entry of value.paths) {
      if (typeof entry === 'string') paths.push(entry);
      else if (entry && typeof entry === 'object' && typeof entry.path === 'string')
        paths.push(entry.path);
    }
  }
  if (
    [LOCODE_ARTIFACT_COMMIT_TOOL_NAME, LOCODE_FILE_OPERATION_COMMIT_TOOL_NAME].includes(tool.name)
  ) {
    // Reinvoking the original uncertain artifact stage is receipt-only in commitStage.
    if (tool.name === LOCODE_ARTIFACT_COMMIT_TOOL_NAME && value.stageId === pending.stageId) return;
    if (typeof value.stageId !== 'string' || !options.locodeArtifactService)
      throw new Error('Native stage identity is required before committing file targets.');
    const targets = await options.locodeArtifactService.readStagedWriteTargets(value.stageId);
    if (targets.fileIds.includes(pending.planDocId)) deny();
    paths.push(...targets.paths);
    nodeIds.push(...targets.nodeIds);
  }
  if (tool.name === LOCODE_FILE_OPERATION_STAGE_TOOL_NAME && Array.isArray(value.operations)) {
    for (const operation of value.operations) {
      if (
        !operation ||
        typeof operation !== 'object' ||
        operation.action === 'copy' ||
        operation.action === 'mkdir'
      )
        continue;
      if (typeof operation.path === 'string') paths.push(operation.path);
      if (typeof operation.nodeId === 'string') nodeIds.push(operation.nodeId);
    }
  }
  if (!paths.length && !nodeIds.length) return;
  const workspace = options.planWriteWorkspace;
  if (!workspace)
    throw new Error('Native workspace identity is required to inspect file write targets.');
  const planPath = await workspace.pathForArtifactId(pending.planDocId);
  if (!planPath)
    throw new Error(
      'The unresolved native plan path is unavailable; retain its original operation.',
    );
  const canonicalPlan = await context.services.workspace.resolvePath(
    planPath,
    context.services.currentDirectory,
  );
  const ancestorIds: string[] = [];
  let ancestor = canonicalPlan;
  while (ancestor) {
    const id = await workspace.nodeIdForPath(ancestor);
    if (id) ancestorIds.push(id);
    const parent = ancestor
      .replace(/\\/g, '/')
      .replace(/\/+$/, '')
      .replace(/\/[^/]*$/, '');
    if (!parent || parent === ancestor) break;
    ancestor = parent;
  }
  if (nodeIds.some((id) => ancestorIds.includes(id))) deny();
  for (const path of paths) {
    const canonical = await context.services.workspace.resolvePath(
      path,
      context.services.currentDirectory,
    );
    const prefix = canonical.replace(/\\/g, '/').replace(/\/+$/, '');
    const target = canonicalPlan.replace(/\\/g, '/');
    if (target === prefix || target.startsWith(prefix + '/')) deny();
  }
}

export function dedupeRuntimeToolsByName(tools: RuntimeTool[]): RuntimeTool[] {
  const seen = new Set<string>();
  return tools.filter((tool) => {
    if (seen.has(tool.name)) {
      return false;
    }
    seen.add(tool.name);
    return true;
  });
}

function isRuntimeToolRegistryOptions(
  value: LocodeDatabaseMcpToolBridge | LocodeRuntimeToolRegistryOptions | undefined,
): value is LocodeRuntimeToolRegistryOptions {
  if (!value) {
    return false;
  }
  return (
    'locodeDatabaseMcpTools' in value ||
    'locodeMenuMcpTools' in value ||
    'locodeArtifactService' in value ||
    'refreshWorkspace' in value ||
    'reconcileCommittedArtifacts' in value ||
    'prepareArtifactStage' in value ||
    'resolveArtifactReference' in value ||
    'onConfirmedWriteSuccess' in value ||
    'runSavedTestCases' in value ||
    'chatMode' in value ||
    'runtimeIdentity' in value ||
    'skillProviderForSession' in value ||
    'progressStore' in value ||
    'databaseTargets' in value ||
    'createPlanDocument' in value
  );
}

export interface LocodeSessionSkillReadiness {
  trackSkillProvider(provider: SkillProvider): SkillProvider;
  trackMcpAdapter(adapter: McpAdapter): McpAdapter;
  providerForSession(sessionId: string): LocodeSkillToolProvider;
}

/**
 * Records only successful Skill loads, keyed by the actual agent session.
 * Merely installing or listing a bundle never satisfies a write gate.
 */
export function createLocodeSessionSkillReadiness(): LocodeSessionSkillReadiness {
  const loadedSkillsBySession = new Map<string, Set<string>>();
  const readSkills = (sessionId: string): Set<string> => {
    const normalized = sessionId.trim();
    let loaded = loadedSkillsBySession.get(normalized);
    if (!loaded) {
      loaded = new Set<string>();
      loadedSkillsBySession.set(normalized, loaded);
    }
    return loaded;
  };
  const recordLoaded = (
    requestedName: string,
    loaded: { name?: string } | undefined,
    sessionId: string | undefined,
  ) => {
    if (!loaded || !sessionId?.trim()) return;
    const name = loaded.name?.trim() || requestedName.trim();
    if (name) readSkills(sessionId).add(name);
  };

  return {
    trackSkillProvider(provider) {
      return {
        listSkills: (context) => provider.listSkills(context),
        async loadSkill(name, context) {
          const loaded = await provider.loadSkill(name, context);
          recordLoaded(name, loaded, context.sessionId);
          return loaded;
        },
        ...(provider.activateForPaths
          ? {
              activateForPaths: (paths, context) => provider.activateForPaths!(paths, context),
            }
          : {}),
        ...(provider.clearCache
          ? {
              clearCache() {
                // Refreshing the catalog does not undo successful loads in agent history.
                provider.clearCache!();
              },
            }
          : {}),
      };
    },
    trackMcpAdapter(adapter) {
      return {
        listResources: (options) => adapter.listResources(options),
        readResource: (uri, options) => adapter.readResource(uri, options),
        ...(adapter.listSkills ? { listSkills: (context) => adapter.listSkills!(context) } : {}),
        ...(adapter.loadSkill
          ? {
              async loadSkill(name, context) {
                const loaded = await adapter.loadSkill!(name, context);
                recordLoaded(name, loaded, context.sessionId);
                return loaded;
              },
            }
          : {}),
      };
    },
    providerForSession(sessionId) {
      return {
        list: () => [],
        read: () => '',
        readSkills: readSkills(sessionId),
      };
    },
  };
}

export async function runtimeAttachmentsFromFiles(
  files: FileList | File[],
  source: 'uploaded' | 'pasted' = 'uploaded',
): Promise<RuntimeAttachment[]> {
  const attachments = await Promise.all(
    Array.from(files).map((file) => runtimeAttachmentFromFile(file)),
  );
  return attachments.map((attachment) => ({
    ...attachment,
    metadata: {
      ...(attachment.metadata ?? {}),
      source,
    },
  }));
}

export async function listRuntimeAttachmentHistory(
  host: LocodeRuntimeHost,
): Promise<WebAttachmentRecord[]> {
  const sessionId = host.session.id;
  await resolveLocodeSessionResearchOwner(host.userCode, await host.db.sessions.get(sessionId));
  const records = (await host.db.attachments.toArray()).filter((record) =>
    record.sessions.includes(sessionId),
  );
  const history = await Promise.all(
    records.map(async (record) => {
      const normalized = normalizeWorkspaceAttachmentRecord(record);
      if (normalized !== record) {
        // A concurrently prepared reference may already have a newer source path.
        await host.db.attachments
          .where('id')
          .equals(record.id)
          .modify((current) => {
            if (current.sourceUri === record.sourceUri) current.sourceUri = normalized.sourceUri;
          });
      }
      return normalized;
    }),
  );
  const seen = new Set<string>();
  return history
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter((record) => {
      const key = record.hash || record.id;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
}

async function ensureSessionRecord(input: {
  db: ClaudeWebDatabase;
  sessionId: string;
  cwd: string;
  provider?: string | undefined;
  model?: string | undefined;
  metadata: Record<string, unknown>;
}): Promise<void> {
  await input.db.transaction('rw', input.db.sessions, async () => {
    const existing = await input.db.sessions.get(input.sessionId);
    if (existing) {
      await ClaudeWebDatabase.waitFor(
        resolveLocodeSessionResearchOwner(
          typeof input.metadata.userCode === 'string' ? input.metadata.userCode : undefined,
          existing,
        ),
      );
      await input.db.updateSessionInfo(input.sessionId, {
        engineId: input.metadata.engineId === 'pi' ? 'pi' : 'claude',
        provider: input.provider,
        model: input.model,
        metadata: input.metadata,
      });
      return;
    }
    const now = new Date().toISOString();
    await input.db.sessions.put({
      sessionId: input.sessionId,
      engineId: input.metadata.engineId === 'pi' ? 'pi' : 'claude',
      visibility: 'visible',
      cwd: input.cwd,
      createdAt: now,
      updatedAt: now,
      messageCount: 0,
      provider: input.provider,
      model: input.model,
      metadata: input.metadata,
      messages: [],
    });
  });
}

async function markLegacyPageRunsHistorical(input: {
  db: ClaudeWebDatabase;
  sessionId: string;
  currentProtocolVersion: string;
  currentBuildId: string;
}): Promise<void> {
  const records = await input.db.subagentRuns.where('sessionId').equals(input.sessionId).toArray();
  const transientCodes = new Set([
    'AGENT_TIMEOUT',
    'AGENT_PERMISSION_TIMEOUT',
    'AGENT_HOST_RESTARTED',
  ]);
  const historical = records.filter((record) => {
    if (record.role !== 'locode-page-writer') return false;
    if (record.pageWorkflowProtocolVersion === input.currentProtocolVersion) return false;
    if (record.errorCode) return transientCodes.has(record.errorCode);
    return /write permission|waiting_permission|权限等待|permission timeout/i.test(
      `${record.summary ?? ''}\n${record.errorMessage ?? ''}\n${record.latestActivity ?? ''}`,
    );
  });
  if (historical.length === 0) return;
  await input.db.subagentRuns.bulkPut(
    historical.map((record) => ({
      ...record,
      historicalRuntime: true,
      updatedAt: new Date().toISOString(),
      latestActivity:
        record.latestActivity ??
        `旧版本运行结果（当前 ${input.currentProtocolVersion}/${input.currentBuildId}）`,
    })),
  );
}

function createPiSessionEntryStore(db: ClaudeWebDatabase): PiSessionEntryStore {
  return {
    async replaceSession(sessionId, entries) {
      await db.transaction('rw', db.piSessionEntries, async () => {
        await db.piSessionEntries.where('sessionId').equals(sessionId).delete();
        if (entries.length > 0) {
          await db.piSessionEntries.bulkPut(entries);
        }
      });
    },
    async deleteSession(sessionId) {
      await db.piSessionEntries.where('sessionId').equals(sessionId).delete();
    },
  };
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function piContextOptions(
  context: ContextRuntimeOptions | undefined,
): ContextRuntimeOptions | undefined {
  if (!context?.maxInputTokens) return context;
  const maxInputTokens = context.maxInputTokens;
  return {
    ...context,
    warnAt: Math.min(context.warnAt ?? maxInputTokens, Math.floor(maxInputTokens * 0.55)),
    compactAt: Math.min(context.compactAt ?? maxInputTokens, Math.floor(maxInputTokens * 0.7)),
    toolResultBudget: {
      maxModelChars: 16_000,
      preserveFullResult: true,
      ...(context.toolResultBudget ?? {}),
    },
  };
}

function createLocodeMemoryServiceFactory(): ReturnType<
  typeof createBrowserWorkspaceMemoryServiceFactory
> {
  const createWorkspaceMemoryService = createBrowserWorkspaceMemoryServiceFactory();
  return async (input) => {
    const workspaceMemoryService = await createWorkspaceMemoryService(input);
    return {
      async loadSystemPromptBlock() {
        const [workspaceBlock, sidecarBlock] = await Promise.all([
          workspaceMemoryService.loadSystemPromptBlock(),
          loadSidecarInstructionBlock(resolveAgentApiPath('/api/agent/instructions')),
        ]);
        return (
          [workspaceBlock, locodeActionInstructionBlock(), sidecarBlock]
            .filter(Boolean)
            .join('\n\n') || undefined
        );
      },
    };
  };
}

function locodeActionInstructionBlock(): string {
  return [
    '## Locode artifact generation and Gateway invocation rules',
    '',
    `- When page generation is selected for delegation, create a complete typed page work order and call ${LOCODE_PAGE_DELEGATE_TOOL_NAME} once per independent page. Small direct page edits may stay with the parent unless the user explicitly requires the page writer. Never launch delegated page generation through the generic Agent tool. If the page writer was explicitly requested, keep that route for local edits and report a failure instead of falling back to parent Write/Edit.`,
    '- A page work order must contain the application/module/file ids, target path and mode, page kind/components, exact API methods and request/response fields, business fields, primary key, features/actions, referenced pages, and acceptance criteria. If facts are missing, resolve them before delegation.',
    '- The runtime compiles Locode/page/theme references before the page child starts. The child submits a PageSchema object, then validates and diffs by path. The parent owns Stage, Commit, cross-page integration, and final acceptance.',
    `- API writer pilot: use ${LOCODE_API_DELEGATE_TOOL_NAME} only when the developer explicitly requests this profile or pilot, with a complete reviewed application/generation/module/target version and dependency work order. Ordinary API work stays with the parent until measured promotion. The child produces only a local Gateway draft. The parent must independently validate, compare and stage/commit with current native versions.`,
    '- An API profile failure, upstream change, local conflict or unknown receipt is a blocker to review, not authorization to overwrite or replay the failed operation. Keep the original requirement scope and acceptance denominator.',
    '- Page files (`*.page.json`) use `callGateway` actions to invoke Gateway API files.',
    '- To change the HTTP method used by a page invocation, edit the page action field `method` directly. Valid values are `GET`, `POST`, `PUT`, and `DELETE`.',
    '- Do not treat the Gateway file `meta.taskType` as the page invocation method. Gateway `taskType` is only the source used to infer the page action method when wiring an existing API.',
    '- Gateway API task type mapping: `G` -> `GET`, `P` -> `POST`, `U` -> `PUT`, `D` -> `DELETE`.',
    '- If a `callGateway.gatewayFileId` points to a POST/PUT/DELETE Gateway API, make sure that same `callGateway` object in the page JSON has the matching `method` value. For example: `{ "type": "callGateway", "method": "POST", "gatewayFileId": "user-save", "data": "{{ ... }}" }`.',
    '- For POST/PUT request bodies, use `callGateway.data`. Keep `callGateway.params` only for query parameters. GET/DELETE bodies are ignored by the runtime.',
    '- When fixing an existing page, search the page JSON for `callGateway` objects by `gatewayFileId`, update their `method`, then re-read the page file to verify the field persisted.',
  ].join('\n');
}

async function loadSidecarInstructionBlock(endpoint: string): Promise<string | undefined> {
  try {
    const response = await fetch(endpoint, { cache: 'no-store' });
    if (!response.ok) return undefined;
    const payload = (await response.json()) as {
      instructions?: Array<{
        path?: string;
        relativePath?: string;
        content?: string;
        truncated?: boolean;
      }>;
    };
    const instructions = payload.instructions
      ?.map((file) => ({
        title: file.relativePath || file.path || 'AGENTS.md',
        content: file.content?.trim(),
        truncated: file.truncated === true,
      }))
      .filter((file): file is { title: string; content: string; truncated: boolean } =>
        Boolean(file.content),
      );
    if (!instructions?.length) return undefined;
    return [
      'Default Locode skill instructions are shown below. Treat them as fallback defaults; current project workspace instructions take precedence.',
      '',
      ...instructions.map((file) =>
        [
          `## Default Locode instructions: ${file.title}`,
          file.content,
          file.truncated ? '[Instruction file truncated by agent sidecar.]' : '',
          '',
        ]
          .filter(Boolean)
          .join('\n'),
      ),
    ].join('\n');
  } catch {
    return undefined;
  }
}

function safeDbName(projectId: string): string {
  return projectId.replace(/[^A-Za-z0-9_-]/g, '_') || 'default';
}
