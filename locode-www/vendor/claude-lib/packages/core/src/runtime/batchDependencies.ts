import type { BatchItem, BatchProgress } from './batchProgress.js';

/** Reject dangling identities and cycles; dependency removal is not a recovery operation. */
export function orderedBatchItems(
  batch: BatchProgress,
  selected = batch.items,
  includeAncestors = false,
): BatchItem[] {
  const byPath = new Map(batch.items.map((item) => [item.path, item]));
  const visiting = new Set<string>(),
    visited = new Set<string>();
  const selectedPaths = new Set(selected.map((item) => item.path));
  const result: BatchItem[] = [];
  const visit = (item: BatchItem) => {
    if (visiting.has(item.path)) throw new Error('Invalid batch dependency cycle.');
    if (visited.has(item.path)) return;
    visiting.add(item.path);
    if (item.dependencies !== undefined && !Array.isArray(item.dependencies))
      throw new Error('Invalid batch dependency list.');
    const unique = new Set<string>();
    for (const path of item.dependencies ?? []) {
      if (typeof path !== 'string' || !byPath.has(path) || unique.has(path) || path === item.path)
        throw new Error('Invalid batch dependency identity, duplicate or self reference.');
      unique.add(path);
      visit(byPath.get(path)!);
    }
    visiting.delete(item.path);
    visited.add(item.path);
    if (includeAncestors || selectedPaths.has(item.path)) result.push(item);
  };
  for (const item of selected) visit(item);
  return result;
}

export function dependencyFingerprints(
  batch: BatchProgress,
  item: BatchItem,
): Record<string, string> {
  return Object.fromEntries(
    (item.dependencies ?? []).map((path) => [
      path,
      batch.items.find((value) => value.path === path)?.verification?.fingerprint ?? '',
    ]),
  );
}

/** Invalidate the dependency closure, never unrelated evidence or a genuine external blocker. */
export function reconcileBatchDependencies(batch: BatchProgress, selected = batch.items): void {
  const byPath = new Map(batch.items.map((item) => [item.path, item]));
  for (const item of orderedBatchItems(batch, selected)) {
    if (!item.dependencies?.length) continue;
    const waiting = item.dependencies.filter((path) => {
      const source = byPath.get(path)!;
      return (
        source.status !== 'completed' ||
        !!source.concern ||
        !!source.blocker ||
        !source.verification?.fingerprint ||
        !source.verification.saved ||
        !source.verification.valid ||
        !source.verification.checksPassed ||
        !!source.verification.unavailable
      );
    });
    item.dependencyWait = waiting.length ? waiting : undefined;
    const bound = item.verification?.dependencies;
    const changed =
      !!item.verification &&
      (waiting.length > 0 ||
        !bound ||
        Object.keys(bound).length !== item.dependencies.length ||
        item.dependencies.some(
          (path) => bound[path] !== byPath.get(path)?.verification?.fingerprint,
        ));
    if (!changed) continue;
    if (item.status === 'completed')
      item.lastSuccessfulVerification = structuredClone(item.verification);
    item.verification = undefined;
    item.reviewed = false;
    if (item.status !== 'blocked' && item.status !== 'pending') item.status = 'in_progress';
    batch.settled = false;
  }
}
