import {
  createClaudeCodeAgentRuntime,
  createMemoryStorageAdapter,
} from '../packages/core/src/core.js'
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js'

export async function browserRuntimeSmoke(): Promise<void> {
  const workspace = createMemoryWorkspaceAdapter({ 'note.txt': 'browser safe\n' })
  const model = new ScriptedBrowserModel(async request => {
    if (request.messages.some(message => message.role === 'tool')) {
      return browserStreamEvents([
        { type: 'message_start', messageId: 'done' },
        { type: 'text_delta', text: 'done' },
        { type: 'message_stop', stopReason: 'stop' },
      ])
    }
    return browserStreamEvents([
      { type: 'message_start', messageId: 'read' },
      {
        type: 'tool_use_delta',
        index: 0,
        toolUseId: 'read_note',
        name: 'Read',
        inputDelta: '{"file_path":"note.txt"}',
      },
      { type: 'message_stop', stopReason: 'tool_calls' },
    ])
  })
  const runtime = await createClaudeCodeAgentRuntime({
    adapters: {
      model,
      workspace,
      permissions: browserAutoPermission(),
      storage: createMemoryStorageAdapter(),
    },
  })
  const session = await runtime.createSession({ cwd: workspace.cwd() })
  await collectBrowserEvents(session.send('read note'))
}

void browserRuntimeSmoke
