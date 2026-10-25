import type { AgentStreamEvent } from '../protocol/events.js';
import type { RuntimeMessage } from '../protocol/events.js';
import type { LoadedSkill, SkillEffort, SkillToolDefinition } from '../protocol/skills.js';
import type { RuntimeToolSchema } from '../protocol/tools.js';
import type { LspAdapter, McpAdapter, SkillProvider, WorkspaceAdapter } from '../adapters/types.js';
import type { RuntimeAppState } from '../runtime/RuntimeAppState.js';
import type { ReadFileStateEntry } from '../runtime/fileState.js';
import type { PermissionDecision, ToolPermissionRequest } from '../protocol/permissions.js';
import type {
  AttachmentRuntimeOptions,
  ResolvedPlanModeRuntimeOptions,
  SubagentRuntimeOptions,
  WebFetchRuntimeOptions,
} from '../runtime/types.js';
import type { RuntimeAttachmentService, RuntimeWebFetchService } from '../runtime/services.js';
import type { SubagentControl } from '../protocol/subagents.js';
import type { AgentTraceContext, AgentTraceSinkLike } from '../protocol/trace.js';
import { assertSubagentWritePath, resolveSubagentWriteScopes } from '../runtime/scopedWorkspace.js';

export interface ToolExecutionResult {
  content: string;
  isError?: boolean;
  errorCode?: string;
  data?: unknown;
  modelVisibleContent?: string;
  fullResult?: unknown;
  /** Host-owned attribution only; never included in model-visible tool content. */
  contextSource?: 'skill_reference';
  newMessages?: RuntimeMessage[];
  contextPatch?: ToolContextPatch;
}

export interface ToolContextPatch {
  allowedTools?: string[];
  activeSkillTools?: SkillToolDefinition[];
  model?: string;
  effort?: SkillEffort;
  refreshSkills?: boolean;
}

export interface ToolExecutionContext {
  services: ToolServices;
  toolUseId: string;
  agentId?: string;
  rootRunId?: string;
  /** Host-owned UTF-16 model-result budget; tools may fit paged responses before projection. */
  toolResultMaxChars?: number;
  trace?: AgentTraceContext;
  traceSink?: AgentTraceSinkLike;
  /** True only when the latest retained instructions contain this exact invocation in full. */
  hasSkillInstructions?(skill: LoadedSkill, args?: string): boolean;
  runSubagent(input: {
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
  }): AsyncGenerator<AgentStreamEvent, string>;
  subagents?: SubagentControl;
  /**
   * Acquires the coordinator's short workspace writer lease. Tools that must
   * wait for user permission can call this only after approval so an invisible
   * prompt never blocks unrelated writers.
   */
  acquireWorkspaceWriter?(targets?: string[]): Promise<() => void>;
}

export interface ToolPermissionService {
  request(
    request: Omit<ToolPermissionRequest, 'sessionId'>,
  ): AsyncGenerator<AgentStreamEvent, PermissionDecision>;
}

export interface ToolStateStore<TState> {
  get(): TState;
  set(updater: TState | ((prev: TState) => TState)): void;
}

export interface ToolFileStateStore {
  get(path: string): ReadFileStateEntry | undefined;
  set(path: string, state: ReadFileStateEntry): void;
  delete(path: string): void;
  clear(): void;
}

export interface ToolServices {
  sessionId: string;
  cwd: string;
  currentDirectory: string;
  workspace: WorkspaceAdapter;
  permissionChannel: ToolPermissionService;
  appState: ToolStateStore<RuntimeAppState>;
  fileState: ToolFileStateStore;
  abortSignal: AbortSignal;
  planMode: ResolvedPlanModeRuntimeOptions;
  attachmentStore?: RuntimeAttachmentService;
  webFetch?: WebFetchRuntimeOptions;
  webFetchClient?: RuntimeWebFetchService;
  skillsProvider?: SkillProvider;
  activateSkillsForPaths?(paths: string[]): Promise<void>;
  /** Loads existing progress only when the caller explicitly requests a batch operation. */
  readBatchProgress?(): Promise<import('../runtime/batchProgress.js').BatchProgress | undefined>;
  /** Host verifier read for native resource identity allocation; never a model-provided reader. */
  readBatchResource?(path: string): Promise<{
    actual: unknown;
    identity?: Record<string, string>;
  }>;
  mcp?: McpAdapter;
  lsp?: LspAdapter;
  subagents?: SubagentRuntimeOptions;
}

export interface ToolRegistryContext {
  planMode: ResolvedPlanModeRuntimeOptions;
  attachments?: AttachmentRuntimeOptions;
  attachmentStore?: RuntimeAttachmentService;
  webFetch?: WebFetchRuntimeOptions;
  webFetchClient?: RuntimeWebFetchService;
  skillsProvider?: SkillProvider;
  mcp?: McpAdapter;
  lsp?: LspAdapter;
  subagents?: SubagentRuntimeOptions;
  activeSkillTools?: SkillToolDefinition[];
}

export type TaskVerificationServices = Pick<
  ToolServices,
  'workspace' | 'currentDirectory' | 'abortSignal'
> & {
  /** Actual runtime session identity; never read from model tool arguments. */
  sessionId?: string;
};

export interface RuntimeTool extends RuntimeToolSchema {
  /** Host-owned caller admission, checked before discovery and execution; never model input. */
  isAvailable?(caller: Pick<ToolExecutionContext, 'agentId'>): boolean;
  /** Host-owned coordinator-backed delegation only. Never inferred from tool arguments or descriptions. */
  managedDelegation?: true;
  /** Keep this schema out of normal model requests until discovered; never an authorization. */
  deferLoading?: boolean;
  /** Host-supplied discovery keywords, including local language terms. Not aliases or permissions. */
  searchTerms?: readonly string[];
  /** Host-supplied, read-only verification. Never supplied by model tool arguments. */
  taskVerification?: {
    /** Resource identities are compared verbatim and never resolved as workspace paths. */
    targetKind?: 'resource';
    supports(path: string): boolean;
    /** Pure, idempotent projection of intended content; never reads saved content. */
    intentNormalizer?: {
      /** Stable identifier retained in frozen-intent correction audits. */
      id: string;
      normalize(intent: unknown, path: string): unknown;
    };
    prepare?(path: string, services: TaskVerificationServices): Promise<unknown>;
    read(
      path: string,
      services: TaskVerificationServices,
      checks?: readonly { pointer: string; equals?: unknown; contains?: string }[],
    ): Promise<{
      expected: unknown;
      actual: unknown;
      /** Stable native identity from the backend read; exclude titles, credentials and timestamps. */
      identity?: Record<string, string>;
      valid: boolean;
      details: string[];
    }>;
  };
  effects?: {
    workspace: 'none' | 'read' | 'write';
    external?: 'none' | 'read' | 'write';
    /** Trusted per-input classification for read-only branches of compound tools. */
    observationOnly?(input: unknown): boolean;
    /** `manual` lets the tool acquire its short lease after any permission wait. */
    workspaceLease?: 'automatic' | 'manual';
    /** Exact workspace paths mutated by this call. Omit when the target cannot be derived safely. */
    workspaceWriteTargets?(input: unknown): string[] | undefined;
  };
  execute(
    input: unknown,
    context: ToolExecutionContext,
  ): AsyncGenerator<AgentStreamEvent, ToolExecutionResult>;
}

export interface ToolRegistry {
  createTools(context: ToolRegistryContext): RuntimeTool[];
}

export async function resolveWorkspaceWriterScopes(
  tool: RuntimeTool,
  input: unknown,
  services: Pick<ToolServices, 'workspace' | 'currentDirectory'>,
  declaredScopes: string[] | undefined,
): Promise<string[]> {
  // Root agents have no delegated scope, so their writes remain globally exclusive.
  if (!declaredScopes?.length) return [];
  const targets = tool.effects?.workspaceWriteTargets?.(input);
  if (!targets?.length) return declaredScopes;
  const { workspace, currentDirectory } = services;
  const resolvedTargets = await Promise.all(
    targets.map((target) => workspace.resolvePath(target, currentDirectory)),
  );
  if (tool.effects?.observationOnly?.(input) === true) return resolvedTargets;
  const scopes = await resolveSubagentWriteScopes(workspace, currentDirectory, declaredScopes);
  const root = await workspace.resolvePath(currentDirectory, currentDirectory);
  for (const target of resolvedTargets) assertSubagentWritePath(root, scopes, target);
  return resolvedTargets;
}

export function toolResult(content: string, data?: unknown): ToolExecutionResult {
  return { content, data };
}

export function toolError(
  content: string,
  data?: unknown,
  errorCode?: string,
): ToolExecutionResult {
  return { content, isError: true, data, ...(errorCode === undefined ? {} : { errorCode }) };
}
