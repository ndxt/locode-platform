import type { PermissionDecision } from '@local/claude-code-agent-runtime/browser';
import type { TimelineItem, ToolTimelineItem } from './types.js';
import { isFinishedToolStatus } from './toolResultStatus.js';

export function permissionDisplayStatus(
  decision: PermissionDecision | undefined,
  fallback: string,
) {
  if (decision?.behavior !== 'allow') return decision?.behavior ?? fallback;
  if (decision.scope === 'similar') return 'allow_similar';
  if (decision.scope === 'session') return 'allow_all';
  return 'allow';
}

export function applyToolPermissionDecision(
  item: ToolTimelineItem,
  decision: PermissionDecision,
  updatedAt: number,
): ToolTimelineItem {
  const finished = isFinishedToolStatus(item.status);
  return {
    ...item,
    permissionDecision: decision,
    status: finished
      ? item.status
      : decision.behavior === 'allow'
        ? 'running'
        : decision.behavior === 'deny'
          ? 'error'
          : 'waiting_permission',
    updatedAt,
  };
}

export function toolDisplayStatus(item: ToolTimelineItem): string {
  if (item.permissionDecision?.behavior === 'deny') return 'deny';
  if (isFinishedToolStatus(item.status)) return item.status;
  return permissionDisplayStatus(item.permissionDecision, item.status);
}

// Reconcile older in-memory/saved timelines whose permission card was updated alone.
export function reconcileToolPermissions(items: TimelineItem[]): TimelineItem[] {
  const permissions = new Map<string, Extract<TimelineItem, { type: 'permission' }>>();
  for (const item of items) {
    if (item.type === 'permission' && item.toolUseId) permissions.set(item.toolUseId, item);
  }
  return items.map((item) => {
    if (item.type !== 'tool') return item;
    const permission = permissions.get(item.toolUseId);
    if (!permission?.decision || item.permissionDecision === permission.decision) return item;
    return applyToolPermissionDecision(item, permission.decision, item.updatedAt);
  });
}
