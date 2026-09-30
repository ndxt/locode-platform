import type { BatchProgress } from './batchProgress.js';
import { orderedBatchItems } from './batchDependencies.js';
import { assertRequirements } from './batchRequirements.js';
import { validBatchReference } from './batchValues.js';

function record(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}

function text(value: unknown): value is string {
  return typeof value === 'string' && value.length > 0;
}

/** Reject inconsistent scope identities; never infer or repair missing task targets. */
export function assertBatchScope(batch: unknown): asserts batch is BatchProgress {
  const reject = (reason: string): never => {
    throw new Error(`Invalid batch checkpoint: ${reason}. Existing progress must be preserved.`);
  };
  if (
    !record(batch) ||
    !text(batch.id) ||
    !text(batch.objective) ||
    !Array.isArray(batch.items) ||
    !Array.isArray(batch.scopes) ||
    batch.scopes.length === 0
  ) {
    return reject('explicit phase scopes and target items are required');
  }
  const paths = new Set<string>();
  if (
    batch.checkpoint !== undefined &&
    (!record(batch.checkpoint) ||
      !text(batch.checkpoint.reason) ||
      typeof batch.checkpoint.requestedAt !== 'number' ||
      !Number.isFinite(batch.checkpoint.requestedAt))
  )
    return reject('execution checkpoint is invalid');
  for (const item of batch.items) {
    if (
      !record(item) ||
      !text(item.path) ||
      paths.has(item.path) ||
      typeof item.status !== 'string' ||
      !['pending', 'in_progress', 'completed', 'blocked'].includes(item.status) ||
      !Array.isArray(item.checks)
    ) {
      return reject('target identity, status or checks are invalid');
    }
    paths.add(item.path);
    for (const check of item.checks) {
      if (!record(check)) return reject('invalid acceptance predicate');
      if (
        'equalsFrom' in check &&
        (!validBatchReference(check.equalsFrom) || 'equals' in check || 'contains' in check)
      )
        return reject('invalid reference predicate');
    }
  }
  const ids = new Set<string>();
  const scopedPaths = new Set<string>();
  let active = false;
  for (const scope of batch.scopes) {
    if (
      !record(scope) ||
      !text(scope.id) ||
      ids.has(scope.id) ||
      !text(scope.objective) ||
      !Array.isArray(scope.targets) ||
      scope.targets.length === 0
    ) {
      return reject('phase identity, objective or targets are invalid');
    }
    ids.add(scope.id);
    const phasePaths = new Set<string>();
    for (const path of scope.targets) {
      if (!text(path) || phasePaths.has(path) || !paths.has(path)) {
        return reject('phase targets must be unique registered items');
      }
      phasePaths.add(path);
      scopedPaths.add(path);
    }
    if (scope.id === batch.id) {
      if (scope.objective !== batch.objective) return reject('active phase objective differs');
      active = true;
    }
  }
  if (!active) return reject('active phase is absent');
  if (scopedPaths.size !== paths.size) return reject('items are absent from all phase scopes');
  orderedBatchItems(batch as unknown as BatchProgress);
  assertRequirements(batch as unknown as BatchProgress);
}
