import type { RuntimeToolCall } from '../protocol/tools.js';
import type { RuntimeTool, ToolExecutionResult } from '../tools/types.js';
import { toolCallDiagnosticHash } from '../adapters/modelErrors.js';
import { randomUUID } from './ids.js';

const FAILURE_LIMIT = 3;
const UNCHANGED_READ_LIMIT = 5;
const RETRY_DELAY_MS = 30_000;
const WINDOW_MS = 300_000;
const MAX_ENTRIES = 128;
const MAX_IDENTITY_CHARS = 262_144;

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

  constructor(private readonly now: () => number = Date.now) {}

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
    const readOnly = isReadOnly(tool, call.input);
    // Even failed/uncertain writes may have changed state. Never suppress their readback.
    if (
      !readOnly &&
      (!tool?.effects || tool.effects.workspace === 'write' || tool.effects.external === 'write')
    ) {
      this.readEpoch += 1;
    }
    const key = this.identity([call.name, call.input]);
    const outcome = this.identity([result.errorCode ?? null, result.content, result.data ?? null]);
    // Non-JSON or oversized values have no reliable bounded identity; never guess equivalence.
    if (!key || !outcome) return { result };
    const previous = this.entries.get(key);
    const failed =
      result.isError ||
      (result.data &&
        typeof result.data === 'object' &&
        'ok' in result.data &&
        result.data.ok === false);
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
    };
  }

  private identity(value: unknown): string | undefined {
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
