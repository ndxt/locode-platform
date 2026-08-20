import type {
  AgentStreamEvent,
  PermissionDecision,
} from '@local/claude-code-agent-runtime/browser';
import type { TimelineItem } from '@local/claude-code-agent-web-ui';

export type RuntimePermissionEvent = Extract<
  AgentStreamEvent,
  { type: 'permission_request' | 'permission_resolved' }
>;
export type RuntimePermissionRequestEvent = Extract<
  RuntimePermissionEvent,
  { type: 'permission_request' }
>;

export interface PermissionRunIdentity {
  agentId?: string;
  runId?: string;
  displayName?: string;
}

export interface PermissionTombstones {
  closedRequestIds: ReadonlySet<string>;
  terminalRunIds: ReadonlySet<string>;
}

/**
 * Permission events can arrive directly from a sub-agent subscription or be
 * wrapped in one or more `subagent_event` envelopes on the root stream.
 * Normalize both shapes before updating the visible permission queue.
 */
export function unwrapPermissionEvent(
  event: AgentStreamEvent | undefined,
  runIdentity?: PermissionRunIdentity,
): RuntimePermissionEvent | undefined {
  if (!event) return undefined;

  let current = event;
  let wrappedAgentId: string | undefined;
  while (current.type === 'subagent_event') {
    wrappedAgentId = current.agentId || wrappedAgentId;
    current = current.event;
  }

  if (current.type === 'permission_resolved') return current;
  if (current.type !== 'permission_request') return undefined;

  const normalized: RuntimePermissionRequestEvent = { ...current };
  const agentId = current.agentId ?? wrappedAgentId ?? runIdentity?.agentId;
  const runId = current.runId ?? runIdentity?.runId;
  const displayName = current.displayName ?? runIdentity?.displayName;
  if (agentId) normalized.agentId = agentId;
  if (runId) normalized.runId = runId;
  if (displayName) normalized.displayName = displayName;
  return normalized;
}

/**
 * Merge duplicate deliveries without dropping the run identity supplied by a
 * richer delivery path. The same request may be observed from both the root
 * stream and the sub-agent subscription.
 */
export function mergePermissionRequest(
  existing: RuntimePermissionRequestEvent,
  incoming: RuntimePermissionRequestEvent,
): RuntimePermissionRequestEvent {
  const merged: RuntimePermissionRequestEvent = { ...existing, ...incoming };
  const agentId = incoming.agentId ?? existing.agentId;
  const runId = incoming.runId ?? existing.runId;
  const displayName = incoming.displayName ?? existing.displayName;
  if (agentId) merged.agentId = agentId;
  else delete merged.agentId;
  if (runId) merged.runId = runId;
  else delete merged.runId;
  if (displayName) merged.displayName = displayName;
  else delete merged.displayName;
  return merged;
}

export function reconcilePendingPermissions(
  current: RuntimePermissionRequestEvent[],
  event: RuntimePermissionEvent,
  tombstones?: PermissionTombstones,
): RuntimePermissionRequestEvent[] {
  if (event.type === 'permission_resolved') {
    const index = current.findIndex((request) => request.requestId === event.requestId);
    if (index < 0) return current;
    return [...current.slice(0, index), ...current.slice(index + 1)];
  }

  if (isPermissionRequestClosed(event, tombstones)) return current;

  const index = current.findIndex((request) => request.requestId === event.requestId);
  if (index < 0) return [...current, event];
  const merged = mergePermissionRequest(current[index], event);
  if (samePermissionRequest(current[index], merged)) return current;
  const next = current.slice();
  next[index] = merged;
  return next;
}

export function partitionPendingPermissionsByRunIds(
  current: RuntimePermissionRequestEvent[],
  runIds: ReadonlySet<string>,
): {
  remaining: RuntimePermissionRequestEvent[];
  removed: RuntimePermissionRequestEvent[];
} {
  const removed = current.filter((request) => request.runId && runIds.has(request.runId));
  if (removed.length === 0) return { remaining: current, removed };
  return {
    remaining: current.filter((request) => !request.runId || !runIds.has(request.runId)),
    removed,
  };
}

export function isPermissionRequestClosed(
  event: RuntimePermissionRequestEvent,
  tombstones?: PermissionTombstones,
): boolean {
  return Boolean(
    tombstones?.closedRequestIds.has(event.requestId) ||
    (event.runId && tombstones?.terminalRunIds.has(event.runId)),
  );
}

export function resolvePendingTimelinePermissionsForRuns(
  items: TimelineItem[],
  runIds: ReadonlySet<string>,
  decision: PermissionDecision,
  updatedAt = Date.now(),
): TimelineItem[] {
  let changed = false;
  const next = items.map((item) => {
    if (
      item.type !== 'permission' ||
      item.status !== 'pending' ||
      !item.runId ||
      !runIds.has(item.runId)
    ) {
      return item;
    }
    changed = true;
    return { ...item, status: decision.behavior, decision, updatedAt };
  });
  return changed ? next : items;
}

function samePermissionRequest(
  left: RuntimePermissionRequestEvent,
  right: RuntimePermissionRequestEvent,
): boolean {
  return (
    left.requestId === right.requestId &&
    left.toolUseId === right.toolUseId &&
    left.toolName === right.toolName &&
    left.input === right.input &&
    left.message === right.message &&
    left.preview === right.preview &&
    left.suggestions === right.suggestions &&
    left.agentId === right.agentId &&
    left.runId === right.runId &&
    left.displayName === right.displayName
  );
}
