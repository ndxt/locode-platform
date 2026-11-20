import type { AgentEngineId } from '@local/claude-code-agent-runtime/browser';
import type { ModelSelection } from '@local/claude-code-agent-web-ui';
import { resolveLocodeSessionResearchOwner } from './locodeSessionOwner.js';

export interface CurrentSessionScope {
  userCode?: string | undefined;
  projectId: string;
  engineId: AgentEngineId;
}

export interface ScopedSessionTarget {
  userCode?: string | undefined;
  projectId?: string | undefined;
  sessionId?: string | undefined;
  engineId?: AgentEngineId | undefined;
  resume?: boolean | undefined;
}

const EMPTY_TARGET: ScopedSessionTarget = {};
const memorySelection = new Map<string, string>();

/** New/Clear is a single selection request, not a policy for subsequent configuration rebuilds. */
export function sessionInitializationRequest(
  target: ScopedSessionTarget,
  publishedTarget?: object,
) {
  return target === publishedTarget
    ? { resume: true }
    : { sessionId: target.sessionId, resume: target.resume ?? true };
}

/** In-memory selection must never carry an old user's/project's session into a new host. */
export function scopedSessionTarget(
  target: ScopedSessionTarget,
  scope: CurrentSessionScope,
): ScopedSessionTarget {
  return target.projectId === scope.projectId &&
    target.userCode === scope.userCode &&
    target.engineId === scope.engineId
    ? target
    : EMPTY_TARGET;
}

function storageKey(scope: CurrentSessionScope): string | undefined {
  const user = scope.userCode;
  if (!user || !user.trim() || user !== user.trim() || user === 'anonymous' || !scope.projectId)
    return undefined;
  return (
    'locode.agent.currentSession:' +
    encodeURIComponent(JSON.stringify([user, scope.projectId, scope.engineId]))
  );
}

function modelStorageKey(scope: CurrentSessionScope, sessionId: string): string | undefined {
  const key = storageKey(scope);
  return key && sessionId ? `${key}:model:${encodeURIComponent(sessionId)}` : undefined;
}

const memoryModels = new Map<string, ModelSelection>();

export function readSessionModel(
  scope: CurrentSessionScope,
  sessionId: string,
): ModelSelection | undefined {
  const key = modelStorageKey(scope, sessionId);
  if (!key) return undefined;
  try {
    const storage = globalThis.localStorage;
    if (!storage) return memoryModels.get(key);
    const value = JSON.parse(storage.getItem(key) ?? 'null') as Partial<ModelSelection> | null;
    return value && typeof value.provider === 'string' && typeof value.model === 'string'
      ? { provider: value.provider, model: value.model }
      : undefined;
  } catch {
    return memoryModels.get(key);
  }
}

export function rememberSessionModel(
  scope: CurrentSessionScope,
  sessionId: string,
  selection: ModelSelection,
): void {
  const key = modelStorageKey(scope, sessionId);
  if (!key) return;
  memoryModels.set(key, selection);
  try {
    globalThis.localStorage?.setItem(key, JSON.stringify(selection));
  } catch {
    // Model selection remains available to the live session when storage is disabled.
  }
}

export function forgetSessionModel(scope: CurrentSessionScope, sessionId: string): void {
  const key = modelStorageKey(scope, sessionId);
  if (!key) return;
  memoryModels.delete(key);
  try {
    globalThis.localStorage?.removeItem(key);
  } catch {
    // History deletion can proceed independently of browser preferences.
  }
}

export function readCurrentSessionId(scope: CurrentSessionScope): string | undefined {
  const key = storageKey(scope);
  if (!key) return undefined;
  try {
    const storage = globalThis.sessionStorage;
    const id = storage ? storage.getItem(key) : memorySelection.get(key);
    if (storage && id === null) memorySelection.delete(key);
    if (id !== null && id !== undefined && (!id || id.trim() !== id)) {
      memorySelection.delete(key);
      forgetCurrentSession(scope, id);
      return undefined;
    }
    if (id) memorySelection.set(key, id);
    return id ?? undefined;
  } catch {
    return memorySelection.get(key);
  }
}

/** Persist only an actually published host, never an initialization that may become stale. */
export function rememberCurrentSession(scope: CurrentSessionScope, sessionId: string): void {
  const key = storageKey(scope);
  if (!key || !sessionId || sessionId.trim() !== sessionId) return;
  memorySelection.set(key, sessionId);
  try {
    globalThis.sessionStorage?.setItem(key, sessionId);
  } catch {
    // Storage can be disabled. The live session and explicit history selection remain usable.
  }
}

export function forgetCurrentSession(scope: CurrentSessionScope, expectedSessionId: string): void {
  const key = storageKey(scope);
  if (!key) return;
  if (memorySelection.get(key) === expectedSessionId) memorySelection.delete(key);
  try {
    if (globalThis.sessionStorage?.getItem(key) === expectedSessionId)
      globalThis.sessionStorage.removeItem(key);
  } catch {
    // Never make a history deletion depend on optional browser preference storage.
  }
}

export async function restoreCurrentSessionId(
  scope: CurrentSessionScope,
  readRecord: (id: string) => Promise<
    | {
        engineId?: AgentEngineId | undefined;
        visibility?: 'visible' | 'internal' | undefined;
        parentSessionId?: string | undefined;
        metadata?: Record<string, unknown> | undefined;
      }
    | undefined
  >,
): Promise<string | undefined> {
  const id = readCurrentSessionId(scope);
  if (!id) return undefined;
  const record = await readRecord(id);
  if (!record) {
    forgetCurrentSession(scope, id);
    return undefined;
  }
  if (
    record.engineId !== scope.engineId ||
    record.metadata?.locodeProjectId !== scope.projectId ||
    record.visibility === 'internal' ||
    record.parentSessionId
  ) {
    forgetCurrentSession(scope, id);
    return undefined;
  }
  try {
    await resolveLocodeSessionResearchOwner(scope.userCode, record);
  } catch {
    forgetCurrentSession(scope, id);
    return undefined;
  }
  return id;
}
