import { describe, expect, it } from 'vitest'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { createClaudeCodeAgentRuntime } from '../src/index.js'
import { createNodeWorkspaceAdapter } from '../src/adapters/workspace.js'
import { createMemoryStorageAdapter } from '../src/adapters/storage.js'
import { autoPermission, collect, createTempWorkspace, ScriptedModel, streamEvents } from './helpers.js'

describe('ClaudeCodeAgentRuntime', () => {
  it('creates a session, streams tool events, and keeps multi-turn history', async () => {
    const workspace = await createTempWorkspace({ 'note.txt': 'alpha\nbeta\n' })
    try {
      const model = new ScriptedModel(async request => {
        const hasToolResult = request.messages.some(message => message.role === 'tool')
        if (hasToolResult) {
          return streamEvents([
            { type: 'message_start', messageId: 'msg_final' },
            { type: 'text_delta', text: 'Read complete.' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'msg_tool' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_read',
            name: 'Read',
            inputDelta: '{"file_',
          },
          {
            type: 'tool_use_delta',
            index: 0,
            inputDelta: 'path":"note.txt","offset":2,"limit":1}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage: createMemoryStorageAdapter(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd, sessionId: 's1' })
      const events = await collect(session.send('read note'))

      expect(events[0]?.type).toBe('session_init')
      expect(events.some(event => event.type === 'tool_use_start' && event.toolName === 'Read')).toBe(true)
      expect(events.some(event => event.type === 'file_read')).toBe(true)
      expect(events.some(event => event.type === 'assistant_text_delta' && event.text === 'Read complete.')).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'Read complete.', isError: false })

      const messages = await session.getMessages()
      expect(messages.map(message => message.role)).toEqual(['user', 'assistant', 'tool', 'assistant'])
      expect(model.requests).toHaveLength(2)
      expect(model.requests[0]?.system).toContain('For Chinese user input, think in Chinese.')
    } finally {
      await workspace.cleanup()
    }
  })

  it('runs synchronous sub-agents and wraps child events', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async request => {
        if (request.metadata?.agentType === 'general-purpose') {
          return streamEvents([
            { type: 'message_start', messageId: 'child_msg' },
            { type: 'text_delta', text: 'child done' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        const hasToolResult = request.messages.some(message => message.role === 'tool')
        if (hasToolResult) {
          return streamEvents([
            { type: 'message_start', messageId: 'parent_final' },
            { type: 'text_delta', text: 'parent done' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'parent_tool' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_agent',
            name: 'Agent',
            inputDelta:
              '{"subagent_type":"general-purpose","description":"delegate","prompt":"do child work"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('delegate'))

      expect(events.some(event => event.type === 'subagent_start')).toBe(true)
      expect(events.some(event => event.type === 'subagent_event')).toBe(true)
      expect(events.some(event => event.type === 'subagent_result' && event.result === 'child done')).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'parent done', isError: false })
    } finally {
      await workspace.cleanup()
    }
  })

  it('writes through model tool calls after permission approval', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async request => {
        const hasToolResult = request.messages.some(message => message.role === 'tool')
        if (hasToolResult) {
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'created' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'write' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'tool_write',
            name: 'Write',
            inputDelta: '{"file_path":"created.txt","content":"hello"}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('create file'))

      expect(events.some(event => event.type === 'permission_request' && event.toolName === 'Write')).toBe(true)
      expect(events.some(event => event.type === 'file_write_applied')).toBe(true)
      await expect(readFile(path.join(workspace.cwd, 'created.txt'), 'utf8')).resolves.toBe('hello')
    } finally {
      await workspace.cleanup()
    }
  })

  it('retries once with required tool_choice when provider returns empty tool_calls stop', async () => {
    const workspace = await createTempWorkspace({ 'note.txt': 'fallback\n' })
    try {
      const model = new ScriptedModel(async request => {
        if (request.messages.some(message => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'final' },
            { type: 'text_delta', text: 'done' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        if (request.toolChoice === 'required') {
          return streamEvents([
            { type: 'message_start', messageId: 'required_tool' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'tool_required_read',
              name: 'Read',
              inputDelta: '{"file_path":"note.txt"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'empty_tool_stop' },
          { type: 'text_delta', text: 'I will inspect files.' },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('inspect'))

      expect(model.requests.map(request => request.toolChoice)).toEqual([
        undefined,
        'required',
        undefined,
      ])
      expect(events.some(event => event.type === 'tool_use_start' && event.toolName === 'Read')).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'done', isError: false })
    } finally {
      await workspace.cleanup()
    }
  })

  it('recovers from output token length stop by asking the model to continue', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async request => {
        const hasRecoveryPrompt = request.messages.some(
          message =>
            message.role === 'user' &&
            message.content.includes('Output token limit hit during the previous assistant message'),
        )
        if (hasRecoveryPrompt) {
          return streamEvents([
            { type: 'message_start', messageId: 'continued' },
            { type: 'text_delta', text: 'continued' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'truncated' },
          { type: 'text_delta', text: 'partial' },
          { type: 'message_stop', stopReason: 'length' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('long answer'))

      expect(model.requests).toHaveLength(2)
      expect(events.some(event => event.type === 'assistant_text_delta' && event.text === 'partial')).toBe(true)
      expect(events.some(event => event.type === 'assistant_text_delta' && event.text === 'continued')).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'continued', isError: false })

      const messages = await session.getMessages()
      expect(messages.map(message => message.role)).toEqual(['user', 'assistant', 'user', 'assistant'])
      expect(messages[2]?.metadata).toMatchObject({ runtime: 'max_output_tokens_recovery' })
    } finally {
      await workspace.cleanup()
    }
  })

  it('reports an error when repeated output token length stops cannot recover', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'truncated' },
          { type: 'message_stop', stopReason: 'length' },
        ]),
      )
      const runtime = await createClaudeCodeAgentRuntime({
        maxTurns: 10,
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('long answer'))

      expect(model.requests).toHaveLength(4)
      expect(events.some(event => event.type === 'runtime_error')).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', stopReason: 'length', isError: true })
    } finally {
      await workspace.cleanup()
    }
  })

  it('resumes the latest session for the same cwd and overwrites transcript snapshots', async () => {
    const workspace = await createTempWorkspace()
    try {
      const storage = createMemoryStorageAdapter()
      const firstModel = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'first_assistant' },
          { type: 'text_delta', text: 'first done' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      )
      const firstRuntime = await createClaudeCodeAgentRuntime({
        adapters: {
          model: firstModel,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      })
      const firstSession = await firstRuntime.createSession({
        cwd: workspace.cwd,
        sessionId: 'session_resume_latest',
      })
      await collect(firstSession.send('first'))
      await firstRuntime.dispose()

      const secondModel = new ScriptedModel(async request => {
        expect(request.messages.map(message => message.content)).toEqual([
          'first',
          'first done',
          'second',
        ])
        return streamEvents([
          { type: 'message_start', messageId: 'second_assistant' },
          { type: 'text_delta', text: 'second done' },
          { type: 'message_stop', stopReason: 'stop' },
        ])
      })
      const secondRuntime = await createClaudeCodeAgentRuntime({
        adapters: {
          model: secondModel,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      })
      const resumedSession = await secondRuntime.createSession({ cwd: workspace.cwd, resume: true })
      expect(resumedSession.id).toBe('session_resume_latest')
      await collect(resumedSession.send('second'))

      const transcript = await storage.readTranscript('session_resume_latest')
      expect(transcript.map(message => message.role)).toEqual([
        'user',
        'assistant',
        'user',
        'assistant',
      ])
      expect(secondModel.requests).toHaveLength(1)
    } finally {
      await workspace.cleanup()
    }
  })

  it('resumes an explicit session id and creates a fresh session when resume is false', async () => {
    const workspace = await createTempWorkspace()
    try {
      const storage = createMemoryStorageAdapter()
      await storage.writeTranscript?.(
        'session_chosen',
        [
          { id: 'u1', role: 'user', content: 'saved prompt' },
          { id: 'a1', role: 'assistant', content: 'saved response' },
        ],
        { cwd: workspace.cwd },
      )
      await storage.writeTranscript?.(
        'session_other',
        [{ id: 'u2', role: 'user', content: 'other prompt' }],
        { cwd: workspace.cwd },
      )
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model: new ScriptedModel(async () =>
            streamEvents([
              { type: 'message_start', messageId: 'unused' },
              { type: 'message_stop', stopReason: 'stop' },
            ]),
          ),
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
          storage,
        },
      })

      const resumed = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'session_chosen',
        resume: true,
      })
      expect(resumed.id).toBe('session_chosen')
      await expect(resumed.getMessages()).resolves.toHaveLength(2)

      const fresh = await runtime.createSession({
        cwd: workspace.cwd,
        sessionId: 'session_chosen',
        resume: false,
      })
      await expect(fresh.getMessages()).resolves.toEqual([])
    } finally {
      await workspace.cleanup()
    }
  })
})
