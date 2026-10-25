import { mkdtemp, rm, writeFile } from 'node:fs/promises'
import os from 'node:os'
import path from 'node:path'
import type { ModelAdapter, ModelRequest, ModelStreamEvent, PermissionAdapter } from '../packages/core/src/adapters/types.js'
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js'
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js'
import type { ToolPermissionRequest, PermissionDecision } from '../packages/core/src/protocol/permissions.js'
import type { AgentStreamEvent } from '../packages/core/src/protocol/events.js'
import type { RuntimeContainer } from '../packages/core/src/runtime/RuntimeContainer.js'
import { FileStateCache } from '../packages/core/src/runtime/fileState.js'
import { PermissionChannel } from '../packages/core/src/runtime/permissionChannel.js'
import { RuntimeAppStateStore } from '../packages/core/src/runtime/RuntimeAppState.js'
import { RuntimeEventBus } from '../packages/core/src/runtime/RuntimeEventBus.js'
import { SubagentCoordinator } from '../packages/core/src/runtime/SubagentCoordinator.js'
import type { RuntimeTool, ToolExecutionContext, ToolExecutionResult } from '../packages/core/src/tools/types.js'

export class ScriptedModel implements ModelAdapter {
  readonly requests: ModelRequest[] = []

  constructor(
    private readonly handler: (
      request: ModelRequest,
    ) => AsyncIterable<ModelStreamEvent> | Promise<AsyncIterable<ModelStreamEvent>>,
  ) {}

  async *stream(request: ModelRequest): AsyncIterable<ModelStreamEvent> {
    this.requests.push(request)
    yield* await this.handler(request)
  }
}

export function autoPermission(decision: PermissionDecision = { behavior: 'allow' }): PermissionAdapter {
  return {
    async decide() {
      return decision
    },
  }
}

export function askPermission(onRequest?: (request: ToolPermissionRequest) => void): PermissionAdapter {
  return {
    async decide(request) {
      onRequest?.(request)
      return { behavior: 'ask', message: 'Confirm' }
    },
  }
}

export async function createTempWorkspace(files: Record<string, string> = {}): Promise<{
  cwd: string
  cleanup: () => Promise<void>
}> {
  const cwd = await mkdtemp(path.join(os.tmpdir(), 'claude-lib-'))
  for (const [file, content] of Object.entries(files)) {
    await writeFile(path.join(cwd, file), content, 'utf8')
  }
  return {
    cwd,
    cleanup: () => rm(cwd, { recursive: true, force: true }),
  }
}

export function createTestContainer(input: {
  cwd: string
  model?: ModelAdapter
  permissions?: PermissionAdapter
}): RuntimeContainer {
  const permissions = input.permissions ?? autoPermission()
  return {
    sessionId: 'session_test',
    cwd: input.cwd,
    currentDirectory: input.cwd,
    model: 'test-model',
    maxTurns: 6,
    adapters: {
      model: input.model ?? new ScriptedModel(async function* () {}),
      workspace: createNodeWorkspaceAdapter(input.cwd),
      permissions,
      storage: createMemoryStorageAdapter(),
    },
    appState: new RuntimeAppStateStore({ permissionMode: 'default', todos: [] }),
    eventBus: new RuntimeEventBus(),
    subagentCoordinator: new SubagentCoordinator(),
    permissionChannel: new PermissionChannel(permissions, 'session_test'),
    fileState: new FileStateCache(),
    abortController: new AbortController(),
    planMode: {
      enabled: true,
      plansDirectory: path.join(input.cwd, '.agent-runtime', 'plans'),
      planFilePath: path.join(input.cwd, '.agent-runtime', 'plans', 'session_test.md'),
    },
    createToolsForSession: () => [],
    agents: [],
    skills: [],
  }
}

export async function runTool(
  tool: RuntimeTool,
  input: unknown,
  container: RuntimeContainer,
  onEvent?: (event: AgentStreamEvent) => void | Promise<void>,
): Promise<{ events: AgentStreamEvent[]; result: ToolExecutionResult }> {
  const events: AgentStreamEvent[] = []
  const context: ToolExecutionContext = {
    services: {
      sessionId: container.sessionId,
      cwd: container.cwd,
      currentDirectory: container.currentDirectory,
      workspace: container.adapters.workspace,
      permissionChannel: container.permissionChannel,
      appState: container.appState,
      fileState: container.fileState,
      abortSignal: container.abortController.signal,
      planMode: container.planMode,
      attachmentStore: container.attachmentStore,
      webFetch: container.webFetch,
      webFetchClient: container.webFetchClient,
      skillsProvider: container.adapters.skills,
      mcp: container.adapters.mcp,
      lsp: container.adapters.lsp,
    },
    toolUseId: 'tool_test',
    runSubagent: async function* () {
      return ''
    },
  }
  const iterator = tool.execute(input, context)
  while (true) {
    const step = await iterator.next()
    if (step.done) return { events, result: step.value }
    events.push(step.value)
    await onEvent?.(step.value)
  }
}

export async function collect(iterable: AsyncIterable<AgentStreamEvent>): Promise<AgentStreamEvent[]> {
  const events: AgentStreamEvent[] = []
  for await (const event of iterable) events.push(event)
  return events
}

export async function* streamEvents(events: ModelStreamEvent[]): AsyncIterable<ModelStreamEvent> {
  for (const event of events) yield event
}
