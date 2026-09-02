export interface ApplicationMapAsyncWorkOptions {
  signal?: AbortSignal | undefined;
  chunkSize?: number | undefined;
  /** Test hook; production uses scheduler.yield or a zero-delay task. */
  yieldControl?: (() => Promise<void>) | undefined;
}

const DEFAULT_CHUNK_SIZE = 512;

export function throwIfApplicationMapWorkAborted(signal?: AbortSignal): void {
  if (!signal?.aborted) return;
  if (typeof DOMException !== 'undefined') throw new DOMException('Aborted', 'AbortError');
  const error = new Error('Aborted');
  error.name = 'AbortError';
  throw error;
}

export function applicationMapWorkChunkSize(options: ApplicationMapAsyncWorkOptions): number {
  const requested = options.chunkSize ?? DEFAULT_CHUNK_SIZE;
  if (!Number.isFinite(requested) || requested <= 0) return DEFAULT_CHUNK_SIZE;
  return Math.max(1, Math.floor(requested));
}

export async function yieldApplicationMapWork(
  options: ApplicationMapAsyncWorkOptions,
): Promise<void> {
  throwIfApplicationMapWorkAborted(options.signal);
  if (options.yieldControl) await options.yieldControl();
  else {
    const scheduler = (globalThis as { scheduler?: { yield?: () => Promise<void> } }).scheduler;
    if (scheduler?.yield) await scheduler.yield();
    else await new Promise<void>((resolve) => setTimeout(resolve, 0));
  }
  throwIfApplicationMapWorkAborted(options.signal);
}

export async function checkpointApplicationMapWork(
  completedCount: number,
  options: ApplicationMapAsyncWorkOptions,
): Promise<void> {
  if (completedCount % applicationMapWorkChunkSize(options) === 0) {
    await yieldApplicationMapWork(options);
  } else {
    throwIfApplicationMapWorkAborted(options.signal);
  }
}
