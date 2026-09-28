import type { RuntimeToolCall } from '../protocol/tools.js';
import type { ToolExecutionResult } from '../tools/types.js';
import { toolCallDiagnosticHash } from '../adapters/modelErrors.js';
import { randomUUID } from './ids.js';

const FAILURE_LIMIT = 3;
const RETRY_DELAY_MS = 30_000;
const WINDOW_MS = 300_000;
const MAX_ENTRIES = 128;
const MAX_IDENTITY_CHARS = 262_144;

type Observation = {
  seenAt: number;
  success?: string;
  failure?: string;
  failures: number;
  progress: number;
  retryAt: number;
  lastToolUseId: string;
};

export interface ToolFailureDiagnostic {
  action: 'detected' | 'deferred';
  inputFingerprint: string;
  errorFingerprint: string;
  failures: number;
  observedResultChanges: number;
  previousToolUseId: string;
  retryAt: number;
}

export interface ToolFailureDecision {
  result: ToolExecutionResult;
  diagnostic?: ToolFailureDiagnostic;
}

/** Per-run, bounded evidence. Successful result changes are observations, not task completion. */
export class ToolFailureGuard {
  private readonly salt = randomUUID();
  private readonly entries = new Map<string, Observation>();
  private progress = 0;

  constructor(private readonly now: () => number = Date.now) {}

  before(call: RuntimeToolCall): ToolFailureDecision | undefined {
    this.prune();
    const key = this.identity([call.name, call.input]);
    const entry = key && this.entries.get(key);
    if (
      !entry ||
      !entry.failure ||
      entry.progress !== this.progress ||
      entry.retryAt <= this.now()
    ) {
      return undefined;
    }
    return {
      result: {
        isError: true,
        errorCode: 'TOOL_RETRY_BACKOFF',
        content: this.guidance(entry, true),
      },
      diagnostic: this.diagnostic(key, entry, 'deferred'),
    };
  }

  after(call: RuntimeToolCall, result: ToolExecutionResult): ToolFailureDecision {
    this.prune();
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
      this.put(key, {
        seenAt: this.now(),
        success: outcome,
        failures: 0,
        progress: this.progress,
        retryAt: 0,
        lastToolUseId: call.id,
      });
      return { result };
    }
    const same = previous?.failure === outcome && previous.progress === this.progress;
    const entry: Observation = {
      seenAt: this.now(),
      success: previous?.success,
      failure: outcome,
      failures: same ? previous.failures + 1 : 1,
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
    return [
      deferred ? 'Tool was NOT executed.' : 'Repeated tool failure detected.',
      `${entry.failures} actual failures with identical normalized arguments and error; no changed successful result observed.`,
      `Last actual attempt: ${entry.lastToolUseId}. Identical retries are deferred until ${new Date(entry.retryAt).toISOString()} or a changed successful read/result.`,
      'Diagnose the cause, change the request, or continue independent work. For uncertain writes, read back before retrying. Keep this item incomplete; do not claim it was repaired.',
    ].join(' ');
  }

  private diagnostic(
    key: string,
    entry: Observation,
    action: ToolFailureDiagnostic['action'],
  ): ToolFailureDiagnostic {
    return {
      action,
      inputFingerprint: key,
      errorFingerprint: entry.failure!,
      failures: entry.failures,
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
