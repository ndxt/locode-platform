export type LocodeRuntimeDisposalOrigin =
  | 'panel-unmount'
  | 'runtime-invalidated'
  | 'project-change'
  | 'configuration-change'
  | 'workspace-change'
  | 'session-selection'
  | 'stale-initialization';

interface LifecycleHost {
  projectId: string;
  workspace: object;
  session: { dispose(): Promise<void> };
  runtime: { dispose(): Promise<void> };
  dispose(): Promise<void>;
}

export interface LocodeHostInitializationIntent {
  configurationKey: string;
  workspace: object;
  sessionTarget: object;
}

export function sameLocodeHostInitializationIntent(
  previous: LocodeHostInitializationIntent | undefined,
  next: LocodeHostInitializationIntent,
): boolean {
  return Boolean(
    previous &&
    previous.configurationKey === next.configurationKey &&
    previous.workspace === next.workspace &&
    previous.sessionTarget === next.sessionTarget,
  );
}

// Diagnostics expose only names from this closed set, never configuration values.
export function changedLocodeRuntimeConfigurationKeys(previous: string, next: string): string[] {
  const keys = [
    'clientBuildId',
    'runtimeModuleGeneration',
    'pageWorkflowProtocolVersion',
    'projectId',
    'userCode',
    'engineId',
    'provider',
    'model',
    'chatMode',
    'subagentsEnabled',
    'subagentRoleModels',
    'subagentAvailableModels',
    'thinkingEnabled',
    'thinkingEffort',
    'context',
    'apiFormat',
  ];
  const before = JSON.parse(previous) as Record<string, unknown>;
  const after = JSON.parse(next) as Record<string, unknown>;
  return keys.filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]));
}

/** Owns the UI consumer until its complete finally, independently of session.send. */
export class LocodeRuntimeLifecycle {
  private consumer?: { host: LifecycleHost; settled: Promise<void>; finish(): void };
  private readonly closing = new WeakMap<object, Promise<void>>();
  private cleanup = Promise.resolve();

  beginConsumer(host: LifecycleHost): (() => void) | undefined {
    if (this.consumer || this.closing.has(host.runtime)) return undefined;
    let finish!: () => void;
    const settled = new Promise<void>((resolve) => {
      finish = resolve;
    });
    const consumer = { host, settled, finish };
    this.consumer = consumer;
    return () => {
      if (this.consumer === consumer) this.consumer = undefined;
      finish();
    };
  }

  isActiveForProject(projectId: string | undefined): boolean {
    return this.consumer?.host.projectId === projectId && this.consumer !== undefined;
  }

  consumerSettledForWorkspace(workspace: object): Promise<void> {
    return this.consumer?.host.workspace === workspace ? this.consumer.settled : Promise.resolve();
  }

  async retireSession(host: LifecycleHost): Promise<void> {
    const consumer = this.consumer?.host.runtime === host.runtime ? this.consumer : undefined;
    try {
      await host.session.dispose();
    } finally {
      await consumer?.settled;
    }
  }

  disposeHost(host: LifecycleHost, beforeDispose: () => void): Promise<void> {
    const existing = this.closing.get(host.runtime);
    if (existing) return existing;
    const consumer = this.consumer?.host.runtime === host.runtime ? this.consumer : undefined;
    beforeDispose();
    const completion = (async () => {
      // Start cancellation before waiting for a consumer blocked in send.next().
      const results = await Promise.allSettled([host.session.dispose(), host.runtime.dispose()]);
      await consumer?.settled;
      // The consumer can still access the trace DB in its finally. Close it last.
      await host.dispose();
      const failed = results.find((result) => result.status === 'rejected');
      if (failed?.status === 'rejected') throw failed.reason;
    })();
    this.closing.set(host.runtime, completion);
    this.cleanup = Promise.all([this.cleanup, completion]).then(() => undefined);
    void this.cleanup.catch(() => undefined);
    return completion;
  }

  waitForCleanup(): Promise<void> {
    return this.cleanup;
  }
}

/** Covers preparation before session.send creates its own run controller. */
export class LocodeSubmissionScope {
  private readonly controller = new AbortController();
  readonly signal = this.controller.signal;

  assertActive(): void {
    this.signal.throwIfAborted();
  }

  stop(): void {
    this.controller.abort(new DOMException('Stopped by user.', 'AbortError'));
  }

  async waitRead<T>(promise: Promise<T>, timeoutMs = 120_000): Promise<T> {
    const timer = setTimeout(
      () => this.controller.abort(new DOMException('Run preparation timed out.', 'TimeoutError')),
      timeoutMs,
    );
    try {
      return await new Promise<T>((resolve, reject) => {
        const onAbort = () => reject(this.signal.reason);
        this.signal.addEventListener('abort', onAbort, { once: true });
        promise
          .then(resolve, reject)
          .finally(() => this.signal.removeEventListener('abort', onAbort));
        if (this.signal.aborted) onAbort();
      });
    } finally {
      clearTimeout(timer);
    }
  }
}
