import path from 'node:path'
import type { PermissionMode } from '../protocol/agents.js'
import type { RuntimeContainer } from './RuntimeContainer.js'
import type { RuntimeAppState } from './RuntimeAppState.js'
import type { PlanModeRuntimeOptions, ResolvedPlanModeRuntimeOptions } from './types.js'

export function resolvePlanModeOptions(input: {
  cwd: string
  sessionId: string
  permissionMode: PermissionMode
  runtime?: PlanModeRuntimeOptions
  session?: PlanModeRuntimeOptions
}): ResolvedPlanModeRuntimeOptions {
  const configuredDirectory = input.session?.plansDirectory ?? input.runtime?.plansDirectory
  const plansDirectory = configuredDirectory
    ? path.isAbsolute(configuredDirectory)
      ? path.resolve(configuredDirectory)
      : path.resolve(input.cwd, configuredDirectory)
    : path.resolve(input.cwd, '.agent-runtime', 'plans')
  const configuredEnabled =
    input.session?.enabled ?? input.runtime?.enabled ?? true
  const enabled =
    input.permissionMode === 'plan' ||
    configuredEnabled

  return {
    enabled,
    plansDirectory,
    planFilePath: path.join(plansDirectory, `${safePlanFileName(input.sessionId)}.md`),
  }
}

export function isPlanModeActive(container: RuntimeContainer): boolean {
  return container.appState.get().permissionMode === 'plan'
}

export function isPlanFilePath(container: RuntimeContainer, filePath: string): boolean {
  return normalizePath(filePath) === normalizePath(container.planMode.planFilePath)
}

export function enterPlanModeState(prev: RuntimeAppState): RuntimeAppState {
  if (prev.permissionMode === 'plan') {
    return {
      ...prev,
      planModeExitNotice: undefined,
    }
  }
  return {
    ...prev,
    permissionMode: 'plan',
    prePlanMode: prev.permissionMode,
    planModeExitNotice: undefined,
  }
}

export function exitPlanModeState(
  prev: RuntimeAppState,
  plan: { planFilePath: string; planExists: boolean },
): RuntimeAppState {
  if (prev.permissionMode !== 'plan') return prev
  return {
    ...prev,
    permissionMode: prev.prePlanMode ?? 'default',
    prePlanMode: undefined,
    planModeExitNotice: plan,
  }
}

export async function readPlanFile(container: RuntimeContainer): Promise<string | null> {
  const plan = await container.adapters.workspace.readTextWithMetadata(
    container.planMode.planFilePath,
  )
  return plan.exists ? plan.content : null
}

function safePlanFileName(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, '_')
}

function normalizePath(value: string): string {
  const resolved = path.resolve(value)
  return process.platform === 'win32' ? resolved.toLowerCase() : resolved
}
