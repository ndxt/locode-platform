import type { BatchItem, BatchProgress } from './batchProgress.js';
import { requirementCoverage } from './batchRequirements.js';

export interface BatchListQuery {
  kind: 'targets' | 'scopes' | 'requirements';
  offset?: number;
  limit?: number;
  status?: BatchItem['status'] | 'needs_decision';
  scopeId?: string;
}

const checkpointAccess =
  'TodoWrite list pages targets/scopes/requirements; inspect:path reads full checks, intent and evidence.';

function brief(value: string | undefined, limit = 320) {
  return value === undefined ? undefined : value.slice(0, limit);
}

function decision(item: BatchItem) {
  return {
    path: item.path,
    status: item.status,
    concern: brief(item.concern),
    blocker: brief(item.blocker),
    ...((item.concern?.length ?? 0) > 320 || (item.blocker?.length ?? 0) > 320
      ? { decisionTextTruncated: true }
      : {}),
  };
}

function targetSummary(item: BatchItem) {
  return {
    ...decision(item),
    checkCount: item.checks.length,
    ...(item.dependencies?.length
      ? {
          dependencyCount: item.dependencies.length,
          dependencyWait: item.dependencyWait?.slice(0, 3),
          dependencyWaitTotal: item.dependencyWait?.length ?? 0,
        }
      : {}),
    verification: item.verification && {
      saved: item.verification.saved,
      valid: item.verification.valid,
      checksPassed: item.verification.checksPassed,
      readback: item.verification.readback,
      unavailable: item.verification.unavailable,
      fingerprint: item.verification.fingerprint,
      checkedAt: item.verification.checkedAt,
      detailCount: item.verification.details.length,
      firstDetail: brief(item.verification.details[0]),
      detailsTruncated:
        item.verification.details.length > 1 || (item.verification.details[0]?.length ?? 0) > 320,
    },
    verificationRetry: item.verificationRetry && {
      failures: item.verificationRetry.failures,
      nextAttemptAt: item.verificationRetry.nextAttemptAt,
      error: brief(item.verificationRetry.error),
      errorTruncated: item.verificationRetry.error.length > 320,
    },
  };
}

/** Discovery only: every identity remains reachable, with no full documents in result metadata. */
export function listBatchCheckpoints(batch: BatchProgress, query: BatchListQuery) {
  if (query.kind === 'requirements') {
    if (query.scopeId || query.status)
      throw new Error('status and scopeId filters apply only to targets.');
    const coverage = requirementCoverage(batch);
    if (!coverage) throw new Error('No requirement source is bound.');
    const offset = query.offset ?? 0,
      limit = query.limit ?? 25;
    const page = coverage.items.slice(offset, offset + limit);
    const hasMore = offset + page.length < coverage.items.length;
    return {
      projection: 'summary',
      kind: query.kind,
      source: coverage.source,
      total: coverage.total,
      matchedTotal: coverage.items.length,
      offset,
      limit,
      hasMore,
      nextOffset: hasMore ? offset + page.length : null,
      items: page.map((row) => ({
        ...row,
        criterion: brief(row.criterion),
        targetCount: row.targets.length,
        targets: row.targets.slice(0, 3),
        targetsTruncated: row.targets.length > 3,
      })),
      checkpointAccess,
    };
  }
  const scope = query.scopeId
    ? batch.scopes.find((value) => value.id === query.scopeId)
    : undefined;
  if (query.scopeId && !scope) throw new Error('Unknown batch scope; list scopes first.');
  if (query.kind === 'scopes' && (query.scopeId || query.status))
    throw new Error('status and scopeId filters apply only to targets.');
  const targets = scope && new Set(scope.targets);
  const offset = query.offset ?? 0;
  const limit = query.limit ?? 25;
  const selected = batch.items.filter(
    (item) =>
      (!targets || targets.has(item.path)) &&
      (!query.status ||
        (query.status === 'needs_decision'
          ? !!(item.concern || item.blocker)
          : item.status === query.status)),
  );
  const records = query.kind === 'targets' ? selected : batch.scopes;
  const page = records.slice(offset, offset + limit);
  const hasMore = offset + page.length < records.length;
  const completed = new Set(
    batch.items.filter((item) => item.status === 'completed').map((item) => item.path),
  );
  return {
    projection: 'summary',
    kind: query.kind,
    total: query.kind === 'targets' ? batch.items.length : batch.scopes.length,
    matchedTotal: records.length,
    offset,
    limit,
    hasMore,
    nextOffset: hasMore ? offset + page.length : null,
    items:
      query.kind === 'targets'
        ? (page as BatchItem[]).map(targetSummary)
        : (page as BatchProgress['scopes']).map((value) => ({
            id: value.id,
            objective: value.objective,
            total: value.targets.length,
            completed: value.targets.filter((path) => completed.has(path)).length,
          })),
    checkpointAccess,
  };
}

/** A small working set for each model request; persistence and completion use the full ledger. */
export function batchSummary(batch: BatchProgress, requestedPaths?: string[]): string {
  const completed = batch.items.filter((item) => item.status === 'completed').length;
  const pending = batch.items.filter(
    (item) => item.status !== 'completed' && item.status !== 'blocked',
  );
  const activeScope = batch.scopes.find((scope) => scope.id === batch.id)!;
  const activeTargets = new Set(activeScope.targets);
  pending.sort(
    (left, right) =>
      Number(activeTargets.has(right.path)) - Number(activeTargets.has(left.path)) ||
      (left.verification?.checkedAt ?? 0) - (right.verification?.checkedAt ?? 0),
  );
  const readyAt = (item: BatchItem) =>
    Math.max(batch.verificationRetryAt ?? 0, item.verificationRetry?.nextAttemptAt ?? 0);
  const now = Date.now();
  const deferred = pending.filter((item) => item.status !== 'pending' && readyAt(item) > now);
  const deferredTargets = new Set(deferred);
  const concerns = batch.items.filter((item) => item.concern || item.blocker);
  const requirements = requirementCoverage(batch);
  return JSON.stringify({
    projection: 'summary',
    id: batch.id,
    settled: batch.settled === true,
    ...(batch.checkpoint
      ? { checkpoint: { ...batch.checkpoint, reason: brief(batch.checkpoint.reason) } }
      : {}),
    objective: brief(batch.objective),
    ...(batch.objective.length > 320 ? { objectiveTruncated: true } : {}),
    scopeCount: batch.scopes.length,
    activeScopeTotal: activeScope.targets.length,
    total: batch.items.length,
    ...(requirements
      ? {
          requirements: {
            source: requirements.source,
            sourceReady: requirements.sourceReady,
            total: requirements.total,
            covered: requirements.covered,
            unresolved: requirements.unresolved,
            error: brief(requirements.error),
            next: requirements.items
              .filter((row) => row.status !== 'covered')
              .slice(0, 3)
              .map((row) => ({ id: row.id, reason: row.reason })),
          },
        }
      : {}),
    completed,
    remaining: pending.length,
    blocked: batch.items.filter((item) => item.status === 'blocked').length,
    dependencyWaiting: batch.items.filter((item) => item.dependencyWait?.length).length,
    verificationRetryAt: batch.verificationRetryAt,
    ...(deferred.length
      ? {
          deferredVerification: {
            total: deferred.length,
            nextAttemptAt: deferred.reduce(
              (earliest, item) => Math.min(earliest, readyAt(item)),
              Infinity,
            ),
          },
        }
      : {}),
    ...(requestedPaths?.length
      ? {
          verificationProcessing:
            'Synchronous: requested target checkpoints are below. Deferred reads are not queued; respect verificationRetryAt and verificationRetry.nextAttemptAt before retrying. Old checkedAt values are historical evidence.',
          // Explicit verification feedback retains full diagnostics, even outside nextBatch.
          requestedVerification: [...new Set(requestedPaths)].map((path) => {
            const item = batch.items.find((candidate) => candidate.path === path);
            return {
              path,
              status: item?.status,
              verification: item?.verification,
              verificationRetry: item?.verificationRetry,
              blocker: item?.blocker,
            };
          }),
        }
      : {}),
    ...(pending.some((item) => item.verification?.checksPassed === false)
      ? {
          checkRepair:
            'Inspect full checks and actual structure before reviseChecks with exact previous/replacement predicates and an evidence-based reason. This does not reset saved-content evidence.',
        }
      : {}),
    nextBatch: pending
      .filter((item) => !deferredTargets.has(item) && !item.dependencyWait?.length)
      .slice(0, 3)
      .map(targetSummary),
    needsDecisionTotal: concerns.length,
    needsDecision: concerns.slice(0, 3).map(decision),
    checkpointAccess,
  });
}
