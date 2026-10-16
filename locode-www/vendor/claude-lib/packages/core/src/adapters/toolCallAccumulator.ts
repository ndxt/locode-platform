import {
  MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
  StructuredModelError,
  createToolCallAssemblyDiagnostics,
  type ToolCallAssemblyConflictType,
  type ToolCallAssemblyDiagnostics,
} from './modelErrors.js';

export type ToolCallInputMode = 'append' | 'snapshot';
export type ToolCallInputSource = 'delta' | 'message' | 'root' | 'legacy';

export interface ToolCallFragment {
  index?: number;
  id?: string;
  name?: string;
  inputText?: string;
  inputMode?: ToolCallInputMode;
  source?: ToolCallInputSource;
}

export interface AssembledToolCall {
  readonly ordinal: number;
  index?: number;
  id?: string;
  name?: string;
  inputText: string;
  sourceCounts: Partial<Record<ToolCallInputSource, number>>;
  deltaCount: number;
  snapshotCount: number;
  duplicateCount: number;
}

type AssemblyConflict = {
  entry: AssembledToolCall;
  type: ToolCallAssemblyConflictType;
};

export class ToolCallAssemblyError extends StructuredModelError {
  readonly assemblyDiagnostics: ToolCallAssemblyDiagnostics;

  constructor(diagnostics: ToolCallAssemblyDiagnostics) {
    super({
      code: MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
      message: diagnostics.toolName
        ? `Model returned inconsistent streamed arguments for tool "${diagnostics.toolName}".`
        : 'Model returned inconsistent streamed tool-call arguments.',
      source: 'protocol',
      retryable: true,
      details: {
        ...diagnostics,
        primaryErrorCode: MODEL_TOOL_CALL_ASSEMBLY_CONFLICT_CODE,
      },
    });
    this.name = 'ToolCallAssemblyError';
    this.assemblyDiagnostics = diagnostics;
  }
}

/**
 * Canonical, provider-neutral tool-call stream assembler.
 *
 * Call ids are the primary identity and stream indexes are aliases. Append
 * fragments extend the current input; message/root snapshots replace or
 * complete a compatible prefix. Conflicts are retained until the caller
 * reaches a non-output-limit terminal, so a truncated turn can be routed to
 * output-limit recovery without attempting to parse or execute partial input.
 */
export class ToolCallAccumulator {
  private readonly calls: AssembledToolCall[] = [];
  private readonly byId = new Map<string, AssembledToolCall>();
  private readonly byIndex = new Map<number, AssembledToolCall>();
  private nextOrdinal = 0;
  private conflict?: AssemblyConflict;

  get size(): number {
    return this.calls.length;
  }

  add(fragment: ToolCallFragment): AssembledToolCall {
    const normalizedIndex = normalizeIndex(fragment.index);
    const normalizedId = nonEmpty(fragment.id);
    const normalizedName = nonEmpty(fragment.name);
    const byId = normalizedId ? this.byId.get(normalizedId) : undefined;
    const byIndex = normalizedIndex === undefined ? undefined : this.byIndex.get(normalizedIndex);

    let entry: AssembledToolCall;
    if (normalizedId === undefined && normalizedIndex === undefined) {
      entry = this.createEntry(undefined);
      // A fragment without either identity field is executable only when it is
      // the sole logical call in the turn. Never guess that it belongs to an
      // already-seen call (or that a later anonymous fragment belongs here).
      if (this.calls.length > 1) {
        this.recordConflict(entry, 'tool_call_identity_missing');
      }
    } else if (byId && byIndex && byId !== byIndex) {
      entry = this.mergeEntries(byId, byIndex);
    } else {
      const identifiedEntry = byId ?? byIndex;
      const anonymousEntries = this.calls.filter(
        (candidate) => candidate.id === undefined && candidate.index === undefined,
      );
      const anonymousEntry = anonymousEntries.length === 1 ? anonymousEntries[0] : undefined;
      const exactAnonymousSnapshot =
        anonymousEntry && isExactIdentifiedSnapshot(anonymousEntry, fragment, normalizedName)
          ? anonymousEntry
          : undefined;

      if (exactAnonymousSnapshot) {
        // Some OpenAI-compatible providers emit a complete anonymous snapshot
        // before repeating that exact snapshot with id/index at the terminal.
        // Exact name+payload equality is the only safe bridge; it is a replay,
        // not a second logical call.
        entry = identifiedEntry
          ? identifiedEntry === exactAnonymousSnapshot
            ? identifiedEntry
            : this.mergeEntries(identifiedEntry, exactAnonymousSnapshot)
          : exactAnonymousSnapshot;
      } else {
        entry = identifiedEntry ?? this.createEntry(normalizedIndex);
        if (anonymousEntries.length > 0) {
          // An anonymous call and an identified call cannot otherwise be
          // correlated safely. Keep the evidence for diagnostics, but ensure
          // assertConsistent prevents either candidate from executing.
          this.recordConflict(entry, 'tool_call_identity_missing');
        }
      }
    }

    if (normalizedId) {
      if (entry.id && entry.id !== normalizedId) {
        this.recordConflict(entry, 'tool_call_id_mismatch');
      } else {
        entry.id = normalizedId;
      }
      this.byId.set(normalizedId, entry);
    }
    if (normalizedIndex !== undefined) {
      if (entry.index !== undefined && entry.index !== normalizedIndex) {
        this.recordConflict(entry, 'tool_call_index_mismatch');
      } else {
        entry.index = normalizedIndex;
      }
      this.byIndex.set(normalizedIndex, entry);
    }

    if (normalizedName) {
      if (entry.name && entry.name !== normalizedName) {
        this.recordConflict(entry, 'tool_call_name_mismatch');
      } else {
        entry.name = normalizedName;
      }
    }

    if (fragment.inputText !== undefined) {
      this.recordInput(entry, {
        text: fragment.inputText,
        mode: fragment.inputMode ?? 'append',
        source: fragment.source ?? 'legacy',
      });
    }
    return entry;
  }

  values(): AssembledToolCall[] {
    return [...this.calls].sort(
      (left, right) => (left.index ?? left.ordinal) - (right.index ?? right.ordinal),
    );
  }

  diagnosticsFor(
    entry: AssembledToolCall,
    options: {
      conflictType?: ToolCallAssemblyConflictType;
      jsonError?: unknown;
      stopReason?: string | null;
      outputLimit?: boolean;
      inputUnavailable?: boolean;
    } = {},
  ): ToolCallAssemblyDiagnostics {
    return createToolCallAssemblyDiagnostics({
      ...(entry.name ? { toolName: entry.name } : {}),
      ...(entry.id ? { toolCallId: entry.id } : {}),
      ...(entry.index === undefined ? {} : { index: entry.index }),
      argumentsText: entry.inputText,
      sourceCounts: entry.sourceCounts,
      deltaCount: entry.deltaCount,
      snapshotCount: entry.snapshotCount,
      duplicateCount: entry.duplicateCount,
      ...(options.conflictType ? { conflictType: options.conflictType } : {}),
      ...(options.jsonError === undefined ? {} : { jsonError: options.jsonError }),
      ...(options.stopReason == null ? {} : { stopReason: options.stopReason }),
      ...(options.outputLimit === undefined ? {} : { outputLimit: options.outputLimit }),
      ...(options.inputUnavailable === undefined
        ? {}
        : { inputUnavailable: options.inputUnavailable }),
    });
  }

  firstConflictDiagnostics(
    options: { stopReason?: string | null; outputLimit?: boolean } = {},
  ): ToolCallAssemblyDiagnostics | undefined {
    if (!this.conflict) return undefined;
    return this.diagnosticsFor(this.conflict.entry, {
      conflictType: this.conflict.type,
      ...options,
    });
  }

  assertConsistent(options: { stopReason?: string | null; outputLimit?: boolean } = {}): void {
    if (options.outputLimit) return;
    const diagnostics = this.firstConflictDiagnostics(options);
    if (diagnostics) throw new ToolCallAssemblyError(diagnostics);
  }

  private createEntry(index: number | undefined): AssembledToolCall {
    const entry: AssembledToolCall = {
      ordinal: this.nextOrdinal,
      ...(index === undefined ? {} : { index }),
      inputText: '',
      sourceCounts: {},
      deltaCount: 0,
      snapshotCount: 0,
      duplicateCount: 0,
    };
    this.nextOrdinal += 1;
    this.calls.push(entry);
    if (index !== undefined) this.byIndex.set(index, entry);
    return entry;
  }

  private mergeEntries(left: AssembledToolCall, right: AssembledToolCall): AssembledToolCall {
    // mergeEntries is called with the id-matched entry first and the
    // index-matched alias second. Preserve the call-id entry as canonical.
    const primary = left;
    const secondary = right;
    if (primary.id && secondary.id && primary.id !== secondary.id) {
      this.recordConflict(primary, 'tool_call_id_mismatch');
    }
    if (
      primary.index !== undefined &&
      secondary.index !== undefined &&
      primary.index !== secondary.index
    ) {
      this.recordConflict(primary, 'tool_call_index_mismatch');
    }
    if (primary.name && secondary.name && primary.name !== secondary.name) {
      this.recordConflict(primary, 'tool_call_name_mismatch');
    }
    if (primary.inputText && secondary.inputText) {
      if (primary.inputText === secondary.inputText) {
        primary.duplicateCount += 1;
      } else if (secondary.inputText.startsWith(primary.inputText)) {
        primary.inputText = secondary.inputText;
      } else if (!primary.inputText.startsWith(secondary.inputText)) {
        this.recordConflict(primary, 'tool_call_identity_collision');
      }
    } else if (!primary.inputText) {
      primary.inputText = secondary.inputText;
    }
    if (secondary.id !== undefined) primary.id ??= secondary.id;
    if (secondary.index !== undefined) primary.index ??= secondary.index;
    if (secondary.name !== undefined) primary.name ??= secondary.name;
    primary.deltaCount += secondary.deltaCount;
    primary.snapshotCount += secondary.snapshotCount;
    primary.duplicateCount += secondary.duplicateCount;
    mergeSourceCounts(primary.sourceCounts, secondary.sourceCounts);

    const secondaryIndex = this.calls.indexOf(secondary);
    if (secondaryIndex >= 0) this.calls.splice(secondaryIndex, 1);
    for (const [id, candidate] of this.byId) {
      if (candidate === secondary) this.byId.set(id, primary);
    }
    for (const [index, candidate] of this.byIndex) {
      if (candidate === secondary) this.byIndex.set(index, primary);
    }
    if (secondary.id) this.byId.set(secondary.id, primary);
    if (secondary.index !== undefined) this.byIndex.set(secondary.index, primary);
    if (this.conflict?.entry === secondary) this.conflict.entry = primary;
    return primary;
  }

  private recordInput(
    entry: AssembledToolCall,
    input: { text: string; mode: ToolCallInputMode; source: ToolCallInputSource },
  ): void {
    entry.sourceCounts[input.source] = (entry.sourceCounts[input.source] ?? 0) + 1;
    if (input.mode === 'append') {
      entry.deltaCount += 1;
      entry.inputText += input.text;
      return;
    }

    entry.snapshotCount += 1;
    if (!entry.inputText) {
      entry.inputText = input.text;
      return;
    }
    if (entry.inputText === input.text || entry.inputText.startsWith(input.text)) {
      entry.duplicateCount += 1;
      return;
    }
    if (input.text.startsWith(entry.inputText)) {
      entry.inputText = input.text;
      return;
    }
    this.recordConflict(entry, 'tool_call_snapshot_mismatch');
  }

  private recordConflict(entry: AssembledToolCall, type: ToolCallAssemblyConflictType): void {
    this.conflict ??= { entry, type };
  }
}

function isExactIdentifiedSnapshot(
  entry: AssembledToolCall,
  fragment: ToolCallFragment,
  normalizedName: string | undefined,
): boolean {
  return (
    fragment.inputMode === 'snapshot' &&
    normalizedName !== undefined &&
    entry.name === normalizedName &&
    fragment.inputText !== undefined &&
    entry.inputText === fragment.inputText
  );
}

function normalizeIndex(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value >= 0 ? value : undefined;
}

function nonEmpty(value: string | undefined): string | undefined {
  return typeof value === 'string' && value.length > 0 ? value : undefined;
}

function mergeSourceCounts(
  target: AssembledToolCall['sourceCounts'],
  source: AssembledToolCall['sourceCounts'],
): void {
  for (const key of ['delta', 'message', 'root', 'legacy'] as const) {
    const count = source[key];
    if (count) target[key] = (target[key] ?? 0) + count;
  }
}
