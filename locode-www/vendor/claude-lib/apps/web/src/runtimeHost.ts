import {
  createClaudeCodeAgentRuntime,
  ASK_USER_QUESTION_TOOL_NAME,
  type ClaudeCodeAgentRuntime,
  type ClaudeCodeAgentSession,
  type PermissionAdapter,
  type RuntimeAttachment,
  type ToolPermissionRequest,
  type ContextRuntimeOptions,
  type ThinkingRuntimeOptions,
} from '@local/claude-code-agent-runtime/browser';
import {
  type ClaudeWebDatabase,
  createBrowserAgentProvider,
  createBrowserLspAdapter,
  createBrowserSkillProvider,
  createBrowserWorkspaceMemoryServiceFactory,
  createIndexedDbAttachmentServiceFactory,
  createIndexedDbStorageAdapter,
  createIndexedDbWorkspaceAdapter,
  createProxyMcpAdapter,
  createAgentModelAdapter,
  createProxyWebFetchServiceFactory,
  getDefaultClaudeWebDatabase,
  runtimeAttachmentFromFile,
  type WebAttachmentRecord,
  type IndexedDbWorkspaceAdapter,
} from '@local/claude-code-agent-web';

export interface RuntimeHost {
  runtime: ClaudeCodeAgentRuntime;
  session: ClaudeCodeAgentSession;
  workspace: IndexedDbWorkspaceAdapter;
  db: ClaudeWebDatabase;
  provider?: string;
  model?: string;
}

export interface RuntimeHostOptions {
  provider?: string;
  model?: string;
  sessionId?: string;
  resume?: boolean;
  subagentsEnabled?: boolean;
  subagentAvailableModels?: string[];
  thinking?: ThinkingRuntimeOptions;
  context?: ContextRuntimeOptions;
  allowAllPermissions?: (request: ToolPermissionRequest) => boolean;
}

export async function createRuntimeHost(options: RuntimeHostOptions = {}): Promise<RuntimeHost> {
  const db = getDefaultClaudeWebDatabase();
  const workspace = createIndexedDbWorkspaceAdapter({ db });
  const storage = createIndexedDbStorageAdapter({ db });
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
          { label: 'Deny', decision: { behavior: 'deny', message: 'Denied by web user.' } },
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
    subagents: {
      enabled: options.subagentsEnabled === true,
      availableModels: options.subagentAvailableModels,
    },
    adapters: {
      model: createAgentModelAdapter({
        provider: options.provider,
        model: options.model,
      }),
      workspace,
      permissions: permissionAdapter,
      storage,
      agents: createBrowserAgentProvider(),
      skills: createBrowserSkillProvider(),
      mcp: createProxyMcpAdapter({ enableSkills: false }),
      lsp: createBrowserLspAdapter({ workspace }),
    },
    services: {
      createAttachmentService: createIndexedDbAttachmentServiceFactory({
        db,
        serverExtractionEndpoint: '/api/attachments/extract-text',
      }),
      createMemoryService: createBrowserWorkspaceMemoryServiceFactory(),
      createWebFetchService: createProxyWebFetchServiceFactory(),
    },
  });
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    permissionMode: 'default',
    sessionId: options.sessionId,
    resume: options.resume ?? true,
    metadata: {
      provider: options.provider,
      model: options.model,
      subagentsEnabled: options.subagentsEnabled,
      thinking: options.thinking,
    },
  });
  return { runtime, session, workspace, db, provider: options.provider, model: options.model };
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
  host: RuntimeHost,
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
