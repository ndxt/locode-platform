import { describe, expect, it } from 'vitest'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { createClaudeCodeAgentRuntime } from '../packages/node/src/index.js'
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js'
import { autoPermission, collect, createTempWorkspace, ScriptedModel, streamEvents } from './helpers.js'
import type { PermissionAdapter } from '../packages/core/src/adapters/types.js'
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js'
import type { AgentStreamEvent } from '../packages/core/src/protocol/events.js'

describe('plan mode', () => {
  it('exposes plan mode tools by default and supports disabling them', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      )
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('hello'))

      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining(['EnterPlanMode', 'ExitPlanMode']),
      })

      const disabledModel = new ScriptedModel(async () =>
        streamEvents([
          { type: 'message_start', messageId: 'disabled' },
          { type: 'text_delta', text: 'disabled ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ]),
      )
      const disabledRuntime = await createClaudeCodeAgentRuntime({
        planMode: { enabled: false },
        adapters: {
          model: disabledModel,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const disabledSession = await disabledRuntime.createSession({ cwd: workspace.cwd })
      const disabledEvents = await collect(disabledSession.send('/plan investigate'))

      expect(disabledEvents[0]).toMatchObject({
        type: 'session_init',
        tools: expect.not.arrayContaining(['EnterPlanMode', 'ExitPlanMode']),
      })
      expect(disabledEvents.at(-1)).toMatchObject({
        type: 'result',
        text: 'Plan mode is disabled for this session.',
      })
      expect(disabledModel.requests).toHaveLength(0)
    } finally {
      await workspace.cleanup()
    }
  })

  it('injects plan mode prompt when the session starts in plan mode', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async request => {
        if (request.messages.at(-1)?.content === 'already planning') {
          expect(request.system).toContain('Plan mode is active')
          expect(request.system).toContain('This supersedes any other instruction to edit files or take implementation actions.')
          expect(request.system).toContain('You MUST NOT make edits except to the plan file')
          expect(request.system).toContain('The only file you may create or edit is the plan file:')
          expect(request.system).toContain('Do not ask for plan approval in ordinary text. ExitPlanMode is the approval request.')
          expect(request.system).toContain(path.join('.agent-runtime', 'plans'))
          expect(request.system).toContain(
            'When plan mode is not active and the user asks you to create or modify files',
          )
          expect(request.system).not.toContain(
            'When the user asks you to create or modify files, use Write/Edit tool calls',
          )
        }
        return streamEvents([
          { type: 'message_start', messageId: 'done' },
          { type: 'text_delta', text: 'ok' },
          { type: 'message_stop', stopReason: 'stop' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        planMode: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        permissionMode: 'plan',
        sessionId: 'implicit_plan',
      })
      const events = await collect(session.send('already planning'))
      expect(events[0]).toMatchObject({
        type: 'session_init',
        permissionMode: 'plan',
        tools: expect.arrayContaining(['EnterPlanMode', 'ExitPlanMode']),
      })
    } finally {
      await workspace.cleanup()
    }
  })

  it('enters plan mode from /plan and keeps later messages in plan mode', async () => {
    const workspace = await createTempWorkspace()
    try {
      const prompts: string[] = []
      const model = new ScriptedModel(async request => {
        prompts.push(String(request.messages.at(-1)?.content))
        expect(request.system).toContain('Plan mode is active')
        return streamEvents([
          { type: 'message_start', messageId: `done_${prompts.length}` },
          { type: 'text_delta', text: 'planning' },
          { type: 'message_stop', stopReason: 'stop' },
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
      const firstEvents = await collect(session.send('/plan inspect the architecture'))
      const secondEvents = await collect(session.send('continue planning'))

      expect(prompts).toEqual(['inspect the architecture', 'continue planning'])
      expect(firstEvents.at(-1)).toMatchObject({ type: 'result', text: 'planning', isError: false })
      expect(secondEvents[0]).toMatchObject({ type: 'session_init', permissionMode: 'plan' })
      expect(secondEvents.at(-1)).toMatchObject({ type: 'result', text: 'planning', isError: false })
    } finally {
      await workspace.cleanup()
    }
  })

  it('enables plan mode with /plan alone without calling the model', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async request => {
        expect(request.system).toContain('Plan mode is active')
        return streamEvents([
          { type: 'message_start', messageId: 'after_plan' },
          { type: 'text_delta', text: 'still planning' },
          { type: 'message_stop', stopReason: 'stop' },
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
      const commandEvents = await collect(session.send('/plan'))

      expect(commandEvents.at(-1)).toMatchObject({
        type: 'result',
        text: expect.stringContaining('Enabled plan mode.'),
      })
      expect(model.requests).toHaveLength(0)

      const nextEvents = await collect(session.send('continue planning'))
      expect(nextEvents[0]).toMatchObject({ type: 'session_init', permissionMode: 'plan' })
      expect(model.requests).toHaveLength(1)
    } finally {
      await workspace.cleanup()
    }
  })

  it('exits plan mode with /plan off and reminds the next model turn once', async () => {
    const workspace = await createTempWorkspace()
    const planFilePath = path.join(workspace.cwd, '.agent-runtime', 'plans', 'plan_off_session.md')
    const planContent = '# Plan\nManual off should not inject this.\n'
    try {
      await mkdir(path.dirname(planFilePath), { recursive: true })
      await writeFile(planFilePath, planContent, 'utf8')
      const model = new ScriptedModel(async request => {
        expect(request.system).toContain('You have exited plan mode')
        expect(request.system).not.toContain('Plan mode is active')
        expect(request.system).not.toContain('Approved Plan')
        expect(request.system).not.toContain(planContent)
        expect(request.messages.map(message => message.content).join('\n')).not.toContain(planContent)
        return streamEvents([
          { type: 'message_start', messageId: 'after_exit' },
          { type: 'text_delta', text: 'implementing' },
          { type: 'message_stop', stopReason: 'stop' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        permissionMode: 'plan',
        sessionId: 'plan_off_session',
      })
      const commandEvents = await collect(session.send('/plan off'))

      expect(commandEvents.at(-1)).toMatchObject({
        type: 'result',
        text: expect.stringContaining('Exited plan mode.'),
      })
      expect(model.requests).toHaveLength(0)

      const nextEvents = await collect(session.send('implement the plan'))
      expect(nextEvents[0]).toMatchObject({ type: 'session_init', permissionMode: 'default' })
      expect(nextEvents.at(-1)).toMatchObject({ type: 'result', text: 'implementing', isError: false })
      expect(model.requests).toHaveLength(1)
    } finally {
      await workspace.cleanup()
    }
  })

  it('enters plan mode after approval and keeps the model in plan mode', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async request => {
        if (request.messages.some(message => message.role === 'tool' && message.name === 'EnterPlanMode')) {
          expect(request.system).toContain('Plan mode is active')
          return streamEvents([
            { type: 'message_start', messageId: 'final' },
            { type: 'text_delta', text: 'planning' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'enter' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'enter_plan',
            name: 'EnterPlanMode',
            inputDelta: '{}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        planMode: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(session.send('plan first'))

      expect(events.some(event => event.type === 'permission_request' && event.toolName === 'EnterPlanMode')).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'planning', isError: false })
    } finally {
      await workspace.cleanup()
    }
  })

  it('rejects ordinary writes while plan mode is active', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async request => {
        if (request.messages.some(message => message.role === 'tool')) {
          return streamEvents([
            { type: 'message_start', messageId: 'final' },
            { type: 'text_delta', text: 'blocked' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'write' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'write_blocked',
            name: 'Write',
            inputDelta: '{"file_path":"blocked.txt","content":"no"}',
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
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        permissionMode: 'plan',
        sessionId: 'write_blocked_session',
      })
      const events = await collect(session.send('write source'))

      expect(events.some(event =>
        event.type === 'tool_result' &&
        event.isError &&
        String(event.result).includes('Plan mode is active'),
      )).toBe(true)
      await expect(readFile(path.join(workspace.cwd, 'blocked.txt'), 'utf8')).rejects.toThrow()
    } finally {
      await workspace.cleanup()
    }
  })

  it('allows plan file writes without write approval and exits plan mode after approval', async () => {
    const workspace = await createTempWorkspace()
    const planFilePath = path.join(workspace.cwd, '.agent-runtime', 'plans', 'plan_write_session.md')
    try {
      const model = new ScriptedModel(async request => {
        if (request.messages.some(message => message.role === 'tool' && message.name === 'ExitPlanMode')) {
          expect(request.system).toContain('You have exited plan mode')
          expect(request.system).not.toContain('Plan mode is active')
          const exitPlanResult = request.messages.find(message =>
            message.role === 'tool' && message.name === 'ExitPlanMode'
          )
          expect(exitPlanResult?.content).toContain('Approved Plan:')
          expect(exitPlanResult?.content).toContain('# Plan\nDo the implementation.\n')
          return streamEvents([
            { type: 'message_start', messageId: 'final' },
            { type: 'text_delta', text: 'implementing' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        if (request.messages.some(message => message.role === 'tool' && message.name === 'Write')) {
          expect(request.system).toContain('Plan mode is active')
          return streamEvents([
            { type: 'message_start', messageId: 'exit' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'exit_plan',
              name: 'ExitPlanMode',
              inputDelta: '{}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'write_plan' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'write_plan',
            name: 'Write',
            inputDelta: JSON.stringify({
              file_path: planFilePath,
              content: '# Plan\nDo the implementation.\n',
            }),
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
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        permissionMode: 'plan',
        sessionId: 'plan_write_session',
      })
      const events = await collect(session.send('write plan'))
      const permissionRequests = events.filter(event => event.type === 'permission_request')

      expect(permissionRequests.map(event => event.toolName)).toEqual(['ExitPlanMode'])
      expect(permissionRequests[0]).toMatchObject({
        preview: {
          planFilePath,
          plan: '# Plan\nDo the implementation.\n',
        },
      })
      await expect(readFile(planFilePath, 'utf8')).resolves.toBe('# Plan\nDo the implementation.\n')
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'implementing', isError: false })
    } finally {
      await workspace.cleanup()
    }
  })

  it('stays in plan mode when exit approval is denied', async () => {
    const workspace = await createTempWorkspace()
    try {
      const permissions: PermissionAdapter = {
        async decide(request) {
          if (request.toolName === 'ExitPlanMode') {
            return { behavior: 'deny', message: 'revise the plan' }
          }
          return { behavior: 'allow' }
        },
      }
      const model = new ScriptedModel(async request => {
        if (request.messages.some(message => message.role === 'tool')) {
          expect(request.system).toContain('Plan mode is active')
          return streamEvents([
            { type: 'message_start', messageId: 'final' },
            { type: 'text_delta', text: 'still planning' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }
        return streamEvents([
          { type: 'message_start', messageId: 'exit' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'exit_denied',
            name: 'ExitPlanMode',
            inputDelta: '{}',
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ])
      })
      const runtime = await createClaudeCodeAgentRuntime({
        planMode: { enabled: true },
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions,
        },
      })
      const session = await runtime.createSession({
        cwd: workspace.cwd,
        permissionMode: 'plan',
      })
      const events = await collect(session.send({ text: 'try exit', metadata: { chatMode: 'design' } }))

      expect(events.some(event =>
        event.type === 'tool_result' &&
        event.isError &&
        String(event.result).includes('revise the plan'),
      )).toBe(true)
      expect(events.at(-1)).toMatchObject({ type: 'result', text: 'still planning', isError: false })
    } finally {
      await workspace.cleanup()
    }
  })

  it.each([false, true])(
    'persists approved planning results without later dispatch (user stop: %s)',
    async (interrupted) => {
      const workspace = await createTempWorkspace()
      try {
        const storage = createMemoryStorageAdapter()
        const order: string[] = []
        const writeTranscript = storage.writeTranscript.bind(storage)
        storage.writeTranscript = async (sessionId, messages, metadata) => {
          await writeTranscript(sessionId, messages, metadata)
          if (
            messages.some((message) => message.role === 'tool' && message.name === 'ExitPlanMode')
          ) {
            order.push('approval-saved')
          }
        }
        let modelRequests = 0
        const model = new ScriptedModel(async () => {
          if (++modelRequests > 1)
            throw new Error('An approved planning turn must not call the model again.')
          return streamEvents([
            { type: 'message_start', messageId: 'approve' },
            {
              type: 'tool_use_delta',
              index: 0,
              toolUseId: 'exit_plan',
              name: 'ExitPlanMode',
              inputDelta: '{}',
            },
            {
              type: 'tool_use_delta',
              index: 1,
              toolUseId: 'unrequested_write',
              name: 'Write',
              inputDelta: '{"file_path":"source.txt","content":"must not run"}',
            },
            { type: 'message_stop', stopReason: 'tool_calls' },
          ])
        })
        const runtime = await createClaudeCodeAgentRuntime({
          adapters: {
            model,
            workspace: createNodeWorkspaceAdapter(workspace.cwd),
            permissions: autoPermission(),
            storage,
            trace: {
              emit(event) {
                order.push(event.name)
              },
            },
          },
        })
        const session = await runtime.createSession({
          cwd: workspace.cwd,
          sessionId: 'planning-finalize',
          permissionMode: 'plan',
        })
        const events: AgentStreamEvent[] = []
        for await (const event of session.send({
          text: 'finish the plan',
          metadata: { chatMode: 'design' },
        })) {
          events.push(event)
          if (interrupted && event.type === 'tool_result' && event.toolName === 'ExitPlanMode') {
            session.interrupt('User stopped after approval.')
          }
        }

        expect(events.at(-1)).toMatchObject({
          type: 'result',
          isError: interrupted,
          stopReason: interrupted ? 'interrupted' : 'end_turn',
        })
        expect(model.requests).toHaveLength(1)
        expect(order.indexOf('approval-saved')).toBeLessThan(
          order.indexOf(interrupted ? 'agent.run.failed' : 'agent.run.completed'),
        )
        expect(order).not.toContain(interrupted ? 'agent.run.completed' : 'agent.run.failed')
        await expect(readFile(path.join(workspace.cwd, 'source.txt'), 'utf8')).rejects.toThrow()
        const messages = await storage.readTranscript(session.id)
        expect(messages.filter((message) => message.role === 'tool')).toMatchObject([
          { name: 'ExitPlanMode', toolCallId: 'exit_plan' },
          { name: 'Write', toolCallId: 'unrequested_write', metadata: { isError: true } },
        ])
        expect(
          messages.find((message) => message.toolCallId === 'exit_plan')?.metadata?.isError,
        ).not.toBe(true)
        await expect(session.setMode('assistant')).resolves.toBeUndefined()
        const restored = await runtime.createSession({
          cwd: workspace.cwd,
          sessionId: session.id,
          resume: true,
        })
        expect((await restored.getMessages()).filter((message) => message.role === 'tool')).toEqual(
          messages.filter((message) => message.role === 'tool'),
        )
      } finally {
        await workspace.cleanup()
      }
    },
  )

  it('continues after an assistant enters plan mode and approval exits it in the same send', async () => {
    const workspace = await createTempWorkspace()
    try {
      const model = new ScriptedModel(async (request) => {
        const entered = request.messages.some(
          (message) => message.role === 'tool' && message.name === 'EnterPlanMode',
        )
        const approved = request.messages.some(
          (message) => message.role === 'tool' && message.name === 'ExitPlanMode',
        )
        return streamEvents(
          approved
            ? [
                { type: 'message_start', messageId: 'implement' },
                { type: 'text_delta', text: 'implementation can continue' },
                { type: 'message_stop', stopReason: 'stop' },
              ]
            : [
                { type: 'message_start', messageId: entered ? 'exit' : 'enter' },
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: entered ? 'exit_plan' : 'enter_plan',
                  name: entered ? 'ExitPlanMode' : 'EnterPlanMode',
                  inputDelta: '{}',
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ],
        )
      })
      const runtime = await createClaudeCodeAgentRuntime({
        adapters: {
          model,
          workspace: createNodeWorkspaceAdapter(workspace.cwd),
          permissions: autoPermission(),
        },
      })
      const session = await runtime.createSession({ cwd: workspace.cwd })
      const events = await collect(
        session.send({ text: 'plan then implement', metadata: { chatMode: 'assistant' } }),
      )
      expect(model.requests).toHaveLength(3)
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        isError: false,
        text: 'implementation can continue',
      })
    } finally {
      await workspace.cleanup()
    }
  })
})
