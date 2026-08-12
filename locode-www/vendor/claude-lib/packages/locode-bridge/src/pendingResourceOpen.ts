export type PendingResourceOpen =
  | {
      kind: 'file';
      path: string;
      operation: 'write' | 'move';
      previousPath?: string | undefined;
    }
  | {
      kind: 'directory';
      path: string;
      operation: 'move' | 'mkdir';
      previousPath?: string | undefined;
    };

function normalizePendingResourcePath(path: string): string {
  const normalized = path.trim().replace(/\\/g, '/').replace(/\/+/g, '/');
  return normalized.length > 1 ? normalized.replace(/\/+$/g, '') : normalized;
}

export function getPendingResourceOpenKey(pending: PendingResourceOpen): string {
  return [
    pending.kind,
    pending.operation,
    normalizePendingResourcePath(pending.path),
    normalizePendingResourcePath(pending.previousPath ?? ''),
  ].join('\u0000');
}

export function enqueuePendingResourceOpen(
  queue: Map<string, PendingResourceOpen>,
  pending: PendingResourceOpen,
): void {
  // Map#set updates an existing stable key without changing its insertion position. This keeps
  // distinct stream events ordered while collapsing duplicate notifications in one debounce window.
  queue.set(getPendingResourceOpenKey(pending), pending);
}

export function drainPendingResourceOpens(
  queue: Map<string, PendingResourceOpen>,
): PendingResourceOpen[] {
  const pending = [...queue.values()];
  queue.clear();
  return pending;
}

export async function processPendingResourceOpenBatch(
  pending: readonly PendingResourceOpen[],
  processOne: (item: PendingResourceOpen) => Promise<void>,
): Promise<void> {
  for (const item of pending) {
    try {
      await processOne(item);
    } catch {
      // One unsupported or stale resource must not prevent the remaining writes from reaching the
      // activity controller or their compatibility fallback.
    }
  }
}
