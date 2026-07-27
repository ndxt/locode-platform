import {
  ASK_USER_QUESTION_TOOL_NAME,
  createClaudeCodeAgentRuntime,
  createToolPool,
  type ClaudeCodeAgentRuntime,
  type ClaudeCodeAgentSession,
  type ContextRuntimeOptions,
  type PermissionAdapter,
  type RuntimeAttachment,
  type RuntimeTool,
  type ThinkingRuntimeOptions,
  type ToolRegistry,
  type ToolPermissionRequest,
} from '@local/claude-code-agent-runtime/browser';
import {
  ClaudeWebDatabase,
  createBrowserAgentProvider,
  createBrowserLspAdapter,
  createBrowserSkillProvider,
  createBrowserWorkspaceMemoryServiceFactory,
  createIndexedDbAttachmentServiceFactory,
  createIndexedDbStorageAdapter,
  createProxyMcpAdapter,
  createProxyModelAdapter,
  createProxyWebFetchServiceFactory,
  runtimeAttachmentFromFile,
  type ModelPricingMetadata,
  type WebAttachmentRecord,
} from '@local/claude-code-agent-web';
import {
  LOCODE_ARTIFACT_DIFF_TOOL_NAME,
  LOCODE_ARTIFACT_STAGE_TOOL_NAME,
  LOCODE_ARTIFACT_VALIDATE_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
  LOCODE_FILE_SEARCH_TOOL_NAME,
  LOCODE_FILE_READ_TOOL_NAME,
  LOCODE_FLOW_GET_INSTANCE_GRAPH_TOOL_NAME,
  LOCODE_FLOW_LIST_INSTANCES_TOOL_NAME,
  LOCODE_FLOW_LIST_LOGS_TOOL_NAME,
  LOCODE_TEST_READ_API_TEST_CONTEXT_TOOL_NAME,
  LOCODE_TEST_VALIDATE_API_STATIC_TOOL_NAME,
  type LocodeArtifactService,
} from '@local/claude-code-agent-locode-mcp/browser';
import { createLocodeArtifactRuntimeTools } from '@local/claude-code-agent-locode-mcp/runtime-tools';
import { resolveAgentApiPath } from './agentApi.js';
import type { LocodeWorkspaceAdapter } from './locodeWorkspaceAdapter.js';
import type { LocodeAgentContext } from './plugin.js';
import {
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  createLocodeDatabaseMcpTools,
  type LocodeDatabaseMcpToolBridge,
} from './locodeDatabaseMcpTools.js';
import {
  LOCODE_MENU_GET_SYNC_CONTEXT_TOOL_NAME,
  createLocodeMenuMcpTools,
  type LocodeMenuMcpToolBridge,
} from './locodeMenuMcpTools.js';
import {
  createLocodeTestRuntimeTools,
  type LocodeSavedTestCaseRunInput,
} from './locodeTestRuntimeTools.js';

export type LocodeChatMode = 'assistant' | 'design';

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
  LOCODE_DB_PREVIEW_PUBLISH_TABLE_SQL_TOOL_NAME,
  LOCODE_CONTEXT_GET_TOOL_NAME,
  LOCODE_DB_LIST_RESOURCES_TOOL_NAME,
  LOCODE_DB_READ_CONTEXT_TOOL_NAME,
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
  runtime: ClaudeCodeAgentRuntime;
  session: ClaudeCodeAgentSession;
  workspace: LocodeWorkspaceAdapter;
  db: ClaudeWebDatabase;
  provider?: string | undefined;
  model?: string | undefined;
  projectId: string;
}

export interface LocodeRuntimeHostOptions {
  projectId: string;
  workspace: LocodeWorkspaceAdapter;
  provider?: string | undefined;
  model?: string | undefined;
  sessionId?: string | undefined;
  resume?: boolean | undefined;
  chatMode?: LocodeChatMode | undefined;
  subagentsEnabled?: boolean | undefined;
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
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
  runSavedTestCases?:
    | ((input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown)
    | undefined;
  allowAllPermissions?: ((request: ToolPermissionRequest) => boolean) | undefined;
}

export async function createLocodeRuntimeHost(
  options: LocodeRuntimeHostOptions,
): Promise<LocodeRuntimeHost> {
  const db = new ClaudeWebDatabase(`claude-code-agent-locode-${safeDbName(options.projectId)}`);
  const storage = createIndexedDbStorageAdapter({ db });
  let activeSessionId = options.sessionId;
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

  const runtime = await createClaudeCodeAgentRuntime({
    defaultModel: options.model,
    thinking: options.thinking ?? { mode: 'provider-blocks' },
    context: options.context,
    attachments: { enabled: true },
    memory: {
      enabled: true,
      includeProject: true,
      includeRules: true,
      includeUser: false,
      includeLocal: false,
    },
    webFetch: { enabled: true },
    subagents: { enabled: options.subagentsEnabled === true },
    toolRegistry: createLocodeRuntimeToolRegistry({
      locodeDatabaseMcpTools: options.locodeDatabaseMcpTools,
      locodeMenuMcpTools: options.locodeMenuMcpTools,
      locodeArtifactService: options.locodeArtifactService,
      refreshWorkspace: options.refreshWorkspace,
      runSavedTestCases: options.runSavedTestCases,
      chatMode,
    }),
    adapters: {
      model: createProxyModelAdapter({
        endpoint: resolveAgentApiPath('/api/agent/model/stream'),
        provider: options.provider,
        model: options.model,
        usageLog: {
          db,
          projectId: options.projectId,
          applicationId: options.locodeContext?.applicationId,
          applicationName: options.locodeContext?.applicationName ?? options.applicationName,
          userCode: options.locodeContext?.userCode,
          userName: options.locodeContext?.userName,
          sessionId: () => activeSessionId,
          cwd: options.workspace.cwd(),
          creditMultiplier: options.creditMultiplier ?? 1,
          pricing: options.pricing,
        },
      }),
      workspace: options.workspace,
      permissions: permissionAdapter,
      storage,
      agents: createBrowserAgentProvider(),
      skills: createBrowserSkillProvider(),
      mcp: createProxyMcpAdapter({
        listEndpoint: resolveAgentApiPath('/api/agent/mcp/resources'),
        readEndpoint: resolveAgentApiPath('/api/agent/mcp/resource'),
        listSkillsEndpoint: resolveAgentApiPath('/api/agent/mcp/skills'),
        loadSkillEndpoint: resolveAgentApiPath('/api/agent/mcp/skill'),
        enableSkills: true,
      }),
      lsp: createBrowserLspAdapter({ workspace: options.workspace }),
    },
    services: {
      createAttachmentService: createIndexedDbAttachmentServiceFactory({
        db,
        serverExtractionEndpoint: resolveAgentApiPath('/api/agent/attachments/extract-text'),
      }),
      createMemoryService: createLocodeMemoryServiceFactory(),
      createWebFetchService: createProxyWebFetchServiceFactory({
        fetchEndpoint: resolveAgentApiPath('/api/agent/webfetch/fetch'),
        applyEndpoint: resolveAgentApiPath('/api/agent/webfetch/apply'),
      }),
    },
  });

  const session = await runtime.createSession({
    cwd: options.workspace.cwd(),
    permissionMode: designMode ? 'plan' : 'default',
    planMode: designMode ? { enabled: true } : undefined,
    sessionId: options.sessionId,
    resume: options.resume ?? true,
    metadata: {
      ...(options.metadata ?? {}),
      locodeProjectId: options.projectId,
      provider: options.provider,
      model: options.model,
      chatMode,
      subagentsEnabled: options.subagentsEnabled,
      thinking: options.thinking,
    },
  });
  activeSessionId = session.id;

  await ensureSessionRecord({
    db,
    sessionId: session.id,
    cwd: options.workspace.cwd(),
    provider: options.provider,
    model: options.model,
    metadata: {
      ...(options.metadata ?? {}),
      locodeProjectId: options.projectId,
      chatMode,
    },
  });

  return {
    runtime,
    session,
    workspace: options.workspace,
    db,
    provider: options.provider,
    model: options.model,
    projectId: options.projectId,
  };
}

type LocodeRuntimeToolRegistryOptions = {
  locodeDatabaseMcpTools?: LocodeDatabaseMcpToolBridge | undefined;
  locodeMenuMcpTools?: LocodeMenuMcpToolBridge | undefined;
  locodeArtifactService?: LocodeArtifactService | undefined;
  refreshWorkspace?: (() => Promise<unknown> | unknown) | undefined;
  runSavedTestCases?:
    | ((input: LocodeSavedTestCaseRunInput) => Promise<unknown> | unknown)
    | undefined;
  chatMode?: LocodeChatMode | undefined;
};

export function createLocodeRuntimeToolRegistry(
  options?: LocodeDatabaseMcpToolBridge | LocodeRuntimeToolRegistryOptions | undefined,
): ToolRegistry {
  const registryOptions = isRuntimeToolRegistryOptions(options)
    ? options
    : { locodeDatabaseMcpTools: options };
  return {
    createTools(context) {
      const tools = dedupeRuntimeToolsByName([
        ...createToolPool(context),
        ...createLocodeDatabaseMcpTools(registryOptions.locodeDatabaseMcpTools),
        ...createLocodeMenuMcpTools(registryOptions.locodeMenuMcpTools),
        ...createLocodeTestRuntimeTools({
          runSavedTestCases: registryOptions.runSavedTestCases,
        }),
        ...createLocodeArtifactRuntimeTools(registryOptions.locodeArtifactService, {
          refreshWorkspace: registryOptions.refreshWorkspace,
          runSavedTestCases: registryOptions.runSavedTestCases,
        }),
      ]);
      if (registryOptions.chatMode !== 'design') {
        return tools;
      }
      return tools.filter((tool) => DESIGN_MODE_ALLOWED_TOOL_NAMES.has(tool.name));
    },
  };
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
    'runSavedTestCases' in value ||
    'chatMode' in value
  );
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
  const records = await host.db.attachments.toArray();
  const seen = new Set<string>();
  return records
    .filter((record) => record.sessions.includes(host.session.id))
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
  const existing = await input.db.sessions.get(input.sessionId);
  if (existing) return;
  const now = new Date().toISOString();
  await input.db.sessions.put({
    sessionId: input.sessionId,
    cwd: input.cwd,
    createdAt: now,
    updatedAt: now,
    messageCount: 0,
    provider: input.provider,
    model: input.model,
    metadata: input.metadata,
    messages: [],
  });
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
    '## Locode page action and Gateway invocation rules',
    '',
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
