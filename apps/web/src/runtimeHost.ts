import {
  createClaudeCodeAgentRuntime,
  type ClaudeCodeAgentRuntime,
  type ClaudeCodeAgentSession,
  type PermissionAdapter,
  type RuntimeAttachment,
} from '@local/claude-code-agent-runtime/browser'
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
  createProxyModelAdapter,
  createProxyWebFetchServiceFactory,
  getDefaultClaudeWebDatabase,
  runtimeAttachmentFromFile,
  type WebAttachmentRecord,
  type IndexedDbWorkspaceAdapter,
} from '@local/claude-code-agent-web'

export interface RuntimeHost {
  runtime: ClaudeCodeAgentRuntime
  session: ClaudeCodeAgentSession
  workspace: IndexedDbWorkspaceAdapter
  db: ClaudeWebDatabase
  provider?: string
  model?: string
}

export interface RuntimeHostOptions {
  provider?: string
  model?: string
  allowAllPermissions?: () => boolean
}

export async function createRuntimeHost(options: RuntimeHostOptions = {}): Promise<RuntimeHost> {
  const db = getDefaultClaudeWebDatabase()
  const workspace = createIndexedDbWorkspaceAdapter({ db })
  const shouldSeedWorkspace = !(await db.workspaces.get(workspace.workspaceId))
  if (shouldSeedWorkspace) await seedWorkspace(workspace)
  const storage = createIndexedDbStorageAdapter({ db })
  const permissionAdapter: PermissionAdapter = {
    async decide(request) {
      if (options.allowAllPermissions?.()) return { behavior: 'allow' }
      return {
        behavior: 'ask',
        message: request.message,
        suggestions: [
          { label: 'Allow', decision: { behavior: 'allow' } },
          { label: 'Deny', decision: { behavior: 'deny', message: 'Denied by web user.' } },
        ],
      }
    },
  }
  const runtime = await createClaudeCodeAgentRuntime({
    defaultModel: options.model,
    thinking: { mode: 'provider-blocks' },
    attachments: { enabled: true },
    memory: {
      enabled: true,
      includeProject: true,
      includeRules: true,
      includeUser: false,
      includeLocal: false,
    },
    webFetch: { enabled: true },
    adapters: {
      model: createProxyModelAdapter({
        provider: options.provider,
        model: options.model,
      }),
      workspace,
      permissions: permissionAdapter,
      storage,
      agents: createBrowserAgentProvider(),
      skills: createBrowserSkillProvider(),
      mcp: createProxyMcpAdapter(),
      lsp: createBrowserLspAdapter({ workspace }),
    },
    services: {
      createAttachmentService: createIndexedDbAttachmentServiceFactory({ db }),
      createMemoryService: createBrowserWorkspaceMemoryServiceFactory(),
      createWebFetchService: createProxyWebFetchServiceFactory(),
    },
  })
  const session = await runtime.createSession({
    cwd: workspace.cwd(),
    permissionMode: 'default',
    resume: true,
    metadata: {
      provider: options.provider,
      model: options.model,
    },
  })
  return { runtime, session, workspace, db, provider: options.provider, model: options.model }
}

export async function runtimeAttachmentsFromFiles(
  files: FileList | File[],
  source: 'uploaded' | 'pasted' = 'uploaded',
): Promise<RuntimeAttachment[]> {
  const attachments = await Promise.all(Array.from(files).map(file => runtimeAttachmentFromFile(file)))
  return attachments.map(attachment => ({
    ...attachment,
    metadata: {
      ...(attachment.metadata ?? {}),
      source,
    },
  }))
}

export async function listRuntimeAttachmentHistory(host: RuntimeHost): Promise<WebAttachmentRecord[]> {
  const records = await host.db.attachments.toArray()
  const seen = new Set<string>()
  return records
    .filter(record => record.sessions.includes(host.session.id))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
    .filter(record => {
      const key = record.hash || record.id
      if (seen.has(key)) return false
      seen.add(key)
      return true
    })
}

async function seedWorkspace(workspace: IndexedDbWorkspaceAdapter): Promise<void> {
  const readme = await workspace.readTextWithMetadata('/workspace/README.md')
  if (readme.exists) return
  await workspace.importTextFiles({
    'README.md': [
      '# Browser workspace',
      '',
      'This virtual project is stored in IndexedDB.',
      '',
      '- Edit files in the center pane.',
      '- Ask the agent to read, search, edit, or write workspace files.',
      '',
    ].join('\n'),
    'src/example.ts': [
      'export function greet(name: string): string {',
      '  return `Hello, ${name}`',
      '}',
      '',
      'export const answer = 42',
      '',
    ].join('\n'),
    '.claude/agents/reviewer.md': [
      '---',
      'name: reviewer',
      'description: Review code changes in the browser workspace',
      '---',
      'You review code for correctness, regressions, and missing tests.',
      '',
    ].join('\n'),
    '.claude/skills/example/SKILL.md': [
      '---',
      'name: example',
      'description: Summarize the browser workspace state',
      'userInvocable: true',
      '---',
      'Summarize relevant workspace files and recent tool results before answering.',
      '',
    ].join('\n'),
  })
}
