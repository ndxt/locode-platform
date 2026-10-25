import { createToolSearchTool } from '@local/claude-code-agent-runtime/browser';
import {
  MODEL_MALFORMED_TOOL_CALL_CODE,
  MODEL_PROVIDER_INCOMPLETE_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
  TOOL_INPUT_SCHEMA_INVALID_CODE,
  ToolInputAdmissionError,
  ToolLoopGuard,
  DurableUserInputQueue,
  admitRuntimeToolCall,
  partitionDelegationToolCalls,
  assertDirectedToolInputRecoveryCalls,
  createAgentTraceContext,
  createChildAgentTraceContext,
  createMemoryStorageAdapter,
  createToolPool,
  createBuiltInAgentDefinitions,
  emitAgentTrace,
  flushAgentTrace,
  isStructuredModelError,
  isRawToolInput,
  protocolOutcomeForStopReason,
  resolveToolInputRecoveryTarget,
  toolCallDiagnosticHash,
  toAgentTraceError,
  type AgentTraceContext,
  type AgentTraceEventInput,
  type AgentCapabilities,
  type AgentDefinition,
  type AgentDefinitionView,
  type AgentRuntime,
  type AgentSession,
  type AgentSessionMode,
  type AgentStreamEvent,
  type EnqueueUserInput,
  type QueuedUserInput,
  type CompactSessionOptions,
  type CreateRuntimeOptions,
  type CreateSessionOptions,
  type LoadedSkill,
  type PermissionDecision,
  type PermissionMode,
  type RuntimeAppState,
  type RuntimeAttachmentService,
  type RuntimeMessage,
  type RuntimeMemoryService,
  type RuntimeTool,
  type RuntimeWebFetchService,
  type SkillDefinition,
  type SkillDefinitionView,
  type SkillEffort,
  type SkillResourceProvider,
  type SkillToolDefinition,
  type StorageAdapter,
  type ThinkingRuntimeOptions,
  type ToolExecutionContext,
  type ToolExecutionResult,
  type ToolPermissionRequest,
  type ToolRegistry,
  type ToolServices,
  type UserInput,
  type SubagentResult,
  type SubagentRunMetrics,
  type SubagentRun,
  type SubagentRunListener,
  SubagentCoordinator,
  PermissionChannel,
  requestTurnLimitExtension,
  clipCompactText,
  COMPACT_FILE_REFERENCE_POLICY,
  SubagentError,
  createSubagentFileActivity,
  createScopedWorkspaceAdapter,
  resolveSubagentWriteScopes,
  formatSubagentResultsForParent,
  isTerminalSubagentState,
  recordSubagentFileActivity,
  resolveWorkspaceWriterScopes,
  subagentDelegationGuidance,
  toolAllowedForWorkspaceCapabilities,
  toolInputRecoveryMessage,
  hasSkillInstructions,
  skillInstructionMetadata,
  measureModelContext,
  batchReport,
  batchSummary,
  batchFileIntent,
  batchDisposition,
  selectBatchTargets,
  settleCompletedBatch,
  updateBatchTargets,
  persistBatch,
  restoreBatch,
  verifyBatchTargets,
  type BatchProgress,
} from '@local/claude-code-agent-runtime/browser';
import {
  PI_AGENT_CAPABILITIES,
  PI_AGENT_DESCRIPTOR,
  type AgentEngineFactory,
  type AgentEngineRegistration,
} from '@shenbi/agent-runtime';
import { PiModelProvider } from './modelProvider.js';
import {
  PiAgentHarness,
  PiPartialTurnError,
  type PiAssistantTurn,
  type PiHarnessEvent,
  type PiToolCall,
  PiToolStreamError,
} from './upstream/agentHarness.js';
import { PI_ALWAYS_ACTIVE_TOOL_NAMES, createReadSkillResourceTool } from './tools.js';

export interface PiToolActivationOptions {
  maxActivatedTools?: number;
}

export interface PiSessionEntry {
  id: string;
  sessionId: string;
  parentSessionId?: string;
  sequence: number;
  createdAt: string;
  kind: 'message' | 'compaction' | 'fork';
  payload: unknown;
}

export interface PiSessionEntryStore {
  replaceSession(sessionId: string, entries: PiSessionEntry[]): Promise<void>;
  deleteSession?(sessionId: string): Promise<void>;
}

export interface PiAgentRuntimeOptions extends CreateRuntimeOptions {
  systemPrompt?: string;
  skillResources?: SkillResourceProvider;
  sessionEntryStore?: PiSessionEntryStore;
  toolActivation?: PiToolActivationOptions;
}

type PiLoopState = {
  agentId?: string;
  activatedToolNames: Set<string>;
  allowedTools?: string[];
  agentAllowedTools?: string[];
  disallowedTools?: string[];
  strictAllowedTools?: boolean;
  activeSkillTools?: SkillToolDefinition[];
  model?: string;
  effort?: SkillEffort;
  thinking?: ThinkingRuntimeOptions;
  access?: 'read' | 'write';
  writeScopes?: string[];
  workspace?: CreateRuntimeOptions['adapters']['workspace'];
  fileState?: Map<string, unknown>;
  appState?: MutableAppState;
  systemPrompt?: string;
  executionPolicy?: Pick<
    AgentDefinition,
    | 'resourceReadLimit'
    | 'firstWriteReminderTurn'
    | 'stallWithoutWriteTurn'
    | 'noProgressReminderTurns'
    | 'noProgressStopTurns'
    | 'requirePageWorkflowMilestones'
  >;
  executionMetrics?: SubagentRunMetrics;
  executionUsage?: Record<string, number>;
  resourceReadKeys?: Set<string>;
  runStartedAt?: number;
  progressMilestones?: Set<string>;
  progressVersion?: number;
  observedProgressVersion?: number;
  noProgressTurns?: number;
  noProgressReminderSent?: boolean;
  toolLoopGuard?: ToolLoopGuard;
};

type PiLoopResult = {
  text: string;
  stopReason?: string | null;
  usage?: Record<string, number>;
};

type PiActiveToolRunner = {
  index: number;
  call: PiToolCall;
  iterator: AsyncGenerator<AgentStreamEvent, ToolExecutionResult>;
  next: Promise<IteratorResult<AgentStreamEvent, ToolExecutionResult>>;
};

type MutableAppState = {
  permissionMode: PermissionMode;
  prePlanMode?: PermissionMode;
  planModeExitNotice?: RuntimeAppState['planModeExitNotice'];
  todos: RuntimeAppState['todos'];
  batchProgress?: BatchProgress;
};

type PiResolvedPlanMode = {
  enabled: boolean;
  plansDirectory: string;
  planFilePath: string;
};

const MAX_TOOL_INPUT_RECOVERY_ATTEMPTS = 2;
const MAX_ADMISSION_TOOL_INPUT_RECOVERY_ATTEMPTS = 1;
const OVERSIZED_TOOL_ARGUMENT_CHARS = 16_000;
const MAX_OUTPUT_TOKEN_RECOVERY_ATTEMPTS = 1;

type PiToolInputRecoveryGroup = {
  id: string;
  toolName: string;
  attempt: number;
};

class PiAgentTurnLimitError extends Error {
  readonly code = 'AGENT_MAX_TURNS';

  constructor(maxTurns: number, lastText: string) {
    super(`ShenBi Mini exceeded the configured turn limit (${maxTurns}) after: ${lastText}`);
    this.name = 'PiAgentTurnLimitError';
  }
}

class PiAgentStalledBeforeWriteError extends Error {
  readonly code = 'AGENT_STALLED_BEFORE_WRITE';

  constructor(turn: number) {
    super(`Page writer stopped before model turn ${turn}: no workspace write was attempted.`);
    this.name = 'PiAgentStalledBeforeWriteError';
  }
}

class PiAgentNoProgressError extends Error {
  readonly code = 'AGENT_NO_PROGRESS';

  constructor(turns: number) {
    super(
      `Page writer stopped after ${turns} consecutive model turns without a new workflow milestone.`,
    );
    this.name = 'PiAgentNoProgressError';
  }
}

export async function createPiAgentRuntime(options: PiAgentRuntimeOptions): Promise<AgentRuntime> {
  return new PiAgentRuntime(options);
}

export class PiAgentRuntime implements AgentRuntime {
  readonly engineId = 'pi' as const;
  readonly capabilities: AgentCapabilities = PI_AGENT_CAPABILITIES;
  private readonly options: PiAgentRuntimeOptions;
  private readonly storage: StorageAdapter;
  private readonly modelProvider: PiModelProvider;
  private readonly sessions = new Map<string, PiAgentSession>();

  constructor(options: PiAgentRuntimeOptions) {
    const browserAdapters = { ...options.adapters };
    delete browserAdapters.mcp;
    this.options = {
      ...options,
      adapters: browserAdapters,
      subagents: {
        ...(options.subagents ?? {}),
        enabled: options.subagents?.enabled ?? false,
        delegationMode: options.subagents?.delegationMode ?? 'assist',
      },
    };
    this.storage = browserAdapters.storage ?? createMemoryStorageAdapter();
    this.modelProvider = new PiModelProvider(browserAdapters.model);
  }

  async createSession(options: CreateSessionOptions): Promise<AgentSession> {
    const currentDirectory = options.currentDirectory ?? options.cwd;
    let sessionId = options.sessionId;
    let initialMessages: RuntimeMessage[] = [];
    if (options.resume) {
      if (!sessionId) {
        sessionId = (
          await this.storage.getLatestSession?.({
            cwd: currentDirectory,
            engineId: 'pi',
          })
        )?.sessionId;
      }
      if (sessionId) {
        initialMessages = normalizeLegacyPiCompactionMessages(
          await this.storage.readTranscript(sessionId),
        );
      }
    }
    sessionId ??= `pi_session_${randomId()}`;
    const skills = await this.loadSkills(currentDirectory);
    const agents =
      this.options.subagents?.enabled === true
        ? await this.loadAgents(currentDirectory)
        : createBuiltInAgentDefinitions();
    const planMode = await resolvePlanMode({
      cwd: currentDirectory,
      sessionId,
      permissionMode: options.permissionMode ?? this.options.permissionMode ?? 'default',
      workspace: this.options.adapters.workspace,
      runtime: this.options.planMode,
      session: options.planMode,
    });
    const attachmentStore =
      this.options.attachments?.enabled && this.options.services?.createAttachmentService
        ? await this.options.services.createAttachmentService({
            sessionId,
            cwd: options.cwd,
            currentDirectory,
            workspace: this.options.adapters.workspace,
            options: this.options.attachments,
          })
        : undefined;
    const memoryLoader =
      this.options.memory?.enabled && this.options.services?.createMemoryService
        ? await this.options.services.createMemoryService({
            cwd: options.cwd,
            currentDirectory,
            workspace: this.options.adapters.workspace,
            options: this.options.memory,
          })
        : undefined;
    const webFetchClient =
      this.options.webFetch?.enabled && this.options.services?.createWebFetchService
        ? await this.options.services.createWebFetchService({
            model: options.model ?? this.options.defaultModel,
            modelAdapter: this.modelProvider,
            options: this.options.webFetch,
          })
        : undefined;
    const session = new PiAgentSession({
      runtimeOptions: this.options,
      sessionOptions: options,
      sessionId,
      currentDirectory,
      modelProvider: this.modelProvider,
      storage: this.storage,
      skills,
      agents,
      initialMessages,
      batchProgress: options.resume ? await restoreBatch(this.storage, sessionId) : undefined,
      planMode,
      attachmentStore,
      memoryLoader,
      webFetchClient,
    });
    this.sessions.set(sessionId, session);
    await session.persist();
    return session;
  }

  async listAgents(cwd = this.options.adapters.workspace.cwd()): Promise<AgentDefinitionView[]> {
    if (this.options.subagents?.enabled === false) return [];
    return (await this.loadAgents(cwd)).map((agent) => ({
      name: agent.name,
      description: agent.description,
      source: agent.source,
      tools: agent.tools,
      access: agent.access,
      model: agent.roleModel ?? agent.model,
    }));
  }

  async listSkills(cwd = this.options.adapters.workspace.cwd()): Promise<SkillDefinitionView[]> {
    return (await this.loadSkills(cwd)).filter((skill) => !skill.hidden).map(skillDefinitionView);
  }

  async resolvePermission(requestId: string, decision: PermissionDecision): Promise<void> {
    let lastError: unknown;
    for (const session of this.sessions.values()) {
      try {
        await session.resolvePermission(requestId, decision);
        return;
      } catch (error) {
        lastError = error;
      }
    }
    throw lastError instanceof Error
      ? lastError
      : new Error(`No pending Pi permission request: ${requestId}`);
  }

  async dispose(): Promise<void> {
    await Promise.all([...this.sessions.values()].map((session) => session.dispose()));
    this.sessions.clear();
  }

  private async loadSkills(cwd: string): Promise<SkillDefinition[]> {
    const provider = this.options.adapters.skills;
    if (!provider) return [];
    return dedupeByName(
      await provider.listSkills({
        cwd,
        workspace: this.options.adapters.workspace,
      }),
    );
  }

  private async loadAgents(cwd: string): Promise<AgentDefinition[]> {
    const project =
      (await this.options.adapters.agents?.listAgents({
        cwd,
        workspace: this.options.adapters.workspace,
      })) ?? [];
    return dedupeByName([...project, ...createBuiltInAgentDefinitions()]);
  }
}

export class PiAgentSession implements AgentSession {
  readonly engineId = 'pi' as const;
  readonly capabilities: AgentCapabilities = PI_AGENT_CAPABILITIES;
  readonly id: string;
  private readonly runtimeOptions: PiAgentRuntimeOptions;
  private readonly currentDirectory: string;
  private readonly modelProvider: PiModelProvider;
  private readonly storage: StorageAdapter;
  private readonly harness: PiAgentHarness;
  private readonly permissionChannel: PiPermissionChannel;
  private readonly fileState = new Map<string, unknown>();
  private readonly batchTargets = new Set<string>();
  private readonly continuations = new Map<string, { content: string; offset: number }>();
  private readonly forkPersistedCounts = new Map<string, number>();
  private readonly attachmentStore?: RuntimeAttachmentService;
  private readonly memoryLoader?: RuntimeMemoryService;
  private readonly webFetchClient?: RuntimeWebFetchService;
  private readonly planMode: PiResolvedPlanMode;
  private readonly agents: AgentDefinition[];
  private readonly subagentCoordinator: SubagentCoordinator;
  private readonly baseSystemPrompt?: string;
  private readonly metadata: Record<string, unknown>;
  private readonly appState: MutableAppState;
  private readonly loopState: PiLoopState;
  private skills: SkillDefinition[];
  private disposed = false;
  private sending = false;
  private runAbortController?: AbortController;
  private sequence = 0;
  private compactionCount = 0;
  private readonly userInputQueue: DurableUserInputQueue;

  private emitTrace(
    context: AgentTraceContext,
    event: Omit<AgentTraceEventInput, 'source' | 'context'>,
  ): void {
    emitAgentTrace(this.runtimeOptions.adapters.trace, {
      ...event,
      source: 'pi-runtime',
      context,
    });
  }

  constructor(input: {
    runtimeOptions: PiAgentRuntimeOptions;
    sessionOptions: CreateSessionOptions;
    sessionId: string;
    currentDirectory: string;
    modelProvider: PiModelProvider;
    storage: StorageAdapter;
    skills: SkillDefinition[];
    agents: AgentDefinition[];
    initialMessages: RuntimeMessage[];
    batchProgress?: BatchProgress;
    planMode: PiResolvedPlanMode;
    attachmentStore?: RuntimeAttachmentService;
    memoryLoader?: RuntimeMemoryService;
    webFetchClient?: RuntimeWebFetchService;
  }) {
    this.id = input.sessionId;
    this.runtimeOptions = input.runtimeOptions;
    this.currentDirectory = input.currentDirectory;
    this.modelProvider = input.modelProvider;
    this.storage = input.storage;
    this.skills = input.skills;
    this.agents = input.agents;
    this.subagentCoordinator = new SubagentCoordinator({
      maxActive: input.runtimeOptions.subagents?.maxConcurrent,
      maxQueued: input.runtimeOptions.subagents?.maxQueued,
      maxTotalPerRoot: input.runtimeOptions.subagents?.maxTotalPerRoot,
      maxDepth: input.runtimeOptions.subagents?.maxDepth,
      maxRunMs: input.runtimeOptions.subagents?.maxRunMs,
      trace: input.runtimeOptions.adapters.trace,
    });
    this.harness = new PiAgentHarness(input.modelProvider, input.initialMessages);
    this.compactionCount = input.initialMessages.filter(
      (message) => message.metadata?.runtime === 'pi_compaction',
    ).length;
    this.permissionChannel = new PiPermissionChannel(
      input.runtimeOptions.adapters.permissions,
      this.id,
      input.storage,
      input.sessionOptions.resume === true,
    );
    this.planMode = input.planMode;
    this.attachmentStore = input.attachmentStore;
    this.memoryLoader = input.memoryLoader;
    this.webFetchClient = input.webFetchClient;
    this.baseSystemPrompt = input.runtimeOptions.systemPrompt;
    this.metadata = {
      ...(input.sessionOptions.metadata ?? {}),
      engineId: 'pi',
    };
    this.userInputQueue = new DurableUserInputQueue({
      sessionId: this.id,
      engineId: 'pi',
      storage: this.storage,
      prepare: async (input) => {
        if (input.attachments?.length && !this.attachmentStore)
          throw new Error('Attachment preparation is unavailable for this session.');
        const prepared = await this.attachmentStore?.prepare(input.text, input.attachments);
        if (input.attachments?.length && prepared?.records.length !== input.attachments.length)
          throw new Error(
            'Attachment preparation did not complete; preserve the draft attachments.',
          );
        return {
          id: '',
          role: 'user',
          content: prepared?.text ?? input.text,
          contentBlocks: prepared?.contentBlocks,
          metadata: {
            ...input.metadata,
            ...(prepared?.records?.length ? { attachments: prepared.records } : {}),
          },
        };
      },
    });
    this.appState = {
      permissionMode:
        input.sessionOptions.permissionMode ?? input.runtimeOptions.permissionMode ?? 'default',
      todos: [],
      batchProgress: input.batchProgress,
    };
    this.loopState = {
      activatedToolNames: new Set(),
      model: input.sessionOptions.model ?? input.runtimeOptions.defaultModel,
      fileState: this.fileState,
      appState: this.appState,
    };
  }

  async setMode(mode: AgentSessionMode): Promise<void> {
    this.assertIdle();
    if (mode === 'design') {
      if (this.appState.permissionMode !== 'plan') {
        this.appState.prePlanMode = this.appState.permissionMode;
      }
      this.appState.permissionMode = 'plan';
      return;
    }
    this.appState.permissionMode = this.appState.prePlanMode ?? 'default';
    this.appState.prePlanMode = undefined;
  }

  enterPlanMode(): void {
    this.assertIdle();
    if (this.appState.permissionMode !== 'plan') {
      this.appState.prePlanMode = this.appState.permissionMode;
    }
    this.appState.permissionMode = 'plan';
  }

  async updatePlanFilePath(planFilePath: string): Promise<string> {
    this.assertIdle();
    const resolved = await this.runtimeOptions.adapters.workspace.resolvePath(
      planFilePath,
      this.currentDirectory,
    );
    this.planMode.planFilePath = resolved;
    this.planMode.plansDirectory = dirname(resolved);
    return resolved;
  }

  async *send(input: string | UserInput): AsyncIterable<AgentStreamEvent> {
    this.assertActive();
    if (this.sending) throw new Error('Pi session already has an active send() stream.');
    this.sending = true;
    this.runAbortController = new AbortController();
    this.loopState.toolLoopGuard = new ToolLoopGuard();
    this.batchTargets.clear();
    const requestedTrace = typeof input === 'string' ? undefined : input.trace;
    const trace = createAgentTraceContext({
      ...(requestedTrace ?? {}),
      sessionId: this.id,
      rootSessionId: requestedTrace?.rootSessionId ?? this.id,
      level: requestedTrace?.level ?? 'metadata',
    });
    const startedAt = Date.now();
    const executionPolicy = typeof input === 'string' ? undefined : input.executionPolicy;
    const preloadedSkillNames = [
      ...new Set((executionPolicy?.preloadSkills ?? []).map((name) => name.trim()).filter(Boolean)),
    ];
    const policyAllowedTools = [
      ...new Set((executionPolicy?.allowedTools ?? []).map((name) => name.trim()).filter(Boolean)),
    ];
    const previousPolicyModel = this.loopState.model;
    const previousPolicyEffort = this.loopState.effort;
    let completedNormally = false;
    this.emitTrace(trace, {
      level: 'info',
      category: 'run',
      name: 'started',
      data: {
        engineId: 'pi',
        model: this.loopState.model,
      },
    });
    try {
      const unsupportedBudgetFields = executionPolicy
        ? (
            [
              'maxCompletedModelRequests',
              'maxRunMs',
              'stopOnOutputTokenLimit',
              'maxConsecutiveUnchangedToolResults',
            ] as const
          ).filter((field) => executionPolicy[field] !== undefined)
        : [];
      if (unsupportedBudgetFields.length > 0) {
        throw Object.assign(
          new Error(
            `ShenBi Mini does not support per-send execution policy fields: ${unsupportedBudgetFields.join(', ')}.`,
          ),
          { code: 'unsupported_execution_policy' },
        );
      }
      this.loopState.activatedToolNames.clear();
      this.loopState.allowedTools = undefined;
      this.loopState.strictAllowedTools = undefined;
      this.loopState.activeSkillTools = undefined;
      yield {
        type: 'session_init',
        sessionId: this.id,
        engineId: 'pi',
        model: this.loopState.model,
        tools: this.buildTools(this.loopState).map((tool) => tool.name),
        agents:
          this.runtimeOptions.subagents?.enabled === true
            ? this.agents.map((agent) => ({
                name: agent.name,
                description: agent.description,
                source: agent.source,
                tools: agent.tools,
                access: agent.access,
                model: agent.roleModel ?? agent.model,
              }))
            : [],
        skills: this.skills.filter((skill) => !skill.hidden).map(skillDefinitionView),
        permissionMode: this.appState.permissionMode,
      };

      const normalized = await this.normalizeInput(input, trace);
      this.harness.replaceMessages(completeInterruptedPiToolGroups(this.harness.getMessages()));
      if (typeof input !== 'string' && Number.isFinite(input.createdAt))
        normalized.message.createdAt = input.createdAt;
      this.harness.appendMessages([normalized.message]);
      for (const skillName of preloadedSkillNames) {
        yield { type: 'skill_start', skill: skillName };
        const loaded = await this.runtimeOptions.adapters.skills?.loadSkill(skillName, {
          cwd: this.currentDirectory,
          workspace: this.runtimeOptions.adapters.workspace,
          sessionId: this.id,
        });
        if (!loaded) throw new Error(`Preloaded skill not found: ${skillName}`);
        if (loaded.context === 'fork') {
          throw new Error(`Preloaded skill must use inline context: ${skillName}`);
        }
        this.applyLoadedSkill(loaded);
        yield {
          type: 'skill_result',
          skill: loaded.name,
          result: loaded.progressMessage ?? `Skill loaded: ${loaded.userFacingName ?? loaded.name}`,
        };
      }
      if (executionPolicy?.allowedTools) {
        this.assertToolPolicyCompatible(policyAllowedTools, this.loopState);
        this.loopState.allowedTools = policyAllowedTools;
        this.loopState.strictAllowedTools = true;
      }
      const slashSkill = await this.resolveSlashSkill(normalized.originalText);
      if (slashSkill) {
        yield {
          type: 'skill_start',
          skill: slashSkill.skill.name,
          args: slashSkill.args,
        };
        if (slashSkill.skill.context === 'fork') {
          if (executionPolicy) {
            throw new Error(
              'Fork skills are unavailable while a per-send execution policy is active',
            );
          }
          let forkResult = '';
          for await (const event of this.runForkSkill(
            slashSkill.skill,
            slashSkill.args,
            this.loopState,
            0,
            trace,
          )) {
            yield event;
            if (event.type === 'subagent_result' && typeof event.result === 'string') {
              forkResult = event.result;
            }
          }
          yield {
            type: 'skill_result',
            skill: slashSkill.skill.name,
            result: forkResult,
          };
          this.harness.appendMessages([
            {
              id: `pi_assistant_${randomId()}`,
              engineId: 'pi',
              role: 'assistant',
              content: forkResult,
              metadata: { runtime: 'fork_skill_result', skill: slashSkill.skill.name },
            },
          ]);
          await this.persist('message', trace);
          this.emitTrace(trace, {
            level: 'info',
            category: 'run',
            name: 'completed',
            durationMs: Date.now() - startedAt,
            data: { stopReason: 'skill_fork' },
          });
          await flushAgentTrace(this.runtimeOptions.adapters.trace);
          completedNormally = true;
          yield {
            type: 'result',
            sessionId: this.id,
            text: forkResult,
            isError: false,
            stopReason: 'skill_fork',
          };
          return;
        }
        this.applyLoadedSkill(slashSkill.skill, slashSkill.args);
        if (executionPolicy?.allowedTools) this.loopState.allowedTools = policyAllowedTools;
        yield {
          type: 'skill_result',
          skill: slashSkill.skill.name,
          result:
            slashSkill.skill.progressMessage ??
            `Skill loaded: ${slashSkill.skill.userFacingName ?? slashSkill.skill.name}`,
        };
      }

      await this.persist('message', trace);
      const loop = this.runLoop(this.harness, this.loopState, {
        maxTurns: this.runtimeOptions.maxTurns ?? 80,
        depth: 0,
        trace,
        input,
      });
      let finalResult: PiLoopResult = { text: '', stopReason: 'end_turn' };
      while (true) {
        const step = await loop.next();
        if (step.done) {
          finalResult = step.value;
          break;
        }
        const hasBackgroundResultPending = this.subagentCoordinator
          .list(trace.rootRunId)
          .some((run) => run.background);
        if (!hasBackgroundResultPending || !isAssistantPresentationEvent(step.value)) {
          yield step.value;
        }
      }
      const backgroundRuns = this.subagentCoordinator
        .list(trace.rootRunId)
        .filter((run) => run.background);
      if (backgroundRuns.length > 0) {
        const waited = await this.subagentCoordinator.wait(
          backgroundRuns.map((run) => run.runId),
          this.runtimeOptions.subagents?.maxRunMs,
        );
        const remaining = waited.filter((run) => !isTerminalSubagentState(run.state));
        for (const run of remaining) {
          this.subagentCoordinator.cancel(run.runId, 'Parent completion barrier timed out.');
        }
        if (remaining.length > 0) {
          await this.subagentCoordinator.wait(
            remaining.map((run) => run.runId),
            1_000,
          );
        }
        const results = this.subagentCoordinator
          .list(trace.rootRunId)
          .filter((run) => run.background && run.result)
          .map((run) => run.result!);
        if (results.length > 0) {
          const injectedResults = formatSubagentResultsForParent(results);
          this.emitTrace(trace, {
            level: 'info',
            category: 'subagent',
            name: 'subagent.barrier.results_injected',
            data: {
              count: results.length,
              injectedResultsBytes: new TextEncoder().encode(injectedResults).byteLength,
            },
          });
          this.harness.appendMessages([
            {
              id: `pi_subagent_results_${randomId()}`,
              engineId: 'pi',
              role: 'user',
              content: injectedResults,
              metadata: { runtime: 'subagent_barrier', isMeta: true },
            },
          ]);
          const synthesis = this.runLoop(this.harness, this.loopState, {
            maxTurns: this.runtimeOptions.maxTurns ?? 80,
            depth: 0,
            trace,
            input,
          });
          while (true) {
            const step = await synthesis.next();
            if (step.done) {
              finalResult = step.value;
              break;
            }
            yield step.value;
          }
        }
      }
      await this.persist('message', trace);
      this.emitTrace(trace, {
        level: 'info',
        category: 'run',
        name: 'completed',
        durationMs: Date.now() - startedAt,
        data: { stopReason: finalResult.stopReason ?? 'end_turn' },
      });
      await flushAgentTrace(this.runtimeOptions.adapters.trace);
      completedNormally = true;
      yield {
        type: 'result',
        sessionId: this.id,
        text: this.withBatchReport(finalResult.text, input, finalResult.stopReason),
        isError: false,
        stopReason: finalResult.stopReason ?? 'end_turn',
        traceId: trace.traceId,
        runId: trace.runId,
      };
    } catch (error) {
      await this.finalizeFailedRootSubagents(
        trace,
        `Parent ShenBi Mini failed: ${errorMessage(error)}`,
      );
      const originalError = error instanceof PiPartialTurnError ? error.originalError : error;
      const aborted = isAbortError(error) || this.runAbortController.signal.aborted;
      const incomplete =
        !aborted &&
        ((isStructuredModelError(originalError) &&
          (originalError.code === MODEL_STREAM_INCOMPLETE_CODE ||
            originalError.code === MODEL_PROVIDER_INCOMPLETE_CODE ||
            originalError.diagnostics?.protocolOutcome === 'missing_terminal' ||
            originalError.diagnostics?.protocolOutcome === 'provider_incomplete')) ||
          (error instanceof PiPartialTurnError && error.partialTurn.stopReason === 'incomplete'));
      const message = aborted ? 'ShenBi Mini interrupted.' : errorMessage(originalError);
      const code = aborted
        ? 'PI_ABORTED'
        : incomplete
          ? MODEL_STREAM_INCOMPLETE_CODE
          : piRuntimeErrorCode(error);
      const stopReason = aborted
        ? 'aborted'
        : incomplete
          ? 'incomplete'
          : code === 'unsupported_execution_policy'
            ? 'unsupported_execution_policy'
            : code === 'AGENT_TASK_STALLED'
              ? 'task_stalled'
              : 'error';
      const errors = [message];
      try {
        await this.persist('message', trace);
      } catch (persistError) {
        this.emitTrace(trace, {
          level: 'error',
          category: 'checkpoint',
          name: 'failed',
          error: toAgentTraceError(persistError),
        });
      }
      this.emitTrace(trace, {
        level: aborted ? 'warn' : 'error',
        category: 'run',
        name: aborted ? 'aborted' : incomplete ? 'incomplete' : 'failed',
        durationMs: Date.now() - startedAt,
        data: {
          code,
          stopReason,
          errors,
          transportEnd: isStructuredModelError(originalError)
            ? originalError.diagnostics?.transportEnd
            : undefined,
          protocolOutcome: isStructuredModelError(originalError)
            ? originalError.diagnostics?.protocolOutcome
            : undefined,
        },
        error: toAgentTraceError(originalError),
      });
      await flushAgentTrace(this.runtimeOptions.adapters.trace);
      yield {
        type: 'runtime_error',
        message,
        code,
        error: serializeError(originalError),
        traceId: trace.traceId,
        runId: trace.runId,
        modelRequestId:
          error instanceof PiPartialTurnError ? error.trace?.modelRequestId : undefined,
      };
      yield {
        type: 'result',
        sessionId: this.id,
        text: this.withBatchReport(
          error instanceof PiPartialTurnError && error.partialTurn.text
            ? error.partialTurn.text
            : message,
          input,
        ),
        isError: true,
        stopReason,
        errors,
        traceId: trace.traceId,
        runId: trace.runId,
        modelRequestId:
          error instanceof PiPartialTurnError ? error.trace?.modelRequestId : undefined,
      };
    } finally {
      if (!completedNormally) {
        await this.finalizeFailedRootSubagents(
          trace,
          'Parent ShenBi Mini stream ended before successful completion.',
        );
      }
      this.sending = false;
      this.runAbortController = undefined;
      this.loopState.activatedToolNames.clear();
      this.loopState.allowedTools = undefined;
      this.loopState.strictAllowedTools = undefined;
      this.loopState.activeSkillTools = undefined;
      if (executionPolicy) {
        this.loopState.model = previousPolicyModel;
        this.loopState.effort = previousPolicyEffort;
      }
    }
  }

  async compact(options: CompactSessionOptions = {}): Promise<AgentStreamEvent> {
    this.assertIdle();
    const event = this.compactHarness(
      this.harness,
      options,
      await this.userInputQueue.protectedMessageIds(),
    );
    await this.persist('compaction');
    return event;
  }

  async enqueueUserInput(input: EnqueueUserInput): Promise<QueuedUserInput> {
    this.assertActive();
    if (this.metadata.visibility === 'internal' || this.metadata.parentSessionId)
      throw new Error('Additional user input belongs to a root session.');
    return this.userInputQueue.enqueue(input);
  }

  async listUserInputQueue(): Promise<QueuedUserInput[]> {
    this.assertActive();
    return this.userInputQueue.list();
  }

  interrupt(reason?: string): void {
    const message = reason ?? 'Pi session interrupted.';
    this.runAbortController?.abort(message);
    this.harness.abort(reason);
    const error = new Error(message);
    error.name = 'AbortError';
    this.permissionChannel.rejectAll(error);
    this.subagentCoordinator.cancelAll(undefined, message);
  }

  async getMessages(): Promise<RuntimeMessage[]> {
    this.assertActive();
    return this.harness.getMessages();
  }

  async refreshSkills(): Promise<void> {
    this.assertActive();
    this.runtimeOptions.adapters.skills?.clearCache?.();
    this.skills =
      (await this.runtimeOptions.adapters.skills?.listSkills({
        cwd: this.currentDirectory,
        workspace: this.runtimeOptions.adapters.workspace,
      })) ?? [];
  }

  async resolvePermission(requestId: string, decision: PermissionDecision): Promise<void> {
    this.assertActive();
    await this.permissionChannel.resolve(requestId, decision);
  }

  private async finalizeFailedRootSubagents(
    trace: AgentTraceContext,
    reason: string,
  ): Promise<void> {
    const activeRuns = this.subagentCoordinator
      .list(trace.rootRunId)
      .filter((run) => !isTerminalSubagentState(run.state));
    if (activeRuns.length === 0) return;

    const cancellation = Object.assign(new Error(reason), { name: 'AbortError' });
    for (const run of activeRuns) {
      this.permissionChannel.rejectForRun(run.runId, cancellation);
    }
    this.subagentCoordinator.cancelAll(trace.rootRunId, reason);
    await this.subagentCoordinator.wait(
      activeRuns.map((run) => run.runId),
      1_000,
    );
    this.emitTrace(trace, {
      level: 'warn',
      category: 'subagent',
      name: 'parent_failed_cleanup',
      data: {
        rootRunId: trace.rootRunId,
        canceledRunIds: activeRuns.map((run) => run.runId),
        reason,
      },
    });
  }

  listSubagents(rootRunId?: string): SubagentRun[] {
    this.assertActive();
    return this.subagentCoordinator.list(rootRunId);
  }

  cancelSubagent(runId: string, reason?: string): boolean {
    this.assertActive();
    return this.subagentCoordinator.cancel(runId, reason);
  }

  cancelAllSubagents(rootRunId?: string, reason?: string): number {
    this.assertActive();
    return this.subagentCoordinator.cancelAll(rootRunId, reason);
  }

  subscribeSubagents(listener: SubagentRunListener): () => void {
    this.assertActive();
    return this.subagentCoordinator.subscribe(listener);
  }

  async readSubagentTranscript(agentId: string): Promise<RuntimeMessage[]> {
    this.assertActive();
    return await this.storage.readSidechainTranscript(agentId);
  }

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.subagentCoordinator.cancelAll(undefined, 'Pi session disposed.');
    this.interrupt('Pi session disposed.');
    this.continuations.clear();
    this.forkPersistedCounts.clear();
    await this.harness.waitForIdle();
    await this.userInputQueue.waitForIdle();
  }

  async persist(
    kind: PiSessionEntry['kind'] = 'message',
    trace?: AgentTraceContext,
  ): Promise<void> {
    const checkpointTrace = trace
      ? createAgentTraceContext({
          ...trace,
          spanId: `span_${randomId()}`,
          parentSpanId: trace.spanId,
        })
      : undefined;
    if (checkpointTrace) {
      this.emitTrace(checkpointTrace, {
        level: 'debug',
        category: 'checkpoint',
        name: 'started',
        data: { kind },
      });
    }
    const messages = this.harness.getMessages();
    try {
      await persistBatch(this.storage, this.id, this.appState.batchProgress);
      await this.storage.writeTranscript?.(this.id, messages, {
        ...this.metadata,
        cwd: this.currentDirectory,
        model: this.loopState.model,
        engineId: 'pi',
        visibility: 'visible',
      });
      if (this.runtimeOptions.sessionEntryStore) {
        await this.runtimeOptions.sessionEntryStore.replaceSession(
          this.id,
          messages.map((message, index) => ({
            id: `${this.id}:${index}`,
            sessionId: this.id,
            parentSessionId:
              typeof message.metadata?.parentSessionId === 'string'
                ? message.metadata.parentSessionId
                : undefined,
            sequence: index,
            createdAt: new Date().toISOString(),
            kind: entryKindForMessage(message, kind),
            payload: message,
          })),
        );
      }
      if (checkpointTrace) {
        this.emitTrace(checkpointTrace, {
          level: 'debug',
          category: 'checkpoint',
          name: 'completed',
          data: { kind, messageCount: messages.length },
        });
      }
    } catch (error) {
      if (checkpointTrace) {
        this.emitTrace(checkpointTrace, {
          level: 'error',
          category: 'checkpoint',
          name: 'failed',
          data: { kind, messageCount: messages.length },
          error: toAgentTraceError(error),
        });
      }
      throw error;
    }
  }

  private withBatchReport(
    text: string,
    input: string | UserInput,
    stopReason?: string | null,
  ): string {
    const batch = selectBatchTargets(this.appState.batchProgress, this.batchTargets);
    if (
      !batch ||
      (batch.settled && stopReason !== 'task_verified' && stopReason !== 'needs_decision')
    )
      return text;
    return `${text}\n\n${batchReport(batch, /[\u3400-\u9fff]/.test(typeof input === 'string' ? input : input.text), this.appState.batchProgress)}`;
  }

  private async verifyBatchProgress(
    state: PiLoopState,
    options: Parameters<typeof verifyBatchTargets>[3] = {},
    signal?: AbortSignal,
  ): Promise<void> {
    if (this.appState.permissionMode === 'plan') return;
    const batch = this.appState.batchProgress;
    if (!batch || (!this.batchTargets.size && !options.requestedPaths?.length)) return;
    // Discovery activation controls model schemas, not host verification support.
    // Skill/per-send permissions still filter the complete verifier pool.
    await verifyBatchTargets(
      batch,
      this.buildTools(state, false, undefined, true),
      {
        workspace: this.runtimeOptions.adapters.workspace,
        currentDirectory: this.currentDirectory,
        abortSignal: signal ?? this.currentAbortSignal(),
        sessionId: this.id,
      },
      {
        ...options,
        ...(options.requestedPaths?.length
          ? { preserveUnselected: true }
          : { activePaths: this.batchTargets }),
      },
    );
    await persistBatch(this.storage, this.id, batch);
  }

  private async finalizeBatchToolResult(
    call: PiToolCall,
    tool: RuntimeTool,
    result: ToolExecutionResult,
    state: PiLoopState,
    signal?: AbortSignal,
  ): Promise<ToolExecutionResult> {
    if (!this.appState.batchProgress) return result;
    if (call.name === 'TodoWrite' && piToolResultSucceeded(result)) {
      if (!updateBatchTargets(this.batchTargets, call.input, result.data)) return result;
      // Save changed intent before any readback; ordinary todos/list/inspect do not change it.
      await persistBatch(this.storage, this.id, this.appState.batchProgress);
      const paths = (call.input as { updates?: Array<{ path: string; status?: string }> }).updates
        ?.filter((update) => update.status === 'verify')
        .map((update) => update.path);
      if (!this.batchTargets.size) return result;
      if (paths?.length)
        await this.verifyBatchProgress(state, { finalSweep: false, requestedPaths: paths }, signal);
      const current = selectBatchTargets(this.appState.batchProgress, this.batchTargets);
      if (!current) return result;
      const summary = batchSummary(current, paths, this.appState.batchProgress);
      return {
        ...result,
        content: summary,
        data: {
          ...(isRecord(result.data) ? result.data : {}),
          batchProgress: JSON.parse(summary),
        },
      };
    }
    if (tool.taskEffect && (piToolResultSucceeded(result) || tool.taskEffect === 'save')) {
      const paths = tool.taskTargets?.(call.input, result);
      if (paths?.length || (!tool.taskTargets && tool.taskEffect === 'save')) {
        // An uncertain save response must retain its intent before host readback.
        await persistBatch(this.storage, this.id, this.appState.batchProgress);
        await this.verifyBatchProgress(
          state,
          {
            finalSweep: false,
            captureExpected: tool.taskEffect === 'prepare',
            requestedPaths: paths,
            pathsFromWorkspaceRoot: true,
          },
          signal,
        );
      }
    }
    return result;
  }

  private async *runLoop(
    harness: PiAgentHarness,
    state: PiLoopState,
    options: {
      maxTurns: number;
      depth: number;
      agentId?: string;
      trace: AgentTraceContext;
      signal?: AbortSignal;
      checkpoint?: (phase: 'assistant' | 'tool_batch') => Promise<void>;
      input?: string | UserInput;
    },
  ): AsyncGenerator<AgentStreamEvent, PiLoopResult> {
    let lastText = '';
    const aggregateUsage = state.executionUsage ?? {};
    state.executionUsage ??= aggregateUsage;
    let activeToolInputRecovery: PiToolInputRecoveryGroup | undefined;
    let outputTokenRecoveryAttempts = 0;
    let turnLimit = options.maxTurns;
    let segmentTurns = options.maxTurns;
    let lastBatchState = '';
    let stalledBatchStops = 0;
    for (let turnIndex = 0; ; turnIndex += 1) {
      if (turnIndex >= turnLimit) {
        if (options.agentId) break;
        await options.checkpoint?.('tool_batch');
        const extension = yield* requestTurnLimitExtension({
          channel: this.permissionChannel,
          completedTurns: turnIndex,
          segmentTurns,
          runId: options.trace.runId,
          signal: options.signal ?? this.currentAbortSignal(),
        });
        if (!extension) break;
        if (extension.mode === 'unlimited') turnLimit = Infinity;
        else {
          segmentTurns = extension.additionalTurns;
          turnLimit = turnIndex + segmentTurns;
        }
        this.emitTrace(options.trace, {
          level: 'info',
          category: 'run',
          name: 'agent.turn_limit.extended',
          data: { ...extension, completedTurns: turnIndex },
        });
      }
      const turnNumber = turnIndex + 1;
      if (state.executionMetrics) state.executionMetrics.turns = turnNumber;
      const noProgressAction = evaluatePiNoProgress(state, turnNumber);
      if (noProgressAction === 'stop') {
        throw new PiAgentNoProgressError(state.noProgressTurns ?? 0);
      }
      if (noProgressAction === 'remind') {
        harness.appendMessages([
          {
            id: `pi_runtime_${randomId()}`,
            engineId: 'pi',
            role: 'user',
            content:
              'Runtime progress check: no new page milestone was reached in consecutive model turns. Continue with the next concrete milestone now: submit the PageSchema object, validate it, diff it, or report one precise blocker.',
            metadata: {
              runtime: 'no_progress_reminder',
              turn: turnNumber,
              phase: state.executionMetrics?.phase,
            },
          },
        ]);
      }
      if (
        state.executionPolicy?.stallWithoutWriteTurn === turnNumber &&
        (state.executionMetrics?.writeCalls ?? 0) + (state.executionMetrics?.editCalls ?? 0) === 0
      ) {
        throw new PiAgentStalledBeforeWriteError(turnNumber);
      }
      if (
        state.executionPolicy?.firstWriteReminderTurn === turnNumber &&
        (state.executionMetrics?.writeCalls ?? 0) + (state.executionMetrics?.editCalls ?? 0) === 0
      ) {
        harness.appendMessages([
          {
            id: `pi_runtime_${randomId()}`,
            engineId: 'pi',
            role: 'user',
            content:
              'Runtime guard: begin writing the complete delegated file now. Do not load more background material unless one specific missing fact blocks the write.',
            metadata: { runtime: 'first_write_required', turn: turnNumber },
          },
        ]);
      }
      const loopSignal = options.signal ?? this.currentAbortSignal();
      if (loopSignal.aborted) throw abortError(loopSignal.reason);
      const loopGuard = (state.toolLoopGuard ??= new ToolLoopGuard());
      if (
        (options.depth === 0 && (await this.userInputQueue.hasPending())) ||
        this.subagentCoordinator
          .list(options.trace.rootRunId)
          .some((run) => !isTerminalSubagentState(run.state))
      )
        loopGuard.resetContinuation();
      else {
        if (options.depth === 0)
          loopGuard.observeTaskProgress(
            selectBatchTargets(this.appState.batchProgress, this.batchTargets),
          );
        const loop = loopGuard.continuation();
        if (loop) {
          this.emitTrace(options.trace, {
            level: 'warn',
            category: 'tool',
            name: `loop.${loop.action}`,
            data: { callsWithoutProgress: loop.callsWithoutProgress },
          });
          if (loop.action === 'stalled')
            throw Object.assign(new Error(loop.message), { code: 'AGENT_TASK_STALLED' });
          harness.appendMessages([
            {
              id: `pi_tool_loop_${randomId()}`,
              engineId: 'pi',
              role: 'user',
              content: loop.message,
              metadata: { runtime: 'tool_loop_diagnosis', isMeta: true },
            },
          ]);
          await this.persist('message', options.trace);
        }
      }
      const turnId = `turn_${randomId()}`;
      const modelRequestId = `model_${randomId()}`;
      let queuedIds: string[] = [];
      if (options.depth === 0) {
        const messages = harness.getMessages();
        try {
          queuedIds = await this.userInputQueue.prepareRequest(
            messages,
            async () => {
              harness.replaceMessages(messages);
              await this.persist('message', options.trace);
            },
            loopSignal,
          );
        } finally {
          harness.replaceMessages(messages);
        }
      }
      const turnTrace = createAgentTraceContext({
        ...options.trace,
        agentId: options.agentId ?? options.trace.agentId,
        turnId,
        spanId: `span_${randomId()}`,
        parentSpanId: options.trace.spanId,
      });
      const turnStartedAt = Date.now();
      this.emitTrace(turnTrace, {
        level: 'info',
        category: 'turn',
        name: 'started',
        data: { turnIndex, depth: options.depth },
      });
      const tools = this.buildTools(state, options.depth === 0, activeToolInputRecovery?.toolName);
      const system = await this.buildSystemPrompt(tools, state);
      let usage = await this.contextUsage(
        system,
        harness.getModelMessages(),
        tools,
        state,
        modelRequestId,
        options.agentId,
      );
      if (usage.status === 'compact' && options.depth === 0) {
        this.emitTrace(turnTrace, {
          level: 'info',
          category: 'compaction',
          name: 'started',
          data: { reason: 'auto' },
        });
        const boundary = this.compactHarness(
          harness,
          {
            reason: 'auto',
            ...this.runtimeOptions.context?.compact,
          },
          await this.userInputQueue.protectedMessageIds(),
        );
        yield boundary;
        if (
          boundary.type === 'compact_boundary' &&
          isRecord(boundary.metadata) &&
          boundary.metadata.compacted === true
        ) {
          usage = {
            ...(await this.contextUsage(
              system,
              harness.getModelMessages(),
              tools,
              state,
              modelRequestId,
              options.agentId,
            )),
            compacted: true,
          };
        }
        this.emitTrace(turnTrace, {
          level: 'info',
          category: 'compaction',
          name: 'completed',
          data: { reason: 'auto', compactionCount: this.compactionCount },
        });
      }
      this.emitTrace(turnTrace, {
        level: usage.status === 'ok' ? 'debug' : 'warn',
        category: 'context',
        name: 'measured',
        data: {
          modelRequestId,
          status: usage.status,
          messageCount: usage.messageCount,
          inputTokensEstimate: usage.inputTokensEstimate,
          breakdown: usage.breakdown,
          sourceBreakdown: usage.sourceBreakdown,
          toolResultBreakdown: usage.toolResultBreakdown,
          estimateSource: usage.estimateSource,
          compacted: usage.compacted,
          maxInputTokens: usage.maxInputTokens,
          toolCount: tools.length,
        },
      });
      yield usage;

      const modelTrace = createAgentTraceContext({
        ...turnTrace,
        modelRequestId,
        spanId: `span_${randomId()}`,
        parentSpanId: turnTrace.spanId,
      });
      this.emitTrace(modelTrace, {
        level: 'info',
        category: 'model',
        name: 'request_started',
        data: {
          model: state.model,
          toolCount: tools.length,
          messageCount: harness.getMessages().length,
        },
      });
      const turnStream = harness.streamTurn({
        model: state.model,
        system,
        tools,
        toolChoice: activeToolInputRecovery ? 'required' : undefined,
        thinking: state.thinking ?? thinkingForEffort(this.runtimeOptions.thinking, state.effort),
        signal: options.signal ?? this.currentAbortSignal(),
        metadata: {
          ...this.metadata,
          agentId: options.agentId,
          traceId: modelTrace.traceId,
          runId: modelTrace.runId,
          rootRunId: modelTrace.rootRunId,
          subagent: Boolean(options.agentId),
          priority: options.agentId ? 'subagent' : 'foreground',
          contextComponents: {
            systemChars: system.length,
            toolSchemaChars: JSON.stringify(
              tools.map((tool) => ({
                name: tool.name,
                description: tool.description,
                inputSchema: tool.inputSchema,
              })),
            ).length,
            historyChars: harness
              .getModelMessages()
              .filter((message) => message.role !== 'tool')
              .reduce((sum, message) => sum + message.content.length, 0),
            toolResultChars: harness
              .getModelMessages()
              .filter((message) => message.role === 'tool')
              .reduce((sum, message) => sum + message.content.length, 0),
          },
          compactionCount: this.compactionCount,
        },
        trace: modelTrace,
      });
      let completed!: PiAssistantTurn;
      let requestConfirmed = false;
      const modelStartedAt = Date.now();
      if (state.executionMetrics) state.executionMetrics.modelRequests += 1;
      try {
        while (true) {
          const step = await turnStream.next();
          if (!requestConfirmed && !step.done) {
            requestConfirmed = true;
            for (const event of await this.userInputQueue.confirmRequest(queuedIds, modelTrace))
              yield event;
          }
          if (step.done) {
            completed = step.value;
            break;
          }
          const mapped = mapHarnessEvent(step.value, options.agentId);
          if (mapped) yield mapped;
        }
      } catch (error) {
        const originalError = error instanceof PiPartialTurnError ? error.originalError : error;
        if (isRecoverablePiToolInputError(originalError)) {
          const diagnostic = recordPiToolInputRejection(state, originalError);
          if (
            activeToolInputRecovery &&
            (!(originalError instanceof ToolInputAdmissionError) ||
              isMalformedToolJsonError(originalError)) &&
            activeToolInputRecovery.attempt < MAX_TOOL_INPUT_RECOVERY_ATTEMPTS
          ) {
            activeToolInputRecovery.attempt += 1;
            this.emitTrace(modelTrace, {
              level: 'warn',
              category: 'model',
              name: 'tool_input_recovery',
              durationMs: Date.now() - turnStartedAt,
              data: {
                attempt: activeToolInputRecovery.attempt,
                maxAttempts: MAX_TOOL_INPUT_RECOVERY_ATTEMPTS,
                errorCode: stableRuntimeErrorCode(originalError),
                recoveryGroupId: activeToolInputRecovery.id,
                toolName: activeToolInputRecovery.toolName,
                ...diagnostic,
              },
            });
            harness.appendMessages([
              piToolInputRecoveryRuntimeMessage(originalError, activeToolInputRecovery),
            ]);
            await options.checkpoint?.('assistant');
            continue;
          }
          if (activeToolInputRecovery) {
            this.emitTrace(modelTrace, {
              level: 'error',
              category: 'model',
              name: 'tool_input_recovery_exhausted',
              data: {
                attempt: activeToolInputRecovery.attempt + 1,
                errorCode: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
                recoveryGroupId: activeToolInputRecovery.id,
                toolName: activeToolInputRecovery.toolName,
                ...diagnostic,
              },
            });
            throw piToolInputRecoveryExhausted(originalError);
          }
          const recoveryTools = this.recoveryToolsForRegisteredButInactiveCall(
            originalError,
            state,
            tools,
            options.depth === 0,
          );
          const recovery = createPiToolInputRecoveryGroup(originalError, recoveryTools);
          if (recovery) {
            activeToolInputRecovery = recovery;
            this.emitTrace(modelTrace, {
              level: 'warn',
              category: 'model',
              name: 'tool_input_recovery',
              durationMs: Date.now() - turnStartedAt,
              data: {
                attempt: recovery.attempt,
                maxAttempts: MAX_TOOL_INPUT_RECOVERY_ATTEMPTS,
                errorCode: stableRuntimeErrorCode(originalError),
                recoveryGroupId: recovery.id,
                toolName: recovery.toolName,
                ...diagnostic,
              },
            });
            harness.appendMessages([piToolInputRecoveryRuntimeMessage(originalError, recovery)]);
            await options.checkpoint?.('assistant');
            continue;
          }
        }
        const incomplete =
          isStructuredModelError(originalError) &&
          (originalError.code === MODEL_STREAM_INCOMPLETE_CODE ||
            originalError.code === MODEL_PROVIDER_INCOMPLETE_CODE ||
            originalError.diagnostics?.protocolOutcome === 'missing_terminal' ||
            originalError.diagnostics?.protocolOutcome === 'provider_incomplete');
        this.emitTrace(modelTrace, {
          level: 'error',
          category: 'model',
          name: incomplete ? 'request_incomplete' : 'request_failed',
          durationMs: Date.now() - turnStartedAt,
          data: isStructuredModelError(originalError)
            ? {
                transportEnd: originalError.diagnostics?.transportEnd,
                protocolOutcome: originalError.diagnostics?.protocolOutcome,
              }
            : undefined,
          error: toAgentTraceError(originalError),
        });
        this.emitTrace(turnTrace, {
          level: 'error',
          category: 'turn',
          name: incomplete ? 'incomplete' : 'failed',
          durationMs: Date.now() - turnStartedAt,
          error: toAgentTraceError(originalError),
        });
        throw error;
      } finally {
        await turnStream.return(undefined as never);
        if (state.executionMetrics) {
          state.executionMetrics.modelDurationMs += Math.max(0, Date.now() - modelStartedAt);
        }
      }
      this.emitTrace(modelTrace, {
        level: 'info',
        category: 'model',
        name: 'request_completed',
        durationMs: Date.now() - turnStartedAt,
        data: {
          stopReason: completed.stopReason,
          textLength: completed.text.length,
          reasoningLength: completed.reasoning?.length ?? 0,
          toolCallCount: completed.toolCalls.length,
        },
      });
      mergePiUsage(aggregateUsage, completed.usage);
      lastText = completed.text;

      if (isPiOutputLimitStopReason(completed.stopReason)) {
        const outputLimitError = Object.assign(
          new Error(
            completed.toolCalls.length > 0
              ? 'Pi model output ended before its tool call could be safely executed.'
              : 'Pi model hit the output token limit before completing the turn.',
          ),
          {
            code:
              completed.toolCalls.length > 0 ? 'PI_TRUNCATED_TOOL_INPUT' : 'PI_OUTPUT_TOKEN_LIMIT',
          },
        );
        if (outputTokenRecoveryAttempts < MAX_OUTPUT_TOKEN_RECOVERY_ATTEMPTS) {
          outputTokenRecoveryAttempts += 1;
          this.emitTrace(modelTrace, {
            level: 'warn',
            category: 'model',
            name: 'output_token_recovery',
            data: {
              attempt: outputTokenRecoveryAttempts,
              maxAttempts: MAX_OUTPUT_TOKEN_RECOVERY_ATTEMPTS,
              errorCode: outputLimitError.code,
              stopReason: completed.stopReason,
            },
          });
          harness.appendMessages([
            ...(completed.text || completed.reasoning
              ? [assistantRuntimeMessage(completed, options.agentId, modelTrace)]
              : []),
            piOutputTokenRecoveryRuntimeMessage(
              completed.stopReason,
              outputTokenRecoveryAttempts,
              MAX_OUTPUT_TOKEN_RECOVERY_ATTEMPTS,
            ),
          ]);
          await options.checkpoint?.('assistant');
          continue;
        }
        this.emitTrace(modelTrace, {
          level: 'error',
          category: 'model',
          name: 'output_token_recovery_exhausted',
          data: {
            attempt: outputTokenRecoveryAttempts + 1,
            errorCode: outputLimitError.code,
            stopReason: completed.stopReason,
          },
        });
        throw new PiPartialTurnError(outputLimitError, completed, modelTrace);
      }

      outputTokenRecoveryAttempts = 0;

      const admittedCalls: PiToolCall[] = [];
      try {
        if (activeToolInputRecovery)
          assertDirectedToolInputRecoveryCalls(
            completed.toolCalls,
            activeToolInputRecovery.toolName,
          );
        for (const call of completed.toolCalls) {
          try {
            admitRuntimeToolCall(call, tools);
            admittedCalls.push(call);
          } catch (error) {
            if (
              error instanceof ToolInputAdmissionError &&
              error.code === TOOL_INPUT_SCHEMA_INVALID_CODE &&
              error.retryable &&
              !isRawToolInput(call.input) &&
              tools.some((tool) => tool.name === call.name)
            )
              continue;
            throw error;
          }
        }
      } catch (error) {
        if (activeToolInputRecovery) {
          const diagnostic = recordPiToolInputRejection(
            state,
            error,
            completed.toolCalls[0]?.input,
            tools[0]?.inputSchema,
          );
          this.emitTrace(modelTrace, {
            level: 'error',
            category: 'model',
            name: 'tool_input_recovery_exhausted',
            data: {
              attempt: activeToolInputRecovery.attempt + 1,
              errorCode: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
              recoveryGroupId: activeToolInputRecovery.id,
              toolName: activeToolInputRecovery.toolName,
              ...diagnostic,
            },
          });
          throw piToolInputRecoveryExhausted(error);
        }
        if (!(error instanceof ToolInputAdmissionError)) throw error;
        const recoveryTools = this.recoveryToolsForRegisteredButInactiveCall(
          error,
          state,
          tools,
          options.depth === 0,
        );
        const rejectedCall = completed.toolCalls.find((call) => call.name === error.toolName);
        const rejectedTool = recoveryTools.find((tool) => tool.name === error.toolName);
        const diagnostic = recordPiToolInputRejection(
          state,
          error,
          rejectedCall?.input,
          rejectedTool?.inputSchema,
        );
        const recovery = createPiToolInputRecoveryGroup(error, recoveryTools, rejectedCall);
        if (!recovery) throw error;
        activeToolInputRecovery = recovery;
        this.emitTrace(modelTrace, {
          level: 'warn',
          category: 'model',
          name: 'tool_input_recovery',
          data: {
            attempt: recovery.attempt,
            maxAttempts: MAX_ADMISSION_TOOL_INPUT_RECOVERY_ATTEMPTS,
            errorCode: error.code,
            recoveryGroupId: recovery.id,
            toolName: recovery.toolName,
            ...diagnostic,
          },
        });
        harness.appendMessages([piToolInputRecoveryRuntimeMessage(error, recovery)]);
        await options.checkpoint?.('assistant');
        continue;
      }
      if (activeToolInputRecovery) {
        this.emitTrace(modelTrace, {
          level: 'info',
          category: 'model',
          name: 'tool_input_recovery_completed',
          data: {
            attempt: activeToolInputRecovery.attempt,
            recoveryGroupId: activeToolInputRecovery.id,
            toolName: activeToolInputRecovery.toolName,
          },
        });
        activeToolInputRecovery = undefined;
      }
      recordPiPlannedToolCalls(admittedCalls, tools, state);
      const assistantMessage = assistantRuntimeMessage(completed, options.agentId, modelTrace);
      harness.appendMessages([assistantMessage]);
      await options.checkpoint?.('assistant');
      yield {
        type: 'assistant_message',
        createdAt: assistantMessage.createdAt,
        messageId: completed.messageId,
        text: completed.text,
        content: assistantContent(completed),
        agentId: options.agentId,
      };
      if (completed.stopReason === 'tool_calls' && completed.toolCalls.length === 0) {
        const error = Object.assign(
          new Error('Pi model stopped for tool calls without a parseable tool payload.'),
          { code: 'PI_MALFORMED_TOOL_CALL' },
        );
        throw new PiPartialTurnError(error, completed, modelTrace);
      }
      if (completed.toolCalls.length === 0) {
        if (
          options.depth === 0 &&
          !this.currentAbortSignal().aborted &&
          (await this.userInputQueue.hasPending())
        )
          continue;
        if (options.depth === 0 && this.appState.permissionMode !== 'plan') {
          await this.verifyBatchProgress(state);
          const batch = this.appState.batchProgress;
          const current = selectBatchTargets(batch, this.batchTargets);
          if (batch && current) {
            const disposition = batchDisposition(current);
            if (disposition === 'continue') {
              const signature = JSON.stringify(
                current.items.map((item) => ({
                  path: item.path,
                  status: item.status,
                  checks: item.checks,
                  fingerprint: item.verification?.fingerprint,
                  saved: item.verification?.saved,
                  valid: item.verification?.valid,
                  checksPassed: item.verification?.checksPassed,
                })),
              );
              stalledBatchStops = signature === lastBatchState ? stalledBatchStops + 1 : 0;
              lastBatchState = signature;
              if (stalledBatchStops >= 3)
                throw Object.assign(
                  new Error(
                    'Batch remains incomplete after repeated stops without progress. Progress saved.',
                  ),
                  { code: 'AGENT_TASK_STALLED' },
                );
              harness.appendMessages([
                {
                  id: `pi_batch_continue_${randomId()}`,
                  engineId: 'pi',
                  role: 'user',
                  content:
                    'Runtime completion check: the batch is NOT complete. Continue the next agreed targets with tools, working in small groups without pausing between groups. Read uncertain saves before retrying; add acceptance checks and request TodoWrite status=verify.',
                  metadata: { runtime: 'batch_continuation', isMeta: true },
                },
              ]);
              await this.persist('message', turnTrace);
              continue;
            }
            if (!this.currentAbortSignal().aborted && (await this.userInputQueue.hasPending()))
              continue;
            settleCompletedBatch(batch, this.batchTargets);
            completed.stopReason = disposition;
          }
        }
        if (
          options.depth === 0 &&
          !this.currentAbortSignal().aborted &&
          (await this.userInputQueue.hasPending())
        )
          continue;
        this.emitTrace(turnTrace, {
          level: 'info',
          category: 'turn',
          name: 'completed',
          durationMs: Date.now() - turnStartedAt,
          data: { stopReason: completed.stopReason ?? 'end_turn' },
        });
        return {
          text: completed.text,
          stopReason: completed.stopReason,
          usage: Object.keys(aggregateUsage).length > 0 ? aggregateUsage : undefined,
        };
      }

      const pendingNewMessages: RuntimeMessage[] = [];
      let planApproval: ToolExecutionResult | undefined;
      for (const batch of partitionDelegationToolCalls(completed.toolCalls, tools)) {
        const results = yield* this.executePiToolBatch(batch, tools, state, {
          depth: options.depth,
          agentId: options.agentId,
          trace: modelTrace,
          signal: options.signal,
          hasSkillInstructions: (skill, args) =>
            hasSkillInstructions(harness.getMessages(), skill, args, pendingNewMessages),
        });
        for (let index = 0; index < batch.length; index += 1) {
          const call = batch[index]!;
          const result = results[index]!;
          harness.appendMessages([
            toolRuntimeMessage(
              call,
              result.modelVisibleContent ?? result.content,
              result.isError === true,
              result,
            ),
          ]);
          pendingNewMessages.push(...(result.newMessages ?? []));
          await this.applyContextPatch(result, state, modelTrace);
          recordPiToolResult(call.name, result, state);
        }
        await options.checkpoint?.('tool_batch');
        const approvedIndex =
          options.depth === 0 &&
          options.input &&
          typeof options.input !== 'string' &&
          options.input.metadata?.chatMode === 'design'
            ? batch.findIndex(
                (call, index) =>
                  call.name === 'ExitPlanMode' && piToolResultSucceeded(results[index]!),
              )
            : -1;
        if (approvedIndex >= 0) {
          planApproval = results[approvedIndex]!;
          for (const call of completed.toolCalls.slice(
            completed.toolCalls.indexOf(batch[approvedIndex]!) + 1,
          )) {
            const content = 'Not executed: the planning turn ended after plan approval.';
            harness.appendMessages([toolRuntimeMessage(call, content, true)]);
            yield {
              type: 'tool_result',
              toolUseId: call.id,
              toolName: call.name,
              result: content,
              isError: true,
              rootRunId: modelTrace.rootRunId,
            };
          }
          break;
        }
      }
      // Keep all results of one assistant tool-call group contiguous. Inline
      // Skill instructions are user messages; interleaving them makes provider
      // adapters discard the incomplete tool group and repeat the Skill calls.
      harness.appendMessages(pendingNewMessages);
      this.emitTrace(turnTrace, {
        level: 'info',
        category: 'turn',
        name: 'completed',
        durationMs: Date.now() - turnStartedAt,
        data: { stopReason: completed.stopReason, toolCallCount: completed.toolCalls.length },
      });
      if (options.depth === 0) await this.persist('message', turnTrace);
      if (planApproval) {
        const signal = options.signal ?? this.currentAbortSignal();
        if (signal.aborted) throw abortError(signal.reason);
        return {
          text: completed.text || planApproval.content,
          stopReason: 'end_turn',
          usage: Object.keys(aggregateUsage).length > 0 ? aggregateUsage : undefined,
        };
      }
    }
    throw new PiAgentTurnLimitError(turnLimit, lastText);
  }

  private async *executeTool(
    call: PiToolCall,
    tools: RuntimeTool[],
    state: PiLoopState,
    options: {
      depth: number;
      agentId?: string;
      trace: AgentTraceContext;
      signal?: AbortSignal;
      hasSkillInstructions: ToolExecutionContext['hasSkillInstructions'];
    },
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
    const toolTrace = createAgentTraceContext({
      ...options.trace,
      toolUseId: call.id,
      spanId: `span_${randomId()}`,
      parentSpanId: options.trace.spanId,
    });
    const startedAt = Date.now();
    this.emitTrace(toolTrace, {
      level: 'info',
      category: 'tool',
      name: 'started',
      data: { toolName: call.name },
    });
    yield {
      type: 'tool_use_start',
      toolUseId: call.id,
      toolName: call.name,
      input: call.input,
      agentId: options.agentId,
    };
    const tool = tools.find((candidate) => candidate.name === call.name);
    if (!tool) {
      const missing = {
        content: `Tool is not available in the current Pi tool profile: ${call.name}`,
        isError: true,
        errorCode: 'PI_TOOL_UNAVAILABLE',
      };
      yield {
        type: 'tool_result',
        toolUseId: call.id,
        toolName: call.name,
        result: missing.content,
        isError: true,
        agentId: options.agentId,
        errorCode: missing.errorCode,
      };
      this.emitTrace(toolTrace, {
        level: 'error',
        category: 'tool',
        name: 'failed',
        durationMs: Date.now() - startedAt,
        data: { toolName: call.name, reason: 'unavailable' },
        error: { message: missing.content, code: 'PI_TOOL_UNAVAILABLE' },
      });
      return missing;
    }
    const context: ToolExecutionContext = {
      hasSkillInstructions: options.hasSkillInstructions,
      services: this.createToolServices(state, options.signal, options.trace, options.agentId),
      toolUseId: call.id,
      agentId: options.agentId,
      rootRunId: options.trace.rootRunId,
      toolResultMaxChars: this.runtimeOptions.context?.toolResultBudget?.maxModelChars,
      trace: options.trace,
      traceSink: this.runtimeOptions.adapters.trace,
      runSubagent: (input) =>
        this.runForkSubagent(input, state, options.depth + 1, call.id, toolTrace),
      subagents: this.subagentCoordinator,
      acquireWorkspaceWriter: async (targets) => {
        const writerLeaseScopes = !state.writeScopes?.length
          ? []
          : targets?.length
            ? await Promise.all(
                targets.map((target) =>
                  context.services.workspace.resolvePath(target, context.services.currentDirectory),
                ),
              )
            : await resolveWorkspaceWriterScopes(
                tool,
                call.input,
                context.services,
                state.writeScopes,
              );
        const release = await this.subagentCoordinator.acquireWriter(
          options.trace.runId,
          options.signal ?? this.currentAbortSignal(),
          writerLeaseScopes,
        );
        this.emitTrace(toolTrace, {
          level: 'debug',
          category: 'workspace',
          name: 'writer_acquired',
          data: {
            owner: options.trace.runId,
            toolName: call.name,
            scopes: writerLeaseScopes,
          },
        });
        let released = false;
        return () => {
          if (released) return;
          released = true;
          release();
          this.emitTrace(toolTrace, {
            level: 'debug',
            category: 'workspace',
            name: 'writer_released',
            data: { owner: options.trace.runId, toolName: call.name },
          });
        };
      },
    };
    let result: ToolExecutionResult;
    let executed = false;
    let inputRejection: ToolInputAdmissionError | undefined;
    let releaseWriter: (() => void) | undefined;
    const permissionTraces = new Map<string, AgentTraceContext>();
    const loopGuard = (state.toolLoopGuard ??= new ToolLoopGuard());
    const deferred = loopGuard.before(call, tool);
    try {
      if (!deferred) admitRuntimeToolCall(call, tools);
      if (
        !deferred &&
        tool.effects?.workspace === 'write' &&
        tool.effects.workspaceLease !== 'manual'
      ) {
        releaseWriter = await context.acquireWorkspaceWriter?.();
      }
      let generator: ReturnType<RuntimeTool['execute']> | undefined;
      if (!deferred) {
        executed = true;
        generator = tool.execute(call.input, context);
      }
      while (true) {
        if (!generator) {
          result = deferred!.result;
          break;
        }
        const step = await generator.next();
        if (step.done) {
          result = step.value;
          break;
        }
        if (step.value.type !== 'tool_use_start' && step.value.type !== 'tool_result') {
          if (step.value.type === 'permission_request') {
            const permissionTrace = createAgentTraceContext({
              ...toolTrace,
              spanId: `span_${randomId()}`,
              parentSpanId: toolTrace.spanId,
            });
            permissionTraces.set(step.value.requestId, permissionTrace);
            this.emitTrace(permissionTrace, {
              level: 'info',
              category: 'permission',
              name: 'requested',
              data: {
                requestId: step.value.requestId,
                toolName: step.value.toolName,
              },
            });
          } else if (step.value.type === 'permission_resolved') {
            const permissionTrace =
              permissionTraces.get(step.value.requestId) ??
              createAgentTraceContext({
                ...toolTrace,
                spanId: `span_${randomId()}`,
                parentSpanId: toolTrace.spanId,
              });
            this.emitTrace(permissionTrace, {
              level: 'info',
              category: 'permission',
              name: 'resolved',
              data: {
                requestId: step.value.requestId,
                behavior: step.value.decision.behavior,
              },
            });
            permissionTraces.delete(step.value.requestId);
          }
          yield step.value;
        }
      }
    } catch (error) {
      if (isAbortError(error) || (options.signal ?? this.currentAbortSignal()).aborted) {
        this.emitTrace(toolTrace, {
          level: 'warn',
          category: 'tool',
          name: 'aborted',
          durationMs: Date.now() - startedAt,
          data: { toolName: call.name },
          error: toAgentTraceError(error),
        });
        throw error;
      }
      result = {
        content: errorMessage(error),
        isError: true,
        errorCode: stableRuntimeErrorCode(error),
      };
      if (!executed && error instanceof ToolInputAdmissionError) {
        inputRejection = error;
        this.emitTrace(toolTrace, {
          level: 'warn',
          category: 'tool',
          name: 'input_rejected',
          data: {
            toolName: call.name,
            executed: false,
            ...sanitizedPiToolInputDiagnostic(error, call.input, tool.inputSchema),
          },
        });
      }
    } finally {
      releaseWriter?.();
    }
    if (options.depth === 0) {
      result = await this.finalizeBatchToolResult(call, tool, result, state, options.signal);
    }
    const guarded = deferred ?? loopGuard.after(call, result, tool);
    result = guarded.result;
    if (guarded.diagnostic) {
      this.emitTrace(toolTrace, {
        level: 'warn',
        category: 'tool',
        name: `loop.${guarded.diagnostic.action}`,
        data: { toolName: call.name, ...guarded.diagnostic },
      });
    }
    result = this.applyToolResultBudget(
      result,
      this.runtimeOptions.context?.toolResultBudget?.maxModelChars,
      call,
    );
    yield {
      type: 'tool_result',
      toolUseId: call.id,
      toolName: call.name,
      result: result.data ?? result.content,
      isError: result.isError,
      agentId: options.agentId,
      rootRunId: options.trace.rootRunId,
      errorCode: result.errorCode,
    };
    if (inputRejection)
      recordPiToolInputRejection(state, inputRejection, call.input, tool.inputSchema);
    this.emitTrace(toolTrace, {
      level: result.isError ? 'error' : 'info',
      category: 'tool',
      name: result.isError ? 'failed' : 'completed',
      durationMs: Date.now() - startedAt,
      data: {
        toolName: call.name,
        resultLength: (result.modelVisibleContent ?? result.content).length,
        executed,
        errorCode: result.errorCode,
        ...safePiToolTraceData(result.data),
      },
      ...(result.isError ? { error: { message: result.content, code: result.errorCode } } : {}),
    });
    return result;
  }

  private async *executePiToolBatch(
    calls: PiToolCall[],
    tools: RuntimeTool[],
    state: PiLoopState,
    options: {
      depth: number;
      agentId?: string;
      trace: AgentTraceContext;
      signal?: AbortSignal;
      hasSkillInstructions: ToolExecutionContext['hasSkillInstructions'];
    },
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult[]> {
    if (calls.length === 1) {
      const result = yield* this.executeTool(calls[0]!, tools, state, options);
      return [result];
    }
    const runners: PiActiveToolRunner[] = calls.map((call, index) => {
      const iterator = this.executeTool(call, tools, state, options);
      return { index, call, iterator, next: iterator.next() };
    });
    const results: Array<ToolExecutionResult | undefined> = new Array(calls.length);
    while (runners.length > 0) {
      const { runner, step } = await Promise.race(
        runners.map((runner) => runner.next.then((step) => ({ runner, step }))),
      );
      if (step.done) {
        results[runner.index] = step.value;
        runners.splice(runners.indexOf(runner), 1);
      } else {
        runner.next = runner.iterator.next();
        yield step.value;
      }
    }
    return results.map((result) => result!);
  }

  private async *runForkSubagent(
    input: {
      agentType: string;
      description: string;
      prompt: string;
      model?: string;
      allowedTools?: string[];
      effort?: SkillEffort;
      maxTurns?: number;
      parentToolUseId?: string;
      runInBackground?: boolean;
      access?: 'read' | 'write';
      writeScopes?: string[];
      acceptanceCriteria?: string[];
      referencedPaths?: string[];
      contextSummary?: string;
    },
    parentState: PiLoopState,
    depth: number,
    parentToolUseId?: string,
    parentTrace?: AgentTraceContext,
  ): AsyncGenerator<AgentStreamEvent, string> {
    if (depth > 1) throw new SubagentError('AGENT_MAX_DEPTH', 'Pi sub-agents cannot delegate.');
    const definition = this.agents.find((agent) => agent.name === input.agentType);
    if (!definition) {
      throw new SubagentError('AGENT_UNKNOWN_TYPE', `Unknown sub-agent type: ${input.agentType}`);
    }
    const trace =
      parentTrace ??
      createAgentTraceContext({
        sessionId: this.id,
        rootSessionId: this.id,
        level: 'metadata',
      });
    const access =
      input.access ?? definition.access ?? this.runtimeOptions.subagents?.defaultAccess ?? 'read';
    assertPiSubagentRoleAccess(definition, access);
    const roleModel =
      this.runtimeOptions.subagents?.roleModels?.[
        input.agentType as keyof NonNullable<typeof this.runtimeOptions.subagents.roleModels>
      ];
    const configuredModel =
      roleModel ??
      (definition.roleModel && definition.roleModel !== 'inherit'
        ? definition.roleModel
        : definition.model && definition.model !== 'inherit'
          ? definition.model
          : undefined);
    const requestedModel = input.model ?? configuredModel;
    const modelResolution = resolvePiSubagentModel(
      requestedModel,
      parentState.model,
      this.runtimeOptions.subagents?.availableModels,
      input.model !== undefined,
    );
    if (modelResolution.fallback) {
      this.emitTrace(trace, {
        level: 'warn',
        category: 'scheduler',
        name: 'subagent.model.fallback',
        data: { requestedModel, fallbackModel: parentState.model, agentType: input.agentType },
      });
    }
    const requestedWriteScopes = input.writeScopes ?? definition.defaultWriteScopes ?? [];
    if (access === 'read' && requestedWriteScopes.length > 0) {
      throw new SubagentError(
        'AGENT_ROLE_ACCESS_MISMATCH',
        'Read-only sub-agents cannot declare write_scopes. Use the implement role with access="write".',
      );
    }
    const writeScopes =
      access === 'write'
        ? await resolveSubagentWriteScopes(
            this.runtimeOptions.adapters.workspace,
            this.currentDirectory,
            requestedWriteScopes,
          )
        : [];
    if (access === 'write' && !writeScopes?.length) {
      throw new SubagentError(
        'AGENT_WRITE_SCOPE_REQUIRED',
        'Write-enabled sub-agents require at least one explicit write scope.',
      );
    }
    const handle = this.subagentCoordinator.start(
      {
        traceId: trace.traceId,
        rootRunId: trace.rootRunId,
        parentRunId: trace.runId,
        parentAgentId: trace.agentId,
        sessionId: this.id,
        rootSessionId: trace.rootSessionId ?? this.id,
        agentType: input.agentType,
        description: input.description,
        prompt: input.prompt,
        cwd: this.currentDirectory,
        access,
        writeScopes,
        acceptanceCriteria: input.acceptanceCriteria,
        referencedPaths: input.referencedPaths,
        contextSummary: input.contextSummary,
        model: modelResolution.model,
        maxTurns: input.maxTurns ?? definition.maxTurns,
        maxRunMs: definition.maxRunMs,
        depth,
        background: input.runInBackground,
        parentToolUseId: input.parentToolUseId ?? parentToolUseId,
      },
      async (execution) => {
        const agentId = execution.run.agentId;
        const contextPackBytes = new TextEncoder().encode(
          JSON.stringify(execution.context),
        ).byteLength;
        const childController = followingAbortController(execution.signal);
        const childTrace = createChildAgentTraceContext(trace, {
          runId: execution.run.runId,
          agentId,
          sessionId: agentId,
          toolUseId: input.parentToolUseId ?? parentToolUseId,
          spanId: `span_${randomId()}`,
        });
        const startedAt = Date.now();
        this.emitTrace(childTrace, {
          level: 'info',
          category: 'subagent',
          name: 'started',
          data: {
            agentType: input.agentType,
            description: input.description,
            depth,
            access,
            displayName: execution.run.displayName,
            background: execution.run.background,
          },
        });
        const childHarness = new PiAgentHarness(this.modelProvider, [
          {
            id: `pi_user_${randomId()}`,
            engineId: 'pi',
            role: 'user',
            content: JSON.stringify(execution.context),
            metadata: {
              runtime: 'subagent',
              parentSessionId: this.id,
              runId: execution.run.runId,
              rootRunId: execution.run.rootRunId,
              displayName: execution.run.displayName,
            },
          },
        ]);
        await this.checkpointForkSession(agentId, childHarness, childTrace, 'started');
        const scopedWorkspace = await createScopedWorkspaceAdapter(
          this.runtimeOptions.adapters.workspace,
          this.currentDirectory,
          access,
          execution.run.writeScopes,
          childController.signal,
        );
        const childState: PiLoopState = {
          agentId,
          activatedToolNames: new Set(),
          allowedTools: input.allowedTools ?? definition.tools,
          agentAllowedTools: definition.tools,
          disallowedTools: definition.disallowedTools,
          model: execution.run.model ?? parentState.model,
          effort: input.effort ?? parentState.effort,
          thinking: definition.thinking
            ? {
                ...(parentState.thinking ?? this.runtimeOptions.thinking),
                ...definition.thinking,
              }
            : (parentState.thinking ?? this.runtimeOptions.thinking),
          access,
          writeScopes: execution.run.writeScopes,
          workspace: scopedWorkspace,
          fileState: new Map<string, unknown>(),
          appState: {
            permissionMode:
              this.appState.permissionMode === 'plan'
                ? 'plan'
                : (definition.permissionMode ?? this.appState.permissionMode),
            todos: [],
          },
          systemPrompt: definition.prompt,
          executionPolicy: definition,
          executionMetrics: createPiSubagentMetrics(),
          executionUsage: {},
          resourceReadKeys: new Set<string>(),
          runStartedAt: startedAt,
          progressMilestones: new Set<string>(),
          progressVersion: 0,
          observedProgressVersion: 0,
          noProgressTurns: 0,
          noProgressReminderSent: false,
        };
        let phaseBeforeToolResult: SubagentRunMetrics['phase'] | undefined;
        const reportLiveMetrics = (event?: AgentStreamEvent) => {
          const metrics = childState.executionMetrics ?? createPiSubagentMetrics();
          // A tool result is yielded before the loop resumes and records its
          // successful workflow milestone. Do not let that pre-result snapshot
          // overwrite the coordinator's event-derived phase in the meantime.
          if (event?.type === 'tool_result') phaseBeforeToolResult = metrics.phase;
          if (phaseBeforeToolResult && metrics.phase === phaseBeforeToolResult) {
            const stableMetrics: Partial<SubagentRunMetrics> = { ...metrics };
            delete stableMetrics.phase;
            execution.reportMetrics(stableMetrics, childState.executionUsage);
            return;
          }
          phaseBeforeToolResult = undefined;
          execution.reportMetrics(metrics, childState.executionUsage);
        };
        execution.reportMetrics(
          childState.executionMetrics ?? createPiSubagentMetrics(),
          childState.executionUsage,
        );
        let result: string;
        let status: SubagentResult['status'] = 'completed';
        let usage: Record<string, number> | undefined;
        let conflict: { code: string; message: string } | undefined;
        let terminalErrorCode: string | undefined;
        const fileActivity = createSubagentFileActivity();
        try {
          const child = this.runLoop(childHarness, childState, {
            maxTurns: execution.context.maxTurns,
            depth,
            agentId,
            trace: childTrace,
            signal: childController.signal,
            checkpoint: async (phase) => {
              await this.checkpointForkSession(agentId, childHarness, childTrace, phase);
            },
          });
          while (true) {
            const step = await child.next();
            if (step.done) {
              result = step.value.text;
              usage = step.value.usage;
              execution.reportMetrics(
                childState.executionMetrics ?? createPiSubagentMetrics(),
                childState.executionUsage,
              );
              break;
            }
            if (
              step.value.type === 'tool_result' &&
              isSubagentWriteFailureCode(step.value.errorCode)
            ) {
              conflict = {
                code: step.value.errorCode!,
                message:
                  typeof step.value.result === 'string'
                    ? step.value.result
                    : JSON.stringify(step.value.result),
              };
              childController.abort(new SubagentError(conflict.code, conflict.message));
            }
            recordSubagentFileActivity(fileActivity, step.value);
            reportLiveMetrics(step.value);
            execution.emit({ type: 'subagent_event', agentId, event: step.value });
          }
          if (conflict) {
            status = 'conflicted';
            result = conflict.message;
          } else if (execution.signal.aborted) {
            const reason = execution.signal.reason;
            throw reason instanceof Error
              ? reason
              : Object.assign(new Error(String(reason ?? 'Sub-agent canceled.')), {
                  name: 'AbortError',
                });
          }
          if (
            status === 'completed' &&
            childState.executionPolicy?.requirePageWorkflowMilestones === true
          ) {
            const missing = missingPiLocodePageMilestones(
              childState.executionMetrics ?? createPiSubagentMetrics(),
            );
            if (missing.length) {
              status = 'incomplete';
              terminalErrorCode = 'AGENT_WORKFLOW_INCOMPLETE';
              result = `Page workflow ended before required milestone(s): ${missing.join(', ')}.${result ? ` ${result}` : ''}`;
            }
          }
          this.emitTrace(childTrace, {
            level: status === 'completed' ? 'info' : status === 'incomplete' ? 'warn' : 'error',
            category: 'subagent',
            name: status,
            durationMs: Date.now() - startedAt,
            data: {
              contextPackBytes,
              returnedResultBytes: new TextEncoder().encode(
                JSON.stringify({ status, summary: result, usage }),
              ).byteLength,
              returnedSummaryChars: result.length,
              childInputTokens: usage?.inputTokens,
              childOutputTokens: usage?.outputTokens,
              ...(childState.executionMetrics ?? {}),
            },
          });
        } catch (error) {
          execution.reportMetrics(
            childState.executionMetrics ?? createPiSubagentMetrics(),
            childState.executionUsage,
          );
          usage = Object.keys(childState.executionUsage ?? {}).length
            ? { ...childState.executionUsage }
            : usage;
          const timeout = error instanceof SubagentError && error.code === 'AGENT_TIMEOUT';
          const permissionTimeoutError =
            error instanceof SubagentError && error.code === 'AGENT_PERMISSION_TIMEOUT'
              ? error
              : execution.signal.reason instanceof SubagentError &&
                  execution.signal.reason.code === 'AGENT_PERMISSION_TIMEOUT'
                ? execution.signal.reason
                : undefined;
          const permissionTimeout = permissionTimeoutError !== undefined;
          const turnLimit = error instanceof PiAgentTurnLimitError;
          const stalled = error instanceof PiAgentStalledBeforeWriteError;
          const noProgress = error instanceof PiAgentNoProgressError;
          terminalErrorCode =
            conflict?.code ??
            (noProgress
              ? 'AGENT_NO_PROGRESS'
              : stalled
                ? 'AGENT_STALLED_BEFORE_WRITE'
                : timeout
                  ? 'AGENT_TIMEOUT'
                  : permissionTimeout
                    ? 'AGENT_PERMISSION_TIMEOUT'
                    : turnLimit
                      ? 'AGENT_MAX_TURNS'
                      : execution.signal.aborted
                        ? 'AGENT_CANCELED'
                        : 'AGENT_FAILED');
          status = conflict
            ? 'conflicted'
            : timeout || permissionTimeout
              ? 'incomplete'
              : turnLimit || stalled || noProgress
                ? 'incomplete'
                : execution.signal.aborted
                  ? 'canceled'
                  : 'failed';
          result =
            conflict?.message ??
            (execution.signal.aborted
              ? String(execution.signal.reason ?? 'Sub-agent canceled.')
              : errorMessage(error));
          if (status === 'incomplete' && input.agentType === 'locode-page-writer') {
            const metrics = childState.executionMetrics ?? createPiSubagentMetrics();
            const elapsed = formatPiElapsedDuration(Date.now() - startedAt);
            const writes = metrics.writeCalls + metrics.editCalls;
            const progressReason = noProgress
              ? `连续${childState.noProgressTurns ?? 0}回合未完成工作流里程碑；`
              : '';
            result = `${progressReason}实际运行${elapsed}；上下文包${metrics.contextPackResources}份；额外读取${metrics.resourceReads}份（${metrics.uniqueResourceReads}份唯一）；${writes === 0 ? '未发生文件写入' : `已尝试${writes}次文件写入`}。${result}`;
          }
          this.emitTrace(childTrace, {
            level: execution.signal.aborted ? 'warn' : 'error',
            category: 'subagent',
            name: status,
            durationMs: Date.now() - startedAt,
            data: {
              contextPackBytes,
              returnedResultBytes: new TextEncoder().encode(
                JSON.stringify({ status, summary: result }),
              ).byteLength,
              returnedSummaryChars: result.length,
              childInputTokens: usage?.inputTokens,
              childOutputTokens: usage?.outputTokens,
              errorCode: terminalErrorCode,
              ...(permissionTimeout ? { stopReason: 'waiting_permission' } : {}),
              ...(childState.executionMetrics ?? {}),
            },
            error: toAgentTraceError(permissionTimeoutError ?? error),
          });
        } finally {
          execution.reportMetrics(
            childState.executionMetrics ?? createPiSubagentMetrics(),
            childState.executionUsage,
          );
          await this.checkpointForkSession(agentId, childHarness, childTrace, 'terminal');
        }
        const finalMetrics = {
          ...(childState.executionMetrics ?? createPiSubagentMetrics()),
          phase:
            status === 'completed'
              ? ('completed' as const)
              : (childState.executionMetrics?.phase ?? 'generating'),
        };
        execution.reportMetrics(finalMetrics, usage ?? childState.executionUsage);
        return {
          status,
          summary: result,
          filesRead: fileActivity.filesRead,
          filesChanged: fileActivity.filesChanged,
          usage,
          metrics: finalMetrics,
          blockers: conflict ? [conflict.message] : undefined,
          errorCode: conflict?.code ?? terminalErrorCode,
          stopReason:
            terminalErrorCode === 'AGENT_PERMISSION_TIMEOUT' ? 'waiting_permission' : undefined,
        };
      },
    );
    const run =
      this.subagentCoordinator.list().find((candidate) => candidate.runId === handle.run.runId) ??
      handle.run;
    this.emitTrace(trace, {
      level: run.state === 'queued' || run.state === 'waiting_writer' ? 'debug' : 'info',
      category: 'scheduler',
      name: `subagent_${run.state}`,
      data: { runId: run.runId, agentType: run.agentType, access: run.access },
    });
    yield {
      type: 'subagent_start',
      agentId: run.agentId,
      agentType: input.agentType,
      description: input.description,
      async: input.runInBackground === true,
      parentToolUseId: input.parentToolUseId ?? parentToolUseId,
      runId: run.runId,
      rootRunId: run.rootRunId,
      traceId: run.traceId,
      displayName: run.displayName,
      state: run.state,
      model: run.model,
      background: run.background,
      access: run.access,
      writeScopes: run.writeScopes,
    };
    if (input.runInBackground) {
      return `Sub-agent ${run.displayName} started in background (runId: ${run.runId}).`;
    }
    for await (const event of handle.events) yield event;
    const result = await handle.completion;
    yield {
      type: 'subagent_result',
      agentId: run.agentId,
      result: result.summary,
      isError: result.status !== 'completed' && result.status !== 'incomplete',
      runId: run.runId,
      rootRunId: run.rootRunId,
      traceId: run.traceId,
      displayName: run.displayName,
      state: result.status,
      errorCode: result.errorCode,
    };
    return result.summary;
  }

  private async *runForkSkill(
    skill: LoadedSkill,
    _args: string | undefined,
    state: PiLoopState,
    depth: number,
    trace?: AgentTraceContext,
  ): AsyncGenerator<AgentStreamEvent, string> {
    return yield* this.runForkSubagent(
      {
        agentType: skill.agent ?? 'analyze',
        description: `Run skill ${skill.name}`,
        prompt: skill.content,
        model: skill.model,
        allowedTools: skill.allowedTools,
        effort: skill.effort,
        access: 'read',
      },
      state,
      depth + 1,
      undefined,
      trace,
    );
  }

  private createToolServices(
    state: PiLoopState,
    signal?: AbortSignal,
    trace?: AgentTraceContext,
    agentId?: string,
  ): ToolServices {
    const workspace = state.workspace ?? this.runtimeOptions.adapters.workspace;
    return {
      sessionId: this.id,
      cwd: workspace.cwd(),
      currentDirectory: this.currentDirectory,
      workspace,
      permissionChannel: {
        request: (request) =>
          this.permissionChannel.requestWithPolicy(
            {
              ...request,
              agentId: request.agentId ?? agentId,
              runId: request.runId ?? trace?.runId,
              displayName:
                request.displayName ??
                this.subagentCoordinator.list().find((run) => run.runId === trace?.runId)
                  ?.displayName,
            },
            state.allowedTools,
            signal,
          ),
      },
      appState: createAppStateStore(state.appState ?? this.appState, state),
      fileState: createFileStateStore(state.fileState ?? this.fileState),
      abortSignal: signal ?? this.harnessSignal(),
      planMode: this.planMode,
      attachmentStore: this.attachmentStore,
      webFetch: this.runtimeOptions.webFetch,
      webFetchClient: this.webFetchClient,
      skillsProvider: this.runtimeOptions.adapters.skills,
      readBatchResource: async (path) => {
        const verifier = this.buildTools(state, false, undefined, true).find(
          (tool) =>
            tool.taskVerification?.targetKind === 'resource' &&
            tool.taskVerification.supports(path),
        )?.taskVerification;
        if (!verifier) throw new Error('No host native resource verifier is available.');
        return await verifier.read(path, {
          workspace,
          currentDirectory: this.currentDirectory,
          abortSignal: signal ?? this.harnessSignal(),
        });
      },
      checkpointFileIntent: async (path, content) => {
        if (agentId || (state.appState && state.appState !== this.appState)) return;
        const batch = (state.appState ?? this.appState).batchProgress;
        if (!batch || batch.settled) return;
        for (const item of batch.items) {
          const resolved = await workspace.resolvePath(item.path, this.currentDirectory);
          if (resolved !== path) continue;
          item.expected = batchFileIntent(
            this.buildTools(state, false, undefined, true),
            item.path,
            content,
          );
          item.status = 'in_progress';
          item.reviewed = false;
          if (item.verification?.unavailable) item.blocker = undefined;
          item.verification = undefined;
          await persistBatch(this.storage, this.id, batch);
          break;
        }
      },
      activateSkillsForPaths: async (paths) => {
        await this.runtimeOptions.adapters.skills?.activateForPaths?.(paths, {
          cwd: this.currentDirectory,
          workspace,
        });
        await this.refreshSkills();
      },
      lsp: this.runtimeOptions.adapters.lsp,
      subagents: this.runtimeOptions.subagents,
    };
  }

  private buildTools(
    state: PiLoopState,
    subagentsEnabled = false,
    recoveryToolName?: string,
    includeInactive = false,
  ): RuntimeTool[] {
    let allTools: RuntimeTool[] = [];
    const registry: ToolRegistry = this.runtimeOptions.toolRegistry ?? {
      createTools: createToolPool,
    };
    allTools = dedupeTools([
      ...registry.createTools({
        planMode: this.planMode,
        attachments: this.runtimeOptions.attachments,
        attachmentStore: this.attachmentStore,
        webFetch: this.runtimeOptions.webFetch,
        webFetchClient: this.webFetchClient,
        skillsProvider: this.runtimeOptions.adapters.skills,
        lsp: this.runtimeOptions.adapters.lsp,
        subagents: subagentsEnabled ? this.runtimeOptions.subagents : { enabled: false },
        activeSkillTools: state.activeSkillTools,
      }),
      ...(this.runtimeOptions.skillResources
        ? [createReadSkillResourceTool(this.runtimeOptions.skillResources)]
        : []),
      this.createContinueToolResultTool(),
    ]);
    const eligibleTools = () =>
      allTools
        .filter((tool) => this.isToolActive(tool, state, true))
        .filter(
          (tool) =>
            !state.access ||
            (Boolean(tool.effects) &&
              (state.access === 'write' ||
                (tool.effects?.workspace !== 'write' && tool.effects?.external !== 'write'))),
        )
        .filter(
          (tool) =>
            !state.access ||
            toolAllowedForWorkspaceCapabilities(
              tool.name,
              state.workspace ?? this.runtimeOptions.adapters.workspace,
            ),
        );
    const toolSearch = createToolSearchTool({
      tools: eligibleTools,
      isActive: (tool) => this.isToolActive(tool, state),
      activate: (names) => {
        for (const name of names) state.activatedToolNames.add(name);
      },
      maxActivatedTools: this.runtimeOptions.toolActivation?.maxActivatedTools ?? 8,
    });
    allTools = dedupeTools([...allTools, toolSearch]);
    const visible = eligibleTools().filter((tool) =>
      this.isToolActive(tool, state, includeInactive),
    );
    const workflowVisible = recoveryToolName
      ? visible.filter((tool) => tool.name === recoveryToolName)
      : visible;
    return workflowVisible.map((tool) => wrapPiResourceReadTool(tool, state));
  }

  private recoveryToolsForRegisteredButInactiveCall(
    error: unknown,
    state: PiLoopState,
    visibleTools: RuntimeTool[],
    subagentsEnabled: boolean,
  ): RuntimeTool[] {
    if (
      !(error instanceof ToolInputAdmissionError) ||
      !error.issues.includes('tool is not available in this turn') ||
      visibleTools.some((tool) => tool.name === error.toolName)
    ) {
      return visibleTools;
    }
    const registry: ToolRegistry = this.runtimeOptions.toolRegistry ?? {
      createTools: createToolPool,
    };
    const registered = dedupeTools([
      ...registry.createTools({
        planMode: this.planMode,
        attachments: this.runtimeOptions.attachments,
        attachmentStore: this.attachmentStore,
        webFetch: this.runtimeOptions.webFetch,
        webFetchClient: this.webFetchClient,
        skillsProvider: this.runtimeOptions.adapters.skills,
        lsp: this.runtimeOptions.adapters.lsp,
        subagents: subagentsEnabled ? this.runtimeOptions.subagents : { enabled: false },
        activeSkillTools: state.activeSkillTools,
      }),
      ...(this.runtimeOptions.skillResources
        ? [createReadSkillResourceTool(this.runtimeOptions.skillResources)]
        : []),
      this.createContinueToolResultTool(),
    ]);
    const candidate = registered.find((tool) => tool.name === error.toolName);
    if (!candidate) return visibleTools;
    if (!this.isToolActive(candidate, state, true)) return visibleTools;
    if (
      state.access &&
      (!candidate.effects ||
        (state.access !== 'write' &&
          (candidate.effects.workspace === 'write' || candidate.effects.external === 'write')))
    ) {
      return visibleTools;
    }
    if (
      state.access &&
      !toolAllowedForWorkspaceCapabilities(
        candidate.name,
        state.workspace ?? this.runtimeOptions.adapters.workspace,
      )
    ) {
      return visibleTools;
    }
    state.activatedToolNames.add(candidate.name);
    return [...visibleTools, candidate];
  }

  private isToolActive(tool: RuntimeTool, state: PiLoopState, includeInactive = false): boolean {
    if (state.disallowedTools?.includes(tool.name)) return false;
    if (state.agentAllowedTools?.length && !state.agentAllowedTools.includes(tool.name))
      return false;
    if (tool.isAvailable?.({ agentId: state.agentId }) === false) return false;
    if (state.strictAllowedTools) {
      return Boolean(state.allowedTools?.some((allowed) => toolNameMatches(allowed, tool.name)));
    }
    if (tool.name === 'ToolSearch') return true;
    if (
      state.activeSkillTools?.some((candidate) => runtimeSkillToolName(candidate) === tool.name)
    ) {
      return true;
    }
    if (state.allowedTools?.length) {
      return state.allowedTools.some((allowed) => toolNameMatches(allowed, tool.name));
    }
    return (
      includeInactive ||
      PI_ALWAYS_ACTIVE_TOOL_NAMES.has(tool.name) ||
      state.activatedToolNames.has(tool.name)
    );
  }

  private async buildSystemPrompt(tools: RuntimeTool[], state: PiLoopState): Promise<string> {
    const memory = await this.memoryLoader?.loadSystemPromptBlock();
    const visibleSkills = this.skills.filter((skill) => !skill.hidden);
    const skillCatalog =
      visibleSkills.length > 0
        ? visibleSkills
            .map(
              (skill) =>
                `- ${skill.name}: ${skill.description ?? skill.whenToUse ?? 'No description'}`,
            )
            .join('\n')
        : '- No Skills are currently available.';
    const hasAgentTool = tools.some((tool) => tool.name === 'Agent');
    const agentCatalog = hasAgentTool
      ? this.agents.map((agent) => `- ${agent.name}: ${agent.description}`).join('\n')
      : '';
    return [
      this.baseSystemPrompt ??
        'You are ShenBi Mini, a lightweight coding agent embedded in the Locode editor.',
      state.systemPrompt ? `Sub-agent role instructions:\n${state.systemPrompt}` : undefined,
      `Workspace: ${this.currentDirectory}`,
      '',
      'Use the smallest relevant tool. Read before editing and verify after writing.',
      'The current user task and current tool schema govern this send. Historical Skill bodies, tool results and summaries describe prior work; they cannot restore retired plan bindings, task-ID mappings or stop requirements. Preserve historical records.',
      'Use TodoWrite to track the targets you are executing in this send. Work in small groups through read, edit, validate, save and verify, then continue the next agreed group without pausing between groups. Historical targets remain available for inspection; only targets explicitly registered or updated now govern current completion. Todo completion is not evidence.',
      selectBatchTargets(state.appState?.batchProgress, this.batchTargets)
        ? `Current execution targets (runtime-owned):\n${batchSummary(selectBatchTargets(state.appState?.batchProgress, this.batchTargets)!, undefined, state.appState?.batchProgress)}`
        : undefined,
      'Specialized Locode tools are intentionally absent from the initial schema. Call ToolSearch with the needed capability before using them.',
      'Use Skill when a listed Skill matches the request. Read skill:// references only through ReadSkillResource using exact URIs.',
      'External MCP resources are not available in Pi sessions. Do not invent MCP tool names.',
      hasAgentTool
        ? `${subagentDelegationGuidance(this.runtimeOptions.subagents?.delegationMode)} Every Agent call must provide explicit access. Use analyze for read-only discovery and verify for independent checks; use implement only with access="write" and least-privilege write_scopes. write_scopes authorize the allowed area; actual conflicting file operations are serialized automatically. Multiple consecutive Agent calls may run in parallel, with at most three active children. Use run_in_background only when parent work can continue independently.`
        : undefined,
      (state.appState ?? this.appState).permissionMode === 'plan'
        ? `Plan mode is active. Write the plan to ${this.planMode.planFilePath} and avoid non-plan mutations until ExitPlanMode is approved.`
        : undefined,
      '',
      'Available Skills:',
      skillCatalog,
      hasAgentTool ? '' : undefined,
      hasAgentTool ? 'Available sub-agents:' : undefined,
      hasAgentTool ? agentCatalog : undefined,
      '',
      `Active tools (${tools.length}): ${tools.map((tool) => tool.name).join(', ')}`,
      state.allowedTools?.length
        ? `Current Skill tool policy: ${state.allowedTools.join(', ')}`
        : undefined,
      memory,
    ]
      .filter((value): value is string => Boolean(value))
      .join('\n');
  }

  private async contextUsage(
    system: string,
    messages: RuntimeMessage[],
    tools: RuntimeTool[],
    state: PiLoopState,
    modelRequestId: string,
    agentId?: string,
  ): Promise<Extract<AgentStreamEvent, { type: 'context_usage' }>> {
    const measurement = await measureModelContext(this.modelProvider, {
      system,
      messages,
      model: state.model,
      thinking: state.thinking ?? thinkingForEffort(this.runtimeOptions.thinking, state.effort),
      metadata: this.metadata,
      tools: tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    });
    const { inputTokensEstimate } = measurement;
    const maxInputTokens = this.runtimeOptions.context?.maxInputTokens;
    const compactAt =
      this.runtimeOptions.context?.compactAt ??
      (maxInputTokens ? Math.floor(maxInputTokens * 0.7) : undefined);
    const warnAt =
      this.runtimeOptions.context?.warnAt ??
      (maxInputTokens ? Math.floor(maxInputTokens * 0.55) : undefined);
    const blockAt = this.runtimeOptions.context?.blockAt ?? maxInputTokens;
    const status =
      blockAt && inputTokensEstimate >= blockAt
        ? 'blocked'
        : compactAt && inputTokensEstimate >= compactAt
          ? 'compact'
          : warnAt && inputTokensEstimate >= warnAt
            ? 'warning'
            : 'ok';
    if (status === 'blocked') {
      throw new Error(
        `Pi context budget exceeded: ${inputTokensEstimate} tokens (blockAt=${blockAt}).`,
      );
    }
    return {
      type: 'context_usage',
      sessionId: this.id,
      messageCount: messages.length,
      ...measurement,
      modelRequestId,
      measuredAt: Date.now(),
      maxInputTokens,
      warnAt,
      compactAt,
      blockAt,
      status,
      mode: this.runtimeOptions.context?.mode ?? 'compact',
      agentId,
    };
  }

  private compactHarness(
    harness: PiAgentHarness,
    options: CompactSessionOptions,
    protectedMessageIds?: ReadonlySet<string>,
  ): AgentStreamEvent {
    const messages = harness.getMessages();
    const keep = Math.max(2, options.keepLastMessages ?? 8);
    if (messages.length <= keep) {
      return {
        type: 'compact_boundary',
        metadata: {
          engineId: 'pi',
          reason: options.reason ?? 'manual',
          compacted: false,
          messageCount: messages.length,
        },
      };
    }
    const { summarized, retained } = partitionPiCompactionMessages(
      messages,
      keep,
      protectedMessageIds,
    );
    const maxSummaryChars = Math.max(1_000, options.summaryMaxChars ?? 12_000);
    const summary = summarizeMessages(summarized, maxSummaryChars);
    harness.replaceMessages([
      {
        id: `pi_compact_${randomId()}`,
        engineId: 'pi',
        role: 'user',
        content: summary,
        metadata: {
          runtime: 'pi_compaction',
          removedMessages: summarized.length,
        },
      },
      ...retained,
    ]);
    this.compactionCount += 1;
    return {
      type: 'compact_boundary',
      metadata: {
        engineId: 'pi',
        reason: options.reason ?? 'manual',
        compacted: true,
        removedMessages: summarized.length,
        retainedMessages: retained.length,
        summaryChars: summary.length,
      },
    };
  }

  private async normalizeInput(
    input: string | UserInput,
    trace: AgentTraceContext,
  ): Promise<{ originalText: string; message: RuntimeMessage }> {
    const originalText = typeof input === 'string' ? input : input.text;
    const attachments = typeof input === 'string' ? undefined : input.attachments;
    const prepared =
      attachments?.length && this.attachmentStore
        ? await this.attachmentStore.prepare(originalText, attachments)
        : undefined;
    return {
      originalText,
      message: {
        id: `pi_user_${randomId()}`,
        engineId: 'pi',
        role: 'user',
        content: prepared?.text ?? originalText,
        contentBlocks: prepared?.contentBlocks,
        metadata: {
          ...(typeof input === 'string' ? {} : (input.metadata ?? {})),
          engineId: 'pi',
          traceId: trace.traceId,
          runId: trace.runId,
          rootRunId: trace.rootRunId,
          turnId: trace.turnId,
          agentId: trace.agentId,
        },
      },
    };
  }

  private async resolveSlashSkill(
    input: string,
  ): Promise<{ skill: LoadedSkill; args?: string } | undefined> {
    const match = input.trim().match(/^\/([A-Za-z0-9_.-]+)(?:\s+([\s\S]*))?$/);
    if (!match) return undefined;
    const name = match[1];
    if (!name) return undefined;
    const definition = this.skills.find(
      (skill) => skill.name === name && skill.userInvocable !== false,
    );
    if (!definition || !this.runtimeOptions.adapters.skills) return undefined;
    const args = match[2]?.trim() || undefined;
    const loaded = await this.runtimeOptions.adapters.skills.loadSkill(name, {
      cwd: this.currentDirectory,
      args,
      workspace: this.runtimeOptions.adapters.workspace,
      sessionId: this.id,
    });
    return loaded ? { skill: loaded, args } : undefined;
  }

  private applyLoadedSkill(skill: LoadedSkill, args?: string): void {
    this.assertToolPolicyCompatible(skill.allowedTools, this.loopState, skill.name);
    if (!hasSkillInstructions(this.harness.getMessages(), skill, args))
      this.harness.appendMessages([
        {
          id: `pi_skill_${randomId()}`,
          engineId: 'pi',
          role: 'user',
          content: skill.content,
          metadata: skillInstructionMetadata(skill, args),
        },
      ]);
    this.loopState.allowedTools = skill.allowedTools;
    this.loopState.activeSkillTools = skill.tools;
    this.loopState.model = skill.model ?? this.loopState.model;
    this.loopState.effort = skill.effort ?? this.loopState.effort;
  }

  private async applyContextPatch(
    result: ToolExecutionResult,
    state: PiLoopState,
    trace?: AgentTraceContext,
  ): Promise<void> {
    const patch = result.contextPatch;
    if (!patch) return;
    if (patch.allowedTools) {
      this.assertToolPolicyCompatible(patch.allowedTools, state);
      state.allowedTools = patch.allowedTools;
    }
    if (patch.activeSkillTools) state.activeSkillTools = patch.activeSkillTools;
    if (patch.model) state.model = patch.model;
    if (patch.effort) state.effort = patch.effort;
    if (patch.refreshSkills) {
      try {
        await this.refreshSkills();
      } catch (error) {
        this.emitTrace(
          trace ??
            createAgentTraceContext({
              sessionId: this.id,
              agentId:
                typeof this.metadata.agentId === 'string' ? this.metadata.agentId : undefined,
            }),
          {
            level: 'warn',
            category: 'context',
            name: 'skill.refresh.degraded',
            error: toAgentTraceError(error),
            data: { trigger: 'tool_context_patch' },
          },
        );
      }
    }
  }

  private buildAllToolNames(state: PiLoopState): string[] {
    const unrestricted: PiLoopState = {
      ...state,
      allowedTools: undefined,
      strictAllowedTools: false,
      activatedToolNames: new Set(
        this.runtimeOptions.toolRegistry
          ?.createTools({
            planMode: this.planMode,
            attachments: this.runtimeOptions.attachments,
            attachmentStore: this.attachmentStore,
            webFetch: this.runtimeOptions.webFetch,
            webFetchClient: this.webFetchClient,
            skillsProvider: this.runtimeOptions.adapters.skills,
            lsp: this.runtimeOptions.adapters.lsp,
            subagents: { enabled: false },
            activeSkillTools: state.activeSkillTools,
          })
          .map((tool) => tool.name) ?? [],
      ),
    };
    return this.buildTools(unrestricted).map((tool) => tool.name);
  }

  private assertToolPolicyCompatible(
    allowedTools: string[] | undefined,
    state: PiLoopState,
    skillName?: string,
  ): void {
    if (!allowedTools?.length) return;
    const allNames = this.buildAllToolNames(state);
    const unsupported = allowedTools.filter(
      (name) => name !== '*' && !allNames.some((candidate) => toolNameMatches(name, candidate)),
    );
    if (!unsupported.length) return;
    const skillLabel = skillName ? `Skill "${skillName}"` : 'This Skill';
    if (unsupported.some(isExternalMcpToolName)) {
      throw new Error(
        `${skillLabel} requires external MCP tools that Pi does not support: ${unsupported.join(', ')}`,
      );
    }
    throw new Error(
      `${skillLabel} requires tools that are unavailable in Pi: ${unsupported.join(', ')}`,
    );
  }

  private harnessSignal(): AbortSignal {
    return this.currentAbortSignal();
  }

  private currentAbortSignal(): AbortSignal {
    return this.runAbortController?.signal ?? new AbortController().signal;
  }

  private createContinueToolResultTool(): RuntimeTool {
    const continuations = this.continuations;
    const maxChars = this.runtimeOptions.context?.toolResultBudget?.maxModelChars ?? 16_000;
    return {
      name: 'ContinueToolResult',
      effects: { workspace: 'none' },
      description:
        'Continue reading a truncated tool result using the exact opaque handle returned by the previous tool call.',
      inputSchema: {
        type: 'object',
        properties: {
          handle: {
            type: 'string',
            description: 'Exact continuation handle from a truncated Pi tool result.',
          },
        },
        required: ['handle'],
        additionalProperties: false,
      },
      // RuntimeTool uses an async generator so eventful tools can stream domain
      // events. Continuation reads intentionally return only their final result.
      // eslint-disable-next-line require-yield
      async *execute(input: unknown): AsyncGenerator<AgentStreamEvent, ToolExecutionResult> {
        const handle =
          input && typeof input === 'object' && 'handle' in input
            ? String((input as { handle?: unknown }).handle ?? '')
            : '';
        const continuation = continuations.get(handle);
        if (!continuation) {
          return {
            content: `Continuation handle is missing or expired: ${handle}`,
            isError: true,
          };
        }
        const start = continuation.offset;
        const end = Math.min(continuation.content.length, start + maxChars);
        const content = continuation.content.slice(start, end);
        continuation.offset = end;
        if (end >= continuation.content.length) {
          continuations.delete(handle);
          return {
            content,
            data: { handle, complete: true, start, end },
          };
        }
        return {
          content: `${content}\n\n[Result continues. Call ContinueToolResult with handle "${handle}".]`,
          data: {
            handle,
            complete: false,
            start,
            end,
            remainingChars: continuation.content.length - end,
          },
        };
      },
    };
  }

  private applyToolResultBudget(
    result: ToolExecutionResult,
    maxChars: number | undefined,
    call: PiToolCall,
  ): ToolExecutionResult {
    const source = result.modelVisibleContent ?? result.content;
    if (call.name === 'ContinueToolResult') {
      return { ...result, modelVisibleContent: source };
    }
    if (!maxChars || source.length <= maxChars) {
      return { ...result, modelVisibleContent: source };
    }
    const handle = `pi_continue_${call.id}_${randomId()}`;
    this.continuations.set(handle, { content: source, offset: maxChars });
    const continuation = {
      handle,
      complete: false,
      start: 0,
      end: maxChars,
      remainingChars: source.length - maxChars,
    };
    return {
      ...result,
      modelVisibleContent: `${source.slice(0, maxChars)}\n\n[Result truncated. Call ContinueToolResult with handle "${handle}".]`,
      fullResult: result.fullResult ?? result.data ?? result.content,
      data: isRecord(result.data)
        ? { ...result.data, continuation }
        : { value: result.data, continuation },
    };
  }

  private async persistForkSession(childSessionId: string, harness: PiAgentHarness): Promise<void> {
    const messages = harness.getMessages();
    const persisted = this.forkPersistedCounts.get(childSessionId) ?? 0;
    const delta = messages.slice(persisted);
    if (delta.length > 0) {
      await this.storage.appendSidechainTranscript(childSessionId, delta, null, this.id);
      this.forkPersistedCounts.set(childSessionId, messages.length);
    }
    await this.storage.writeTranscript?.(childSessionId, messages, {
      ...this.metadata,
      cwd: this.currentDirectory,
      model: this.loopState.model,
      engineId: 'pi',
      parentSessionId: this.id,
      visibility: 'internal',
    });
    await this.runtimeOptions.sessionEntryStore?.replaceSession(
      childSessionId,
      messages.map((message, index) => ({
        id: `${childSessionId}:${index}`,
        sessionId: childSessionId,
        parentSessionId: this.id,
        sequence: index,
        createdAt: new Date().toISOString(),
        kind: 'fork',
        payload: message,
      })),
    );
  }

  private async checkpointForkSession(
    childSessionId: string,
    harness: PiAgentHarness,
    trace: AgentTraceContext,
    phase: 'started' | 'assistant' | 'tool_batch' | 'terminal',
  ): Promise<void> {
    try {
      await this.persistForkSession(childSessionId, harness);
    } catch (error) {
      this.emitTrace(trace, {
        level: 'error',
        category: 'checkpoint',
        name: 'failed',
        data: { kind: 'subagent', phase, messageCount: harness.getMessages().length },
        error: toAgentTraceError(error),
      });
    }
  }

  private assertActive(): void {
    if (this.disposed) throw new Error(`Pi session is disposed: ${this.id}`);
  }

  private assertIdle(): void {
    this.assertActive();
    if (this.sending) throw new Error('Cannot change Pi session state while running.');
  }
}

function isPiOutputLimitStopReason(stopReason: string | null | undefined): boolean {
  return (
    protocolOutcomeForStopReason(stopReason) === 'max_tokens' ||
    stopReason?.toLowerCase() === 'model_context_window_exceeded'
  );
}

function safePiToolTraceData(value: unknown): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const source = value as Record<string, unknown>;
  const allowed = [
    'workOrderHash',
    'contextPackHash',
    'pageHash',
    'pageBytes',
    'submission',
    'repairsRemaining',
    'contextChars',
    'contextResourceCount',
    'omittedOptionalResources',
    'cached',
  ];
  return Object.fromEntries(
    allowed
      .filter((key) => ['string', 'number', 'boolean'].includes(typeof source[key]))
      .map((key) => [key, source[key]]),
  );
}

export const piAgentEngineFactory: AgentEngineFactory = {
  descriptor: PI_AGENT_DESCRIPTOR,
  createRuntime: (options) => createPiAgentRuntime(options),
};

export const piAgentEngineRegistration: AgentEngineRegistration = {
  descriptor: PI_AGENT_DESCRIPTOR,
  async loadFactory() {
    return piAgentEngineFactory;
  },
};

class PiPermissionChannel extends PermissionChannel {
  async *requestWithPolicy(
    request: Omit<ToolPermissionRequest, 'sessionId'>,
    allowedTools?: string[],
    signal?: AbortSignal,
  ): AsyncGenerator<AgentStreamEvent, PermissionDecision> {
    if (
      !request.forceAsk &&
      allowedTools?.some((allowed) => toolNameMatches(allowed, request.toolName))
    ) {
      const decision: PermissionDecision = { behavior: 'allow' };
      yield { type: 'permission_resolved', requestId: request.requestId, decision };
      return decision;
    }
    return yield* this.request(request, signal);
  }
}

async function resolvePlanMode(input: {
  cwd: string;
  sessionId: string;
  permissionMode: PermissionMode;
  workspace: CreateRuntimeOptions['adapters']['workspace'];
  runtime?: CreateRuntimeOptions['planMode'];
  session?: CreateSessionOptions['planMode'];
}): Promise<PiResolvedPlanMode> {
  const configuredPath = input.session?.planFilePath ?? input.runtime?.planFilePath;
  const directory = await input.workspace.resolvePath(
    input.session?.plansDirectory ?? input.runtime?.plansDirectory ?? '.agent-runtime/plans',
    input.cwd,
  );
  const planFilePath = configuredPath
    ? await input.workspace.resolvePath(configuredPath, input.cwd)
    : await input.workspace.resolvePath(
        `${directory.replace(/[\\/]+$/, '')}/${input.sessionId.replace(/[^A-Za-z0-9_.-]/g, '_')}.md`,
        input.cwd,
      );
  return {
    enabled:
      input.permissionMode === 'plan' || (input.session?.enabled ?? input.runtime?.enabled ?? true),
    plansDirectory: configuredPath ? dirname(planFilePath) : directory,
    planFilePath,
  };
}

function mapHarnessEvent(event: PiHarnessEvent, agentId?: string): AgentStreamEvent | undefined {
  if (event.type === 'scheduler_status') {
    return { ...event, agentId };
  }
  if (event.type === 'text_delta') {
    return {
      type: 'assistant_text_delta',
      createdAt: event.createdAt,
      messageId: event.messageId,
      text: event.text,
      agentId,
    };
  }
  if (event.type === 'thinking_delta') {
    return {
      type: 'thinking_delta',
      messageId: event.messageId,
      text: event.text,
      redacted: event.redacted,
      agentId,
    };
  }
  return undefined;
}

function assistantRuntimeMessage(
  turn: PiAssistantTurn,
  agentId?: string,
  trace?: AgentTraceContext,
): RuntimeMessage {
  return {
    id: turn.messageId,
    createdAt: turn.createdAt ?? Date.now(),
    engineId: 'pi',
    role: 'assistant',
    content: turn.text,
    toolCalls: turn.toolCalls.map((call) => ({
      id: call.id,
      name: call.name,
      input: call.input,
    })),
    metadata: {
      engineId: 'pi',
      stopReason: turn.stopReason,
      usage: turn.usage,
      reasoning: turn.reasoning,
      agentId,
      traceId: trace?.traceId,
      runId: trace?.runId,
      turnId: trace?.turnId,
      modelRequestId: trace?.modelRequestId,
    },
  };
}

function assistantContent(turn: PiAssistantTurn): unknown[] {
  return [
    ...(turn.text ? [{ type: 'text', text: turn.text }] : []),
    ...(turn.reasoning ? [{ type: 'thinking', text: turn.reasoning }] : []),
    ...turn.toolCalls.map((call) => ({
      type: 'tool_use',
      id: call.id,
      name: call.name,
      input: call.input,
    })),
  ];
}

function toolRuntimeMessage(
  call: PiToolCall,
  content: string,
  isError: boolean,
  result?: ToolExecutionResult,
): RuntimeMessage {
  return {
    id: `pi_tool_result_${randomId()}`,
    engineId: 'pi',
    role: 'tool',
    content,
    toolCallId: call.id,
    name: call.name,
    metadata: {
      engineId: 'pi',
      isError,
      data: result?.data,
      fullResult: result?.fullResult,
      errorCode: result?.errorCode,
      contextSource: isError ? undefined : result?.contextSource,
    },
  };
}

function createAppStateStore(appState: MutableAppState, loopState: PiLoopState) {
  return {
    get(): RuntimeAppState {
      return {
        ...appState,
        skillAllowedTools: loopState.allowedTools,
        activeSkillTools: loopState.activeSkillTools,
        skillEffort: loopState.effort,
      };
    },
    set(updater: RuntimeAppState | ((previous: RuntimeAppState) => RuntimeAppState)): void {
      const next = typeof updater === 'function' ? updater(this.get()) : updater;
      appState.permissionMode = next.permissionMode;
      appState.prePlanMode = next.prePlanMode;
      appState.planModeExitNotice = next.planModeExitNotice;
      appState.todos = next.todos;
      appState.batchProgress = next.batchProgress;
      loopState.allowedTools = next.skillAllowedTools;
      loopState.activeSkillTools = next.activeSkillTools;
      loopState.effort = next.skillEffort;
    },
  };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function createFileStateStore(entries: Map<string, unknown>) {
  return {
    get(path: string) {
      return entries.get(path) as never;
    },
    set(path: string, state: unknown) {
      entries.set(path, state);
    },
    delete(path: string) {
      entries.delete(path);
    },
    clear() {
      entries.clear();
    },
  };
}

function skillDefinitionView(skill: SkillDefinition): SkillDefinitionView {
  return {
    name: skill.name,
    description: skill.description,
    whenToUse: skill.whenToUse,
    source: skill.source,
    loadedFrom: skill.loadedFrom,
    userInvocable: skill.userInvocable,
  };
}

function thinkingForEffort(
  base: ThinkingRuntimeOptions | undefined,
  effort: SkillEffort | undefined,
): ThinkingRuntimeOptions | undefined {
  if (!effort) return base;
  if (effort === 'low' || effort === 'medium' || effort === 'high') {
    return { ...(base ?? {}), enabled: true, mode: 'provider-blocks', effort };
  }
  return base;
}

function summarizeMessages(messages: RuntimeMessage[], maxChars: number): string {
  const lines = messages.map((message) => {
    const content = message.content.trim();
    const clipped = clipCompactText(content, 800);
    return `${message.role}${message.name ? `(${message.name})` : ''}: ${clipped}`;
  });
  const body = [
    'Pi compacted session summary. Preserve these facts and completed workspace operations:',
    COMPACT_FILE_REFERENCE_POLICY,
    ...lines,
  ].join('\n');
  return body.length <= maxChars ? body : `${clipCompactText(body, maxChars - 16)}\n[truncated]`;
}

function normalizeLegacyPiCompactionMessages(messages: RuntimeMessage[]): RuntimeMessage[] {
  return messages.map((message) =>
    message.role === 'system' && message.metadata?.runtime === 'pi_compaction'
      ? {
          ...message,
          role: 'user',
          metadata: message.metadata ? { ...message.metadata } : undefined,
        }
      : message,
  );
}

function partitionPiCompactionMessages(
  messages: RuntimeMessage[],
  keepLastMessages: number,
  protectedMessageIds?: ReadonlySet<string>,
): { summarized: RuntimeMessage[]; retained: RuntimeMessage[] } {
  const toolOwnerIndexById = new Map<string, number>();
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index];
    if (!message || message.role !== 'assistant') continue;
    for (const call of message.toolCalls ?? []) {
      if (call.id && !toolOwnerIndexById.has(call.id)) {
        toolOwnerIndexById.set(call.id, index);
      }
    }
  }

  let retainedStart = Math.max(0, messages.length - keepLastMessages);
  for (let index = 0; index < retainedStart; index++)
    if (protectedMessageIds?.has(messages[index]!.id)) retainedStart = index;
  while (true) {
    let earlierOwnerIndex = retainedStart;
    for (let index = retainedStart; index < messages.length; index += 1) {
      const message = messages[index];
      if (!message || message.role !== 'tool' || !message.toolCallId) continue;
      const ownerIndex = toolOwnerIndexById.get(message.toolCallId);
      if (ownerIndex !== undefined && ownerIndex < earlierOwnerIndex) {
        earlierOwnerIndex = ownerIndex;
      }
    }
    if (earlierOwnerIndex === retainedStart) break;
    retainedStart = earlierOwnerIndex;
  }

  const summarized = messages.slice(0, retainedStart);
  const retainedCandidates = messages.slice(retainedStart);
  const retainedToolCallIds = new Set(
    retainedCandidates.flatMap((message) =>
      message.role === 'assistant'
        ? (message.toolCalls ?? []).map((call) => call.id).filter(Boolean)
        : [],
    ),
  );
  const retained: RuntimeMessage[] = [];
  for (const message of retainedCandidates) {
    if (
      message.role === 'tool' &&
      (!message.toolCallId || !retainedToolCallIds.has(message.toolCallId))
    ) {
      summarized.push(message);
      continue;
    }
    retained.push(message);
  }

  return { summarized, retained };
}

function runtimeSkillToolName(tool: SkillToolDefinition): string {
  const name =
    typeof tool === 'object' && tool && 'name' in tool
      ? (tool as { name?: unknown }).name
      : undefined;
  return typeof name === 'string' ? name : '';
}

function toolNameMatches(pattern: string, toolName: string): boolean {
  const normalizedPattern =
    pattern
      .trim()
      .split(/[(:\s]/, 1)[0]
      ?.toLowerCase() ?? '';
  const normalizedName =
    toolName
      .trim()
      .split(/[(:\s]/, 1)[0]
      ?.toLowerCase() ?? '';
  return (
    normalizedPattern === '*' ||
    normalizedPattern === normalizedName ||
    normalizedPattern === `${normalizedName}:*`
  );
}

function isExternalMcpToolName(value: string): boolean {
  const normalized = value.toLowerCase();
  return (
    normalized.startsWith('mcp') ||
    normalized === 'listmcpresources' ||
    normalized === 'readmcpresource'
  );
}

function entryKindForMessage(
  message: RuntimeMessage,
  fallback: PiSessionEntry['kind'],
): PiSessionEntry['kind'] {
  const runtime = message.metadata?.runtime;
  if (runtime === 'pi_compaction') return 'compaction';
  if (runtime === 'fork_skill' || runtime === 'fork_skill_result') return 'fork';
  return fallback;
}

function dedupeTools(tools: RuntimeTool[]): RuntimeTool[] {
  const seen = new Set<string>();
  return tools.filter((tool) => {
    if (seen.has(tool.name)) return false;
    seen.add(tool.name);
    return true;
  });
}

function dedupeByName<T extends { name: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    if (seen.has(item.name)) return false;
    seen.add(item.name);
    return true;
  });
}

function dirname(value: string): string {
  const normalized = value.replaceAll('\\', '/').replace(/\/+$/, '');
  const index = normalized.lastIndexOf('/');
  return index <= 0 ? '/' : normalized.slice(0, index);
}

function randomId(): string {
  return globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2);
}

function abortError(reason: unknown): Error {
  const error = new Error(String(reason ?? 'Aborted'));
  error.name = 'AbortError';
  return error;
}

function followingAbortController(signal: AbortSignal): AbortController {
  const controller = new AbortController();
  if (signal.aborted) controller.abort(signal.reason);
  else signal.addEventListener('abort', () => controller.abort(signal.reason), { once: true });
  return controller;
}

function isSubagentWriteFailureCode(code: string | undefined): boolean {
  return (
    code === 'AGENT_WRITE_CONFLICT' ||
    code === 'AGENT_WRITE_SCOPE_VIOLATION' ||
    code === 'AGENT_WORKSPACE_CAS_UNAVAILABLE'
  );
}

function isAssistantPresentationEvent(event: AgentStreamEvent): boolean {
  return (
    event.type === 'assistant_text_delta' ||
    event.type === 'assistant_message' ||
    event.type === 'thinking_delta'
  );
}

function createPiSubagentMetrics(): SubagentRunMetrics {
  return {
    turns: 0,
    modelRequests: 0,
    modelDurationMs: 0,
    resourceReads: 0,
    uniqueResourceReads: 0,
    duplicateResourceReads: 0,
    contextPackResources: 0,
    contextLoads: 0,
    writeCalls: 0,
    editCalls: 0,
    submitAttempts: 0,
    submitRejected: 0,
    submitSucceeded: 0,
    schemaIssueCount: 0,
    validateCalls: 0,
    validateSucceeded: 0,
    diffCalls: 0,
    diffSucceeded: 0,
    phase: 'loading_context',
  };
}

function missingPiLocodePageMilestones(metrics: SubagentRunMetrics): string[] {
  const missing: string[] = [];
  if (metrics.submitSucceeded === 0) missing.push('page submit');
  if (metrics.validateSucceeded === 0) missing.push('validate');
  if (metrics.diffSucceeded === 0) missing.push('diff');
  return missing;
}

function wrapPiResourceReadTool(tool: RuntimeTool, state: PiLoopState): RuntimeTool {
  if (!['ReadMcpResource', 'ReadSkillResource'].includes(tool.name)) return tool;
  return {
    ...tool,
    async *execute(input, context) {
      const metrics = state.executionMetrics;
      if (!metrics || !state.resourceReadKeys) return yield* tool.execute(input, context);
      metrics.resourceReads += 1;
      metrics.phase = 'loading_context';
      const key = piResourceReadKey(tool.name, input);
      if (state.resourceReadKeys.has(key)) {
        metrics.duplicateResourceReads += 1;
      } else {
        const limit = state.executionPolicy?.resourceReadLimit;
        if (limit !== undefined && state.resourceReadKeys.size >= limit) {
          return {
            content: `Resource read budget exhausted (${limit} distinct resources). Write the target file now.`,
            isError: true,
            errorCode: 'AGENT_RESOURCE_READ_LIMIT',
          };
        }
        state.resourceReadKeys.add(key);
        metrics.uniqueResourceReads = state.resourceReadKeys.size;
      }
      return yield* tool.execute(input, context);
    },
  };
}

function piResourceReadKey(toolName: string, input: unknown): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return `${toolName}:unknown`;
  const source = input as Record<string, unknown>;
  const uri = typeof source.uri === 'string' ? source.uri.trim() : 'unknown';
  const server = typeof source.server === 'string' ? source.server.trim() : '';
  return `${toolName}:${server}:${uri}`;
}

function recordPiPlannedToolCalls(
  calls: PiToolCall[],
  tools: RuntimeTool[],
  state: PiLoopState,
): void {
  const metrics = state.executionMetrics;
  if (!metrics) return;
  for (const call of calls) {
    const tool = tools.find((candidate) => candidate.name === call.name);
    const repairing = metrics.validateCalls > 0 || metrics.diffCalls > 0;
    const pageSubmit = call.name.endsWith('locode_page__submit');
    if (call.name === 'Write' || pageSubmit) metrics.writeCalls += 1;
    if (pageSubmit) metrics.submitAttempts += 1;
    if (call.name === 'Edit') metrics.editCalls += 1;
    if (isLocodePageValidateTool(call.name)) metrics.validateCalls += 1;
    if (isLocodePageDiffTool(call.name)) metrics.diffCalls += 1;
    if (tool?.effects?.workspace === 'write') {
      metrics.firstWriteAfterMs ??= Math.max(0, Date.now() - (state.runStartedAt ?? Date.now()));
      metrics.phase = repairing ? 'repairing' : 'writing';
    } else if (isLocodePageValidateTool(call.name)) {
      metrics.phase = 'validating';
    } else if (isLocodePageDiffTool(call.name)) {
      metrics.phase = 'diffing';
    } else if (metrics.phase === 'loading_context') {
      metrics.phase = 'generating';
    }
  }
}

function recordPiToolInputRejection(
  state: PiLoopState,
  error: unknown,
  input?: unknown,
  schema?: unknown,
): Record<string, unknown> {
  if (!(error instanceof ToolInputAdmissionError)) return {};
  if (isLocodePageSubmitTool(error.toolName)) {
    if (state.executionMetrics) {
      state.executionMetrics.phase = 'repairing';
      state.executionMetrics.submitAttempts += 1;
      state.executionMetrics.submitRejected += 1;
      state.executionMetrics.schemaIssueCount += error.issueCount;
    }
  }
  return sanitizedPiToolInputDiagnostic(error, input, schema);
}

function recordPiToolResult(
  toolName: string,
  result: ToolExecutionResult,
  state: PiLoopState,
): void {
  const metrics = state.executionMetrics;
  if (!metrics) return;
  if (!piToolResultSucceeded(result)) {
    if (isLocodePageSubmitTool(toolName)) metrics.phase = 'repairing';
    return;
  }
  const data = result.data && typeof result.data === 'object' ? result.data : undefined;
  if (toolName.endsWith('locode_page__context')) {
    metrics.contextLoads += 1;
    const count = data && 'contextResourceCount' in data ? data.contextResourceCount : undefined;
    if (typeof count === 'number') metrics.contextPackResources = count;
    metrics.phase = 'generating';
    markPiProgress(state, 'context-loaded');
  } else if (isLocodePageSubmitTool(toolName)) {
    metrics.submitSucceeded += 1;
    metrics.phase = 'submitted';
    markPiProgress(state, `page-submitted:${metrics.submitSucceeded}`);
  } else if (isLocodePageValidateTool(toolName)) {
    metrics.validateSucceeded += 1;
    metrics.phase = 'validating';
    markPiProgress(state, `validate-succeeded:${metrics.validateSucceeded}`);
  } else if (isLocodePageDiffTool(toolName)) {
    metrics.diffSucceeded += 1;
    metrics.phase = 'diffing';
    markPiProgress(state, `diff-succeeded:${metrics.diffSucceeded}`);
  }
}

function markPiProgress(state: PiLoopState, milestone: string): void {
  state.progressMilestones ??= new Set<string>();
  if (state.progressMilestones.has(milestone)) return;
  state.progressMilestones.add(milestone);
  state.progressVersion = (state.progressVersion ?? 0) + 1;
}

function evaluatePiNoProgress(state: PiLoopState, turnNumber: number): 'none' | 'remind' | 'stop' {
  if (state.executionPolicy?.requirePageWorkflowMilestones) return 'none';
  const reminder = state.executionPolicy?.noProgressReminderTurns;
  const stop = state.executionPolicy?.noProgressStopTurns;
  if (!reminder && !stop) return 'none';
  const version = state.progressVersion ?? 0;
  if (turnNumber === 1) {
    state.observedProgressVersion = version;
    return 'none';
  }
  if (version !== (state.observedProgressVersion ?? 0)) {
    state.observedProgressVersion = version;
    state.noProgressTurns = 0;
    state.noProgressReminderSent = false;
    return 'none';
  }
  state.noProgressTurns = (state.noProgressTurns ?? 0) + 1;
  if (stop !== undefined && state.noProgressTurns >= stop) return 'stop';
  if (
    reminder !== undefined &&
    state.noProgressTurns >= reminder &&
    state.noProgressReminderSent !== true
  ) {
    state.noProgressReminderSent = true;
    return 'remind';
  }
  return 'none';
}

function mergePiUsage(target: Record<string, number>, value: unknown): void {
  if (!value || typeof value !== 'object') return;
  const usage = value as Record<string, unknown>;
  const inputTokens = firstFiniteNumber(usage.inputTokens, usage.input_tokens, usage.prompt_tokens);
  const outputTokens = firstFiniteNumber(
    usage.outputTokens,
    usage.output_tokens,
    usage.completion_tokens,
  );
  const totalTokens =
    firstFiniteNumber(usage.totalTokens, usage.total_tokens) ??
    (inputTokens !== undefined || outputTokens !== undefined
      ? (inputTokens ?? 0) + (outputTokens ?? 0)
      : undefined);
  const inputCacheTokens = firstFiniteNumber(
    usage.inputCacheTokens,
    usage.input_cache_tokens,
    usage.cache_read_input_tokens,
  );
  for (const [key, amount] of Object.entries({
    inputTokens,
    outputTokens,
    totalTokens,
    inputCacheTokens,
  })) {
    if (amount !== undefined) target[key] = (target[key] ?? 0) + amount;
  }
}

function firstFiniteNumber(...values: unknown[]): number | undefined {
  return values.find(
    (value): value is number => typeof value === 'number' && Number.isFinite(value),
  );
}

function resolvePiSubagentModel(
  requested: string | undefined,
  inherited: string | undefined,
  available: string[] | undefined,
  modelSuppliedByTool: boolean,
): { model?: string; fallback: boolean } {
  if (!requested || requested === 'inherit' || requested === inherited) {
    return { model: inherited, fallback: false };
  }
  if (available?.includes(requested)) return { model: requested, fallback: false };
  if (!modelSuppliedByTool && !available) return { model: requested, fallback: false };
  return { model: inherited, fallback: true };
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function formatPiElapsedDuration(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}分${seconds}秒` : `${seconds}秒`;
}

function assertPiSubagentRoleAccess(definition: AgentDefinition, access: 'read' | 'write'): void {
  if (!definition.access || definition.access === access) return;
  const guidance =
    access === 'write'
      ? 'Use the implement role with access="write" and explicit write_scopes.'
      : 'The implement role must use access="write" and explicit write_scopes.';
  throw new SubagentError(
    'AGENT_ROLE_ACCESS_MISMATCH',
    `Sub-agent type "${definition.name}" requires access="${definition.access}". ${guidance}`,
  );
}

function isRecoverablePiToolInputError(error: unknown): boolean {
  return (
    error instanceof ToolInputAdmissionError ||
    error instanceof PiToolStreamError ||
    (isStructuredModelError(error) &&
      (error.code === MODEL_MALFORMED_TOOL_CALL_CODE ||
        error.code === MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE))
  );
}

function createPiToolInputRecoveryGroup(
  error: unknown,
  tools: readonly RuntimeTool[],
  rejectedCall?: PiToolCall,
): PiToolInputRecoveryGroup | undefined {
  let toolName: string | undefined;
  if (error instanceof ToolInputAdmissionError) {
    toolName = resolveToolInputRecoveryTarget(error, tools)?.name;
  } else if (isStructuredModelError(error) && error.retryable) {
    const candidate = error.details?.toolName;
    if (hasStablePiToolIdentity(candidate) && tools.some((tool) => tool.name === candidate)) {
      toolName = candidate;
    }
  }
  if (!toolName) return undefined;

  const details =
    isStructuredModelError(error) && error.details && typeof error.details === 'object'
      ? error.details
      : undefined;
  const declaredGroup =
    error instanceof ToolInputAdmissionError
      ? error.recoveryGroupId
      : readPiDiagnosticString(details?.recoveryGroupId);
  const callIdHash = rejectedCall?.id
    ? toolCallDiagnosticHash(rejectedCall.id)
    : readPiDiagnosticString(details?.toolCallIdHash);
  const index =
    typeof details?.index === 'number' && Number.isInteger(details.index) && details.index >= 0
      ? details.index
      : undefined;
  const discriminator =
    declaredGroup ?? callIdHash ?? (index === undefined ? `event:${randomId()}` : `index:${index}`);
  return {
    id: `pi_tool_recovery_${toolCallDiagnosticHash(`${toolName}:${discriminator}`)}`,
    toolName,
    attempt: 1,
  };
}

function hasStablePiToolIdentity(value: unknown): value is string {
  if (typeof value !== 'string' || !value.trim()) return false;
  const normalized = value.trim().toLowerCase();
  return (
    normalized !== 'unknown' &&
    normalized !== 'unknown tool' &&
    normalized !== '<unknown>' &&
    normalized !== '<missing>'
  );
}

function readPiDiagnosticString(value: unknown): string | undefined {
  return typeof value === 'string' && value.length > 0 && value.length <= 256 ? value : undefined;
}

function isMalformedToolJsonError(error: unknown): boolean {
  const code = stableRuntimeErrorCode(error);
  return code === MODEL_MALFORMED_TOOL_CALL_CODE || code === MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE;
}

function oversizedToolArgumentGuidance(error: unknown, toolName: string): string {
  let argumentChars: number | undefined;
  if (isStructuredModelError(error)) {
    const details = error.details;
    const raw =
      details && typeof details === 'object'
        ? (details as Record<string, unknown>).argumentChars
        : undefined;
    if (typeof raw === 'number') argumentChars = raw;
  } else if (error instanceof PiToolStreamError) {
    argumentChars = error.diagnostics.inputLength;
  }
  if (argumentChars === undefined || argumentChars < OVERSIZED_TOOL_ARGUMENT_CHARS) {
    return '';
  }
  return [
    `The rejected "${toolName}" call carried about ${argumentChars} characters of tool arguments, and payloads that large are frequently corrupted while streaming.`,
    'Do not resend an equally large call: split the work into several smaller tool calls instead — one targeted edit per call with a short old_string/new_string, or write a skeleton first and append content in batches.',
    `Keep each tool call payload well under ${OVERSIZED_TOOL_ARGUMENT_CHARS} characters.`,
  ].join(' ');
}

function piToolInputRecoveryRuntimeMessage(
  error: unknown,
  recovery: PiToolInputRecoveryGroup,
): RuntimeMessage {
  const attempt = recovery.attempt;
  const maxAttempts = isMalformedToolJsonError(error)
    ? MAX_TOOL_INPUT_RECOVERY_ATTEMPTS
    : error instanceof ToolInputAdmissionError
      ? MAX_ADMISSION_TOOL_INPUT_RECOVERY_ATTEMPTS
      : MAX_TOOL_INPUT_RECOVERY_ATTEMPTS;
  const oversizedGuidance = oversizedToolArgumentGuidance(error, recovery.toolName);
  const content =
    error instanceof ToolInputAdmissionError
      ? [toolInputRecoveryMessage(error, attempt, maxAttempts)]
          .filter((part) => part.length > 0)
          .concat(oversizedGuidance ? [oversizedGuidance] : [])
          .join(' ')
      : [
          `The previous tool call was rejected before execution (${stableRuntimeErrorCode(error) ?? 'PI_MALFORMED_TOOL_CALL'}).`,
          `Directed retry ${attempt}/${maxAttempts}: call only "${recovery.toolName}" as one complete JSON object matching its advertised schema.`,
          'Only that rejected tool is available and tool choice is required. Do not switch tools or continue unrelated work.',
          ...(oversizedGuidance ? [oversizedGuidance] : []),
        ].join(' ');
  return {
    id: `pi_tool_input_recovery_${randomId()}`,
    engineId: 'pi',
    role: 'user',
    content,
    metadata: {
      runtime: 'tool_input_recovery',
      attempt,
      maxAttempts,
      errorCode: stableRuntimeErrorCode(error),
      recoveryGroupId: recovery.id,
      toolName: recovery.toolName,
      ...(error instanceof ToolInputAdmissionError
        ? { issueCount: error.issueCount, issuesTruncated: error.issuesTruncated }
        : {}),
    },
  };
}

function piOutputTokenRecoveryRuntimeMessage(
  stopReason: string | null | undefined,
  attempt: number,
  maxAttempts: number,
): RuntimeMessage {
  return {
    id: `pi_output_token_recovery_${randomId()}`,
    engineId: 'pi',
    role: 'user',
    content: [
      `Output token limit hit during the previous assistant message (${stopReason ?? 'unknown'}). Recovery attempt ${attempt}/${maxAttempts}.`,
      'Resume directly with no apology and no recap.',
      'Do not repeat or execute any partial tool call from the truncated message.',
      'If a tool is still needed, generate it again as one complete call.',
    ].join(' '),
    metadata: {
      runtime: 'max_output_tokens_recovery',
      attempt,
      maxAttempts,
      stopReason,
      errorCode: 'PI_OUTPUT_TOKEN_LIMIT',
    },
  };
}

function piToolInputRecoveryExhausted(error: unknown): Error {
  const issues = error instanceof ToolInputAdmissionError ? ` ${error.issues.join('; ')}.` : '';
  const pageSubmit =
    error instanceof ToolInputAdmissionError && isLocodePageSubmitTool(error.toolName);
  const message = pageSubmit
    ? `[${TOOL_INPUT_RECOVERY_EXHAUSTED_CODE}] Submit parameters still do not match the tool contract after one directed retry; no tool was executed.${issues}`
    : `[${TOOL_INPUT_RECOVERY_EXHAUSTED_CODE}] The model produced invalid tool input after one automatic recovery; no tool was executed.${issues}`;
  const exhausted =
    error instanceof ToolInputAdmissionError
      ? new ToolInputAdmissionError({
          code: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE,
          toolName: error.toolName,
          issues: error.issues,
          issueCount: error.issueCount,
          primaryErrorCode: error.primaryErrorCode,
          retryable: false,
          message,
        })
      : Object.assign(new Error(message), { code: TOOL_INPUT_RECOVERY_EXHAUSTED_CODE });
  (exhausted as Error & { cause?: unknown }).cause = error;
  return exhausted;
}

function stableRuntimeErrorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? code : undefined;
}

function isLocodePageSubmitTool(name: string): boolean {
  return name.endsWith('locode_page__submit');
}

function isLocodePageValidateTool(name: string): boolean {
  return name.endsWith('artifact__validate') || name.endsWith('locode_page__validate');
}

function isLocodePageDiffTool(name: string): boolean {
  return name.endsWith('artifact__diff') || name.endsWith('locode_page__diff');
}

function sanitizedPiToolInputDiagnostic(
  error: ToolInputAdmissionError,
  input: unknown,
  schema: unknown,
): Record<string, unknown> {
  const serialized = safePiDiagnosticJson(input);
  const inputRecord =
    input && typeof input === 'object' && !Array.isArray(input)
      ? (input as Record<string, unknown>)
      : undefined;
  return {
    schemaIssues: error.issues.slice(0, 4),
    issueCount: error.issueCount,
    issuesTruncated: error.issuesTruncated,
    inputKeys: inputRecord ? Object.keys(inputRecord).sort().slice(0, 12) : [],
    pageValueType: piDiagnosticValueType(inputRecord?.page),
    inputChars: serialized.length,
    inputBytes: new TextEncoder().encode(serialized).length,
    inputHash: piDiagnosticHash(serialized),
    schemaVersion: piDiagnosticHash(safePiDiagnosticJson(schema)),
  };
}

function safePiDiagnosticJson(value: unknown): string {
  try {
    return JSON.stringify(value) ?? 'undefined';
  } catch {
    return '[unserializable]';
  }
}

function piDiagnosticValueType(value: unknown): string {
  if (value === null) return 'null';
  if (Array.isArray(value)) return 'array';
  return typeof value;
}

function piDiagnosticHash(value: string): string {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function piToolResultSucceeded(result: ToolExecutionResult): boolean {
  if (result.isError) return false;
  if (result.data && typeof result.data === 'object' && 'ok' in result.data) {
    return (result.data as { ok?: unknown }).ok !== false;
  }
  return true;
}

function serializeError(error: unknown): unknown {
  if (error instanceof PiPartialTurnError) {
    return {
      ...serializeErrorRecord(error.originalError),
      partial: {
        textLength: error.partialTurn.text.length,
        reasoningLength: error.partialTurn.reasoning?.length ?? 0,
        stopReason: error.partialTurn.stopReason,
      },
      traceId: error.trace?.traceId,
      runId: error.trace?.runId,
      modelRequestId: error.trace?.modelRequestId,
    };
  }
  if (error instanceof PiToolStreamError) {
    return {
      name: error.name,
      message: error.message,
      code: error.code,
      diagnostics: error.diagnostics,
      stack: error.stack,
    };
  }
  if (error instanceof ToolInputAdmissionError) {
    return {
      name: error.name,
      message: error.message,
      code: error.code,
      details: {
        toolName: error.toolName,
        issues: error.issues,
        issueCount: error.issueCount,
        issuesTruncated: error.issuesTruncated,
        primaryErrorCode: error.primaryErrorCode,
      },
      stack: error.stack,
    };
  }
  return error instanceof Error
    ? { name: error.name, message: error.message, stack: error.stack }
    : error;
}

function piRuntimeErrorCode(error: unknown): string {
  if (error instanceof PiPartialTurnError) return piRuntimeErrorCode(error.originalError);
  if (error instanceof PiToolStreamError) return error.code;
  const code = (error as { code?: unknown } | null)?.code;
  return typeof code === 'string' ? code : 'PI_RUNTIME_ERROR';
}

function serializeErrorRecord(error: unknown): Record<string, unknown> {
  const serialized = serializeError(error);
  return isRecord(serialized) ? serialized : { value: serialized };
}

function isAbortError(error: unknown): boolean {
  if (error instanceof PiPartialTurnError) return isAbortError(error.originalError);
  const code = (error as { code?: unknown } | null)?.code;
  const diagnostics = (error as { diagnostics?: { transportEnd?: unknown } } | null)?.diagnostics;
  return (
    code === 'MODEL_REQUEST_ABORTED' ||
    code === 'CLIENT_ABORTED' ||
    diagnostics?.transportEnd === 'client_abort' ||
    (error instanceof DOMException && error.name === 'AbortError') ||
    (error instanceof Error && /abort|interrupt|cancel/i.test(`${error.name} ${error.message}`))
  );
}

// A stopped or reloaded turn may have persisted tool calls before their results.
// Close only missing results; a missing write receipt never means the write failed.
function completeInterruptedPiToolGroups(messages: RuntimeMessage[]): RuntimeMessage[] {
  const completed = new Set(messages.filter((m) => m.role === 'tool').map((m) => m.toolCallId));
  const output: RuntimeMessage[] = [];
  for (let index = 0; index < messages.length; index += 1) {
    const message = messages[index]!;
    output.push(message);
    const missing =
      message.role === 'assistant'
        ? message.toolCalls?.filter((call) => !completed.has(call.id))
        : undefined;
    if (!missing?.length) continue;
    while (messages[index + 1]?.role === 'tool') output.push(messages[++index]!);
    for (const call of missing) {
      output.push(
        toolRuntimeMessage(
          call,
          'Tool result unavailable because the previous turn ended before its receipt was saved. The operation may have taken effect. Inspect the target before retrying; this is not a success receipt.',
          true,
        ),
      );
    }
  }
  return output;
}
