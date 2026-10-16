import { canonical, fingerprint, valueAtPointer } from './batchValues.js';
import {
  batchChecks,
  captureReferenceValues,
  referenceReadOrder,
  resolveReferenceChecks,
  type ReferenceValues,
} from './batchReferences.js';
export { sameBatchCheck } from './batchValues.js';
import type { StorageAdapter } from '../adapters/types.js';
import type { RuntimeTool, TaskVerificationServices } from '../tools/types.js';
import { assertBatchScope } from './batchScope.js';
import type { DatabasePlanningAllocationAudit } from './batchDatabaseAllocation.js';
import type { BusinessProgressEvidence } from './businessProgress.js';
import {
  captureRequirements,
  requirementBindings,
  requirementChecks,
  requirementCoverage,
  requirementSourceReady,
  reconcileRequirementVersions,
  type BatchRequirements,
} from './batchRequirements.js';
import {
  dependencyFingerprints,
  orderedBatchItems,
  reconcileBatchDependencies,
} from './batchDependencies.js';
export { batchSummary } from './batchContext.js';

export interface BatchCheck {
  /** JSON pointer into the saved document. Empty pointer means the entire document. */
  pointer: string;
  equals?: unknown;
  contains?: string;
  /** Exact equality to a fresh upstream value, with no model-copied literal. */
  equalsFrom?: { target: string; pointer: string; source?: 'actual' | 'identity' };
}

export interface BatchItem {
  path: string;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  checks: BatchCheck[];
  /** Registered upstream identities, append-only; no display names or implicit file aliases. */
  dependencies?: string[];
  /** Mutable wait/verification slots retain explicit undefined when cleared in the ledger. */
  dependencyWait?: string[] | undefined;
  /** Explicit predicate corrections, retained across compaction and session restarts. */
  checkRevisions?: Array<{
    at: number;
    reason: string;
    previous: BatchCheck;
    replacement: BatchCheck;
    verification?: BatchItem['verification'];
  }>;
  reviewed?: boolean;
  /** Frozen before a remote save; never injected into model context. */
  expected?: unknown;
  /** Host-only shape corrections of the old frozen intent, never fresh saved content. */
  intentNormalizations?: Array<{
    at: number;
    normalizerId: string;
    previous: unknown;
    normalized: unknown;
    priorFingerprint?: string;
  }>;
  concern?: string;
  /** A decision/evidence citation, not proof that the resulting implementation passed verification. */
  concernResolutions?: Array<{
    at: number;
    concern: string;
    resolution: string;
    priorFingerprint?: string;
  }>;
  blocker?: string | undefined;
  /** Historical evidence only; a failed fresh read never counts as completion. */
  lastSuccessfulVerification?: BatchItem['verification'];
  verificationRetry?: { failures: number; nextAttemptAt: number; error: string } | undefined;
  verification?:
    | {
        saved: boolean;
        valid: boolean;
        checksPassed: boolean;
        readback: 'matched' | 'mismatch' | 'unknown';
        /** A missing host capability, not an artifact failure or a user decision. */
        unavailable?: boolean;
        fingerprint?: string;
        identity?: Record<string, string>;
        /** Host-observed content revisions used for this verification. */
        dependencies?: Record<string, string>;
        requirements?: Record<string, string>;
        checkedAt: number;
        details: string[];
      }
    | undefined;
}

export interface BatchProgress {
  id: string;
  objective: string;
  /** Append-only phase scopes; id/objective identify the currently active phase. */
  scopes: Array<{ id: string; objective: string; targets: string[] }>;
  items: BatchItem[];
  requirements?: BatchRequirements;
  settled?: boolean;
  /** Explicit run boundary. It retains unfinished work and never verifies the task. */
  checkpoint?: { reason: string; requestedAt: number };
  /** A rate-limited read defers the entire sweep, including explicit verify requests. */
  verificationRetryAt?: number | undefined;
  /** Host-confirmed DB planning identity corrections; no business obligation is removed. */
  databaseAllocations?: DatabasePlanningAllocationAudit[];
  /** Trusted host observations only; public TodoWrite cannot supply runtime/publication proof. */
  businessEvidence?: BusinessProgressEvidence[];
}

/** Shared completion disposition; waiting dependencies never shrink the denominator. */
export function batchDisposition(
  batch: BatchProgress,
): 'continue' | 'needs_decision' | 'task_verified' | 'batch_checkpoint' {
  if (batch.checkpoint) return 'batch_checkpoint';
  if (
    batch.items.some(
      (item) =>
        item.status !== 'completed' &&
        item.status !== 'blocked' &&
        !item.concern &&
        !item.dependencyWait?.length,
    )
  )
    return 'continue';
  const requirements = requirementCoverage(batch);
  if (requirements && (!requirements.sourceReady || requirements.unresolved > 0)) {
    const source = batch.items.find((item) => item.path === requirements.source);
    if (source?.status === 'blocked' || source?.concern) return 'needs_decision';
    if (
      !requirements.sourceReady ||
      requirements.items.some(
        (row) =>
          !row.revision ||
          !row.checkCount ||
          row.targets.some((path) => !batch.items.some((item) => item.path === path)),
      )
    )
      return 'continue';
    return 'needs_decision';
  }
  return batch.items.some((item) => item.status !== 'completed' || item.concern)
    ? 'needs_decision'
    : 'task_verified';
}

function taskVerifier(tools: RuntimeTool[], target: string) {
  return (
    tools.find(
      (tool) =>
        tool.taskVerification?.targetKind === 'resource' && tool.taskVerification.supports(target),
    ) ?? tools.find((tool) => tool.taskVerification?.supports(target))
  )?.taskVerification;
}

/** Freeze the imminent write through the same host contract used by readback. */
export function batchFileIntent(tools: RuntimeTool[], path: string, content: string): unknown {
  let intended: unknown = content;
  if (!/\.md$/i.test(path)) {
    try {
      intended = JSON.parse(content);
    } catch {
      // Non-JSON documents retain their complete text intent.
    }
  }
  return normalizedIntent(taskVerifier(tools, path), intended, path);
}

function normalizedIntent(
  verifier: RuntimeTool['taskVerification'],
  intended: unknown,
  path: string,
): unknown {
  const normalizer = verifier?.intentNormalizer;
  if (!normalizer) return intended;
  if (!normalizer.id.trim()) throw new Error('Intent normalizer requires a stable identifier.');
  const normalized = normalizer.normalize(structuredClone(intended), path);
  if (normalized === undefined) throw new Error('Intent normalizer must retain intended content.');
  return structuredClone(normalized);
}

function normalizeFrozenIntent(item: BatchItem, verifier: RuntimeTool['taskVerification']): void {
  if (item.expected === undefined || !verifier?.intentNormalizer) return;
  const normalized = normalizedIntent(verifier, item.expected, item.path);
  if (canonical(normalized) === canonical(item.expected)) return;
  item.intentNormalizations ??= [];
  item.intentNormalizations.push({
    at: Date.now(),
    normalizerId: verifier.intentNormalizer.id,
    previous: structuredClone(item.expected),
    normalized: structuredClone(normalized),
    ...(item.verification?.fingerprint ? { priorFingerprint: item.verification.fingerprint } : {}),
  });
  item.expected = normalized;
}

// Separate from conversation history: compaction cannot summarize away the ledger.
export function batchCheckpointKey(sessionId: string): string {
  return `batch-progress-${sessionId}`;
}

export async function persistBatch(
  storage: StorageAdapter | undefined,
  sessionId: string,
  batch: BatchProgress | undefined,
): Promise<void> {
  if (!batch) return;
  if (!storage) throw new Error('Batch progress requires session storage.');
  assertBatchScope(batch);
  await storage.writeAgentMetadata(
    batchCheckpointKey(sessionId),
    { version: 1, batch: structuredClone(batch) },
    sessionId,
  );
}

export async function restoreBatch(
  storage: StorageAdapter | undefined,
  sessionId: string,
): Promise<BatchProgress | undefined> {
  const saved = await storage?.readAgentMetadata(batchCheckpointKey(sessionId));
  if (!saved) return undefined;
  if (saved.version !== 1 || !saved.batch || typeof saved.batch !== 'object') {
    throw new Error('Unsupported batch checkpoint; refusing to discard unfinished progress.');
  }
  assertBatchScope(saved.batch);
  const batch = structuredClone(saved.batch);
  if (batch.businessEvidence)
    batch.businessEvidence = batch.businessEvidence.map((entry) => ({
      ...entry,
      historical: true,
    }));
  return batch;
}

/** Select the same target scope for all engines before using the host's verifier. */
export async function verifyBatchTargets(
  batch: BatchProgress | undefined,
  tools: RuntimeTool[],
  services: TaskVerificationServices,
  options: {
    finalSweep?: boolean;
    captureExpected?: boolean;
    requestedPaths?: string[];
    pathsFromWorkspaceRoot?: boolean;
  } = {},
): Promise<void> {
  if (!batch || batch.settled) return;
  reconcileRequirementVersions(batch);
  reconcileBatchDependencies(batch);
  const { workspace, currentDirectory } = services;
  const resolveTarget = (path: string, directory: string) =>
    taskVerifier(tools, path)?.targetKind === 'resource'
      ? Promise.resolve(path)
      : workspace.resolvePath(path, directory);
  const resolvedPaths = options.requestedPaths
    ? await Promise.all(
        options.requestedPaths.map((path) =>
          resolveTarget(path, options.pathsFromWorkspaceRoot ? workspace.cwd() : currentDirectory),
        ),
      )
    : undefined;
  const items = batch.items.filter(
    (item) => item.status !== 'blocked' || item.verification?.unavailable,
  );
  const itemPaths = resolvedPaths
    ? await Promise.all(items.map((item) => resolveTarget(item.path, currentDirectory)))
    : [];
  const now = Date.now();
  const selected = resolvedPaths
    ? items.filter((_, index) => resolvedPaths.includes(itemPaths[index]!))
    : options.finalSweep !== false
      ? items
      : items
          .filter(
            (item) =>
              (item.status === 'in_progress' || item.verification?.unavailable) &&
              (options.captureExpected || !item.dependencyWait?.length),
          )
          .filter((item) => options.captureExpected || verificationReadyAt(batch, item) <= now)
          .filter(
            (item) =>
              !item.verification?.unavailable ||
              tools.some((tool) => tool.taskVerification?.supports(item.path)),
          )
          .sort(oldestVerificationFirst)
          .slice(0, 3);
  await verifyBatchItems(
    batch,
    tools,
    services,
    orderedBatchItems(batch, selected, !!resolvedPaths),
    options.captureExpected,
  );
}

function verificationReadyAt(batch: BatchProgress, item: BatchItem): number {
  return Math.max(batch.verificationRetryAt ?? 0, item.verificationRetry?.nextAttemptAt ?? 0);
}

function oldestVerificationFirst(left: BatchItem, right: BatchItem): number {
  return (left.verification?.checkedAt ?? 0) - (right.verification?.checkedAt ?? 0);
}

/** Compare every intended field. Arrays are exact, including their length and order. */
export function missingBatchFields(expected: unknown, actual: unknown, pointer = ''): string[] {
  if (Array.isArray(expected)) {
    if (!Array.isArray(actual) || expected.length !== actual.length) return [pointer || '/'];
    return expected.flatMap((value, index) =>
      missingBatchFields(value, actual[index], `${pointer}/${index}`),
    );
  }
  if (expected && typeof expected === 'object') {
    if (!actual || typeof actual !== 'object' || Array.isArray(actual)) return [pointer || '/'];
    return Object.entries(expected).flatMap(([key, value]) =>
      missingBatchFields(
        value,
        (actual as Record<string, unknown>)[key],
        `${pointer}/${key.replaceAll('~', '~0').replaceAll('/', '~1')}`,
      ),
    );
  }
  return Object.is(expected, actual) ? [] : [pointer || '/'];
}

export async function verifyBatchItems(
  batch: BatchProgress,
  tools: RuntimeTool[],
  services: TaskVerificationServices,
  items = batch.items.filter((item) => item.status !== 'blocked' || item.verification?.unavailable),
  captureExpected = false,
): Promise<void> {
  services.abortSignal.throwIfAborted();
  const sweepDeferred = (batch.verificationRetryAt ?? 0) > Date.now();
  if (sweepDeferred && !captureExpected) return;
  if (!sweepDeferred) batch.verificationRetryAt = undefined;
  reconcileBatchDependencies(batch);
  reconcileRequirementVersions(batch);
  const requirementSource =
    batch.requirements && batch.items.find((item) => item.path === batch.requirements!.source);
  const processed = new Set<string>();
  const values: ReferenceValues = new Map();
  let remaining: BatchItem[] | undefined;
  // Recompute after reading the root source: it can introduce new reference predicates.
  while (true) {
    const item =
      requirementSource && items.length && !processed.has(requirementSource.path)
        ? requirementSource
        : (remaining ??= referenceReadOrder(batch, items).filter(
            (candidate) => !processed.has(candidate.path),
          )).shift();
    if (!item) break;
    processed.add(item.path);
    services.abortSignal.throwIfAborted();
    const readDeferred = sweepDeferred || (item.verificationRetry?.nextAttemptAt ?? 0) > Date.now();
    if (readDeferred && !captureExpected) continue;
    if (item.status === 'blocked' && !item.verification?.unavailable) continue;
    const waiting =
      !!item.dependencyWait?.length ||
      (item !== requirementSource &&
        requirementChecks(batch, item.path).length > 0 &&
        !requirementSourceReady(batch));
    if (waiting && !captureExpected) continue;
    const verifier = taskVerifier(tools, item.path);
    try {
      if (!verifier) {
        item.status = 'blocked';
        item.blocker =
          'No saved-artifact verifier is available for this target. Register a supported artifact path or provide a host verifier; this target remains unverified.';
        item.verification = {
          saved: false,
          valid: false,
          checksPassed: false,
          readback: 'unknown',
          unavailable: true,
          checkedAt: Date.now(),
          details: [item.blocker],
        };
        continue;
      }
      // Discover support gaps even for untouched targets, but never read/complete
      // supported pending work until the agent has actually started it.
      if (item.status === 'pending') continue;
      if (item.verification?.unavailable) item.blocker = undefined;
      normalizeFrozenIntent(item, verifier);
      if (captureExpected && verifier.prepare) {
        const prepared = structuredClone(await verifier.prepare(item.path, services));
        if (readDeferred && canonical(item.expected) !== canonical(prepared)) {
          // A previous readback proves the old intent only. Preserve it as history
          // while a changed staged target waits for a fresh read after backoff.
          if (item.status === 'completed' && item.verification) {
            item.lastSuccessfulVerification = structuredClone(item.verification);
          }
          item.status = 'in_progress';
          item.verification = {
            saved: false,
            valid: false,
            checksPassed: false,
            readback: 'unknown',
            checkedAt: Date.now(),
            details: [
              'Staged content changed; fresh readback is required after verification backoff.',
            ],
          };
        }
        item.expected = prepared;
      }
      if (readDeferred || waiting) continue;
      const checks = batchChecks(batch, item);
      const resolved = resolveReferenceChecks(batch, item, checks, values);
      const evidence = await verifier.read(item.path, services, resolved.checks);
      services.abortSignal.throwIfAborted();
      const priorIdentity =
        item.verification?.identity ?? item.lastSuccessfulVerification?.identity;
      if (priorIdentity && canonical(priorIdentity) !== canonical(evidence.identity)) {
        if (item.status === 'completed')
          item.lastSuccessfulVerification = structuredClone(item.verification);
        item.reviewed = false;
      }
      item.verificationRetry = undefined;
      if (captureExpected || item.expected === undefined)
        item.expected = structuredClone(evidence.expected);
      const comparable = (value: unknown): unknown => {
        const projection = evidence.contentProjection;
        if (!projection) return value;
        if (!projection.id.trim()) throw new Error('Content projection requires an identifier.');
        const normalized = projection.normalize(structuredClone(value));
        if (normalized === undefined)
          throw new Error('Content projection must retain the verified content.');
        return normalized;
      };
      // Retain the exact frozen intent and raw native evidence. Only a trusted verifier
      // may exclude its own derived prose from equality and freshness fingerprints.
      const comparableActual = comparable(evidence.actual);
      const mismatches = [
        ...new Set([
          ...missingBatchFields(comparable(item.expected), comparableActual),
          ...missingBatchFields(comparable(evidence.expected), comparableActual),
        ]),
      ];
      const failedChecks = resolved.checks.filter((check) => {
        const actual = valueAtPointer(evidence.actual, check.pointer);
        return (
          ('equals' in check && canonical(actual) !== canonical(check.equals)) ||
          (check.contains !== undefined &&
            (typeof actual !== 'string' || !actual.includes(check.contains)))
        );
      });
      item.verification = {
        saved: mismatches.length === 0,
        valid: evidence.valid,
        checksPassed: failedChecks.length === 0 && resolved.errors.length === 0,
        readback: mismatches.length === 0 ? 'matched' : 'mismatch',
        fingerprint: await fingerprint(
          evidence.identity
            ? { identity: evidence.identity, actual: comparableActual }
            : comparableActual,
        ),
        ...(evidence.identity ? { identity: structuredClone(evidence.identity) } : {}),
        ...(item.dependencies?.length ? { dependencies: dependencyFingerprints(batch, item) } : {}),
        ...(batch.requirements && item !== requirementSource
          ? { requirements: requirementBindings(batch, item.path) }
          : {}),
        checkedAt: Date.now(),
        details: [
          ...evidence.details.slice(0, 20),
          ...resolved.errors.slice(0, 20),
          ...(!item.reviewed ? ['Request verify after reviewing implementation evidence.'] : []),
          ...(checks.length === 0
            ? ['Register acceptance checks before completing this target.']
            : []),
          ...mismatches.slice(0, 20).map((path) => `Saved content differs at ${path}`),
          ...failedChecks
            .slice(0, 20)
            .map((check) => `Acceptance check failed at ${check.pointer}`),
        ],
      };
      item.status =
        item.reviewed &&
        checks.length > 0 &&
        item.verification.saved &&
        item.verification.valid &&
        item.verification.checksPassed
          ? 'completed'
          : 'in_progress';
      if (item.status === 'completed') {
        item.lastSuccessfulVerification = structuredClone(item.verification);
      }
      await captureRequirements(batch, item, evidence.actual);
      captureReferenceValues(batch, item, evidence, values);
    } catch (error) {
      services.abortSignal.throwIfAborted();
      if (item.status === 'completed' && item.verification) {
        item.lastSuccessfulVerification = structuredClone(item.verification);
      }
      const message = error instanceof Error ? error.message : String(error);
      const failures = (item.verificationRetry?.failures ?? 0) + 1;
      const retry =
        error && typeof error === 'object'
          ? (error as { httpStatus?: unknown; retryAfterMs?: unknown })
          : undefined;
      const rateLimited =
        retry?.httpStatus === 429 ||
        /\b429\b|too many requests|rate.?limit|请求过于频繁/i.test(message);
      const serverDelay =
        typeof retry?.retryAfterMs === 'number' &&
        Number.isFinite(retry.retryAfterMs) &&
        retry.retryAfterMs >= 0
          ? retry.retryAfterMs
          : 0;
      const delay = Math.max(
        serverDelay,
        Math.min(300_000, (rateLimited ? 60_000 : 30_000) * 2 ** Math.min(failures - 1, 4)),
      );
      item.verificationRetry = { failures, nextAttemptAt: Date.now() + delay, error: message };
      item.status = 'in_progress';
      item.verification = {
        saved: false,
        valid: false,
        checksPassed: false,
        readback: 'unknown',
        checkedAt: Date.now(),
        details: [
          message,
          `Readback unavailable; retry no earlier than ${new Date(item.verificationRetry.nextAttemptAt).toISOString()}. Historical success is not current verification.`,
        ],
      };
      if (rateLimited) {
        batch.verificationRetryAt = item.verificationRetry.nextAttemptAt;
        break;
      }
    } finally {
      reconcileRequirementVersions(batch);
      reconcileBatchDependencies(batch);
    }
  }
}

export function batchReport(batch: BatchProgress, chinese: boolean): string {
  const completed = batch.items.filter((item) => item.status === 'completed');
  const unfinished = batch.items.filter((item) => item.status !== 'completed');
  const concerns = batch.items.filter((item) => item.concern);
  const requirements = requirementCoverage(batch);
  return [
    ...(batch.checkpoint
      ? [
          chinese
            ? `本批已停止，检查点已保留：${batch.checkpoint.reason}。全任务完成状态仍需独立复核。`
            : `Batch stopped; checkpoint retained: ${batch.checkpoint.reason}. Full task completion still requires verification.`,
        ]
      : []),
    chinese
      ? `批量复核：共 ${batch.items.length} 项，已完成 ${completed.length} 项，未完成 ${unfinished.length} 项。`
      : `Batch verification: ${batch.items.length} targets, ${completed.length} completed, ${unfinished.length} unfinished.`,
    ...(requirements
      ? [
          `Requirements: ${requirements.total ?? 'unknown'} total, ${requirements.covered} covered, ${requirements.unresolved} unresolved; source ${requirements.sourceReady ? 'verified' : 'unverified'}.`,
          ...requirements.items
            .filter((row) => row.status === 'unresolved')
            .slice(0, 20)
            .map((row) => `- ${row.id}: ${row.reason}`),
          ...(requirements.error ? [requirements.error] : []),
        ]
      : []),
    ...(completed.length
      ? [
          chinese
            ? '已完成（保存内容、结构校验、回读及登记的约束检查均通过）：'
            : 'Completed (saved content, structural validation, readback and registered checks passed):',
          ...completed.map((item) => `- ${item.path}`),
        ]
      : []),
    ...(unfinished.length
      ? [
          chinese ? '未完成（进度已保留）：' : 'Unfinished (checkpoint retained):',
          ...unfinished.map(
            (item) =>
              `- ${item.path}: ${(item.blocker ?? (item.dependencyWait?.length ? `Waiting for: ${item.dependencyWait.join(', ')}` : item.verification?.details.join('; '))) || (chinese ? '待处理或待复核' : 'pending work or review')}`,
          ),
        ]
      : []),
    ...(concerns.length
      ? [
          chinese ? '需人工决策的疑点：' : 'Concerns requiring a decision:',
          ...concerns.map((item) => `- ${item.path}: ${item.concern}`),
        ]
      : []),
    chinese
      ? '结构与登记约束检查不代表业务语义已完全确认。'
      : 'Structural and registered checks do not establish full semantic correctness.',
  ].join('\n');
}
