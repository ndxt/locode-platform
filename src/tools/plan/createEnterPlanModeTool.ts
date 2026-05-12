import { randomUUID } from 'node:crypto'
import { enterPlanModeState } from '../../runtime/planMode.js'
import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

export function createEnterPlanModeTool(): RuntimeTool {
  return {
    name: 'EnterPlanMode',
    description:
      'Requests permission to enter plan mode before implementation. Plan mode is read-only except for the session plan file.',
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false,
    },
    async *execute(_input, context) {
      if (!context.container.planMode.enabled) {
        return toolError('Plan mode is not enabled for this session.')
      }
      if (context.agentId) {
        return toolError('EnterPlanMode cannot be used inside a sub-agent.')
      }
      const currentMode = context.container.appState.get().permissionMode
      if (currentMode === 'plan') {
        return toolResult(
          `Already in plan mode. Write or update the plan file at ${context.container.planMode.planFilePath}, then call ExitPlanMode when ready.`,
          { planFilePath: context.container.planMode.planFilePath },
        )
      }

      const decision = yield* context.container.permissionChannel.request({
        requestId: randomUUID(),
        toolUseId: context.toolUseId,
        toolName: 'EnterPlanMode',
        input: {},
        message: 'Enter plan mode?',
        agentId: context.agentId,
      })
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected entering plan mode.')
      }

      context.container.appState.set(enterPlanModeState)

      return toolResult(
        [
          'Entered plan mode.',
          `Plan file: ${context.container.planMode.planFilePath}`,
          'Explore the codebase with read-only tools, write the plan file, then call ExitPlanMode for approval.',
        ].join('\n'),
        { planFilePath: context.container.planMode.planFilePath },
      )
    },
  }
}
