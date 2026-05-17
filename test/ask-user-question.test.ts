import { describe, expect, it } from 'vitest'
import {
  ASK_USER_QUESTION_TOOL_NAME,
  createClaudeCodeAgentRuntime,
  type AgentStreamEvent,
  type AskUserQuestionInput,
} from '../packages/node/src/index.js'
import { createNodeWorkspaceAdapter } from '../packages/node/src/adapters/workspace.js'
import { autoPermission, createTempWorkspace, ScriptedModel, streamEvents } from './helpers.js'

describe('AskUserQuestion tool', () => {
  it('asks through the permission channel and returns answers to the model', async () => {
    const workspace = await createTempWorkspace()
    try {
      const toolMessages: string[] = []
      const model = new ScriptedModel(async request => {
        const toolMessage = request.messages.find(message => message.role === 'tool')
        if (toolMessage) {
          toolMessages.push(toolMessage.content)
          return streamEvents([
            { type: 'message_start', messageId: 'done' },
            { type: 'text_delta', text: 'Using the chosen approach.' },
            { type: 'message_stop', stopReason: 'stop' },
          ])
        }

        return streamEvents([
          { type: 'message_start', messageId: 'ask' },
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'ask_user',
            name: ASK_USER_QUESTION_TOOL_NAME,
            inputDelta: JSON.stringify({
              questions: [{
                question: 'Which approach should I use?',
                header: 'Approach',
                options: [
                  {
                    label: 'Server-rendered (Recommended)',
                    description: 'Keep the first version simple and fast to ship.',
                  },
                  {
                    label: 'Client-only',
                    description: 'Move the behavior entirely into the browser.',
                  },
                ],
              }],
            } satisfies AskUserQuestionInput),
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
      const events: AgentStreamEvent[] = []

      for await (const event of session.send('clarify before coding')) {
        events.push(event)
        if (event.type === 'permission_request' && event.toolName === ASK_USER_QUESTION_TOOL_NAME) {
          const input = event.input as AskUserQuestionInput
          await session.resolvePermission(event.requestId, {
            behavior: 'allow',
            updatedInput: {
              ...input,
              answers: {
                'Which approach should I use?': 'Server-rendered (Recommended)',
              },
            },
          })
        }
      }

      expect(events[0]).toMatchObject({
        type: 'session_init',
        tools: expect.arrayContaining([ASK_USER_QUESTION_TOOL_NAME]),
      })
      expect(events.some(event =>
        event.type === 'permission_request' &&
        event.toolName === ASK_USER_QUESTION_TOOL_NAME &&
        event.message === 'Answer questions?',
      )).toBe(true)
      expect(toolMessages[0]).toContain('User has answered your questions:')
      expect(toolMessages[0]).toContain('"Which approach should I use?"="Server-rendered (Recommended)"')
      expect(events.at(-1)).toMatchObject({
        type: 'result',
        text: 'Using the chosen approach.',
        isError: false,
      })
    } finally {
      await workspace.cleanup()
    }
  })
})
