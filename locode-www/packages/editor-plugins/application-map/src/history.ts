import {
  applyApplicationMapPatchBatch,
  type ApplicationMapPatchApplyResult,
  type ApplicationMapPatchBatch,
  type ApplicationMapReversiblePatchBatch,
  type ApplicationMapRuntime,
} from './runtime';
import {
  applicationMapWorkChunkSize,
  throwIfApplicationMapWorkAborted,
  yieldApplicationMapWork,
  type ApplicationMapAsyncWorkOptions,
} from './async-work';

export const DEFAULT_APPLICATION_MAP_HISTORY_MAX_ENTRIES = 100;
export const DEFAULT_APPLICATION_MAP_HISTORY_MAX_BYTES = 32 * 1024 * 1024;

export interface ApplicationMapHistoryOptions {
  maxEntries?: number | undefined;
  maxBytes?: number | undefined;
}

export interface ApplicationMapHistoryEntry extends ApplicationMapReversiblePatchBatch {
  readonly byteSize: number;
}

export interface ApplicationMapHistorySnapshot {
  readonly canUndo: boolean;
  readonly canRedo: boolean;
  readonly undoCount: number;
  readonly redoCount: number;
  readonly retainedBytes: number;
  readonly maxEntries: number;
  readonly maxBytes: number;
}

export interface ApplicationMapHistoryCommitResult extends ApplicationMapPatchApplyResult {
  readonly historyRecorded: boolean;
}

export interface ApplicationMapHistoryStepResult {
  readonly runtime: ApplicationMapRuntime;
  readonly entry: ApplicationMapHistoryEntry;
  readonly direction: 'undo' | 'redo';
}

function cloneValue<T>(value: T): T {
  if (typeof structuredClone === 'function') return structuredClone(value);
  return JSON.parse(JSON.stringify(value)) as T;
}

function utf8ByteSize(value: unknown): number {
  return new TextEncoder().encode(JSON.stringify(value)).byteLength;
}

function utf8TextByteSize(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function assertLimit(value: number, name: string): void {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${name} must be a non-negative safe integer`);
  }
}

function createEntry(change: ApplicationMapReversiblePatchBatch): ApplicationMapHistoryEntry {
  const cloned = cloneValue(change);
  return {
    ...cloned,
    byteSize: utf8ByteSize(cloned),
  };
}

async function cloneBatchForHistory(
  batch: ApplicationMapPatchBatch,
  options: ApplicationMapAsyncWorkOptions,
): Promise<{ batch: ApplicationMapPatchBatch; byteSize: number }> {
  const chunkSize = applicationMapWorkChunkSize(options);
  const patches: ApplicationMapPatchBatch['patches'][number][] = [];
  let patchBytes = 0;
  for (let index = 0; index < batch.patches.length; index += 1) {
    const patch = cloneValue(batch.patches[index]!);
    patches.push(patch);
    patchBytes += utf8ByteSize(patch) + (index === 0 ? 0 : 1);
    if ((index + 1) % chunkSize === 0) await yieldApplicationMapWork(options);
  }
  const clonedBatch = {
    patches,
    ...(batch.label === undefined ? {} : { label: batch.label }),
  } satisfies ApplicationMapPatchBatch;
  const emptyBatchBytes = utf8ByteSize({ ...clonedBatch, patches: [] });
  return { batch: clonedBatch, byteSize: emptyBatchBytes + patchBytes };
}

export async function prepareApplicationMapHistoryEntry(
  change: ApplicationMapReversiblePatchBatch,
  options: ApplicationMapAsyncWorkOptions = {},
): Promise<ApplicationMapHistoryEntry> {
  throwIfApplicationMapWorkAborted(options.signal);
  const forward = await cloneBatchForHistory(change.forward, options);
  const inverse = await cloneBatchForHistory(change.inverse, options);
  const wrapperBytes =
    utf8TextByteSize('{"forward":') + utf8TextByteSize(',"inverse":') + utf8TextByteSize('}');
  throwIfApplicationMapWorkAborted(options.signal);
  return {
    forward: forward.batch,
    inverse: inverse.batch,
    byteSize: wrapperBytes + forward.byteSize + inverse.byteSize,
  };
}

/**
 * Bounded inverse/forward patch history. A command lives in exactly one stack, so the entry and
 * byte limits cover undo and redo together.
 */
export class ApplicationMapPatchHistory {
  readonly maxEntries: number;
  readonly maxBytes: number;

  private undoEntries: ApplicationMapHistoryEntry[] = [];
  private redoEntries: ApplicationMapHistoryEntry[] = [];
  private byteSize = 0;

  constructor(options: ApplicationMapHistoryOptions = {}) {
    this.maxEntries = options.maxEntries ?? DEFAULT_APPLICATION_MAP_HISTORY_MAX_ENTRIES;
    this.maxBytes = options.maxBytes ?? DEFAULT_APPLICATION_MAP_HISTORY_MAX_BYTES;
    assertLimit(this.maxEntries, 'maxEntries');
    assertLimit(this.maxBytes, 'maxBytes');
  }

  get canUndo(): boolean {
    return this.undoEntries.length > 0;
  }

  get canRedo(): boolean {
    return this.redoEntries.length > 0;
  }

  get undoCount(): number {
    return this.undoEntries.length;
  }

  get redoCount(): number {
    return this.redoEntries.length;
  }

  get retainedBytes(): number {
    return this.byteSize;
  }

  peekUndo(): ApplicationMapHistoryEntry | undefined {
    return this.undoEntries.at(-1);
  }

  peekRedo(): ApplicationMapHistoryEntry | undefined {
    return this.redoEntries.at(-1);
  }

  snapshot(): ApplicationMapHistorySnapshot {
    return {
      canUndo: this.canUndo,
      canRedo: this.canRedo,
      undoCount: this.undoCount,
      redoCount: this.redoCount,
      retainedBytes: this.retainedBytes,
      maxEntries: this.maxEntries,
      maxBytes: this.maxBytes,
    };
  }

  clear(): void {
    this.undoEntries = [];
    this.redoEntries = [];
    this.byteSize = 0;
  }

  /**
   * Records a previously applied reversible batch. Returns false when the batch cannot fit; in
   * that case all older history is cleared because it can no longer safely cross the unrecorded
   * mutation.
   */
  record(change: ApplicationMapReversiblePatchBatch): boolean {
    return this.recordPrepared(createEntry(change));
  }

  /**
   * Records an entry whose defensive clone and byte accounting were prepared
   * without mutating this history. The final stack update is bounded by 100
   * entries and is safe to place inside an atomic publish boundary.
   */
  recordPrepared(entry: ApplicationMapHistoryEntry): boolean {
    this.clearRedo();
    if (this.maxEntries === 0 || entry.byteSize > this.maxBytes) {
      this.clear();
      return false;
    }
    this.undoEntries.push(entry);
    this.byteSize += entry.byteSize;
    this.enforceLimits();
    return this.undoEntries.includes(entry);
  }

  /** Applies a local mutation batch and records its derived inverse/forward history pair. */
  commit(
    runtime: ApplicationMapRuntime,
    batch: ApplicationMapPatchBatch,
  ): ApplicationMapHistoryCommitResult {
    const result = applyApplicationMapPatchBatch(runtime, batch);
    if (!result.change) return { ...result, historyRecorded: false };
    return { ...result, historyRecorded: this.record(result.change) };
  }

  undo(runtime: ApplicationMapRuntime): ApplicationMapHistoryStepResult | undefined {
    const entry = this.undoEntries.pop();
    if (!entry) return undefined;
    try {
      const result = applyApplicationMapPatchBatch(runtime, entry.inverse);
      if (!result.changed) throw new Error('Application Map undo patch produced no change');
      this.redoEntries.push(entry);
      return { runtime: result.runtime, entry, direction: 'undo' };
    } catch (error) {
      this.undoEntries.push(entry);
      throw error;
    }
  }

  redo(runtime: ApplicationMapRuntime): ApplicationMapHistoryStepResult | undefined {
    const entry = this.redoEntries.pop();
    if (!entry) return undefined;
    try {
      const result = applyApplicationMapPatchBatch(runtime, entry.forward);
      if (!result.changed) throw new Error('Application Map redo patch produced no change');
      this.undoEntries.push(entry);
      return { runtime: result.runtime, entry, direction: 'redo' };
    } catch (error) {
      this.redoEntries.push(entry);
      throw error;
    }
  }

  /**
   * Moves an entry whose runtime result was prepared cooperatively off to the
   * side. Identity checking prevents an obsolete async preparation from
   * advancing a history stack that changed in the meantime.
   */
  adoptPreparedStep(entry: ApplicationMapHistoryEntry, direction: 'undo' | 'redo'): boolean {
    const source = direction === 'undo' ? this.undoEntries : this.redoEntries;
    const destination = direction === 'undo' ? this.redoEntries : this.undoEntries;
    if (source.at(-1) !== entry) return false;
    source.pop();
    destination.push(entry);
    return true;
  }

  private clearRedo(): void {
    for (const entry of this.redoEntries) this.byteSize -= entry.byteSize;
    this.redoEntries = [];
  }

  private enforceLimits(): void {
    while (
      this.undoEntries.length + this.redoEntries.length > this.maxEntries ||
      this.byteSize > this.maxBytes
    ) {
      const oldest = this.undoEntries.shift();
      if (!oldest) break;
      this.byteSize -= oldest.byteSize;
    }
  }
}
