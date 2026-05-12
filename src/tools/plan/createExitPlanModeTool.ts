import { randomUUID } from 'node:crypto'
import { exitPlanModeState, readPlanFile } from '../../runtime/planMode.js'
import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

export function createExitPlanModeTool(): RuntimeTool {
  return {
    name: 'ExitPlanMode',
    description:
      'Presents the current plan for user approval and exits plan mode when approved.',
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
        return toolError('ExitPlanMode cannot be used inside a sub-agent.')
      }
      const appState = context.container.appState.get()
      if (appState.permissionMode !== 'plan') {
        return toolError(
          'You are not in plan mode. Continue implementing normally, or call EnterPlanMode first.',
        )
      }

      const plan = await readPlanFile(context.container)
      const preview = {
        planFilePath: context.container.planMode.planFilePath,
        plan: plan ?? '',
      }
      const decision = yield* context.container.permissionChannel.request({
        requestId: randomUUID(),
        toolUseId: context.toolUseId,
        toolName: 'ExitPlanMode',
        input: {},
        message: 'Exit plan mode?',
        preview,
        agentId: context.agentId,
      })
      if (decision.behavior === 'deny') {
        return toolError(decision.message ?? 'User rejected exiting plan mode. Continue planning.')
      }

      const planExists = plan !== null
      context.container.appState.set(prev =>
        exitPlanModeState(prev, {
          planFilePath: context.container.planMode.planFilePath,
          planExists,
        }),
      )

      const planText = plan?.trim()
      return toolResult(
        [
          'User approved the plan. You have exited plan mode and can now implement.',
          `Plan file: ${context.container.planMode.planFilePath}`,
          planText ? `\nApproved Plan:\n${plan}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        {
          plan,
          filePath: context.container.planMode.planFilePath,
        },
      )
    },
  }
}
