import {
  ASK_USER_QUESTION_TOOL_NAME,
  createClaudeCodeAgentRuntime,
  type ClaudeCodeAgentRuntime,
  type ClaudeCodeAgentSession,
  type ContextRuntimeOptions,
  type PermissionAdapter,
  type RuntimeAttachment,
  type ThinkingRuntimeOptions,
  type ToolPermissionRequest,
} from '@local/claude-code-agent-runtime/browser'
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
  type WebAttachmentRecord,
} from '@local/claude-code-agent-web'
import type { LocodeWorkspaceAdapter } from './locodeWorkspaceAdapter.js'

export interface LocodeRuntimeHost {
  runtime: ClaudeCodeAgentRuntime
  session: ClaudeCodeAgentSession
  workspace: LocodeWorkspaceAdapter
  db: ClaudeWebDatabase
  provider?: string | undefined
  model?: string | undefined
  projectId: string
}

export interface LocodeRuntimeHostOptions {
  projectId: string
  workspace: LocodeWorkspaceAdapter
  provider?: string | undefined
  model?: string | undefined
  sessionId?: string | undefined
  resume?: boolean | undefined
  subagentsEnabled?: boolean | undefined
  thinking?: ThinkingRuntimeOptions | undefined
  context?: ContextRuntimeOptions | undefined
  metadata?: Record<string, unknown> | undefined
  allowAllPermissions?: ((request: ToolPermissionRequest) => boolean) | undefined
}

export async function createLocodeRuntimeHost(
  options: LocodeRuntimeHostOptions,
): Promise<LocodeRuntimeHost> {
  const db = new ClaudeWebDatabase(`claude-code-agent-locode-${safeDbName(options.projectId)}`)
  const storage = createIndexedDbStorageAdapter({ db })
  const permissionAdapter: PermissionAdapter = {
    async decide(request) {
      if (request.toolName !== ASK_USER_QUESTION_TOOL_NAME && options.allowAllPermissions?.(request)) {
        return { behavior: 'allow' }
      }
      return {
        behavior: 'ask',
        message: request.message,
        suggestions: [
          { label: 'Allow', decision: { behavior: 'allow' } },
          { label: 'Deny', decision: { behavior: 'deny', message: 'Denied by user.' } },
        ],
      }
    },
  }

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
    adapters: {
      model: createProxyModelAdapter({
        endpoint: '/api/agent/model/stream',
        provider: options.provider,
        model: options.model,
      }),
      workspace: options.workspace,
      permissions: permissionAdapter,
      storage,
      agents: createBrowserAgentProvider(),
      skills: createBrowserSkillProvider(),
      mcp: createProxyMcpAdapter({
        listEndpoint: '/api/agent/mcp/resources',
        readEndpoint: '/api/agent/mcp/resource',
        listSkillsEndpoint: '/api/agent/mcp/skills',
        loadSkillEndpoint: '/api/agent/mcp/skill',
        enableSkills: true,
      }),
      lsp: createBrowserLspAdapter({ workspace: options.workspace }),
    },
    services: {
      createAttachmentService: createIndexedDbAttachmentServiceFactory({
        db,
        serverExtractionEndpoint: '/api/agent/attachments/extract-text',
      }),
      createMemoryService: createBrowserWorkspaceMemoryServiceFactory(),
      createWebFetchService: createProxyWebFetchServiceFactory({
        fetchEndpoint: '/api/agent/webfetch/fetch',
        applyEndpoint: '/api/agent/webfetch/apply',
      }),
    },
  })

  const session = await runtime.createSession({
    cwd: options.workspace.cwd(),
    permissionMode: 'default',
    sessionId: options.sessionId,
    resume: options.resume ?? true,
    metadata: {
      ...(options.metadata ?? {}),
      locodeProjectId: options.projectId,
      provider: options.provider,
      model: options.model,
      subagentsEnabled: options.subagentsEnabled,
      thinking: options.thinking,
    },
  })

  await ensureSessionRecord({
    db,
    sessionId: session.id,
    cwd: options.workspace.cwd(),
    provider: options.provider,
    model: options.model,
    metadata: {
      ...(options.metadata ?? {}),
      locodeProjectId: options.projectId,
    },
  })

  return {
    runtime,
    session,
    workspace: options.workspace,
    db,
    provider: options.provider,
    model: options.model,
    projectId: options.projectId,
  }
}

export async function runtimeAttachmentsFromFiles(
  files: FileList | File[],
  source: 'uploaded' | 'pasted' = 'uploaded',
): Promise<RuntimeAttachment[]> {
  const attachments = await Promise.all(Array.from(files).map((file) => runtimeAttachmentFromFile(file)))
  return attachments.map((attachment) => ({
    ...attachment,
    metadata: {
      ...(attachment.metadata ?? {}),
      source,
    },
  }))
}

export async function listRuntimeAttachmentHistory(host: LocodeRuntimeHost): Promise<WebAttachmentRecord[]> {
  const records = await host.db.attachments.toArray()
  const seen = new Set<string>()
  return records
    .filter((record) => record.sessions.includes(host.session.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter((record) => {
      const key = record.hash || record.id
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

async function ensureSessionRecord(input: {
  db: ClaudeWebDatabase
  sessionId: string
  cwd: string
  provider?: string | undefined
  model?: string | undefined
  metadata: Record<string, unknown>
}): Promise<void> {
  const existing = await input.db.sessions.get(input.sessionId)
  if (existing) return
  const now = new Date().toISOString()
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
  })
}

function safeDbName(projectId: string): string {
  return projectId.replace(/[^A-Za-z0-9_-]/g, '_') || 'default'
}
