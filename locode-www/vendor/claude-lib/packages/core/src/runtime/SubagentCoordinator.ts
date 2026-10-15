import type { AgentStreamEvent } from '../protocol/events.js';
import type {
  SubagentContextPack,
  SubagentControl,
  SubagentExecutor,
  SubagentHandle,
  SubagentResult,
  SubagentRun,
  SubagentRunMetrics,
  SubagentRunListener,
  SubagentRunState,
  SubagentTaskRequest,
} from '../protocol/subagents.js';
import {
  SUBAGENT_CONTEXT_MAX_BYTES,
  SUBAGENT_RESULT_SUMMARY_MAX_BYTES,
} from '../protocol/subagents.js';
import { randomUUID } from './ids.js';
import {
  createAgentTraceContext,
  emitAgentTrace,
  type AgentTraceSinkLike,
} from '../protocol/trace.js';

export interface SubagentCoordinatorOptions {
  maxActive?: number;
  maxQueued?: number;
  maxTotalPerRoot?: number;
  maxDepth?: number;
  maxRunMs?: number;
  trace?: AgentTraceSinkLike;
}

type PendingRun = {
  run: SubagentRun;
  request: SubagentTaskRequest;
  executor: SubagentExecutor;
  controller: AbortController;
  events: AsyncEventQueue<AgentStreamEvent>;
  resolve: (result: SubagentResult) => void;
  resourceKeys: Set<string>;
  turnIds: Set<string>;
  toolResultIds: Set<string>;
  permissionRequests: Map<string, { toolName: string; requestedAt: number }>;
  permissionWaitStartedAt?: number;
  permissionWaitMs: number;
  liveUsage: Record<string, number>;
  executionDeadline?: ExecutionDeadline;
  schedulerState?: Extract<SubagentRunState, 'queued' | 'waiting_rate_limit' | 'running'>;
  schedulerActivity?: string;
};

type ExecutionDeadline = {
  promise: Promise<never>;
  pauseForPermission(): void;
  resumeAfterPermission(): void;
  stop(): void;
};

type WriterLease = {
  id: string;
  owner: string;
  scopes: string[];
  refs: number;
};

type WriterWaiter = {
  owner: string;
  scopes: string[];
  resolve: (release: () => void) => void;
  reject: (error: unknown) => void;
  signal?: AbortSignal;
  onAbort?: () => void;
};

const TERMINAL = new Set<SubagentRunState>([
  'completed',
  'incomplete',
  'failed',
  'conflicted',
  'canceled',
  'interrupted',
]);

const DEFAULT_ROLE_TURNS: Record<string, number> = {
  explore: 8,
  review: 8,
  test: 12,
  writer: 16,
  plan: 8,
  'general-purpose': 16,
};

const FINAL_METRICS_DRAIN_MS = 100;

export class SubagentCoordinator implements SubagentControl {
  private readonly options: Required<Omit<SubagentCoordinatorOptions, 'trace'>>;
  private readonly runs = new Map<string, SubagentRun>();
  private readonly pending = new Map<string, PendingRun>();
  private readonly queue: PendingRun[] = [];
  private readonly rootTotals = new Map<string, number>();
  private readonly listeners = new Set<SubagentRunListener>();
  private active = 0;
  private readonly writerLeases = new Map<string, WriterLease>();
  private readonly writerWaiters: WriterWaiter[] = [];
  private readonly terminalTraceRunIds = new Set<string>();
  private readonly trace?: AgentTraceSinkLike;

  constructor(options: SubagentCoordinatorOptions = {}) {
    this.trace = options.trace;
    this.options = {
      maxActive: clamp(options.maxActive ?? 3, 1, 16),
      maxQueued: clamp(options.maxQueued ?? 8, 0, 64),
      maxTotalPerRoot: clamp(options.maxTotalPerRoot ?? 12, 1, 128),
      maxDepth: clamp(options.maxDepth ?? 1, 0, 1),
      maxRunMs: clamp(options.maxRunMs ?? 10 * 60_000, 10, 60 * 60_000),
    };
  }

  start(request: SubagentTaskRequest, executor: SubagentExecutor): SubagentHandle {
    const depth = request.depth ?? 1;
    if (depth > this.options.maxDepth) {
      throw new SubagentError(
        'AGENT_MAX_DEPTH',
        `Sub-agent depth ${depth} exceeds ${this.options.maxDepth}.`,
      );
    }
    if (
      (request.access ?? 'read') === 'write' &&
      !normalizeScopes(request.writeScopes ?? []).length
    ) {
      throw new SubagentError(
        'AGENT_WRITE_SCOPE_REQUIRED',
        'Write-enabled sub-agents require at least one explicit write scope.',
      );
    }
    const total = this.rootTotals.get(request.rootRunId) ?? 0;
    if (total >= this.options.maxTotalPerRoot) {
      throw new SubagentError(
        'AGENT_TOTAL_LIMIT',
        `Root run already created ${this.options.maxTotalPerRoot} sub-agents.`,
      );
    }
    if (this.active >= this.options.maxActive && this.queue.length >= this.options.maxQueued) {
      throw new SubagentError('AGENT_QUEUE_FULL', 'Sub-agent queue is full.');
    }

    const runId = `subrun_${randomUUID()}`;
    const agentId = `agent_${randomUUID()}`;
    const now = new Date().toISOString();
    const run: SubagentRun = {
      runId,
      rootRunId: request.rootRunId,
      parentRunId: request.parentRunId,
      traceId: request.traceId,
      agentId,
      sessionId: request.sessionId,
      rootSessionId: request.rootSessionId,
      agentType: request.agentType,
      displayName: displayNameForRootOrdinal(total),
      description: truncateUtf8(request.description, 240),
      access: request.access ?? 'read',
      writeScopes: normalizeScopes(request.writeScopes ?? []),
      state: 'queued',
      background: request.background === true,
      model: request.model,
      depth,
      createdAt: now,
      metrics: createLiveMetrics(),
    };
    run.state = this.active < this.options.maxActive ? 'starting' : 'queued';
    const events = new AsyncEventQueue<AgentStreamEvent>();
    let resolve!: (result: SubagentResult) => void;
    const completion = new Promise<SubagentResult>((res) => {
      resolve = res;
    });
    const pending: PendingRun = {
      run,
      request,
      executor,
      controller: new AbortController(),
      events,
      resolve,
      resourceKeys: new Set<string>(),
      turnIds: new Set<string>(),
      toolResultIds: new Set<string>(),
      permissionRequests: new Map(),
      permissionWaitMs: 0,
      liveUsage: {},
    };
    this.runs.set(runId, run);
    this.pending.set(runId, pending);
    this.rootTotals.set(request.rootRunId, total + 1);
    this.emit(run);
    if (run.state === 'starting') this.launch(pending);
    else this.queue.push(pending);
    return { run: cloneRun(run), events, completion };
  }

  list(rootRunId?: string): SubagentRun[] {
    return [...this.runs.values()]
      .filter((run) => !rootRunId || run.rootRunId === rootRunId)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
      .map(cloneRun);
  }

  async wait(
    runIds?: string[],
    timeoutMs = this.options.maxRunMs,
    options: { returnOnAttention?: boolean } = {},
  ): Promise<SubagentRun[]> {
    const selected = () =>
      this.list().filter((run) => !runIds?.length || runIds.includes(run.runId));
    const satisfied = (runs: SubagentRun[]) =>
      runs.every((run) => TERMINAL.has(run.state)) ||
      (options.returnOnAttention === true && runs.some((run) => run.attentionRequired));
    if (satisfied(selected())) return selected();
    return await new Promise((resolve) => {
      let settled = false;
      const done = () => {
        if (settled) return;
        const runs = selected();
        if (!satisfied(runs)) return;
        settled = true;
        clearTimeout(timer);
        unsubscribe();
        resolve(runs);
      };
      const unsubscribe = this.subscribe(done);
      const timer = setTimeout(
        () => {
          if (settled) return;
          settled = true;
          unsubscribe();
          resolve(selected());
        },
        Math.max(0, timeoutMs),
      );
      done();
    });
  }

  cancel(runId: string, reason = 'Sub-agent canceled.'): boolean {
    const pending = this.pending.get(runId);
    if (!pending || TERMINAL.has(pending.run.state)) return false;
    const queueIndex = this.queue.indexOf(pending);
    if (queueIndex >= 0) {
      this.queue.splice(queueIndex, 1);
      pending.controller.abort(reason);
      this.finishCanceled(pending, reason);
      return true;
    }
    pending.run.state = 'canceling';
    pending.run.currentActivity = reason;
    this.emit(pending.run);
    pending.controller.abort(reason);
    return true;
  }

  cancelAll(rootRunId?: string, reason = 'Sub-agents canceled.'): number {
    let count = 0;
    for (const run of this.runs.values()) {
      if ((!rootRunId || run.rootRunId === rootRunId) && this.cancel(run.runId, reason)) count++;
    }
    return count;
  }

  subscribe(listener: SubagentRunListener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  async acquireWriter(
    owner: string,
    signal?: AbortSignal,
    scopes: string[] = [],
  ): Promise<() => void> {
    const normalizedScopes = normalizeScopes(scopes);
    const existing = this.findOwnedWriterLease(owner, normalizedScopes);
    if (existing) {
      existing.refs++;
      this.refreshWriterRunState(owner);
      return this.writerRelease(existing.id);
    }
    const queuedBlocker = this.writerWaiters.find(
      (candidate) =>
        candidate.owner !== owner && writerScopesConflict(candidate.scopes, normalizedScopes),
    );
    if (!this.findWriterBlocker(normalizedScopes, owner) && !queuedBlocker) {
      const lease = this.grantWriterLease(owner, normalizedScopes);
      this.refreshWriterRunState(owner);
      return this.writerRelease(lease.id);
    }
    return await new Promise<() => void>((resolve, reject) => {
      const waiter: WriterWaiter = {
        owner,
        scopes: normalizedScopes,
        resolve,
        reject,
        signal,
      };
      waiter.onAbort = () => {
        const index = this.writerWaiters.indexOf(waiter);
        if (index >= 0) this.writerWaiters.splice(index, 1);
        this.refreshWriterRunState(owner);
        reject(
          Object.assign(new Error(String(signal?.reason ?? 'Writer wait canceled.')), {
            name: 'AbortError',
          }),
        );
      };
      this.writerWaiters.push(waiter);
      this.refreshWriterRunState(owner);
      if (signal?.aborted) waiter.onAbort();
      else signal?.addEventListener('abort', waiter.onAbort, { once: true });
    });
  }

  private launch(pending: PendingRun): void {
    this.active++;
    pending.schedulerState = 'running';
    pending.run.state = 'running';
    pending.run.startedAt = new Date().toISOString();
    pending.run.currentActivity = 'Starting agent';
    this.emit(pending.run);
    void this.execute(pending);
  }

  private async execute(pending: PendingRun): Promise<void> {
    const maxRunMs = clamp(
      pending.request.maxRunMs ?? this.options.maxRunMs,
      10,
      this.options.maxRunMs,
    );
    const deadline = createExecutionDeadline(pending, maxRunMs);
    pending.executionDeadline = deadline;
    let execution: ReturnType<SubagentExecutor> | undefined;
    try {
      const context = createContextPack(pending.run, pending.request);
      execution = pending.executor({
        run: cloneRun(pending.run),
        context,
        signal: pending.controller.signal,
        reportMetrics: (metrics, usage) => {
          if (!this.pending.has(pending.run.runId) || TERMINAL.has(pending.run.state)) return;
          mergeReportedMetrics(pending, metrics);
          mergeLiveUsage(pending.liveUsage, usage);
          this.emit(pending.run);
        },
        emit: (event) => {
          if (!this.pending.has(pending.run.runId) || TERMINAL.has(pending.run.state)) return;
          pending.events.push(event);
          const leaf = event.type === 'subagent_event' ? event.event : event;
          if (leaf.type === 'permission_request') markPermissionRequested(pending, leaf);
          else if (leaf.type === 'permission_resolved') markPermissionResolved(pending, leaf);
          else if (leaf.type === 'scheduler_status') {
            pending.schedulerState = leaf.state;
            pending.schedulerActivity = activityForEvent(event);
            const networkWait = leaf.retryReason === 'network' && leaf.phase === 'retrying';
            pending.run.retryAt =
              leaf.state === 'waiting_rate_limit' || networkWait ? leaf.retryAt : undefined;
            pending.run.retryReason = networkWait ? 'network' : undefined;
            pending.run.schedulerRequestId = networkWait ? leaf.requestId : undefined;
            pending.run.limitingDimension =
              leaf.state === 'waiting_rate_limit' ? leaf.limitingDimension : undefined;
            if (leaf.attempt !== undefined) pending.run.attempt = leaf.attempt;
            if (leaf.queueWaitMs !== undefined) pending.run.queueWaitMs = leaf.queueWaitMs;
            if (leaf.poolId !== undefined) pending.run.schedulerPoolId = leaf.poolId;
            if (leaf.errorCode !== undefined) pending.run.schedulerErrorCode = leaf.errorCode;
          }
          this.applyOperationalRunState(pending, activityForEvent(event));
          updateLiveMetrics(pending, leaf);
          this.emit(pending.run, event);
        },
      });
      // An executor is expected to observe the signal, but the coordinator must
      // still release capacity and the writer lease if a provider/tool hangs.
      // Consume late rejection after the deadline so it never becomes unhandled.
      void execution.catch(() => undefined);
      const aborted = new Promise<never>((_resolve, reject) => {
        const onAbort = () => {
          const reason = pending.controller.signal.reason;
          reject(
            reason instanceof Error
              ? reason
              : new SubagentError('AGENT_CANCELED', String(reason ?? 'Sub-agent canceled.')),
          );
        };
        if (pending.controller.signal.aborted) onAbort();
        else pending.controller.signal.addEventListener('abort', onAbort, { once: true });
      });
      const output = await Promise.race([execution, deadline.promise, aborted]);
      snapshotPermissionWait(pending);
      if (output.metrics) mergeReportedMetrics(pending, output.metrics);
      mergeLiveUsage(pending.liveUsage, output.usage);
      const result = normalizeResult(
        { ...output, metrics: pending.run.metrics, usage: pending.liveUsage },
        pending.run,
      );
      pending.run.state = result.status;
      pending.run.result = result;
      if (result.metrics) pending.run.metrics = { ...result.metrics };
      pending.run.completedAt = new Date().toISOString();
      pending.run.currentActivity = result.summary;
      pending.run.attentionRequired = undefined;
      pending.resolve(result);
    } catch (error) {
      const timeout =
        error instanceof SubagentError &&
        (error.code === 'AGENT_TIMEOUT' || error.code === 'AGENT_PERMISSION_TIMEOUT');
      const permissionTimeout =
        error instanceof SubagentError && error.code === 'AGENT_PERMISSION_TIMEOUT';
      if (timeout && execution) {
        const phaseAtTimeout = pending.run.metrics?.phase;
        const lateOutput = await settleExecutorForFinalMetrics(execution, FINAL_METRICS_DRAIN_MS);
        if (lateOutput?.metrics) {
          const { phase, ...reportedMetrics } = lateOutput.metrics;
          mergeReportedMetrics(
            pending,
            phase === 'completed' ? reportedMetrics : { ...reportedMetrics, phase },
          );
        }
        mergeLiveUsage(pending.liveUsage, lateOutput?.usage);
        if (pending.run.metrics?.phase === 'completed') {
          pending.run.metrics.phase = phaseAtTimeout ?? 'generating';
        }
      }
      snapshotPermissionWait(pending);
      const aborted = pending.controller.signal.aborted;
      const status: SubagentResult['status'] = timeout
        ? 'incomplete'
        : aborted
          ? 'canceled'
          : 'failed';
      const result = normalizeResult(
        {
          status,
          summary: timeout
            ? permissionTimeout
              ? permissionTimeoutSummary(pending.run)
              : timeoutSummary(pending.run)
            : aborted
              ? String(pending.controller.signal.reason ?? 'Sub-agent canceled.')
              : error instanceof Error
                ? error.message
                : String(error),
          errorCode: timeout
            ? permissionTimeout
              ? 'AGENT_PERMISSION_TIMEOUT'
              : 'AGENT_TIMEOUT'
            : aborted
              ? 'AGENT_CANCELED'
              : subagentErrorCode(error),
          metrics: pending.run.metrics,
          usage: pending.liveUsage,
          stopReason: permissionTimeout ? 'waiting_permission' : timeout ? 'timeout' : undefined,
          blockers: permissionTimeout ? [permissionTimeoutSummary(pending.run)] : undefined,
        },
        pending.run,
      );
      pending.run.state = result.status;
      pending.run.result = result;
      if (result.metrics) pending.run.metrics = { ...result.metrics };
      pending.run.completedAt = new Date().toISOString();
      pending.run.currentActivity = result.summary;
      pending.run.attentionRequired = undefined;
      // Run failures are data, not exceptional control flow for the parent model.
      pending.resolve(result);
    } finally {
      snapshotPermissionWait(pending);
      pending.run.attentionRequired = undefined;
      pending.run.retryAt = undefined;
      pending.run.retryReason = undefined;
      pending.run.schedulerRequestId = undefined;
      deadline.stop();
      if (pending.executionDeadline === deadline) pending.executionDeadline = undefined;
      pending.events.close();
      this.pending.delete(pending.run.runId);
      this.active = Math.max(0, this.active - 1);
      this.cancelWriterWaiters(pending.run.runId, pending.controller.signal.reason);
      this.releaseAllWriterLeases(pending.run.runId);
      this.emit(pending.run);
      this.drain();
    }
  }

  private finishCanceled(pending: PendingRun, reason: string): void {
    snapshotPermissionWait(pending);
    const result = normalizeResult(
      {
        status: 'canceled',
        summary: reason,
        errorCode: 'AGENT_CANCELED',
        usage: pending.liveUsage,
      },
      pending.run,
    );
    pending.run.state = 'canceled';
    pending.run.result = result;
    pending.run.completedAt = new Date().toISOString();
    pending.run.currentActivity = reason;
    pending.run.attentionRequired = undefined;
    pending.resolve(result);
    pending.events.close();
    this.pending.delete(pending.run.runId);
    this.emit(pending.run);
  }

  private drain(): void {
    while (this.active < this.options.maxActive && this.queue.length > 0) {
      const [pending] = this.queue.splice(0, 1);
      if (!pending) return;
      if (!TERMINAL.has(pending.run.state)) this.launch(pending);
    }
  }

  private emit(run: SubagentRun, event?: AgentStreamEvent): void {
    if (TERMINAL.has(run.state) && !this.terminalTraceRunIds.has(run.runId)) {
      this.terminalTraceRunIds.add(run.runId);
      const result = run.result;
      const metrics = result?.metrics ?? run.metrics;
      const wallMs =
        run.startedAt && run.completedAt
          ? Math.max(0, Date.parse(run.completedAt) - Date.parse(run.startedAt))
          : undefined;
      const permissionWaitMs = metrics?.permissionWaitMs ?? 0;
      const writerWaitMs = metrics?.writerWaitMs ?? run.queueWaitMs ?? 0;
      emitAgentTrace(this.trace, {
        source: 'core.subagent-coordinator',
        level: run.state === 'completed' ? 'info' : run.state === 'incomplete' ? 'warn' : 'error',
        category: 'subagent',
        name: 'subagent.run.terminal',
        context: createAgentTraceContext({
          traceId: run.traceId,
          runId: run.runId,
          rootRunId: run.rootRunId,
          parentRunId: run.parentRunId,
          sessionId: run.sessionId,
          rootSessionId: run.rootSessionId,
          agentId: run.agentId,
        }),
        data: {
          status: run.state,
          primaryErrorCode: result?.errorCode,
          stopReason: result?.stopReason,
          phase: metrics?.phase,
          usage: result?.usage,
          metrics,
          wallMs,
          activeMs:
            wallMs === undefined
              ? undefined
              : Math.max(0, wallMs - permissionWaitMs - writerWaitMs),
          permissionWaitMs,
          permissionWaitCount: metrics?.permissionWaitCount,
          writerWaitMs,
          lastMilestone: metrics?.lastMilestone ?? metrics?.phase,
          terminalSource: terminalSourceForRun(run),
        },
      });
    }
    const update = { run: cloneRun(run), event };
    for (const listener of this.listeners) {
      try {
        listener(update);
      } catch {
        /* observers must not break agent execution */
      }
    }
  }

  private writerRelease(leaseId: string): () => void {
    let released = false;
    return () => {
      if (released) return;
      released = true;
      this.releaseWriterLease(leaseId);
    };
  }

  private releaseWriterLease(leaseId: string): void {
    const lease = this.writerLeases.get(leaseId);
    if (!lease) return;
    lease.refs--;
    if (lease.refs > 0) return;
    this.writerLeases.delete(leaseId);
    this.drainWriterWaiters();
    this.refreshWriterRunState(lease.owner);
  }

  private grantWriterLease(owner: string, scopes: string[]): WriterLease {
    const existing = this.findOwnedWriterLease(owner, scopes);
    if (existing) {
      existing.refs++;
      return existing;
    }
    const lease: WriterLease = {
      id: `writer_${randomUUID()}`,
      owner,
      scopes: [...scopes],
      refs: 1,
    };
    this.writerLeases.set(lease.id, lease);
    return lease;
  }

  private findOwnedWriterLease(owner: string, scopes: string[]): WriterLease | undefined {
    const key = writerScopeKey(scopes);
    return [...this.writerLeases.values()].find(
      (lease) => lease.owner === owner && writerScopeKey(lease.scopes) === key,
    );
  }

  private findWriterBlocker(scopes: string[], owner?: string): WriterLease | undefined {
    return [...this.writerLeases.values()].find(
      (lease) => lease.owner !== owner && writerScopesConflict(lease.scopes, scopes),
    );
  }

  private drainWriterWaiters(): void {
    let index = 0;
    while (index < this.writerWaiters.length) {
      const waiter = this.writerWaiters[index]!;
      const blockedByLease = this.findWriterBlocker(waiter.scopes, waiter.owner);
      const blockedByEarlierWaiter = this.writerWaiters
        .slice(0, index)
        .some(
          (earlier) =>
            earlier.owner !== waiter.owner && writerScopesConflict(earlier.scopes, waiter.scopes),
        );
      if (blockedByLease || blockedByEarlierWaiter) {
        index++;
        continue;
      }
      this.writerWaiters.splice(index, 1);
      waiter.signal?.removeEventListener('abort', waiter.onAbort!);
      const lease = this.grantWriterLease(waiter.owner, waiter.scopes);
      this.refreshWriterRunState(waiter.owner);
      waiter.resolve(this.writerRelease(lease.id));
    }
  }

  private refreshWriterRunState(owner: string): void {
    const pending = this.pending.get(owner);
    if (!pending || TERMINAL.has(pending.run.state) || pending.run.state === 'canceling') return;
    this.applyOperationalRunState(pending);
    this.emit(pending.run);
  }

  private applyOperationalRunState(pending: PendingRun, fallbackActivity?: string): void {
    const { run } = pending;
    if (TERMINAL.has(run.state) || run.state === 'canceling') return;
    if (pending.permissionRequests.size > 0) {
      run.state = 'waiting_permission';
      const attention = run.attentionRequired;
      run.currentActivity = attention
        ? `Waiting for permission: ${attention.toolName}`
        : 'Waiting for permission';
      return;
    }

    const ownedLeases = [...this.writerLeases.values()].filter(
      (lease) => lease.owner === run.runId,
    );
    const waiting = this.writerWaiters.find((candidate) => candidate.owner === run.runId);
    if (ownedLeases.length > 0) {
      run.state = 'running';
      run.currentActivity = `Writing ${ownedLeases.flatMap((lease) => lease.scopes).join(', ') || 'workspace'}`;
      return;
    }
    if (waiting) {
      const waitingIndex = this.writerWaiters.indexOf(waiting);
      const queuedBlocker = this.writerWaiters
        .slice(0, Math.max(0, waitingIndex))
        .find(
          (candidate) =>
            candidate.owner !== run.runId && writerScopesConflict(candidate.scopes, waiting.scopes),
        );
      const blocker =
        this.findWriterBlocker(waiting.scopes, run.runId) ??
        (queuedBlocker
          ? {
              id: `waiter:${queuedBlocker.owner}`,
              owner: queuedBlocker.owner,
              scopes: queuedBlocker.scopes,
              refs: 1,
            }
          : undefined);
      run.state = 'waiting_writer';
      run.currentActivity = blocker
        ? writerBlockerActivity(blocker, this.runs)
        : `Waiting for writer: ${waiting.scopes.join(', ') || 'entire workspace'}`;
      return;
    }

    run.state = pending.schedulerState ?? (run.startedAt ? 'running' : run.state);
    run.currentActivity =
      run.state === 'running'
        ? (fallbackActivity ?? 'Running')
        : (pending.schedulerActivity ?? fallbackActivity ?? run.currentActivity);
  }

  private cancelWriterWaiters(owner: string, reason: unknown): void {
    for (let index = this.writerWaiters.length - 1; index >= 0; index--) {
      const waiter = this.writerWaiters[index]!;
      if (waiter.owner !== owner) continue;
      this.writerWaiters.splice(index, 1);
      waiter.signal?.removeEventListener('abort', waiter.onAbort!);
      waiter.reject(
        Object.assign(new Error(String(reason ?? 'Writer wait canceled.')), { name: 'AbortError' }),
      );
    }
  }

  private releaseAllWriterLeases(owner: string): void {
    let released = false;
    for (const [leaseId, lease] of this.writerLeases) {
      if (lease.owner !== owner) continue;
      this.writerLeases.delete(leaseId);
      released = true;
    }
    if (released) this.drainWriterWaiters();
  }
}

export class SubagentError extends Error {
  constructor(
    readonly code: string,
    message: string,
  ) {
    super(message);
    this.name = 'SubagentError';
  }
}

export function isTerminalSubagentState(state: SubagentRunState): boolean {
  return TERMINAL.has(state);
}

function createContextPack(run: SubagentRun, request: SubagentTaskRequest): SubagentContextPack {
  let pack: SubagentContextPack = {
    task: truncateUtf8(request.prompt, 8 * 1024),
    acceptanceCriteria: boundedContextStrings(request.acceptanceCriteria),
    contextSummary: truncateUtf8(request.contextSummary ?? '', 2 * 1024) || undefined,
    cwd: truncateUtf8(request.cwd, 1024),
    referencedPaths: boundedContextStrings(normalizeScopes(request.referencedPaths ?? [])),
    writeScopes: boundedContextStrings(run.writeScopes),
    access: run.access,
    maxTurns: clamp(request.maxTurns ?? DEFAULT_ROLE_TURNS[request.agentType] ?? 16, 1, 24),
    traceId: truncateUtf8(run.traceId, 256),
    runId: truncateUtf8(run.runId, 256),
    rootRunId: truncateUtf8(run.rootRunId, 256),
    parentRunId: run.parentRunId ? truncateUtf8(run.parentRunId, 256) : undefined,
    sessionId: run.sessionId ? truncateUtf8(run.sessionId, 256) : undefined,
    rootSessionId: run.rootSessionId ? truncateUtf8(run.rootSessionId, 256) : undefined,
  };
  const arrays: Array<
    keyof Pick<SubagentContextPack, 'acceptanceCriteria' | 'referencedPaths' | 'writeScopes'>
  > = ['referencedPaths', 'acceptanceCriteria', 'writeScopes'];
  while (utf8Length(JSON.stringify(pack)) > SUBAGENT_CONTEXT_MAX_BYTES) {
    const key = arrays.find((candidate) => pack[candidate]?.length);
    if (key) pack = { ...pack, [key]: pack[key]!.slice(0, -1) };
    else if (pack.contextSummary)
      pack = {
        ...pack,
        contextSummary:
          truncateUtf8(pack.contextSummary, Math.floor(utf8Length(pack.contextSummary) * 0.75)) ||
          undefined,
      };
    else if (pack.task)
      pack = { ...pack, task: truncateUtf8(pack.task, Math.floor(utf8Length(pack.task) * 0.75)) };
    else break;
  }
  return pack;
}

function normalizeResult(
  output: Omit<SubagentResult, 'traceId' | 'runId'>,
  run: SubagentRun,
): SubagentResult {
  let status = output.status;
  let summary = output.summary.trim();
  let errorCode = output.errorCode;
  if (!summary && status === 'completed' && output.filesChanged?.length) {
    const visible = output.filesChanged.slice(0, 3).join(', ');
    const remaining = output.filesChanged.length - Math.min(output.filesChanged.length, 3);
    summary = `Changed ${output.filesChanged.length} file(s): ${visible}${remaining > 0 ? ` (+${remaining} more)` : ''}.`;
  } else if (!summary && status === 'completed') {
    status = 'incomplete';
    summary = 'Sub-agent returned no summary and no verifiable file changes.';
    errorCode = 'AGENT_EMPTY_SUMMARY';
  } else if (!summary) {
    summary = output.errors?.[0] ?? `Sub-agent ${status}.`;
  }
  let result: SubagentResult = {
    ...output,
    status,
    summary: truncateUtf8(summary, SUBAGENT_RESULT_SUMMARY_MAX_BYTES),
    evidence: boundedStrings(output.evidence),
    filesRead: boundedStrings(output.filesRead),
    filesChanged: boundedStrings(output.filesChanged),
    tests: boundedStrings(output.tests),
    blockers: boundedStrings(output.blockers),
    nextSteps: boundedStrings(output.nextSteps),
    errors: boundedStrings(output.errors),
    stopReason: output.stopReason ? truncateUtf8(output.stopReason, 128) : output.stopReason,
    usage: boundedUsage(output.usage),
    errorCode: errorCode ? truncateUtf8(errorCode, 128) : undefined,
    traceId: run.traceId,
    runId: run.runId,
  };
  const arrayKeys: Array<
    keyof Pick<
      SubagentResult,
      'nextSteps' | 'blockers' | 'tests' | 'filesRead' | 'filesChanged' | 'evidence' | 'errors'
    >
  > = ['nextSteps', 'blockers', 'tests', 'filesRead', 'filesChanged', 'evidence', 'errors'];
  while (utf8Length(JSON.stringify(result)) > SUBAGENT_RESULT_SUMMARY_MAX_BYTES) {
    const key = arrayKeys.find((candidate) => result[candidate]?.length);
    if (key) result = { ...result, [key]: result[key]!.slice(0, -1) };
    else if (result.summary) {
      result = {
        ...result,
        summary: truncateUtf8(result.summary, Math.floor(utf8Length(result.summary) * 0.75)),
      };
    } else break;
  }
  return result;
}

function boundedStrings(values: string[] | undefined): string[] | undefined {
  if (!values?.length) return undefined;
  return values.slice(0, 32).map((value) => truncateUtf8(value, 1024));
}

function boundedContextStrings(values: string[] | undefined): string[] | undefined {
  if (!values?.length) return undefined;
  return values.slice(0, 8).map((value) => truncateUtf8(value, 256));
}

function boundedUsage(
  value: Record<string, number> | undefined,
): Record<string, number> | undefined {
  if (!value) return undefined;
  const entries = Object.entries(value)
    .filter(([, amount]) => Number.isFinite(amount))
    .slice(0, 16)
    .map(([key, amount]) => [truncateUtf8(key, 64), amount] as const);
  return entries.length > 0 ? Object.fromEntries(entries) : undefined;
}

function normalizeScopes(scopes: string[]): string[] {
  return [
    ...new Set(
      scopes
        .map((value) => value.trim().replaceAll('\\', '/').replace(/^\.\//, ''))
        .filter(Boolean),
    ),
  ]
    .slice(0, 32)
    .map((value) => truncateUtf8(value.replace(/\/$/, ''), 1024))
    .sort((left, right) => left.localeCompare(right));
}

function writerScopeKey(scopes: string[]): string {
  return scopes.map((scope) => scope.toLocaleLowerCase()).join('\u0000');
}

function writerScopesConflict(left: string[], right: string[]): boolean {
  if (left.length === 0 || right.length === 0) return true;
  return left.some((leftScope) =>
    right.some(
      (rightScope) => pathInside(leftScope, rightScope) || pathInside(rightScope, leftScope),
    ),
  );
}

function pathInside(scope: string, path: string): boolean {
  const normalizedScope = scope.toLocaleLowerCase();
  const normalizedPath = path.toLocaleLowerCase();
  return normalizedPath === normalizedScope || normalizedPath.startsWith(`${normalizedScope}/`);
}

function writerBlockerActivity(blocker: WriterLease, runs: Map<string, SubagentRun>): string {
  const displayName = runs.get(blocker.owner)?.displayName ?? blocker.owner;
  const scopeLabel = blocker.scopes.length > 0 ? blocker.scopes.join(', ') : 'entire workspace';
  return `Waiting for writer ${displayName}: ${scopeLabel}`;
}

function activityForEvent(event: AgentStreamEvent): string {
  if (event.type === 'subagent_event') return activityForEvent(event.event);
  if (event.type === 'scheduler_status') {
    if (event.retryReason === 'network' && event.phase === 'retrying') {
      return `Network retry waiting${event.retryAt ? ` until ${event.retryAt}` : ''}`;
    }
    if (event.state === 'waiting_rate_limit') {
      return `Rate limited${event.retryAt ? ` until ${event.retryAt}` : ''}`;
    }
    if (event.state === 'queued') return 'Waiting for model capacity';
    return event.phase.replaceAll('_', ' ');
  }
  if (event.type === 'tool_use_start') return `Running ${event.toolName}`;
  if (event.type === 'permission_request') return `Waiting for permission: ${event.toolName}`;
  if (event.type === 'assistant_text_delta') return 'Responding';
  if (event.type === 'context_usage') return 'Checking context';
  return event.type.replaceAll('_', ' ');
}

function displayNameForRootOrdinal(ordinal: number): string {
  const names = [
    'Curie',
    'Turing',
    'Noether',
    'Euler',
    'Hopper',
    'Lovelace',
    'Tesla',
    'Faraday',
    'Gauss',
    'Bohr',
  ];
  const base = names[ordinal % names.length]!;
  const generation = Math.floor(ordinal / names.length) + 1;
  return generation === 1 ? base : `${base} ${generation}`;
}

function cloneRun(run: SubagentRun): SubagentRun {
  return {
    ...run,
    writeScopes: [...run.writeScopes],
    attentionRequired: run.attentionRequired ? { ...run.attentionRequired } : undefined,
    result: run.result
      ? {
          ...run.result,
          evidence: run.result.evidence ? [...run.result.evidence] : undefined,
          filesRead: run.result.filesRead ? [...run.result.filesRead] : undefined,
          filesChanged: run.result.filesChanged ? [...run.result.filesChanged] : undefined,
          tests: run.result.tests ? [...run.result.tests] : undefined,
          blockers: run.result.blockers ? [...run.result.blockers] : undefined,
          nextSteps: run.result.nextSteps ? [...run.result.nextSteps] : undefined,
          errors: run.result.errors ? [...run.result.errors] : undefined,
          usage: run.result.usage ? { ...run.result.usage } : undefined,
          metrics: run.result.metrics ? { ...run.result.metrics } : undefined,
        }
      : undefined,
    metrics: run.metrics ? { ...run.metrics } : undefined,
  };
}

function createLiveMetrics(): SubagentRunMetrics {
  return {
    turns: 0,
    modelRequests: 0,
    modelDurationMs: 0,
    resourceReads: 0,
    uniqueResourceReads: 0,
    duplicateResourceReads: 0,
    contextPackResources: 0,
    contextLoads: 0,
    writeCalls: 0,
    editCalls: 0,
    submitAttempts: 0,
    submitRejected: 0,
    submitSucceeded: 0,
    schemaIssueCount: 0,
    validateCalls: 0,
    validateSucceeded: 0,
    diffCalls: 0,
    diffSucceeded: 0,
    permissionWaitCount: 0,
    permissionWaitMs: 0,
    phase: 'loading_context',
  };
}

/**
 * Tracks active execution time separately from time spent waiting for a human
 * permission decision. Permission pauses never consume the model/tool runtime
 * budget, but they retain an independent bounded lease so an abandoned prompt
 * cannot occupy a coordinator slot forever.
 */
function createExecutionDeadline(pending: PendingRun, maxRunMs: number): ExecutionDeadline {
  let remainingMs = maxRunMs;
  let activeStartedAt: number | undefined;
  let runTimer: ReturnType<typeof setTimeout> | undefined;
  let permissionTimer: ReturnType<typeof setTimeout> | undefined;
  let settled = false;
  let rejectDeadline!: (error: unknown) => void;
  const promise = new Promise<never>((_resolve, reject) => {
    rejectDeadline = reject;
  });

  const clearRunTimer = () => {
    if (runTimer) clearTimeout(runTimer);
    runTimer = undefined;
  };
  const clearPermissionTimer = () => {
    if (permissionTimer) clearTimeout(permissionTimer);
    permissionTimer = undefined;
  };
  const expire = (error: SubagentError) => {
    if (settled) return;
    settled = true;
    clearRunTimer();
    clearPermissionTimer();
    snapshotPermissionWait(pending);
    pending.controller.abort(error);
    rejectDeadline(error);
  };
  const armRunTimer = () => {
    if (settled || activeStartedAt !== undefined) return;
    activeStartedAt = Date.now();
    runTimer = setTimeout(
      () => expire(new SubagentError('AGENT_TIMEOUT', 'Sub-agent timed out.')),
      Math.max(0, remainingMs),
    );
  };

  armRunTimer();
  return {
    promise,
    pauseForPermission() {
      if (settled || activeStartedAt === undefined) return;
      remainingMs = Math.max(0, remainingMs - (Date.now() - activeStartedAt));
      activeStartedAt = undefined;
      clearRunTimer();
      if (remainingMs === 0) {
        expire(new SubagentError('AGENT_TIMEOUT', 'Sub-agent timed out.'));
        return;
      }
      // This is an approval lease, not execution budget. It prevents an
      // unattended browser prompt from retaining an active child indefinitely.
      permissionTimer ??= setTimeout(
        () =>
          expire(
            new SubagentError('AGENT_PERMISSION_TIMEOUT', permissionTimeoutSummary(pending.run)),
          ),
        maxRunMs,
      );
    },
    resumeAfterPermission() {
      if (settled || pending.permissionRequests.size > 0) return;
      clearPermissionTimer();
      armRunTimer();
    },
    stop() {
      if (settled) return;
      settled = true;
      clearRunTimer();
      clearPermissionTimer();
      activeStartedAt = undefined;
    },
  };
}

function markPermissionRequested(
  pending: PendingRun,
  event: Extract<AgentStreamEvent, { type: 'permission_request' }>,
): void {
  const shouldPauseBudget = pending.permissionRequests.size === 0;
  if (!pending.permissionRequests.has(event.requestId)) {
    const now = Date.now();
    pending.permissionRequests.set(event.requestId, { toolName: event.toolName, requestedAt: now });
    pending.permissionWaitStartedAt ??= now;
    const metrics = pending.run.metrics ?? (pending.run.metrics = createLiveMetrics());
    metrics.permissionWaitCount = (metrics.permissionWaitCount ?? 0) + 1;
  }
  const first = [...pending.permissionRequests.entries()].sort(
    (left, right) => left[1].requestedAt - right[1].requestedAt,
  )[0];
  if (first) {
    pending.run.attentionRequired = {
      type: 'permission',
      requestId: first[0],
      toolName: first[1].toolName,
      requestedAt: new Date(first[1].requestedAt).toISOString(),
    };
  }
  snapshotPermissionWait(pending);
  if (shouldPauseBudget) pending.executionDeadline?.pauseForPermission();
}

function markPermissionResolved(
  pending: PendingRun,
  event: Extract<AgentStreamEvent, { type: 'permission_resolved' }>,
): void {
  pending.permissionRequests.delete(event.requestId);
  if (pending.permissionRequests.size === 0) {
    snapshotPermissionWait(pending, true);
    pending.run.attentionRequired = undefined;
    pending.executionDeadline?.resumeAfterPermission();
    return;
  }
  const first = [...pending.permissionRequests.entries()].sort(
    (left, right) => left[1].requestedAt - right[1].requestedAt,
  )[0];
  if (first) {
    pending.run.attentionRequired = {
      type: 'permission',
      requestId: first[0],
      toolName: first[1].toolName,
      requestedAt: new Date(first[1].requestedAt).toISOString(),
    };
  }
  snapshotPermissionWait(pending);
}

function snapshotPermissionWait(pending: PendingRun, closeWindow = false): void {
  const now = Date.now();
  const activeMs = pending.permissionWaitStartedAt
    ? Math.max(0, now - pending.permissionWaitStartedAt)
    : 0;
  const metrics = pending.run.metrics ?? (pending.run.metrics = createLiveMetrics());
  metrics.permissionWaitMs = Math.max(
    metrics.permissionWaitMs ?? 0,
    pending.permissionWaitMs + activeMs,
  );
  if (closeWindow && pending.permissionWaitStartedAt !== undefined) {
    pending.permissionWaitMs += activeMs;
    pending.permissionWaitStartedAt = undefined;
    metrics.permissionWaitMs = Math.max(metrics.permissionWaitMs, pending.permissionWaitMs);
  }
}

const METRIC_COUNTER_KEYS: ReadonlyArray<
  Exclude<
    keyof SubagentRunMetrics,
    | 'phase'
    | 'firstWriteAfterMs'
    | 'permissionWaitCount'
    | 'permissionWaitMs'
    | 'writerWaitMs'
    | 'lastMilestone'
  >
> = [
  'turns',
  'modelRequests',
  'modelDurationMs',
  'resourceReads',
  'uniqueResourceReads',
  'duplicateResourceReads',
  'contextPackResources',
  'contextLoads',
  'writeCalls',
  'editCalls',
  'submitAttempts',
  'submitRejected',
  'submitSucceeded',
  'schemaIssueCount',
  'validateCalls',
  'validateSucceeded',
  'diffCalls',
  'diffSucceeded',
];

function mergeReportedMetrics(pending: PendingRun, reported: Partial<SubagentRunMetrics>): void {
  const metrics = pending.run.metrics ?? (pending.run.metrics = createLiveMetrics());
  for (const key of METRIC_COUNTER_KEYS) {
    const value = reported[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      const normalized = Math.max(0, value);
      // A tool-use-start event can only observe an attempted resource key. The
      // executor is authoritative about how many distinct resources were
      // actually admitted after dedupe and the read budget are applied, so its
      // cumulative snapshot must be allowed to correct that provisional count.
      metrics[key] =
        key === 'uniqueResourceReads' ? normalized : Math.max(metrics[key], normalized);
    }
  }
  if (
    typeof reported.firstWriteAfterMs === 'number' &&
    Number.isFinite(reported.firstWriteAfterMs)
  ) {
    metrics.firstWriteAfterMs =
      metrics.firstWriteAfterMs === undefined
        ? Math.max(0, reported.firstWriteAfterMs)
        : Math.min(metrics.firstWriteAfterMs, Math.max(0, reported.firstWriteAfterMs));
  }
  for (const key of ['permissionWaitCount', 'permissionWaitMs', 'writerWaitMs'] as const) {
    const value = reported[key];
    if (typeof value === 'number' && Number.isFinite(value)) {
      metrics[key] = Math.max(metrics[key] ?? 0, Math.max(0, value));
    }
  }
  if (typeof reported.lastMilestone === 'string' && reported.lastMilestone.trim()) {
    metrics.lastMilestone = reported.lastMilestone.trim();
  }
  // Executor snapshots describe the current workflow phase. Page repair is a
  // cycle (repairing -> submitted -> validating -> diffing), not a monotonic
  // numeric progression, so a linear rank would leave repaired runs stuck in
  // the earlier "repairing" phase.
  if (reported.phase && metrics.phase !== 'completed') metrics.phase = reported.phase;
  snapshotPermissionWait(pending);
}

function mergeLiveUsage(
  target: Record<string, number>,
  reported: Record<string, number> | undefined,
): void {
  if (!reported) return;
  for (const [key, value] of Object.entries(reported)) {
    if (!Number.isFinite(value)) continue;
    // Executors report cumulative snapshots. Keeping the largest value makes
    // duplicate event delivery harmless and preserves the last complete model
    // turn when a later tool or permission wait is aborted.
    target[key] = Math.max(target[key] ?? 0, Math.max(0, value));
  }
}

async function settleExecutorForFinalMetrics(
  execution: ReturnType<SubagentExecutor>,
  timeoutMs: number,
): Promise<Awaited<ReturnType<SubagentExecutor>> | undefined> {
  return await new Promise((resolve) => {
    let settled = false;
    const timer = setTimeout(
      () => {
        if (settled) return;
        settled = true;
        resolve(undefined);
      },
      Math.max(0, timeoutMs),
    );
    execution.then(
      (output) => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(output);
      },
      () => {
        if (settled) return;
        settled = true;
        clearTimeout(timer);
        resolve(undefined);
      },
    );
  });
}

function updateLiveMetrics(pending: PendingRun, event: AgentStreamEvent): void {
  const metrics = pending.run.metrics ?? (pending.run.metrics = createLiveMetrics());
  const turnKey = event.type === 'assistant_message' ? event.messageId : undefined;
  if (turnKey && !pending.turnIds.has(turnKey)) {
    pending.turnIds.add(turnKey);
    metrics.turns = Math.max(metrics.turns, pending.turnIds.size);
    // Every completed assistant message proves at least one model request. The
    // executor snapshot may later raise this count when retries were involved.
    metrics.modelRequests = Math.max(metrics.modelRequests, pending.turnIds.size);
  }
  if (event.type === 'tool_result') {
    updateLiveToolResultMetrics(pending, event);
    return;
  }
  if (event.type !== 'tool_use_start') return;
  if (event.toolName === 'ReadMcpResource' || event.toolName === 'ReadSkillResource') {
    metrics.resourceReads += 1;
    const key = resourceMetricKey(event.toolName, event.input);
    if (pending.resourceKeys.has(key)) metrics.duplicateResourceReads += 1;
    else pending.resourceKeys.add(key);
    metrics.uniqueResourceReads = pending.resourceKeys.size;
    metrics.phase = 'loading_context';
  }
  if (event.toolName === 'Write') metrics.writeCalls += 1;
  if (event.toolName === 'Edit') metrics.editCalls += 1;
  if (event.toolName.endsWith('locode_page__submit')) {
    metrics.writeCalls += 1;
    metrics.submitAttempts += 1;
  }
  if (isPageValidateMetricTool(event.toolName)) metrics.validateCalls += 1;
  if (isPageDiffMetricTool(event.toolName)) metrics.diffCalls += 1;
  if (
    event.toolName === 'Write' ||
    event.toolName === 'Edit' ||
    event.toolName.endsWith('locode_page__submit')
  ) {
    if (metrics.firstWriteAfterMs === undefined) {
      metrics.firstWriteAfterMs = Math.max(
        0,
        Date.now() - Date.parse(pending.run.startedAt ?? pending.run.createdAt),
      );
    }
    metrics.phase = 'writing';
  } else if (isPageValidateMetricTool(event.toolName)) {
    metrics.phase = 'validating';
  } else if (isPageDiffMetricTool(event.toolName)) {
    metrics.phase = 'diffing';
  }
}

function updateLiveToolResultMetrics(
  pending: PendingRun,
  event: Extract<AgentStreamEvent, { type: 'tool_result' }>,
): void {
  if (pending.toolResultIds.has(event.toolUseId)) return;
  pending.toolResultIds.add(event.toolUseId);
  const toolName = event.toolName ?? '';
  const metrics = pending.run.metrics ?? (pending.run.metrics = createLiveMetrics());
  const data = event.result && typeof event.result === 'object' ? event.result : undefined;
  if (toolName.endsWith('locode_page__context') && !event.isError) {
    metrics.contextLoads += 1;
    const resourceCount =
      data && 'contextResourceCount' in data ? data.contextResourceCount : undefined;
    if (typeof resourceCount === 'number' && Number.isFinite(resourceCount)) {
      metrics.contextPackResources = Math.max(metrics.contextPackResources, resourceCount);
    }
    metrics.phase = 'generating';
  } else if (toolName.endsWith('locode_page__submit')) {
    if (event.isError) {
      metrics.submitRejected += 1;
      const issueCount = data && 'issueCount' in data ? data.issueCount : undefined;
      if (typeof issueCount === 'number' && Number.isFinite(issueCount)) {
        metrics.schemaIssueCount += Math.max(0, issueCount);
      }
      metrics.phase = 'repairing';
    } else {
      metrics.submitSucceeded += 1;
      metrics.phase = 'submitted';
    }
  } else if (isPageValidateMetricTool(toolName) && !event.isError) {
    metrics.validateSucceeded += 1;
    metrics.phase = 'validating';
  } else if (isPageDiffMetricTool(toolName) && !event.isError) {
    metrics.diffSucceeded += 1;
    metrics.phase = 'diffing';
  }
}

function isPageValidateMetricTool(name: string): boolean {
  return name.endsWith('artifact__validate') || name.endsWith('locode_page__validate');
}

function isPageDiffMetricTool(name: string): boolean {
  return name.endsWith('artifact__diff') || name.endsWith('locode_page__diff');
}

function resourceMetricKey(toolName: string, input: unknown): string {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return `${toolName}:unknown`;
  const source = input as Record<string, unknown>;
  return `${toolName}:${String(source.server ?? '')}:${String(source.uri ?? 'unknown')}`;
}

function terminalSourceForRun(run: SubagentRun): string {
  const code = run.result?.errorCode;
  if (code === 'AGENT_PERMISSION_TIMEOUT') return 'permission_timeout';
  if (code === 'AGENT_TIMEOUT') return 'coordinator_timeout';
  if (run.state === 'canceled' || run.state === 'interrupted') return 'cancel';
  return 'executor';
}

function timeoutSummary(run: SubagentRun): string {
  if (run.agentType !== 'locode-page-writer') return 'Sub-agent timed out.';
  const metrics = run.metrics ?? createLiveMetrics();
  const startedAt = Date.parse(run.startedAt ?? run.createdAt);
  const elapsed = formatCoordinatorElapsed(Date.now() - startedAt);
  const writes = metrics.writeCalls + metrics.editCalls;
  return `实际运行${elapsed}；上下文包${metrics.contextPackResources}份；额外读取${metrics.resourceReads}份（${metrics.uniqueResourceReads}份唯一）；${writes === 0 ? '未发生文件写入' : `已尝试${writes}次文件写入`}。`;
}

function permissionTimeoutSummary(run: SubagentRun): string {
  const metrics = run.metrics ?? createLiveMetrics();
  const waited = formatCoordinatorElapsed(metrics.permissionWaitMs ?? 0);
  const toolName = run.attentionRequired?.toolName ?? 'workspace write';
  if (run.agentType === 'locode-page-writer') {
    return `${timeoutSummary(run)} 页面内容已生成并发起提交，但等待 ${toolName} 授权${waited}未获处理；工作区未完成写入。`;
  }
  return `Sub-agent waited ${waited} for ${toolName} permission and could not continue.`;
}

function formatCoordinatorElapsed(durationMs: number): string {
  const totalSeconds = Math.max(0, Math.floor(durationMs / 1_000));
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return minutes > 0 ? `${minutes}分${seconds}秒` : `${seconds}秒`;
}

function subagentErrorCode(error: unknown): string {
  if (error instanceof SubagentError) return error.code;
  if (error && typeof error === 'object') {
    const code = (error as { code?: unknown }).code;
    if (
      code === 'AGENT_WORKSPACE_CAS_UNAVAILABLE' ||
      code === 'AGENT_WRITE_SCOPE_VIOLATION' ||
      code === 'AGENT_WRITE_CONFLICT'
    )
      return code;
  }
  return 'AGENT_FAILED';
}

function truncateUtf8(value: string, maxBytes: number): string {
  if (utf8Length(value) <= maxBytes) return value;
  let low = 0;
  let high = value.length;
  while (low < high) {
    const middle = Math.ceil((low + high) / 2);
    if (utf8Length(value.slice(0, middle)) <= maxBytes) low = middle;
    else high = middle - 1;
  }
  return value.slice(0, low);
}

function utf8Length(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, Math.floor(value)));
}

class AsyncEventQueue<T> implements AsyncIterable<T> {
  private values: T[] = [];
  private waiters: Array<(result: IteratorResult<T>) => void> = [];
  private closed = false;

  push(value: T): void {
    if (this.closed) return;
    const waiter = this.waiters.shift();
    if (waiter) waiter({ value, done: false });
    else {
      this.values.push(value);
      if (this.values.length > 512) this.values.shift();
    }
  }

  close(): void {
    if (this.closed) return;
    this.closed = true;
    for (const waiter of this.waiters.splice(0)) waiter({ value: undefined, done: true });
  }

  [Symbol.asyncIterator](): AsyncIterator<T> {
    return {
      next: () => {
        const value = this.values.shift();
        if (value !== undefined) return Promise.resolve({ value, done: false });
        if (this.closed) return Promise.resolve({ value: undefined, done: true });
        return new Promise((resolve) => this.waiters.push(resolve));
      },
    };
  }
}
