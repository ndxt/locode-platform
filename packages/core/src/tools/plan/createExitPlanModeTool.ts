import { randomUUID } from '../../runtime/ids.js'
import { exitPlanModeState, readPlanFile } from '../../runtime/planMode.js'
import type { RuntimeTool } from '../types.js'
import { toolError, toolResult } from '../types.js'

export function createExitPlanModeTool(): RuntimeTool {
  return {
    name: 'ExitPlanMode',
    description: [
      'Reads the current plan file, presents it for user approval, and exits plan mode only when approved.',
      'Use this after writing the plan file; do not pass plan content as input.',
      'After approval, the approved plan is returned so implementation can use it as context.',
    ].join(' '),
    inputSchema: {
      type: 'object',
      properties: {},
      required: [],
      additionalProperties: false,
    },
    async *execute(_input, context) {
      if (!context.services.planMode.enabled) {
        return toolError('Plan mode is not enabled for this session.')
      }
      if (context.agentId) {
        return toolError('ExitPlanMode cannot be used inside a sub-agent.')
      }
      const appState = context.services.appState.get()
      if (appState.permissionMode !== 'plan') {
        return toolError(
          'You are not in plan mode. Continue implementing normally, or call EnterPlanMode first.',
        )
      }

      const plan = await readPlanFile(context.services)
      const preview = {
        planFilePath: context.services.planMode.planFilePath,
        plan: plan ?? '',
      }
      const decision = yield* context.services.permissionChannel.request({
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
      context.services.appState.set(prev =>
        exitPlanModeState(prev, {
          planFilePath: context.services.planMode.planFilePath,
          planExists,
        }),
      )

      const planText = plan?.trim()
      return toolResult(
        [
          'User approved the plan. You have exited plan mode and can now implement.',
          `Plan file: ${context.services.planMode.planFilePath}`,
          planText ? `\nApproved Plan:\n${plan}` : '',
        ]
          .filter(Boolean)
          .join('\n'),
        {
          plan,
          filePath: context.services.planMode.planFilePath,
        },
      )
    },
  }
}
