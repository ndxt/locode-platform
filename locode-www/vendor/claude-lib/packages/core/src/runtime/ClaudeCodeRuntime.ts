import type { AgentDefinition, AgentDefinitionView, PermissionMode } from '../protocol/agents.js';
import type { PermissionDecision } from '../protocol/permissions.js';
import type { SkillDefinition, SkillDefinitionView } from '../protocol/skills.js';
import { createMemoryStorageAdapter } from '../adapters/memoryStorage.js';
import { createManualPermissionAdapter } from '../adapters/permissions.js';
import { noopTelemetry } from '../adapters/defaults.js';
import type { RuntimeAdapters } from '../adapters/types.js';
import { createToolPool } from '../tools/createToolPool.js';
import { createBuiltInAgentDefinitions } from '../providers/builtInAgents.js';
import { FileStateCache } from './fileState.js';
import { PermissionChannel } from './permissionChannel.js';
import { RuntimeAppStateStore } from './RuntimeAppState.js';
import { createToolRegistryContext, type RuntimeContainer } from './RuntimeContainer.js';
import { RuntimeEventBus } from './RuntimeEventBus.js';
import { ClaudeCodeSession } from './ClaudeCodeSession.js';
import { randomUUID } from './ids.js';
import { resolvePlanModeOptions } from './planMode.js';
import { listRuntimeSkills } from './skills.js';
import type {
  AgentCapabilities,
  ClaudeCodeAgentRuntime,
  ClaudeCodeAgentSession,
  CreateRuntimeOptions,
  CreateSessionOptions,
} from './types.js';
import type { RuntimeServiceFactories } from './services.js';
import type { ToolRegistry } from '../tools/types.js';
import { SubagentCoordinator } from './SubagentCoordinator.js';
import { restoreBatch } from './batchProgress.js';

export class ClaudeCodeRuntime implements ClaudeCodeAgentRuntime {
  readonly engineId = 'claude' as const;
  readonly capabilities: AgentCapabilities = {
    mcp: true,
    skills: true,
    forkSkills: true,
    subagents: true,
    planMode: true,
    designMode: true,
    thinking: true,
    attachments: true,
    permissions: true,
    compaction: true,
    lsp: true,
    webFetch: true,
  };
  private readonly adapters: RuntimeAdapters;
  private readonly sessions = new Map<string, ClaudeCodeSession>();
  private readonly ownedSessions = new Set<ClaudeCodeSession>();
  private readonly pendingCreations = new Set<Promise<ClaudeCodeAgentSession>>();
  private readonly sessionCreationTails = new Map<string, Promise<void>>();
  private disposed = false;
  private disposePromise?: Promise<void>;
  private readonly defaultMaxTurns: number;
  private readonly includePartialMessages: boolean;
  private readonly defaultModel?: string;
  private readonly defaultPermissionMode: PermissionMode;
  private readonly thinking: CreateRuntimeOptions['thinking'];
  private readonly context: CreateRuntimeOptions['context'];
  private readonly attachments: CreateRuntimeOptions['attachments'];
  private readonly memory: CreateRuntimeOptions['memory'];
  private readonly webFetch: CreateRuntimeOptions['webFetch'];
  private readonly planMode: CreateRuntimeOptions['planMode'];
  private readonly subagents: CreateRuntimeOptions['subagents'];
  private readonly serviceFactories: RuntimeServiceFactories;
  private readonly toolRegistry: ToolRegistry;

  constructor(options: CreateRuntimeOptions) {
    this.adapters = {
      ...options.adapters,
      permissions: options.adapters.permissions ?? createManualPermissionAdapter(),
      storage: options.adapters.storage ?? createMemoryStorageAdapter(),
      telemetry: options.adapters.telemetry ?? noopTelemetry,
    };
    this.defaultMaxTurns = options.maxTurns ?? 80;
    this.includePartialMessages = options.includePartialMessages ?? true;
    this.defaultModel = options.defaultModel;
    this.defaultPermissionMode = options.permissionMode ?? 'default';
    this.thinking = options.thinking;
    this.context = options.context;
    this.attachments = options.attachments;
    this.memory = options.memory;
    this.webFetch = options.webFetch;
    this.planMode = options.planMode;
    this.subagents = {
      ...(options.subagents ?? {}),
      enabled: options.subagents?.enabled ?? false,
      delegationMode: options.subagents?.delegationMode ?? 'assist',
    };
    this.serviceFactories = options.services ?? {};
    this.toolRegistry = options.toolRegistry ?? { createTools: createToolPool };
  }

  createSession(options: CreateSessionOptions): Promise<ClaudeCodeAgentSession> {
    if (this.disposed) return Promise.reject(new Error('Runtime has been disposed.'));
    const creation = this.allocateSession(options);
    this.pendingCreations.add(creation);
    void creation.then(
      () => this.pendingCreations.delete(creation),
      () => this.pendingCreations.delete(creation),
    );
    return creation;
  }

  private async allocateSession(options: CreateSessionOptions): Promise<ClaudeCodeAgentSession> {
    let sessionId = options.sessionId;
    const currentDirectory = options.currentDirectory ?? options.cwd;
    if (options.resume && !sessionId) {
      sessionId = (await this.adapters.storage?.getLatestSession?.({ cwd: currentDirectory }))
        ?.sessionId;
    }
    sessionId ??= `session_${randomUUID()}`;
    const id = sessionId;
    const previousCreation = this.sessionCreationTails.get(id) ?? Promise.resolve();
    const creation = previousCreation.then(async () => {
      this.assertActive();
      const previous = this.sessions.get(id);
      if (previous) {
        await previous.dispose();
        this.ownedSessions.delete(previous);
        if (this.sessions.get(id) === previous) this.sessions.delete(id);
      }
      this.assertActive();
      return this.buildSession({ ...options, sessionId: id });
    });
    // A rejected allocation must release its identity queue without hiding the
    // rejection from its caller or blocking a subsequent same-identity request.
    const tail = creation.then(
      () => undefined,
      () => undefined,
    );
    this.sessionCreationTails.set(id, tail);
    void tail.then(() => {
      if (this.sessionCreationTails.get(id) === tail) this.sessionCreationTails.delete(id);
    });
    return creation;
  }

  private async buildSession(
    options: CreateSessionOptions & { sessionId: string },
  ): Promise<ClaudeCodeAgentSession> {
    const { sessionId } = options;
    const currentDirectory = options.currentDirectory ?? options.cwd;
    const permissionMode = options.permissionMode ?? this.defaultPermissionMode;
    const agents =
      this.subagents?.enabled === true
        ? await this.loadAgents(currentDirectory)
        : createBuiltInAgentDefinitions();
    const skills = await this.loadSkills(currentDirectory);
    let initialMessages:
      | Awaited<ReturnType<NonNullable<RuntimeAdapters['storage']>['readTranscript']>>
      | undefined;

    if (options.resume && this.adapters.storage) {
      // The previous owner has finished its transcript and trace flush before
      // a resumed replacement reads any persisted state for this identity.
      initialMessages = await this.adapters.storage.readTranscript(sessionId);
    }

    const planMode = await resolvePlanModeOptions({
      currentDirectory,
      workspace: this.adapters.workspace,
      sessionId,
      permissionMode,
      runtime: this.planMode,
      session: options.planMode,
    });
    const container: RuntimeContainer = {
      sessionId,
      cwd: options.cwd,
      currentDirectory,
      model: options.model ?? this.defaultModel,
      maxTurns: options.maxTurns ?? this.defaultMaxTurns,
      adapters: this.adapters,
      appState: new RuntimeAppStateStore({
        permissionMode,
        todos: [],
        batchProgress: options.resume
          ? await restoreBatch(this.adapters.storage, sessionId)
          : undefined,
      }),
      eventBus: new RuntimeEventBus(),
      permissionChannel: new PermissionChannel(
        this.adapters.permissions,
        sessionId,
        this.adapters.storage,
        options.resume === true,
      ),
      fileState: new FileStateCache(),
      abortController: new AbortController(),
      thinking: this.thinking,
      context: this.context,
      attachments: this.attachments,
      planMode,
      subagents: this.subagents,
      agents,
      subagentCoordinator: new SubagentCoordinator({
        maxActive: this.subagents?.maxConcurrent,
        maxQueued: this.subagents?.maxQueued,
        maxTotalPerRoot: this.subagents?.maxTotalPerRoot,
        maxDepth: this.subagents?.maxDepth,
        maxRunMs: this.subagents?.maxRunMs,
        trace: this.adapters.trace,
      }),
      skills,
      createToolsForSession: (context) => this.toolRegistry.createTools(context),
      metadata: options.metadata,
    };
    if (this.attachments?.enabled && this.serviceFactories.createAttachmentService) {
      container.attachmentStore = await this.serviceFactories.createAttachmentService({
        sessionId,
        cwd: currentDirectory,
        currentDirectory,
        workspace: this.adapters.workspace,
        options: this.attachments,
      });
    }
    if (this.memory?.enabled && this.serviceFactories.createMemoryService) {
      container.memory = this.memory;
      container.memoryLoader = await this.serviceFactories.createMemoryService({
        cwd: currentDirectory,
        currentDirectory,
        workspace: this.adapters.workspace,
        options: this.memory,
      });
    }
    if (this.webFetch?.enabled && this.serviceFactories.createWebFetchService) {
      container.webFetch = this.webFetch;
      container.webFetchClient = await this.serviceFactories.createWebFetchService({
        model: options.model ?? this.defaultModel,
        modelAdapter: this.adapters.model,
        options: this.webFetch,
      });
    }
    const session = new ClaudeCodeSession({
      container,
      tools: container.createToolsForSession(createToolRegistryContext(container)),
      includePartialMessages: this.includePartialMessages,
      initialMessages,
    });
    this.ownedSessions.add(session);
    if (this.disposed) {
      await session.dispose();
      this.ownedSessions.delete(session);
      throw new Error('Runtime has been disposed.');
    }
    this.sessions.set(sessionId, session);
    return session;
  }

  async listAgents(cwd = this.adapters.workspace.cwd()): Promise<AgentDefinitionView[]> {
    if (this.subagents?.enabled === false) return [];
    const agents = await this.loadAgents(cwd);
    return agents.map((agent) => ({
      name: agent.name,
      description: agent.description,
      source: agent.source,
      tools: agent.tools,
      access: agent.access,
      model: agent.roleModel ?? agent.model,
    }));
  }

  async listSkills(cwd = this.adapters.workspace.cwd()): Promise<SkillDefinitionView[]> {
    const skills = await this.loadSkills(cwd);
    return skills
      .filter((skill) => !skill.hidden)
      .map((skill) => ({
        name: skill.name,
        description: skill.description,
        whenToUse: skill.whenToUse,
        source: skill.source,
        loadedFrom: skill.loadedFrom,
        userInvocable: skill.userInvocable,
      }));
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
      : new Error(`No pending permission request: ${requestId}`);
  }

  dispose(): Promise<void> {
    if (this.disposePromise) return this.disposePromise;
    this.disposed = true;
    this.disposePromise = Promise.resolve().then(async () => {
      // No new allocation can enter after disposed is set. Await all admitted
      // builders before closing the sessions or their host's trace recorder.
      await Promise.allSettled([...this.pendingCreations]);
      const owned = [...this.ownedSessions];
      const results = await Promise.allSettled(owned.map((session) => session.dispose()));
      for (let index = 0; index < results.length; index++) {
        if (results[index].status === 'fulfilled') {
          const session = owned[index];
          this.ownedSessions.delete(session);
          if (this.sessions.get(session.id) === session) this.sessions.delete(session.id);
        }
      }
      const failed = results.find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
    });
    return this.disposePromise;
  }

  private assertActive(): void {
    if (this.disposed) throw new Error('Runtime has been disposed.');
  }

  private async loadAgents(cwd: string): Promise<AgentDefinition[]> {
    const builtIns = createBuiltInAgentDefinitions();
    const projectAgents =
      (await this.adapters.agents?.listAgents({ cwd, workspace: this.adapters.workspace })) ?? [];
    return dedupeByName([...projectAgents, ...builtIns]);
  }

  private async loadSkills(cwd: string): Promise<SkillDefinition[]> {
    return listRuntimeSkills({
      skills: this.adapters.skills,
      mcp: this.adapters.mcp,
      cwd,
      workspace: this.adapters.workspace,
    });
  }
}

function dedupeByName<T extends { name: string }>(items: T[]): T[] {
  const seen = new Set<string>();
  const out: T[] = [];
  for (const item of items) {
    if (seen.has(item.name)) continue;
    seen.add(item.name);
    out.push(item);
  }
  return out;
}
