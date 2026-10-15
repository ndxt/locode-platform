import {
  createModelStreamDiagnostics,
  createStructuredModelError,
  type ModelAdapter,
  type ModelRequest,
  type ModelStreamEvent,
} from '@local/claude-code-agent-runtime/browser';

type FailureEvent = Extract<ModelStreamEvent, { type: 'error' }>;

/** Retry only an unfinished connection: never replay a turn that exposed semantic output. */
export function withContinuousNetworkRetry(
  adapter: ModelAdapter,
  prepare: (request: ModelRequest) => ModelRequest,
): ModelAdapter {
  return {
    ...adapter,
    async *stream(input) {
      const request = prepare(input);
      const requestId = request.trace?.modelRequestId ?? '';
      let attempt = 0;
      while (true) {
        let pendingStart: Extract<ModelStreamEvent, { type: 'message_start' }> | undefined;
        let semanticOutput = false;
        let terminal = false;
        let failure: FailureEvent | undefined;
        for await (const event of adapter.stream(request)) {
          if (event.type === 'scheduler_status') {
            yield event;
          } else if (event.type === 'message_start') {
            // Failed handshakes must not create empty assistant messages on every attempt.
            pendingStart = event;
          } else if (event.type === 'error') {
            failure = event;
          } else {
            if (pendingStart) {
              yield pendingStart;
              pendingStart = undefined;
            }
            if (event.type === 'message_stop') terminal = true;
            else semanticOutput = true;
            yield event;
          }
        }
        if (!failure) return;
        if (
          semanticOutput ||
          terminal ||
          request.signal?.aborted ||
          !retryableNetworkFailure(failure)
        ) {
          if (request.signal?.aborted && attempt > 0)
            yield status('failed', attempt, requestId, undefined, 'CLIENT_ABORTED');
          yield failure;
          return;
        }

        attempt += 1;
        const delayMs = attempt === 1 ? 5000 : attempt === 2 ? 10000 : 20000;
        const retryAt = new Date(Date.now() + delayMs).toISOString();
        yield status('retrying', attempt, requestId, retryAt);
        try {
          await abortableDelay(delayMs, request.signal);
        } catch {
          yield status('failed', attempt, requestId, undefined, 'CLIENT_ABORTED');
          const diagnostics = createModelStreamDiagnostics(requestId, {
            transportEnd: 'client_abort',
            protocolOutcome: 'aborted',
          });
          yield {
            type: 'error',
            error: createStructuredModelError({
              code: 'CLIENT_ABORTED',
              message: 'Network retry was stopped.',
              source: 'transport',
              retryable: false,
              diagnostics,
            }),
            diagnostics,
          };
          return;
        }
        yield status('resumed', attempt, requestId);
      }
    },
  };
}

function retryableNetworkFailure(event: FailureEvent): boolean {
  if (!event.error || typeof event.error !== 'object') return false;
  const error = event.error as {
    retryable?: unknown;
    source?: unknown;
    diagnostics?: FailureEvent['diagnostics'];
  };
  if (error.retryable !== true) return false;
  const diagnostics = event.diagnostics ?? error.diagnostics;
  if (!diagnostics || diagnostics.sawProtocolTerminal) return false;
  return (
    (error.source === 'transport' &&
      (diagnostics.transportEnd === 'network_error' ||
        diagnostics.transportEnd === 'server_abort')) ||
    (error.source === 'protocol' &&
      diagnostics.transportEnd === 'eof' &&
      diagnostics.protocolOutcome === 'missing_terminal')
  );
}

function status(
  phase: 'retrying' | 'resumed' | 'failed',
  attempt: number,
  requestId: string,
  retryAt?: string,
  errorCode?: string,
): Extract<ModelStreamEvent, { type: 'scheduler_status' }> {
  return {
    type: 'scheduler_status',
    phase,
    state: phase === 'retrying' ? 'queued' : 'running',
    retryReason: 'network',
    requestId,
    attempt,
    ...(retryAt ? { retryAt } : {}),
    ...(errorCode ? { errorCode } : {}),
  };
}

async function abortableDelay(delayMs: number, signal?: AbortSignal): Promise<void> {
  signal?.throwIfAborted();
  await new Promise<void>((resolve, reject) => {
    const finish = () => {
      signal?.removeEventListener('abort', abort);
      resolve();
    };
    const abort = () => {
      clearTimeout(timer);
      signal?.removeEventListener('abort', abort);
      reject(signal?.reason ?? new Error('Network retry stopped.'));
    };
    const timer = setTimeout(finish, delayMs);
    signal?.addEventListener('abort', abort, { once: true });
    if (signal?.aborted) abort();
  });
}
