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

  async createSession(options: CreateSessionOptions): Promise<ClaudeCodeAgentSession> {
    let sessionId = options.sessionId;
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
      if (!sessionId) {
        sessionId = (await this.adapters.storage.getLatestSession?.({ cwd: currentDirectory }))
          ?.sessionId;
      }
      if (sessionId) {
        initialMessages = await this.adapters.storage.readTranscript(sessionId);
      }
    }

    sessionId ??= `session_${randomUUID()}`;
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

  async dispose(): Promise<void> {
    for (const session of this.sessions.values()) {
      await session.dispose();
    }
    this.sessions.clear();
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
