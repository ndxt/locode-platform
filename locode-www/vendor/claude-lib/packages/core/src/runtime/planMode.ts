import type { PermissionMode } from '../protocol/agents.js';
import type { WorkspaceAdapter } from '../adapters/types.js';
import type { RuntimeAppState } from './RuntimeAppState.js';
import type { PlanModeRuntimeOptions, ResolvedPlanModeRuntimeOptions } from './types.js';

type PlanModeContext = {
  appState: { get(): RuntimeAppState };
  planMode: ResolvedPlanModeRuntimeOptions;
  workspace: WorkspaceAdapter;
};

export async function resolvePlanModeOptions(input: {
  currentDirectory: string;
  workspace: WorkspaceAdapter;
  sessionId: string;
  permissionMode: PermissionMode;
  runtime?: PlanModeRuntimeOptions;
  session?: PlanModeRuntimeOptions;
}): Promise<ResolvedPlanModeRuntimeOptions> {
  const configuredPlanFilePath = input.session?.planFilePath ?? input.runtime?.planFilePath;
  const configuredDirectory = input.session?.plansDirectory ?? input.runtime?.plansDirectory;
  const plansDirectory = await input.workspace.resolvePath(
    configuredDirectory ?? '.agent-runtime/plans',
    input.currentDirectory,
  );
  const configuredEnabled = input.session?.enabled ?? input.runtime?.enabled ?? true;
  const enabled = input.permissionMode === 'plan' || configuredEnabled;
  const planFilePath = configuredPlanFilePath
    ? await input.workspace.resolvePath(configuredPlanFilePath, input.currentDirectory)
    : await input.workspace.resolvePath(
        `${trimTrailingSlash(plansDirectory)}/${safePlanFileName(input.sessionId)}.md`,
      );

  return {
    enabled,
    plansDirectory: configuredPlanFilePath ? dirnamePath(planFilePath) : plansDirectory,
    planFilePath,
  };
}

export function isPlanModeActive(context: Pick<PlanModeContext, 'appState'>): boolean {
  return context.appState.get().permissionMode === 'plan';
}

export function isPlanFilePath(
  context: Pick<PlanModeContext, 'workspace' | 'planMode'>,
  filePath: string,
): boolean {
  if (context.workspace.isSamePath) {
    return context.workspace.isSamePath(filePath, context.planMode.planFilePath);
  }
  return normalizePath(filePath) === normalizePath(context.planMode.planFilePath);
}

export function enterPlanModeState(prev: RuntimeAppState): RuntimeAppState {
  if (prev.permissionMode === 'plan') {
    return {
      ...prev,
      planModeExitNotice: undefined,
    };
  }
  return {
    ...prev,
    permissionMode: 'plan',
    prePlanMode: prev.permissionMode,
    planModeExitNotice: undefined,
  };
}

export function exitPlanModeState(
  prev: RuntimeAppState,
  plan: { planFilePath: string; planExists: boolean },
): RuntimeAppState {
  if (prev.permissionMode !== 'plan') return prev;
  return {
    ...prev,
    permissionMode: prev.prePlanMode ?? 'default',
    prePlanMode: undefined,
    planModeExitNotice: plan,
  };
}

export async function readPlanFile(
  context: Pick<PlanModeContext, 'workspace' | 'planMode'>,
): Promise<string | null> {
  const plan = await context.workspace.readTextWithMetadata(context.planMode.planFilePath);
  return plan.exists ? plan.content : null;
}

function safePlanFileName(value: string): string {
  return value.replace(/[^A-Za-z0-9_.-]/g, '_');
}

function normalizePath(value: string): string {
  return value.replaceAll('\\', '/').replace(/\/+$/, '');
}

function trimTrailingSlash(value: string): string {
  return value.replace(/[\\/]+$/, '');
}

function dirnamePath(value: string): string {
  const normalized = trimTrailingSlash(value.replaceAll('\\', '/'));
  const index = normalized.lastIndexOf('/');
  if (index <= 0) return '/';
  return normalized.slice(0, index);
}
