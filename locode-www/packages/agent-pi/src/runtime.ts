import {
  MODEL_PROVIDER_INCOMPLETE_CODE,
  MODEL_STREAM_INCOMPLETE_CODE,
  createAgentTraceContext,
  createChildAgentTraceContext,
  createMemoryStorageAdapter,
  createToolPool,
  emitAgentTrace,
  flushAgentTrace,
  isStructuredModelError,
  toAgentTraceError,
  type AgentTraceContext,
  type AgentTraceEventInput,
  type AgentCapabilities,
  type AgentRuntime,
  type AgentSession,
  type AgentSessionMode,
  type AgentStreamEvent,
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
import {
  PI_ALWAYS_ACTIVE_TOOL_NAMES,
  createReadSkillResourceTool,
  createToolSearchTool,
} from './tools.js';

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
  activatedToolNames: Set<string>;
  allowedTools?: string[];
  activeSkillTools?: SkillToolDefinition[];
  model?: string;
  effort?: SkillEffort;
};

type PiLoopResult = {
  text: string;
  stopReason?: string | null;
};

type MutableAppState = {
  permissionMode: PermissionMode;
  prePlanMode?: PermissionMode;
  planModeExitNotice?: RuntimeAppState['planModeExitNotice'];
  todos: RuntimeAppState['todos'];
};

type PiResolvedPlanMode = {
  enabled: boolean;
  plansDirectory: string;
  planFilePath: string;
};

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
      subagents: { enabled: false },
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
      initialMessages,
      planMode,
      attachmentStore,
      memoryLoader,
      webFetchClient,
    });
    this.sessions.set(sessionId, session);
    await session.persist();
    return session;
  }

  async listAgents(): Promise<[]> {
    return [];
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
  private readonly continuations = new Map<string, { content: string; offset: number }>();
  private readonly attachmentStore?: RuntimeAttachmentService;
  private readonly memoryLoader?: RuntimeMemoryService;
  private readonly webFetchClient?: RuntimeWebFetchService;
  private readonly planMode: PiResolvedPlanMode;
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
    initialMessages: RuntimeMessage[];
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
    this.harness = new PiAgentHarness(input.modelProvider, input.initialMessages);
    this.compactionCount = input.initialMessages.filter(
      (message) => message.metadata?.runtime === 'pi_compaction',
    ).length;
    this.permissionChannel = new PiPermissionChannel(
      input.runtimeOptions.adapters.permissions,
      this.id,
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
    this.appState = {
      permissionMode:
        input.sessionOptions.permissionMode ?? input.runtimeOptions.permissionMode ?? 'default',
      todos: [],
    };
    this.loopState = {
      activatedToolNames: new Set(),
      model: input.sessionOptions.model ?? input.runtimeOptions.defaultModel,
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
    const requestedTrace = typeof input === 'string' ? undefined : input.trace;
    const trace = createAgentTraceContext({
      ...(requestedTrace ?? {}),
      sessionId: this.id,
      rootSessionId: requestedTrace?.rootSessionId ?? this.id,
      level: requestedTrace?.level ?? 'metadata',
    });
    const startedAt = Date.now();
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
      this.loopState.activatedToolNames.clear();
      this.loopState.allowedTools = undefined;
      this.loopState.activeSkillTools = undefined;
      yield {
        type: 'session_init',
        sessionId: this.id,
        engineId: 'pi',
        model: this.loopState.model,
        tools: this.buildTools(this.loopState).map((tool) => tool.name),
        agents: [],
        skills: this.skills.filter((skill) => !skill.hidden).map(skillDefinitionView),
        permissionMode: this.appState.permissionMode,
      };

      const normalized = await this.normalizeInput(input, trace);
      this.harness.appendMessages([normalized.message]);
      const slashSkill = await this.resolveSlashSkill(normalized.originalText);
      if (slashSkill) {
        yield {
          type: 'skill_start',
          skill: slashSkill.skill.name,
          args: slashSkill.args,
        };
        if (slashSkill.skill.context === 'fork') {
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
          yield {
            type: 'result',
            sessionId: this.id,
            text: forkResult,
            isError: false,
            stopReason: 'skill_fork',
          };
          return;
        }
        this.applyLoadedSkill(slashSkill.skill);
        yield {
          type: 'skill_result',
          skill: slashSkill.skill.name,
          result:
            slashSkill.skill.progressMessage ??
            `Skill loaded: ${slashSkill.skill.userFacingName ?? slashSkill.skill.name}`,
        };
      }

      const loop = this.runLoop(this.harness, this.loopState, {
        maxTurns: this.runtimeOptions.maxTurns ?? 80,
        depth: 0,
        trace,
      });
      let finalResult: PiLoopResult = { text: '', stopReason: 'end_turn' };
      while (true) {
        const step = await loop.next();
        if (step.done) {
          finalResult = step.value;
          break;
        }
        yield step.value;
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
      yield {
        type: 'result',
        sessionId: this.id,
        text: finalResult.text,
        isError: false,
        stopReason: finalResult.stopReason ?? 'end_turn',
        traceId: trace.traceId,
        runId: trace.runId,
      };
    } catch (error) {
      const originalError = error instanceof PiPartialTurnError ? error.originalError : error;
      const aborted = isAbortError(error);
      const incomplete =
        !aborted &&
        ((isStructuredModelError(originalError) &&
          (originalError.code === MODEL_STREAM_INCOMPLETE_CODE ||
            originalError.code === MODEL_PROVIDER_INCOMPLETE_CODE ||
            originalError.diagnostics?.protocolOutcome === 'missing_terminal' ||
            originalError.diagnostics?.protocolOutcome === 'provider_incomplete')) ||
          (error instanceof PiPartialTurnError && error.partialTurn.stopReason === 'incomplete'));
      const message = aborted ? 'Pi Agent interrupted.' : errorMessage(originalError);
      const code = aborted
        ? 'PI_ABORTED'
        : incomplete
          ? MODEL_STREAM_INCOMPLETE_CODE
          : piRuntimeErrorCode(error);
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
        text:
          error instanceof PiPartialTurnError && error.partialTurn.text
            ? error.partialTurn.text
            : message,
        isError: true,
        stopReason: aborted ? 'aborted' : incomplete ? 'incomplete' : 'error',
        errors: [message],
        traceId: trace.traceId,
        runId: trace.runId,
        modelRequestId:
          error instanceof PiPartialTurnError ? error.trace?.modelRequestId : undefined,
      };
    } finally {
      this.sending = false;
      this.runAbortController = undefined;
      this.loopState.activatedToolNames.clear();
      this.loopState.allowedTools = undefined;
      this.loopState.activeSkillTools = undefined;
    }
  }

  async compact(options: CompactSessionOptions = {}): Promise<AgentStreamEvent> {
    this.assertIdle();
    const event = this.compactHarness(this.harness, options);
    await this.persist('compaction');
    return event;
  }

  interrupt(reason?: string): void {
    const message = reason ?? 'Pi session interrupted.';
    this.runAbortController?.abort(message);
    this.harness.abort(reason);
    const error = new Error(message);
    error.name = 'AbortError';
    this.permissionChannel.rejectAll(error);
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

  async dispose(): Promise<void> {
    if (this.disposed) return;
    this.disposed = true;
    this.interrupt('Pi session disposed.');
    this.continuations.clear();
    await this.harness.waitForIdle();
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

  private async *runLoop(
    harness: PiAgentHarness,
    state: PiLoopState,
    options: {
      maxTurns: number;
      depth: number;
      agentId?: string;
      trace: AgentTraceContext;
    },
  ): AsyncGenerator<AgentStreamEvent, PiLoopResult> {
    let lastText = '';
    for (let turnIndex = 0; turnIndex < options.maxTurns; turnIndex += 1) {
      const turnId = `turn_${randomId()}`;
      const modelRequestId = `model_${randomId()}`;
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
      const tools = this.buildTools(state);
      const system = await this.buildSystemPrompt(tools, state);
      const usage = await this.contextUsage(system, harness.getMessages(), tools, options.agentId);
      this.emitTrace(turnTrace, {
        level: usage.status === 'ok' ? 'debug' : 'warn',
        category: 'context',
        name: 'measured',
        data: {
          status: usage.status,
          messageCount: usage.messageCount,
          inputTokensEstimate: usage.inputTokensEstimate,
          maxInputTokens: usage.maxInputTokens,
          toolCount: tools.length,
        },
      });
      if (usage.status === 'compact' && options.depth === 0) {
        this.emitTrace(turnTrace, {
          level: 'info',
          category: 'compaction',
          name: 'started',
          data: { reason: 'auto' },
        });
        yield this.compactHarness(harness, {
          reason: 'auto',
          ...this.runtimeOptions.context?.compact,
        });
        this.emitTrace(turnTrace, {
          level: 'info',
          category: 'compaction',
          name: 'completed',
          data: { reason: 'auto', compactionCount: this.compactionCount },
        });
      }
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
        thinking: thinkingForEffort(this.runtimeOptions.thinking, state.effort),
        signal: this.currentAbortSignal(),
        metadata: {
          ...this.metadata,
          agentId: options.agentId,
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
              .getMessages()
              .filter((message) => message.role !== 'tool')
              .reduce((sum, message) => sum + message.content.length, 0),
            toolResultChars: harness
              .getMessages()
              .filter((message) => message.role === 'tool')
              .reduce((sum, message) => sum + message.content.length, 0),
          },
          compactionCount: this.compactionCount,
        },
        trace: modelTrace,
      });
      let completed!: PiAssistantTurn;
      try {
        while (true) {
          const step = await turnStream.next();
          if (step.done) {
            completed = step.value;
            break;
          }
          const mapped = mapHarnessEvent(step.value, options.agentId);
          if (mapped) yield mapped;
        }
      } catch (error) {
        const originalError = error instanceof PiPartialTurnError ? error.originalError : error;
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
      lastText = completed.text;
      const assistantMessage = assistantRuntimeMessage(completed, options.agentId, modelTrace);
      harness.appendMessages([assistantMessage]);
      yield {
        type: 'assistant_message',
        messageId: completed.messageId,
        text: completed.text,
        content: assistantContent(completed),
        agentId: options.agentId,
      };
      if (completed.toolCalls.length === 0) {
        this.emitTrace(turnTrace, {
          level: 'info',
          category: 'turn',
          name: 'completed',
          durationMs: Date.now() - turnStartedAt,
          data: { stopReason: completed.stopReason ?? 'end_turn' },
        });
        return { text: completed.text, stopReason: completed.stopReason };
      }

      if (completed.stopReason === 'length') {
        for (const call of completed.toolCalls) {
          const content = `Tool call ${call.name} was not executed because the model response was truncated.`;
          harness.appendMessages([toolRuntimeMessage(call, content, true)]);
          yield {
            type: 'tool_use_start',
            toolUseId: call.id,
            toolName: call.name,
            input: call.input,
            agentId: options.agentId,
          };
          yield {
            type: 'tool_result',
            toolUseId: call.id,
            toolName: call.name,
            result: content,
            isError: true,
            agentId: options.agentId,
          };
        }
        continue;
      }

      for (const call of completed.toolCalls) {
        const execution = this.executeTool(call, tools, state, {
          depth: options.depth,
          agentId: options.agentId,
          trace: modelTrace,
        });
        let result!: ToolExecutionResult;
        while (true) {
          const step = await execution.next();
          if (step.done) {
            result = step.value;
            break;
          }
          yield step.value;
        }
        harness.appendMessages([
          toolRuntimeMessage(
            call,
            result.modelVisibleContent ?? result.content,
            result.isError === true,
            result,
          ),
          ...(result.newMessages ?? []),
        ]);
        await this.applyContextPatch(result, state);
      }
      this.emitTrace(turnTrace, {
        level: 'info',
        category: 'turn',
        name: 'completed',
        durationMs: Date.now() - turnStartedAt,
        data: { stopReason: completed.stopReason, toolCallCount: completed.toolCalls.length },
      });
      if (options.depth === 0) await this.persist('message', turnTrace);
    }
    throw new Error(
      `Pi Agent exceeded the configured turn limit (${options.maxTurns}) after: ${lastText}`,
    );
  }

  private async *executeTool(
    call: PiToolCall,
    tools: RuntimeTool[],
    state: PiLoopState,
    options: { depth: number; agentId?: string; trace: AgentTraceContext },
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
      };
      yield {
        type: 'tool_result',
        toolUseId: call.id,
        toolName: call.name,
        result: missing.content,
        isError: true,
        agentId: options.agentId,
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
      services: this.createToolServices(state),
      toolUseId: call.id,
      agentId: options.agentId,
      runSubagent: (input) =>
        this.runForkSubagent(input, state, options.depth + 1, call.id, toolTrace),
    };
    let result: ToolExecutionResult;
    const permissionTraces = new Map<string, AgentTraceContext>();
    try {
      const generator = tool.execute(call.input, context);
      while (true) {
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
      if (isAbortError(error) || this.currentAbortSignal().aborted) {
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
      result = { content: errorMessage(error), isError: true };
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
    };
    this.emitTrace(toolTrace, {
      level: result.isError ? 'error' : 'info',
      category: 'tool',
      name: result.isError ? 'failed' : 'completed',
      durationMs: Date.now() - startedAt,
      data: {
        toolName: call.name,
        resultLength: (result.modelVisibleContent ?? result.content).length,
      },
      ...(result.isError ? { error: { message: result.content } } : {}),
    });
    return result;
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
    },
    parentState: PiLoopState,
    depth: number,
    parentToolUseId?: string,
    parentTrace?: AgentTraceContext,
  ): AsyncGenerator<AgentStreamEvent, string> {
    if (depth > 3) throw new Error('Pi fork Skill nesting limit exceeded.');
    const agentId = `pi_fork_${randomId()}`;
    const childTrace = createChildAgentTraceContext(
      parentTrace ??
        createAgentTraceContext({
          sessionId: this.id,
          rootSessionId: this.id,
          agentId,
          level: 'metadata',
        }),
      {
        agentId,
        sessionId: agentId,
        toolUseId: input.parentToolUseId ?? parentToolUseId,
        spanId: `span_${randomId()}`,
      },
    );
    const startedAt = Date.now();
    this.emitTrace(childTrace, {
      level: 'info',
      category: 'subagent',
      name: 'started',
      data: { agentType: input.agentType, description: input.description, depth },
    });
    yield {
      type: 'subagent_start',
      agentId,
      agentType: input.agentType,
      description: input.description,
      async: false,
      parentToolUseId: input.parentToolUseId ?? parentToolUseId,
    };
    const childHarness = new PiAgentHarness(this.modelProvider, [
      {
        id: `pi_user_${randomId()}`,
        engineId: 'pi',
        role: 'user',
        content: input.prompt,
        metadata: {
          runtime: 'fork_skill',
          parentSessionId: this.id,
        },
      },
    ]);
    await this.persistForkSession(agentId, childHarness);
    const childState: PiLoopState = {
      activatedToolNames: new Set(),
      allowedTools: input.allowedTools,
      model: input.model ?? parentState.model,
      effort: input.effort ?? parentState.effort,
    };
    let result: string;
    try {
      const child = this.runLoop(childHarness, childState, {
        maxTurns: input.maxTurns ?? Math.min(24, this.runtimeOptions.maxTurns ?? 80),
        depth,
        agentId,
        trace: childTrace,
      });
      while (true) {
        const step = await child.next();
        if (step.done) {
          result = step.value.text;
          break;
        }
        yield { type: 'subagent_event', agentId, event: step.value };
      }
      this.emitTrace(childTrace, {
        level: 'info',
        category: 'subagent',
        name: 'completed',
        durationMs: Date.now() - startedAt,
        data: { resultLength: result.length },
      });
    } catch (error) {
      this.emitTrace(childTrace, {
        level: 'error',
        category: 'subagent',
        name: 'failed',
        durationMs: Date.now() - startedAt,
        error: toAgentTraceError(error),
      });
      throw error;
    } finally {
      await this.persistForkSession(agentId, childHarness);
    }
    yield { type: 'subagent_result', agentId, result };
    return result;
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
        agentType: skill.agent ?? 'skill',
        description: `Run skill ${skill.name}`,
        prompt: skill.content,
        model: skill.model,
        allowedTools: skill.allowedTools,
        effort: skill.effort,
      },
      state,
      depth + 1,
      undefined,
      trace,
    );
  }

  private createToolServices(state: PiLoopState): ToolServices {
    return {
      sessionId: this.id,
      cwd: this.runtimeOptions.adapters.workspace.cwd(),
      currentDirectory: this.currentDirectory,
      workspace: this.runtimeOptions.adapters.workspace,
      permissionChannel: {
        request: (request) => this.permissionChannel.requestWithPolicy(request, state.allowedTools),
      },
      appState: createAppStateStore(this.appState, state),
      fileState: createFileStateStore(this.fileState),
      abortSignal: this.harnessSignal(),
      planMode: this.planMode,
      attachmentStore: this.attachmentStore,
      webFetch: this.runtimeOptions.webFetch,
      webFetchClient: this.webFetchClient,
      skillsProvider: this.runtimeOptions.adapters.skills,
      activateSkillsForPaths: async (paths) => {
        await this.runtimeOptions.adapters.skills?.activateForPaths?.(paths, {
          cwd: this.currentDirectory,
          workspace: this.runtimeOptions.adapters.workspace,
        });
        await this.refreshSkills();
      },
      lsp: this.runtimeOptions.adapters.lsp,
      subagents: { enabled: false },
    };
  }

  private buildTools(state: PiLoopState): RuntimeTool[] {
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
        subagents: { enabled: false },
        activeSkillTools: state.activeSkillTools,
      }),
      ...(this.runtimeOptions.skillResources
        ? [createReadSkillResourceTool(this.runtimeOptions.skillResources)]
        : []),
      this.createContinueToolResultTool(),
    ]);
    const toolSearch = createToolSearchTool({
      tools: () => allTools,
      activate: (names) => {
        for (const name of names) state.activatedToolNames.add(name);
      },
      maxActivatedTools: this.runtimeOptions.toolActivation?.maxActivatedTools ?? 8,
    });
    allTools = dedupeTools([...allTools, toolSearch]);
    return allTools.filter((tool) => this.isToolActive(tool, state));
  }

  private isToolActive(tool: RuntimeTool, state: PiLoopState): boolean {
    if (tool.name === 'ToolSearch') return true;
    if (
      state.activeSkillTools?.some((candidate) => runtimeSkillToolName(candidate) === tool.name)
    ) {
      return true;
    }
    if (state.allowedTools?.length) {
      return state.allowedTools.some((allowed) => toolNameMatches(allowed, tool.name));
    }
    return PI_ALWAYS_ACTIVE_TOOL_NAMES.has(tool.name) || state.activatedToolNames.has(tool.name);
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
    return [
      this.baseSystemPrompt ??
        'You are Pi Agent, a lightweight coding agent embedded in the Locode editor.',
      `Workspace: ${this.currentDirectory}`,
      '',
      'Use the smallest relevant tool. Read before editing and verify after writing.',
      'Specialized Locode tools are intentionally absent from the initial schema. Call ToolSearch with the needed capability before using them.',
      'Use Skill when a listed Skill matches the request. Read skill:// references only through ReadSkillResource using exact URIs.',
      'External MCP resources are not available in Pi sessions. Do not invent MCP tool names.',
      this.appState.permissionMode === 'plan'
        ? `Design mode is active. Write the plan to ${this.planMode.planFilePath} and avoid non-plan mutations until ExitPlanMode is approved.`
        : undefined,
      '',
      'Available Skills:',
      skillCatalog,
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
    agentId?: string,
  ): Promise<Extract<AgentStreamEvent, { type: 'context_usage' }>> {
    const toolText = JSON.stringify(
      tools.map((tool) => ({
        name: tool.name,
        description: tool.description,
        inputSchema: tool.inputSchema,
      })),
    );
    const bodyText = messages.map((message) => message.content).join('\n');
    const inputTokensEstimate = await countTokens(
      this.modelProvider,
      `${system}\n${toolText}\n${bodyText}`,
      this.loopState.model,
    );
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
      bodyChars: bodyText.length,
      toolResultChars: messages
        .filter((message) => message.role === 'tool')
        .reduce((total, message) => total + message.content.length, 0),
      inputTokensEstimate,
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
    const { summarized, retained } = partitionPiCompactionMessages(messages, keep);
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

  private applyLoadedSkill(skill: LoadedSkill): void {
    this.assertToolPolicyCompatible(skill.allowedTools, this.loopState, skill.name);
    this.harness.appendMessages([
      {
        id: `pi_skill_${randomId()}`,
        engineId: 'pi',
        role: 'user',
        content: skill.content,
        metadata: {
          runtime: 'skill',
          skill: skill.name,
          isMeta: true,
        },
      },
    ]);
    this.loopState.allowedTools = skill.allowedTools;
    this.loopState.activeSkillTools = skill.tools;
    this.loopState.model = skill.model ?? this.loopState.model;
    this.loopState.effort = skill.effort ?? this.loopState.effort;
  }

  private async applyContextPatch(result: ToolExecutionResult, state: PiLoopState): Promise<void> {
    const patch = result.contextPatch;
    if (!patch) return;
    if (patch.allowedTools) {
      this.assertToolPolicyCompatible(patch.allowedTools, state);
      state.allowedTools = patch.allowedTools;
    }
    if (patch.activeSkillTools) state.activeSkillTools = patch.activeSkillTools;
    if (patch.model) state.model = patch.model;
    if (patch.effort) state.effort = patch.effort;
    if (patch.refreshSkills) await this.refreshSkills();
  }

  private buildAllToolNames(state: PiLoopState): string[] {
    const unrestricted: PiLoopState = {
      ...state,
      allowedTools: undefined,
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

  private assertActive(): void {
    if (this.disposed) throw new Error(`Pi session is disposed: ${this.id}`);
  }

  private assertIdle(): void {
    this.assertActive();
    if (this.sending) throw new Error('Cannot change Pi session state while running.');
  }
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

class PiPermissionChannel {
  private readonly pending = new Map<
    string,
    {
      resolve(decision: PermissionDecision): void;
      reject(error: unknown): void;
    }
  >();

  constructor(
    private readonly adapter: CreateRuntimeOptions['adapters']['permissions'],
    private readonly sessionId: string,
  ) {}

  async *requestWithPolicy(
    request: Omit<ToolPermissionRequest, 'sessionId'>,
    allowedTools?: string[],
  ): AsyncGenerator<AgentStreamEvent, PermissionDecision> {
    if (
      !request.forceAsk &&
      allowedTools?.some((allowed) => toolNameMatches(allowed, request.toolName))
    ) {
      const decision: PermissionDecision = { behavior: 'allow' };
      yield { type: 'permission_resolved', requestId: request.requestId, decision };
      return decision;
    }
    const fullRequest: ToolPermissionRequest = {
      ...request,
      sessionId: this.sessionId,
    };
    const initial = request.forceAsk
      ? ({ behavior: 'ask', message: request.message } as const)
      : await this.adapter.decide(fullRequest);
    const decisionPromise =
      initial.behavior === 'ask'
        ? new Promise<PermissionDecision>((resolve, reject) => {
            this.pending.set(request.requestId, { resolve, reject });
          })
        : Promise.resolve(initial);
    yield {
      type: 'permission_request',
      requestId: request.requestId,
      toolUseId: request.toolUseId,
      toolName: request.toolName,
      input: request.input,
      message: request.message,
      preview: request.preview,
      suggestions:
        initial.behavior === 'ask' && 'suggestions' in initial ? initial.suggestions : undefined,
      agentId: request.agentId,
    };
    const decision = await decisionPromise;
    yield { type: 'permission_resolved', requestId: request.requestId, decision };
    return decision;
  }

  async resolve(requestId: string, decision: PermissionDecision): Promise<void> {
    const pending = this.pending.get(requestId);
    if (!pending) throw new Error(`No pending Pi permission request: ${requestId}`);
    this.pending.delete(requestId);
    pending.resolve(decision);
  }

  rejectAll(error: unknown): void {
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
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
  if (event.type === 'text_delta') {
    return {
      type: 'assistant_text_delta',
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

async function countTokens(
  model: PiModelProvider,
  text: string,
  modelName?: string,
): Promise<number> {
  return (await model.countTokens?.({ text, model: modelName })) ?? Math.ceil(text.length / 4);
}

function summarizeMessages(messages: RuntimeMessage[], maxChars: number): string {
  const lines = messages.map((message) => {
    const content = message.content.replace(/\s+/g, ' ').trim();
    const clipped = content.length > 800 ? `${content.slice(0, 797)}...` : content;
    return `${message.role}${message.name ? `(${message.name})` : ''}: ${clipped}`;
  });
  const body = [
    'Pi compacted session summary. Preserve these facts and completed workspace operations:',
    ...lines,
  ].join('\n');
  return body.length <= maxChars ? body : `${body.slice(0, maxChars - 16)}\n[truncated]`;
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

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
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
