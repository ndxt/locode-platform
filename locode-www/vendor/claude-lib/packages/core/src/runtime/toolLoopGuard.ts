import type { RuntimeToolCall } from '../protocol/tools.js';
import type { RuntimeTool, ToolExecutionResult } from '../tools/types.js';
import { toolCallDiagnosticHash } from '../adapters/modelErrors.js';
import { randomUUID } from './ids.js';
import type { BatchProgress } from './batchProgress.js';
import type { AgentStreamEvent } from '../protocol/events.js';

const FAILURE_LIMIT = 3;
const UNCHANGED_READ_LIMIT = 5;
const RETRY_DELAY_MS = 30_000;
const WINDOW_MS = 300_000;
const MAX_ENTRIES = 128;
const MAX_IDENTITY_CHARS = 262_144;
const DIAGNOSE_AFTER = 12;
const DIAGNOSIS_ALLOWANCE = 12;
const VOLATILE_KEYS = new Set([
  'checkedAt',
  'requestedAt',
  'observedAt',
  'createdAt',
  'updatedAt',
  'startedAt',
  'completedAt',
  'lastUpdatedAt',
  'elapsedMs',
  'durationMs',
  'requestId',
  'toolUseId',
  'traceId',
  'spanId',
  'retryAt',
  'nextAttemptAt',
  'stageId',
  'operationId',
  'transactionId',
]);

type Observation = {
  seenAt: number;
  success?: string;
  failure?: string;
  failures: number;
  unchangedReads?: number;
  readEpoch?: number;
  progress: number;
  retryAt: number;
  lastToolUseId: string;
};

export interface ToolLoopDiagnostic {
  action: 'detected' | 'deferred';
  kind: 'failure' | 'unchanged_read';
  inputFingerprint: string;
  resultFingerprint: string;
  failures: number;
  unchangedReads: number;
  observedResultChanges: number;
  previousToolUseId: string;
  retryAt: number;
  observation?: ToolLoopObservation;
}

interface ToolLoopObservation {
  toolName: string;
  kind:
    | 'failure'
    | 'bookkeeping'
    | 'new_evidence'
    | 'unchanged_evidence'
    | 'uncomparable'
    | 'deferred';
  targetRelation: 'registered' | 'not_registered' | 'unknown' | 'unscoped';
  errorCode?: string;
}

export interface ToolLoopDecision {
  result: ToolExecutionResult;
  diagnostic?: ToolLoopDiagnostic;
}

/** Per-run, bounded evidence. Successful result changes are observations, not task completion. */
export class ToolLoopGuard {
  private readonly salt = randomUUID();
  private readonly entries = new Map<string, Observation>();
  private progress = 0;
  private readEpoch = 0;
  private noProgressCalls = 0;
  private diagnosedAt?: number;
  private readonly observedOutcomes = new Set<string>();
  private taskSnapshot?: string;
  private taskTargets = new Set<string>();
  private lastObservation?: ToolLoopObservation;

  constructor(private readonly now: () => number = Date.now) {}

  private readonly observationPaths = new Map<
    string,
    'declared-target' | 'operation-target' | 'dependency'
  >();
  private readonly observationAliases = new Map<string, string>();
  private readonly observationEvidence = new Map<string, string>();
  private readonly observations = {
    calls: 0,
    toolInvoked: 0,
    notInvoked: 0,
    activity: { read: 0, write: 0, bookkeeping: 0, other: 0, deferred: 0 },
    evidence: { new: 0, repeated: 0, technicalOnly: 0, unknown: 0, none: 0 },
    relation: { registered: 0, not_registered: 0, unknown: 0, unscoped: 0 },
    targetSources: { 'declared-target': 0, 'operation-target': 0, dependency: 0 },
    failures: {
      capability: 0,
      context: 0,
      permission: 0,
      parameter: 0,
      source_read: 0,
      unknown_receipt: 0,
      business: 0,
      unknown: 0,
    },
    last: undefined as
      | (ToolLoopObservation & {
          targetSources: string[];
          failureClass?: string;
          toolInvoked: boolean;
        })
      | undefined,
  };

  /** Explicit context references are dependencies, never inferred goals. */
  declareObservationDependencies(paths: readonly string[]): void {
    for (const path of paths) this.addObservationPath(path, 'dependency');
  }

  /** Per-run diagnostics; idle resets and progress never clear these counters. */
  getObservations() {
    const value = this.observations;
    return {
      ...value,
      activity: { ...value.activity },
      evidence: { ...value.evidence },
      relation: { ...value.relation },
      targetSources: { ...value.targetSources },
      relationMeaning:
        'registered matches an explicit target, operation target or dependency; unmatched is not semantic irrelevance',
      failures: { ...value.failures },
      ...(value.last
        ? { last: { ...value.last, targetSources: [...value.last.targetSources] } }
        : {}),
    };
  }

  /** Actual file activity provides operation targets without diagnostic filesystem I/O. */
  recordWorkspaceEvent(event: AgentStreamEvent): void {
    if (
      event.type === 'file_write_applied' ||
      event.type === 'file_edit_applied' ||
      (event.type === 'file_delete_applied' && !event.isDirectory)
    ) {
      this.addObservationPath(event.filePath, 'operation-target');
    } else if (event.type === 'file_move_applied' && !event.sourceIsDirectory) {
      this.addObservationPath(event.sourcePath, 'operation-target');
      this.addObservationPath(event.destinationPath, 'operation-target');
    } else if (event.type === 'subagent_event') this.recordWorkspaceEvent(event.event);
  }

  /** Passive only: no reads, goal inference, permission changes or progress-counter resets. */
  recordObservation(
    call: RuntimeToolCall,
    result: ToolExecutionResult,
    tool?: Pick<RuntimeTool, 'effects'>,
    context: { toolInvoked: boolean; deferred?: boolean; reason?: 'unavailable' | 'input' } = {
      toolInvoked: true,
    },
  ): ToolLoopObservation {
    const receipt = observationObject(result.data ?? result.content);
    const input = observationObject(call.input);
    const file = observationObject(receipt?.file);
    const ref = observationObject(receipt?.ref);
    const persistence = observationObject(receipt?.persistence);
    const strings = (values: unknown[]) =>
      values.filter((value): value is string => typeof value === 'string');
    const returnedPaths = strings([receipt?.filePath, file?.path, ref?.path]);
    const returnedIds = strings([
      file?.id,
      ref?.fileId,
      persistence?.fileId,
      persistence?.remoteId,
    ]);
    const inputIds = strings([input?.fileId]);
    const inputPaths = strings([input?.file_path, input?.path]);
    const success =
      !result.isError &&
      !result.errorCode &&
      receipt?.ok !== false &&
      !receipt?.failurePhase &&
      !context.deferred;
    const authoritative = success && (returnedPaths.length > 0 || returnedIds.length > 0);
    // A native ID may take precedence over an ignored path argument; never mix those identities.
    const paths = authoritative ? returnedPaths : inputIds.length ? [] : inputPaths;
    const ids = authoritative ? returnedIds : inputIds;
    const observed = [...paths, ...ids];
    if (authoritative) {
      const known = observed
        .map((identity) => this.observationAliases.get(identity) ?? observationPathKey(identity))
        .find((identity) => this.observationPaths.has(identity));
      if (known) {
        for (const identity of observed) this.observationAliases.set(identity, known);
      }
    }
    return this.captureObservation(
      call,
      result,
      tool,
      { ...context, objectPathKnown: paths.length > 0 },
      observed,
    );
  }

  /** Admission failures have no trusted target resolution and do not add idle calls. */
  recordRejectedObservation(
    call: RuntimeToolCall,
    result: ToolExecutionResult,
    reason: 'unavailable' | 'input',
  ): ToolLoopObservation {
    return this.captureObservation(call, result, undefined, { toolInvoked: false, reason }, []);
  }

  private addObservationPath(
    path: string,
    source: 'declared-target' | 'operation-target' | 'dependency',
  ): void {
    if (
      source === 'operation-target'
        ? typeof path !== 'string' || !path.length
        : !exactObservationPath(path)
    )
      return;
    const key = observationPathKey(path);
    const previous = this.observationPaths.get(key);
    const priority = { 'declared-target': 3, 'operation-target': 2, dependency: 1 };
    if (!previous || priority[source] > priority[previous]) this.observationPaths.set(key, source);
    if (this.observationPaths.size > MAX_ENTRIES)
      this.observationPaths.delete(this.observationPaths.keys().next().value!);
  }

  private captureObservation(
    call: RuntimeToolCall,
    result: ToolExecutionResult,
    tool: Pick<RuntimeTool, 'effects'> | undefined,
    context: {
      toolInvoked: boolean;
      deferred?: boolean;
      reason?: 'unavailable' | 'input';
      objectPathKnown?: boolean;
    },
    identities: string[],
  ): ToolLoopObservation {
    const receipt = observationObject(result.data ?? result.content);
    const sources = [
      ...new Set(
        identities.flatMap((identity) => {
          const source = this.observationPaths.get(
            this.observationAliases.get(identity) ?? observationPathKey(identity),
          );
          return source ? [source] : [];
        }),
      ),
    ];
    const relation = !this.observationPaths.size
      ? 'unscoped'
      : sources.length
        ? 'registered'
        : context.objectPathKnown
          ? 'not_registered'
          : 'unknown';
    const failed = Boolean(
      result.isError || result.errorCode || receipt?.ok === false || receipt?.failurePhase,
    );
    const kind =
      call.name === 'TodoWrite'
        ? 'bookkeeping'
        : context.deferred
          ? 'deferred'
          : failed
            ? 'failure'
            : 'new_evidence';
    const observation: ToolLoopObservation = {
      toolName: call.name,
      kind,
      targetRelation: relation,
      ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    };
    const stats = this.observations;
    stats.calls++;
    if (context.toolInvoked) stats.toolInvoked++;
    else stats.notInvoked++;
    stats.activity[
      context.deferred
        ? 'deferred'
        : call.name === 'TodoWrite'
          ? 'bookkeeping'
          : isReadOnly(tool, call.input)
            ? 'read'
            : tool?.effects?.workspace === 'write' || tool?.effects?.external === 'write'
              ? 'write'
              : 'other'
    ]++;
    stats.relation[relation]++;
    for (const source of sources) stats.targetSources[source]++;
    let failureClass: keyof typeof stats.failures | undefined;
    if (failed && !context.deferred) {
      failureClass = observationFailure(result.errorCode, receipt, context.reason);
      stats.failures[failureClass]++;
    }
    if (failed || context.deferred || call.name === 'TodoWrite') stats.evidence.none++;
    else {
      const semantic = this.semanticIdentity([
        call.name,
        toolProgressEvidence(call.name, result.data ?? result.content),
      ]);
      const raw = this.identity(result.data ?? result.content);
      if (!semantic || !raw) {
        stats.evidence.unknown++;
        observation.kind = 'uncomparable';
      } else {
        const previous = this.observationEvidence.get(semantic);
        if (!previous) stats.evidence.new++;
        else {
          observation.kind = 'unchanged_evidence';
          if (
            previous !== raw &&
            (call.name === 'ToolSearch' || call.name === 'mcp__locode_file__problems')
          )
            stats.evidence.technicalOnly++;
          else stats.evidence.repeated++;
        }
        this.observationEvidence.set(semantic, raw);
        if (this.observationEvidence.size > MAX_ENTRIES)
          this.observationEvidence.delete(this.observationEvidence.keys().next().value!);
      }
    }
    while (this.observationAliases.size > MAX_ENTRIES * 2)
      this.observationAliases.delete(this.observationAliases.keys().next().value!);
    stats.last = {
      ...observation,
      targetSources: sources,
      ...(failureClass ? { failureClass } : {}),
      toolInvoked: context.toolInvoked,
    };
    return observation;
  }

  /** Runtime-owned evidence only; todo text and observation times are not work progress. */
  observeTaskProgress(batch: BatchProgress | undefined): void {
    this.taskTargets = new Set(
      batch?.items.flatMap((item) => [item.path, ...(item.dependencies ?? [])]),
    );
    if (!batch) return;
    for (const item of batch.items) {
      this.addObservationPath(item.path, 'declared-target');
      this.declareObservationDependencies(item.dependencies ?? []);
    }
    const snapshot = this.semanticIdentity(
      batch.items.map((item) => ({
        path: item.path,
        expected: item.expected,
        fingerprint: item.verification?.fingerprint,
        identity: item.verification?.identity,
        saved: item.verification?.saved,
        valid: item.verification?.valid,
        checksPassed: item.verification?.checksPassed,
        dependencies: item.verification?.dependencies,
      })),
    );
    if (!snapshot) return;
    if (this.taskSnapshot && snapshot !== this.taskSnapshot) this.markProgress();
    this.taskSnapshot = snapshot;
  }

  /** Called between model turns, never while a host operation is still unresolved. */
  continuation():
    | { action: 'diagnose' | 'stalled'; callsWithoutProgress: number; message: string }
    | undefined {
    if (this.noProgressCalls < DIAGNOSE_AFTER) return;
    if (this.diagnosedAt === undefined) {
      this.diagnosedAt = this.noProgressCalls;
      return {
        action: 'diagnose',
        callsWithoutProgress: this.noProgressCalls,
        message:
          'Runtime loop check: recent tool calls produced no new substantive evidence or artifact progress. Use retained results to diagnose the cause once, change to a concrete independent ready task, or state one precise blocker. Repeating reads, validation, todo updates or changing arguments alone is not progress. Never retry an uncertain write; read its original receipt and preserve unfinished work.' +
          this.observationSummary(),
      };
    }
    if (this.noProgressCalls - this.diagnosedAt < DIAGNOSIS_ALLOWANCE) return;
    return {
      action: 'stalled',
      callsWithoutProgress: this.noProgressCalls,
      message:
        'Task stalled: tool calls continued without substantive progress after a bounded diagnosis opportunity. Work remains incomplete; retained evidence and original uncertain operations are preserved. No write was retried automatically. Review the blocker or provide new information before continuing.' +
        this.observationSummary(),
    };
  }

  /** New user instructions or an actively running child must not inherit an idle-call deadline. */
  resetContinuation(): void {
    this.noProgressCalls = 0;
    this.diagnosedAt = undefined;
  }

  private markProgress(): void {
    this.resetContinuation();
  }

  private targetRelation(path: unknown): ToolLoopObservation['targetRelation'] {
    if (!this.taskTargets.size) return 'unscoped';
    if (typeof path !== 'string') return 'unknown';
    return this.taskTargets.has(path) ? 'registered' : 'not_registered';
  }

  private observationSummary(): string {
    const observation = this.lastObservation;
    return observation
      ? ` Last observation: ${observation.toolName}, ${observation.kind}, target=${observation.targetRelation}${observation.errorCode ? `, code=${observation.errorCode}` : ''}. Target relation is diagnostic only; an unregistered source may be a legitimate dependency.`
      : '';
  }

  private observe(call: RuntimeToolCall, result: ToolExecutionResult): void {
    this.noProgressCalls += 1;
    const input = call.input as { path?: unknown } | null;
    this.lastObservation = {
      toolName: call.name,
      kind: call.name === 'TodoWrite' ? 'bookkeeping' : 'failure',
      targetRelation: this.targetRelation(input?.path),
      ...(result.errorCode ? { errorCode: result.errorCode } : {}),
    };
    if (
      call.name === 'TodoWrite' ||
      result.isError ||
      result.errorCode ||
      (result.data &&
        typeof result.data === 'object' &&
        'ok' in result.data &&
        result.data.ok === false)
    )
      return;
    let evidence = result.data ?? result.content;
    if (typeof evidence === 'string') {
      try {
        evidence = JSON.parse(evidence);
      } catch {
        /* Plain successful text is evidence too. */
      }
    }
    const receipt =
      evidence && typeof evidence === 'object' && !Array.isArray(evidence)
        ? (evidence as Record<string, unknown>)
        : undefined;
    if (receipt?.file && typeof receipt.file === 'object')
      this.lastObservation.targetRelation = this.targetRelation(
        (receipt.file as { path?: unknown }).path,
      );
    if (
      call.name === 'mcp__locode_artifact__commit' &&
      receipt?.status === 'completed' &&
      Array.isArray(receipt.committed) &&
      receipt.committed.every((item) => item && typeof item === 'object' && !Array.isArray(item))
    ) {
      // Native workspace receipts prove dispatch, not changed artifact content.
      evidence = {
        status: receipt.status,
        committed: receipt.committed.map((item) => {
          const artifact = { ...(item as Record<string, unknown>) };
          delete artifact.result;
          return artifact;
        }),
      };
    } else if (
      call.name === 'mcp__locode_artifact__diff' &&
      Array.isArray(evidence) &&
      evidence.every(
        (item) =>
          item &&
          typeof item === 'object' &&
          item.snapshot &&
          typeof item.snapshot.proposedDigest === 'string',
      )
    ) {
      // The base may acquire native save stamps while the proposal stays unchanged.
      evidence = evidence.map((item) => ({
        artifactIndex: item.artifactIndex,
        fileType: item.fileType,
        fileId: item.fileId,
        name: item.name,
        path: item.path,
        operation: item.operation,
        changed: item.changed,
        baseReadback: item.baseReadback,
        snapshot: { proposedDigest: item.snapshot.proposedDigest },
        changePage:
          Array.isArray(item.changes) && item.changes.length > 0
            ? { offset: item.changePage?.offset, limit: item.changePage?.limit }
            : undefined,
      }));
    }
    const outcome = this.semanticIdentity(toolProgressEvidence(call.name, evidence));
    // Unknown/oversized results cannot establish equality; preserve the existing conservative boundary.
    if (!outcome) {
      this.lastObservation.kind = 'uncomparable';
      this.resetContinuation();
      return;
    }
    if (!this.observedOutcomes.has(outcome)) {
      this.lastObservation.kind = 'new_evidence';
      this.observedOutcomes.add(outcome);
      if (this.observedOutcomes.size > MAX_ENTRIES * 8)
        this.observedOutcomes.delete(this.observedOutcomes.values().next().value!);
      this.markProgress();
    } else this.lastObservation.kind = 'unchanged_evidence';
  }

  private semanticIdentity(value: unknown): string | undefined {
    return this.identity(value, true);
  }

  private failureEvidence(value: unknown): unknown {
    try {
      if (typeof value === 'string' && value.length <= MAX_IDENTITY_CHARS)
        value = JSON.parse(value);
      if (
        value &&
        typeof value === 'object' &&
        !Array.isArray(value) &&
        (Object.getPrototypeOf(value) === Object.prototype || Object.getPrototypeOf(value) === null)
      ) {
        const receipt = value as Record<string, unknown>;
        if (
          typeof receipt.executionAttempted === 'boolean' &&
          typeof receipt.failurePhase === 'string' &&
          ['input-validation', 'contract-read', 'execution'].includes(receipt.failurePhase)
        ) {
          // Only the runtime envelope owns timing; nested business durations remain evidence.
          const evidence = { ...receipt };
          delete evidence.duration;
          return evidence;
        }
      }
    } catch {
      /* Plain text and unidentifiable values retain their existing conservative comparison. */
    }
    return value;
  }

  before(call: RuntimeToolCall, tool?: Pick<RuntimeTool, 'effects'>): ToolLoopDecision | undefined {
    this.prune();
    const key = this.identity([call.name, call.input]);
    const entry = key && this.entries.get(key);
    const readOnly = isReadOnly(tool, call.input);
    if (
      !entry ||
      (readOnly && entry.readEpoch !== this.readEpoch) ||
      (!entry.failure && (!readOnly || !entry.unchangedReads)) ||
      entry.progress !== this.progress ||
      entry.retryAt <= this.now()
    ) {
      return undefined;
    }
    this.noProgressCalls += 1;
    this.lastObservation = {
      toolName: call.name,
      kind: 'deferred',
      targetRelation: this.targetRelation((call.input as { path?: unknown } | null)?.path),
    };
    return {
      result: {
        isError: true,
        errorCode: entry.failure ? 'TOOL_RETRY_BACKOFF' : 'TOOL_READ_BACKOFF',
        content: this.guidance(entry, true),
      },
      diagnostic: this.diagnostic(key, entry, 'deferred'),
    };
  }

  after(
    call: RuntimeToolCall,
    result: ToolExecutionResult,
    tool?: Pick<RuntimeTool, 'effects'>,
  ): ToolLoopDecision {
    this.prune();
    this.observe(call, result);
    const readOnly = isReadOnly(tool, call.input);
    // Even failed/uncertain writes may have changed state. Never suppress their readback.
    if (
      !readOnly &&
      (!tool?.effects || tool.effects.workspace === 'write' || tool.effects.external === 'write')
    ) {
      this.readEpoch += 1;
    }
    const key = this.identity([call.name, call.input]);
    let failed: unknown;
    try {
      failed =
        result.isError ||
        (result.data &&
          typeof result.data === 'object' &&
          'ok' in result.data &&
          result.data.ok === false);
    } catch {
      return { result };
    }
    const outcome = this.semanticIdentity([
      result.errorCode ?? null,
      failed
        ? this.failureEvidence(result.content)
        : toolProgressEvidence(call.name, result.data ?? result.content),
      failed ? this.failureEvidence(result.data ?? null) : null,
    ]);
    // Non-JSON or oversized values have no reliable bounded identity; never guess equivalence.
    if (!key || !outcome) return { result };
    const previous = this.entries.get(key);
    if (!failed) {
      if (previous?.success && previous.success !== outcome) this.progress += 1;
      const sameRead =
        readOnly &&
        previous?.success === outcome &&
        !previous.failure &&
        previous.progress === this.progress &&
        previous.readEpoch === this.readEpoch;
      const unchangedReads = readOnly ? (sameRead ? (previous.unchangedReads ?? 0) : 0) + 1 : 0;
      const entry: Observation = {
        seenAt: this.now(),
        success: outcome,
        failures: 0,
        unchangedReads,
        readEpoch: this.readEpoch,
        progress: this.progress,
        retryAt: unchangedReads >= UNCHANGED_READ_LIMIT ? this.now() + RETRY_DELAY_MS : 0,
        lastToolUseId: call.id,
      };
      this.put(key, entry);
      return entry.retryAt
        ? {
            result: {
              ...result,
              // This call really read. Keep its complete evidence; later deferrals never replay it.
              modelVisibleContent: `${this.guidance(entry, false)}\n${result.modelVisibleContent ?? result.content}`,
            },
            diagnostic: this.diagnostic(key, entry, 'detected'),
          }
        : { result };
    }
    const same =
      previous?.failure === outcome &&
      previous.progress === this.progress &&
      (!readOnly || previous.readEpoch === this.readEpoch);
    const entry: Observation = {
      seenAt: this.now(),
      success: previous?.success,
      failure: outcome,
      failures: same ? previous.failures + 1 : 1,
      // Read failures describe the state before a mutation; write failures must retain backoff.
      readEpoch: readOnly ? this.readEpoch : undefined,
      progress: this.progress,
      retryAt: 0,
      lastToolUseId: call.id,
    };
    if (entry.failures >= FAILURE_LIMIT) entry.retryAt = this.now() + RETRY_DELAY_MS;
    this.put(key, entry);
    if (!entry.retryAt) return { result };
    return {
      result: {
        ...result,
        // Keep original evidence for UI/transcripts, but do not repeatedly inject a long error.
        modelVisibleContent: `${this.guidance(entry, false)}\nLast error: ${result.content.slice(0, 300)}`,
        fullResult: result.fullResult ?? result.content,
      },
      diagnostic: this.diagnostic(key, entry, 'detected'),
    };
  }

  private guidance(entry: Observation, deferred: boolean): string {
    if (!entry.failure) {
      return [
        deferred
          ? 'Tool was NOT executed; no fresh read evidence was obtained.'
          : 'Repeated unchanged read detected.',
        `${entry.unchangedReads} actual read-only calls with identical normalized arguments and result. Last actual read: ${entry.lastToolUseId}.`,
        `Identical reads are deferred until ${new Date(entry.retryAt).toISOString()}, an observed result change, or a mutation attempt.`,
        'Use the retained evidence or continue independent work. Do not treat unchanged data or this deferral as task completion. Read again after cooldown when fresh evidence is needed.',
      ].join(' ');
    }
    return [
      deferred ? 'Tool was NOT executed.' : 'Repeated tool failure detected.',
      `${entry.failures} actual failures with identical normalized arguments and error; no changed successful result observed.`,
      `Last actual attempt: ${entry.lastToolUseId}. Identical retries are deferred until ${new Date(entry.retryAt).toISOString()}, a changed successful read/result${entry.readEpoch === undefined ? '' : ', or a mutation attempt before a fresh read'}.`,
      'Diagnose the cause, change the request, or continue independent work. For uncertain writes, read back before retrying. Keep this item incomplete; do not claim it was repaired.',
    ].join(' ');
  }

  private diagnostic(
    key: string,
    entry: Observation,
    action: ToolLoopDiagnostic['action'],
  ): ToolLoopDiagnostic {
    return {
      action,
      kind: entry.failure ? 'failure' : 'unchanged_read',
      inputFingerprint: key,
      resultFingerprint: (entry.failure ?? entry.success)!,
      failures: entry.failures,
      unchangedReads: entry.unchangedReads ?? 0,
      observedResultChanges: this.progress,
      previousToolUseId: entry.lastToolUseId,
      retryAt: entry.retryAt,
      ...(this.lastObservation ? { observation: { ...this.lastObservation } } : {}),
    };
  }

  private identity(value: unknown, semantic = false): string | undefined {
    let remaining = MAX_IDENTITY_CHARS;
    const ancestors = new Set<object>();
    const normalize = (item: unknown, depth: number): string => {
      if (depth > 64 || remaining < 0) throw new Error('identity budget');
      let result: string;
      if (
        item === null ||
        typeof item === 'boolean' ||
        (typeof item === 'number' && Number.isFinite(item))
      ) {
        result = JSON.stringify(item);
      } else if (typeof item === 'string') {
        if (item.length > remaining) throw new Error('identity budget');
        result = JSON.stringify(item);
      } else if (typeof item === 'object' && item && !ancestors.has(item)) {
        if (
          !Array.isArray(item) &&
          Object.getPrototypeOf(item) !== Object.prototype &&
          Object.getPrototypeOf(item) !== null
        ) {
          throw new Error('non-JSON identity');
        }
        ancestors.add(item);
        if (Array.isArray(item) && Object.keys(item).length !== item.length) {
          throw new Error('non-JSON array');
        }
        result = Array.isArray(item)
          ? `[${item.map((value) => normalize(value, depth + 1)).join(',')}]`
          : `{${Object.keys(item)
              .filter(
                (key) =>
                  !semantic ||
                  (!VOLATILE_KEYS.has(key) && (item as Record<string, unknown>)[key] !== undefined),
              )
              .sort()
              .map(
                (key) =>
                  `${normalize(key, depth + 1)}:${normalize((item as Record<string, unknown>)[key], depth + 1)}`,
              )
              .join(',')}}`;
        ancestors.delete(item);
      } else {
        throw new Error('non-JSON identity');
      }
      remaining -= result.length;
      if (remaining < 0) throw new Error('identity budget');
      return result;
    };
    try {
      return toolCallDiagnosticHash(`${this.salt}:${normalize(value, 0)}`);
    } catch {
      return undefined;
    }
  }

  private put(key: string, entry: Observation): void {
    this.entries.delete(key);
    this.entries.set(key, entry);
    if (this.entries.size > MAX_ENTRIES) this.entries.delete(this.entries.keys().next().value!);
  }

  private prune(): void {
    const cutoff = this.now() - WINDOW_MS;
    for (const [key, entry] of this.entries) if (entry.seenAt <= cutoff) this.entries.delete(key);
  }
}

/** Compare substantive evidence without changing the original tool receipt. */
function toolProgressEvidence(name: string, value: unknown): unknown {
  if (name !== 'ToolSearch' && name !== 'mcp__locode_file__problems') return value;
  let evidence = value;
  if (typeof evidence === 'string') {
    try {
      evidence = JSON.parse(evidence);
    } catch {
      return value;
    }
  }
  if (!evidence || typeof evidence !== 'object' || Array.isArray(evidence)) return value;
  const report = evidence as Record<string, unknown>;
  if (name === 'ToolSearch') {
    // Caller wording is echoed by discovery; only capability results establish progress.
    const content = { ...report };
    delete content.query;
    return content;
  }
  // Report identity protects paging, but navigation alone is not task evidence.
  const file = report.file as Record<string, unknown> | undefined;
  if (
    !file ||
    typeof file.id !== 'string' ||
    typeof file.path !== 'string' ||
    typeof file.type !== 'string' ||
    !Array.isArray(report.issues) ||
    !['ready', 'checking', 'incomplete', 'failed', 'stale'].includes(String(report.status)) ||
    !['working', 'saved'].includes(String(report.source)) ||
    typeof report.reportVersion !== 'string' ||
    !Number.isSafeInteger(report.offset) ||
    typeof report.complete !== 'boolean' ||
    typeof report.hasMore !== 'boolean'
  )
    return value;
  const content = { ...report };
  delete content.reportVersion;
  delete content.opened;
  delete content.activated;
  delete content.nextOffset;
  if (!report.issues.length) delete content.offset;
  return content;
}

function isReadOnly(tool: Pick<RuntimeTool, 'effects'> | undefined, input: unknown): boolean {
  const effects = tool?.effects;
  try {
    if (effects?.observationOnly?.(input) === true) return true;
  } catch {
    return false;
  }
  return (
    !!effects &&
    effects.workspace !== 'write' &&
    effects.external !== 'write' &&
    (effects.workspace === 'read' || effects.external === 'read')
  );
}

function observationObject(value: unknown): Record<string, unknown> | undefined {
  if (typeof value === 'string' && value.length <= MAX_IDENTITY_CHARS) {
    try {
      value = JSON.parse(value);
    } catch {
      return;
    }
  }
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function exactObservationPath(path: unknown): path is string {
  return (
    typeof path === 'string' &&
    path.length > 0 &&
    !/[*?[\]{}]/.test(path) &&
    !path.endsWith('/') &&
    !path.endsWith('\\')
  );
}

function observationFailure(
  code: string | undefined,
  receipt: Record<string, unknown> | undefined,
  reason?: 'unavailable' | 'input',
) {
  if (
    reason === 'unavailable' ||
    ['FILE_PROBLEMS_UNAVAILABLE', 'AGENT_WORKSPACE_CAS_UNAVAILABLE'].includes(code ?? '')
  )
    return 'capability';
  if (
    reason === 'input' ||
    ['TOOL_INPUT_SCHEMA_INVALID', 'FILE_PROBLEMS_INPUT_INVALID'].includes(code ?? '') ||
    receipt?.failurePhase === 'input-validation'
  )
    return 'parameter';
  if (
    ['PERMISSION_DENIED', 'TOOL_PERMISSION_DENIED', 'AGENT_WRITE_SCOPE_VIOLATION'].includes(
      code ?? '',
    ) ||
    receipt?.failureKind === 'permission'
  )
    return 'permission';
  if (['FILE_PROBLEMS_NOT_FOUND', 'WORKSPACE_FILE_NOT_FOUND'].includes(code ?? ''))
    return 'context';
  if (code === 'FILE_PROBLEMS_READ_FAILED' || receipt?.failurePhase === 'contract-read')
    return 'source_read';
  const error = observationObject(receipt?.error);
  const write = observationObject(error?.result);
  if (
    code === 'WORKSPACE_COMMIT_UNCERTAIN' ||
    code === 'FLOW_CONTEXT_WRITE_UNVERIFIED' ||
    (error?.outcome === 'unknown' &&
      error.recovery === 'read-before-retry' &&
      typeof error.operationId === 'string') ||
    (write?.writeAttempted === true &&
      write.readback === false &&
      error?.recovery === 'read-native-context-without-replay') ||
    (receipt?.status === 'unknown' &&
      receipt.stageState === 'uncertain' &&
      typeof receipt.operationId === 'string' &&
      receipt.nextAction === 'read-original-receipt')
  )
    return 'unknown_receipt';
  if (receipt?.failureKind === 'business') return 'business';
  return 'unknown';
}

function observationPathKey(path: string): string {
  const key = path.replaceAll('\\', '/').replace(/\/+$/, '');
  return /^[A-Za-z]:\//.test(key) ? key.toLowerCase() : key;
}
