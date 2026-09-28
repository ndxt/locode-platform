import type { StorageAdapter } from '../adapters/types.js';
import type { RuntimeTool, ToolServices } from '../tools/types.js';
import { assertBatchScope } from './batchScope.js';

export interface BatchCheck {
  /** JSON pointer into the saved document. Empty pointer means the entire document. */
  pointer: string;
  equals?: unknown;
  contains?: string;
}

export interface BatchItem {
  path: string;
  status: 'pending' | 'in_progress' | 'completed' | 'blocked';
  checks: BatchCheck[];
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
  concern?: string;
  /** A decision/evidence citation, not proof that the resulting implementation passed verification. */
  concernResolutions?: Array<{
    at: number;
    concern: string;
    resolution: string;
    priorFingerprint?: string;
  }>;
  blocker?: string;
  /** Historical evidence only; a failed fresh read never counts as completion. */
  lastSuccessfulVerification?: BatchItem['verification'];
  verificationRetry?: { failures: number; nextAttemptAt: number; error: string };
  verification?: {
    saved: boolean;
    valid: boolean;
    checksPassed: boolean;
    readback: 'matched' | 'mismatch' | 'unknown';
    /** A missing host capability, not an artifact failure or a user decision. */
    unavailable?: boolean;
    fingerprint?: string;
    checkedAt: number;
    details: string[];
  };
}

export interface BatchProgress {
  id: string;
  objective: string;
  /** Append-only phase scopes; id/objective identify the currently active phase. */
  scopes: Array<{ id: string; objective: string; targets: string[] }>;
  items: BatchItem[];
  settled?: boolean;
  /** A rate-limited read defers the entire sweep, including explicit verify requests. */
  verificationRetryAt?: number;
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
  return structuredClone(saved.batch);
}

/** Select the same target scope for all engines before using the host's verifier. */
export async function verifyBatchTargets(
  batch: BatchProgress | undefined,
  tools: RuntimeTool[],
  services: Pick<ToolServices, 'workspace' | 'currentDirectory' | 'abortSignal'>,
  options: {
    finalSweep?: boolean;
    captureExpected?: boolean;
    requestedPaths?: string[];
    pathsFromWorkspaceRoot?: boolean;
  } = {},
): Promise<void> {
  if (!batch || batch.settled) return;
  const { workspace, currentDirectory } = services;
  const resolvedPaths = options.requestedPaths
    ? await Promise.all(
        options.requestedPaths.map((path) =>
          workspace.resolvePath(
            path,
            options.pathsFromWorkspaceRoot ? workspace.cwd() : currentDirectory,
          ),
        ),
      )
    : undefined;
  const items = batch.items.filter(
    (item) => item.status !== 'blocked' || item.verification?.unavailable,
  );
  const itemPaths = resolvedPaths
    ? await Promise.all(items.map((item) => workspace.resolvePath(item.path, currentDirectory)))
    : [];
  const now = Date.now();
  await verifyBatchItems(
    batch,
    tools,
    services,
    resolvedPaths
      ? items.filter((_, index) => resolvedPaths.includes(itemPaths[index]!))
      : options.finalSweep !== false
        ? items
        : items
            .filter((item) => item.status === 'in_progress' || item.verification?.unavailable)
            .filter((item) => options.captureExpected || verificationReadyAt(batch, item) <= now)
            .filter(
              (item) =>
                !item.verification?.unavailable ||
                tools.some((tool) => tool.taskVerification?.supports(item.path)),
            )
            .sort(oldestVerificationFirst)
            .slice(0, 3),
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

function valueAtPointer(document: unknown, pointer: string): unknown {
  if (!pointer) return document;
  if (!pointer.startsWith('/')) throw new Error(`Invalid JSON pointer: ${pointer}`);
  return pointer
    .slice(1)
    .split('/')
    .reduce<unknown>((value, segment) => {
      const key = segment.replaceAll('~1', '/').replaceAll('~0', '~');
      return value && typeof value === 'object' && Object.hasOwn(value, key)
        ? (value as Record<string, unknown>)[key]
        : undefined;
    }, document);
}

function canonical(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(canonical).join(',')}]`;
  if (value && typeof value === 'object') {
    return `{${Object.keys(value)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${canonical((value as Record<string, unknown>)[key])}`)
      .join(',')}}`;
  }
  return JSON.stringify(value) ?? 'undefined';
}

export function sameBatchCheck(left: BatchCheck, right: BatchCheck): boolean {
  return canonical(left) === canonical(right);
}

async function fingerprint(value: unknown): Promise<string> {
  const hash = await globalThis.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(canonical(value)),
  );
  return Array.from(new Uint8Array(hash), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

export async function verifyBatchItems(
  batch: BatchProgress,
  tools: RuntimeTool[],
  services: Pick<ToolServices, 'workspace' | 'currentDirectory' | 'abortSignal'>,
  items = batch.items.filter((item) => item.status !== 'blocked' || item.verification?.unavailable),
  captureExpected = false,
): Promise<void> {
  services.abortSignal.throwIfAborted();
  const sweepDeferred = (batch.verificationRetryAt ?? 0) > Date.now();
  if (sweepDeferred && !captureExpected) return;
  if (!sweepDeferred) batch.verificationRetryAt = undefined;
  for (const item of items) {
    services.abortSignal.throwIfAborted();
    const readDeferred = sweepDeferred || (item.verificationRetry?.nextAttemptAt ?? 0) > Date.now();
    if (readDeferred && !captureExpected) continue;
    if (item.status === 'blocked' && !item.verification?.unavailable) continue;
    const verifier = tools.find((tool) =>
      tool.taskVerification?.supports(item.path),
    )?.taskVerification;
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
      if (readDeferred) continue;
      const evidence = await verifier.read(item.path, services);
      services.abortSignal.throwIfAborted();
      item.verificationRetry = undefined;
      if (captureExpected || item.expected === undefined)
        item.expected = structuredClone(evidence.expected);
      const mismatches = [
        ...new Set([
          ...missingBatchFields(item.expected, evidence.actual),
          ...missingBatchFields(evidence.expected, evidence.actual),
        ]),
      ];
      const failedChecks = item.checks.filter((check) => {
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
        checksPassed: failedChecks.length === 0,
        readback: mismatches.length === 0 ? 'matched' : 'mismatch',
        fingerprint: await fingerprint(evidence.actual),
        checkedAt: Date.now(),
        details: [
          ...evidence.details.slice(0, 20),
          ...(!item.reviewed ? ['Request verify after reviewing implementation evidence.'] : []),
          ...(item.checks.length === 0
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
        item.checks.length > 0 &&
        item.verification.saved &&
        item.verification.valid &&
        item.verification.checksPassed
          ? 'completed'
          : 'in_progress';
      if (item.status === 'completed') {
        item.lastSuccessfulVerification = structuredClone(item.verification);
      }
    } catch (error) {
      services.abortSignal.throwIfAborted();
      if (item.status === 'completed' && item.verification) {
        item.lastSuccessfulVerification = structuredClone(item.verification);
      }
      const message = error instanceof Error ? error.message : String(error);
      const failures = (item.verificationRetry?.failures ?? 0) + 1;
      const rateLimited = /\b429\b|too many requests|rate.?limit|请求过于频繁/i.test(message);
      const delay = Math.min(
        300_000,
        (rateLimited ? 60_000 : 30_000) * 2 ** Math.min(failures - 1, 4),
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
    }
  }
}

export function batchSummary(batch: BatchProgress, requestedPaths?: string[]): string {
  const completed = batch.items.filter((item) => item.status === 'completed').length;
  const pending = batch.items.filter(
    (item) => item.status !== 'completed' && item.status !== 'blocked',
  );
  const activeTargets = new Set(batch.scopes.find((scope) => scope.id === batch.id)?.targets);
  pending.sort(
    (left, right) =>
      Number(activeTargets.has(right.path)) - Number(activeTargets.has(left.path)) ||
      oldestVerificationFirst(left, right),
  );
  const now = Date.now();
  const deferred = pending.filter(
    (item) => item.status !== 'pending' && verificationReadyAt(batch, item) > now,
  );
  const deferredTargets = new Set(deferred);
  const concerns = batch.items.filter((item) => item.concern || item.blocker);
  return JSON.stringify({
    id: batch.id,
    settled: batch.settled === true,
    objective: batch.objective,
    scopes: batch.scopes.map((scope) => ({
      id: scope.id,
      objective: scope.objective,
      total: scope.targets.length,
      completed: scope.targets.filter((path) =>
        batch.items.some((item) => item.path === path && item.status === 'completed'),
      ).length,
    })),
    total: batch.items.length,
    completed,
    remaining: pending.length,
    verificationRetryAt: batch.verificationRetryAt,
    ...(deferred.length
      ? {
          deferredVerification: {
            total: deferred.length,
            nextAttemptAt: deferred.reduce(
              (earliest, item) => Math.min(earliest, verificationReadyAt(batch, item)),
              Infinity,
            ),
          },
        }
      : {}),
    ...(requestedPaths?.length
      ? {
          verificationProcessing:
            'Synchronous: requested target checkpoints are below. Deferred reads are not queued; respect verificationRetryAt and verificationRetry.nextAttemptAt before retrying. Old checkedAt values are historical evidence.',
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
            'Inspect the target and actual structure. checks appends constraints; changing batch IDs preserves them. Correct a mistaken predicate with updates.reviseChecks [{previous, replacement}] and an evidence-based reason, then request status=verify. This does not reset saved-content evidence.',
        }
      : {}),
    nextBatch: pending
      .filter((item) => !deferredTargets.has(item))
      .slice(0, 3)
      .map((item) => ({
        path: item.path,
        checks: item.checks,
        verification: item.verification,
        verificationRetry: item.verificationRetry,
        lastSuccessfulVerification: item.lastSuccessfulVerification,
      })),
    needsDecision: concerns.map((item) => ({
      path: item.path,
      status: item.status,
      concern: item.concern,
      blocker: item.blocker,
    })),
  });
}

export function batchReport(batch: BatchProgress, chinese: boolean): string {
  const completed = batch.items.filter((item) => item.status === 'completed');
  const unfinished = batch.items.filter((item) => item.status !== 'completed');
  const concerns = batch.items.filter((item) => item.concern);
  return [
    chinese
      ? `批量复核：共 ${batch.items.length} 项，已完成 ${completed.length} 项，未完成 ${unfinished.length} 项。`
      : `Batch verification: ${batch.items.length} targets, ${completed.length} completed, ${unfinished.length} unfinished.`,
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
              `- ${item.path}: ${(item.blocker ?? item.verification?.details.join('; ')) || (chinese ? '待处理或待复核' : 'pending work or review')}`,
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
