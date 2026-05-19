import type { UserInput } from '../../protocol/events.js'
import type { RuntimeContainer } from '../../runtime/RuntimeContainer.js'
import {
  enterPlanModeState,
  exitPlanModeState,
  readPlanFile,
} from '../../runtime/planMode.js'

export type PlanSlashCommandResult =
  | { type: 'continue'; input: string | UserInput }
  | { type: 'result'; text: string }

export async function handlePlanSlashCommand(
  input: string | UserInput,
  container: RuntimeContainer,
): Promise<PlanSlashCommandResult> {
  const text = typeof input === 'string' ? input : input.text
  const parsed = parsePlanSlashCommand(text)
  if (!parsed) return { type: 'continue', input }
  if (!container.planMode.enabled) {
    return { type: 'result', text: 'Plan mode is disabled for this session.' }
  }

  if (parsed.action === 'exit') {
    return { type: 'result', text: await exitPlanModeFromCommand(container) }
  }

  const mode = container.appState.get().permissionMode
  if (mode !== 'plan') {
    container.appState.set(enterPlanModeState)
    if (!parsed.prompt) {
      return {
        type: 'result',
        text: `Enabled plan mode.\nPlan file: ${container.planMode.planFilePath}`,
      }
    }
    return {
      type: 'continue',
      input: replaceInputText(input, parsed.prompt),
    }
  }

  if (!parsed.prompt || parsed.action === 'show') {
    return { type: 'result', text: await formatCurrentPlanForCommand(container) }
  }

  return {
    type: 'continue',
    input: replaceInputText(input, parsed.prompt),
  }
}

async function exitPlanModeFromCommand(container: RuntimeContainer): Promise<string> {
  const appState = container.appState.get()
  if (appState.permissionMode !== 'plan') {
    return 'Plan mode is not active.'
  }
  const plan = await readPlanFile({
    workspace: container.adapters.workspace,
    planMode: container.planMode,
  })
  container.appState.set(prev =>
    exitPlanModeState(prev, {
      planFilePath: container.planMode.planFilePath,
      planExists: plan !== null,
    }),
  )
  return `Exited plan mode.\nPlan file: ${container.planMode.planFilePath}`
}

async function formatCurrentPlanForCommand(container: RuntimeContainer): Promise<string> {
  const plan = await readPlanFile({
    workspace: container.adapters.workspace,
    planMode: container.planMode,
  })
  if (!plan) {
    return `Already in plan mode. No plan written yet.\nPlan file: ${container.planMode.planFilePath}`
  }
  return `Current Plan\n${container.planMode.planFilePath}\n\n${plan}`
}

function parsePlanSlashCommand(
  text: string,
): { action: 'enter' | 'exit' | 'show'; prompt?: string } | undefined {
  const trimmed = text.trim()
  if (trimmed === '/exit-plan') return { action: 'exit' }
  if (trimmed.startsWith('/exit-plan ')) return { action: 'exit' }
  if (trimmed !== '/plan' && !trimmed.startsWith('/plan ')) return undefined

  const rest = trimmed.slice('/plan'.length).trim()
  if (!rest || rest === 'status' || rest === 'show' || rest === 'open') {
    return { action: 'show' }
  }
  if (rest === 'off' || rest === 'exit' || rest === 'disable') {
    return { action: 'exit' }
  }
  return { action: 'enter', prompt: rest }
}

function replaceInputText(input: string | UserInput, text: string): string | UserInput {
  if (typeof input === 'string') return text
  return {
    ...input,
    text,
    metadata: {
      ...input.metadata,
      runtimeCommand: 'plan',
    },
  }
}
