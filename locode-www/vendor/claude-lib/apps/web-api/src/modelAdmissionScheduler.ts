import { createHash } from 'node:crypto';
import type {
  ModelAdmissionLease,
  ModelAdmissionPoolDescriptor,
  ModelAdmissionPriority,
  ModelAdmissionReleaseOutcome,
  ModelAdmissionRequest,
  ModelEndpointKind,
  ModelRetryAdmissionRequest,
  ModelRetryAdmissionResult,
} from '@local/claude-code-agent-runtime/core';

export type {
  ModelAdmissionLease,
  ModelAdmissionPoolDescriptor,
  ModelAdmissionPriority,
  ModelAdmissionReleaseOutcome,
  ModelAdmissionRequest,
  ModelEndpointKind,
  ModelRetryAdmissionRequest,
  ModelRetryAdmissionResult,
} from '@local/claude-code-agent-runtime/core';

export interface ModelAdmissionSchedulerOptions {
  endpointKind?: ModelEndpointKind;
  remoteInitialConcurrency?: number;
  remoteMaxConcurrency?: number;
  localMaxConcurrency?: number;
  queueLimit?: number;
  rootRetryLimit?: number;
  rootRetryWaitLimitMs?: number;
  additiveIncreaseSuccesses?: number;
  now?: () => number;
  random?: () => number;
  sleep?: (delayMs: number, signal: AbortSignal) => Promise<void>;
}

export interface ModelAdmissionEnvironmentConfig {
  scheduler: ModelAdmissionScheduler;
  maxRetries: number;
}

/**
 * Non-terminal status frames mirrored into the model NDJSON stream. These
 * deliberately contain no endpoint, credential, request body, or provider
 * header values.
 */
export interface ModelSchedulerStatusEvent {
  type: 'scheduler_status';
  phase:
    | 'queued'
    | 'admitted'
    | 'waiting_rate_limit'
    | 'retrying'
    | 'resumed'
    | 'released'
    | 'failed';
  state: 'queued' | 'waiting_rate_limit' | 'running';
  attempt: number;
  retryAt?: string;
  limitingDimension?: string;
  queueWaitMs?: number;
  limit?: number;
  poolId?: string;
  errorCode?: string;
}

type ModelSchedulerStatusListener = (event: ModelSchedulerStatusEvent) => void;

interface PoolState {
  id: string;
  endpointKind: 'local' | 'remote';
  initialLimit: number;
  maxLimit: number;
  currentLimit: number;
  active: number;
  activeForeground: number;
  activeBackground: number;
  queue: Waiter[];
  cooldownUntil: number;
  cooldownDimension?: string;
  cooldownTimer?: ReturnType<typeof setTimeout>;
  successes: number;
  foregroundBurst: number;
  lastRoot: Partial<Record<ModelAdmissionPriority, string>>;
}

interface Waiter {
  input: ModelAdmissionRequest;
  enqueuedAt: number;
  resolve: (lease: ModelAdmissionLease) => void;
  reject: (error: Error) => void;
  abort: () => void;
}

interface RetryBudget {
  retries: number;
  waitMs: number;
  updatedAt: number;
}

const DEFAULT_REMOTE_INITIAL_CONCURRENCY = 2;
const DEFAULT_REMOTE_MAX_CONCURRENCY = 4;
const DEFAULT_LOCAL_MAX_CONCURRENCY = 1;
const DEFAULT_QUEUE_LIMIT = 32;
const DEFAULT_ROOT_RETRY_LIMIT = 6;
const DEFAULT_ROOT_RETRY_WAIT_LIMIT_MS = 90_000;
const DEFAULT_ADDITIVE_INCREASE_SUCCESSES = 8;
const DEFAULT_OVERLOAD_COOLDOWN_MS = 500;
const RETRY_BUDGET_TTL_MS = 15 * 60_000;
const OVERLOAD_STATUS_CODES = new Set([429, 503, 529]);

/**
 * Process-local admission controller shared by every model adapter in web-api.
 * Pool identifiers contain only digests; credentials and URL query strings are
 * never retained in queue state or surfaced in diagnostics.
 */
export class ModelAdmissionScheduler {
  private readonly endpointKind: ModelEndpointKind;
  private readonly remoteInitialConcurrency: number;
  private readonly remoteMaxConcurrency: number;
  private readonly localMaxConcurrency: number;
  private readonly queueLimit: number;
  private readonly rootRetryLimit: number;
  private readonly rootRetryWaitLimitMs: number;
  private readonly additiveIncreaseSuccesses: number;
  private readonly now: () => number;
  private readonly random: () => number;
  private readonly sleep: (delayMs: number, signal: AbortSignal) => Promise<void>;
  private readonly pools = new Map<string, PoolState>();
  private readonly retryBudgets = new Map<string, RetryBudget>();
  private readonly listeners = new Map<string, Set<ModelSchedulerStatusListener>>();
  private queued = 0;

  constructor(options: ModelAdmissionSchedulerOptions = {}) {
    this.endpointKind = options.endpointKind ?? 'auto';
    this.remoteMaxConcurrency = Math.min(
      DEFAULT_REMOTE_MAX_CONCURRENCY,
      positiveInteger(options.remoteMaxConcurrency, DEFAULT_REMOTE_MAX_CONCURRENCY),
    );
    this.remoteInitialConcurrency = Math.min(
      this.remoteMaxConcurrency,
      positiveInteger(options.remoteInitialConcurrency, DEFAULT_REMOTE_INITIAL_CONCURRENCY),
    );
    this.localMaxConcurrency = Math.min(
      2,
      positiveInteger(options.localMaxConcurrency, DEFAULT_LOCAL_MAX_CONCURRENCY),
    );
    this.queueLimit = positiveInteger(options.queueLimit, DEFAULT_QUEUE_LIMIT);
    this.rootRetryLimit = positiveInteger(options.rootRetryLimit, DEFAULT_ROOT_RETRY_LIMIT);
    this.rootRetryWaitLimitMs = positiveInteger(
      options.rootRetryWaitLimitMs,
      DEFAULT_ROOT_RETRY_WAIT_LIMIT_MS,
    );
    this.additiveIncreaseSuccesses = positiveInteger(
      options.additiveIncreaseSuccesses,
      DEFAULT_ADDITIVE_INCREASE_SUCCESSES,
    );
    this.now = options.now ?? Date.now;
    this.random = options.random ?? Math.random;
    this.sleep = options.sleep ?? abortableDelay;
  }

  subscribe(requestId: string, listener: ModelSchedulerStatusListener): () => void {
    const listeners = this.listeners.get(requestId) ?? new Set<ModelSchedulerStatusListener>();
    listeners.add(listener);
    this.listeners.set(requestId, listeners);
    return () => {
      const current = this.listeners.get(requestId);
      if (!current) return;
      current.delete(listener);
      if (current.size === 0) this.listeners.delete(requestId);
    };
  }

  acquire(input: ModelAdmissionRequest): Promise<ModelAdmissionLease> {
    const pool = this.poolFor(input.pool);
    if (input.signal.aborted) {
      this.emitStatus(input, {
        phase: 'failed',
        state: 'queued',
        poolId: pool.id,
        limit: pool.currentLimit,
        errorCode: 'AGENT_CANCELED',
      });
      return Promise.reject(admissionError('AGENT_CANCELED', 'The model request was canceled.'));
    }
    const cooldownMs = Math.max(0, pool.cooldownUntil - this.now());
    const canAdmitWithoutQueue =
      cooldownMs === 0 && pool.queue.length === 0 && pool.active < pool.currentLimit;
    if (this.queued >= this.queueLimit && !canAdmitWithoutQueue) {
      this.emitStatus(input, {
        phase: 'failed',
        state: 'queued',
        poolId: pool.id,
        limit: pool.currentLimit,
        errorCode: 'AGENT_MODEL_QUEUE_FULL',
      });
      return Promise.reject(
        admissionError(
          'AGENT_MODEL_QUEUE_FULL',
          `The model admission queue is full (${this.queueLimit}).`,
        ),
      );
    }

    this.emitStatus(input, {
      phase: cooldownMs > 0 ? 'waiting_rate_limit' : input.attempt > 0 ? 'retrying' : 'queued',
      state: cooldownMs > 0 ? 'waiting_rate_limit' : 'queued',
      poolId: pool.id,
      limit: pool.currentLimit,
      ...(cooldownMs > 0
        ? {
            retryAt: new Date(pool.cooldownUntil).toISOString(),
            limitingDimension: pool.cooldownDimension,
          }
        : {}),
    });
    return new Promise<ModelAdmissionLease>((resolve, reject) => {
      const waiter: Waiter = {
        input,
        enqueuedAt: this.now(),
        resolve,
        reject,
        abort: () => {
          const index = pool.queue.indexOf(waiter);
          if (index < 0) return;
          pool.queue.splice(index, 1);
          this.queued -= 1;
          input.signal.removeEventListener('abort', waiter.abort);
          if (pool.queue.length === 0 && pool.cooldownTimer) {
            clearTimeout(pool.cooldownTimer);
            pool.cooldownTimer = undefined;
          }
          this.emitStatus(input, {
            phase: 'failed',
            state: 'queued',
            poolId: pool.id,
            limit: pool.currentLimit,
            errorCode: 'AGENT_CANCELED',
          });
          reject(admissionError('AGENT_CANCELED', 'The model request was canceled while queued.'));
        },
      };
      input.signal.addEventListener('abort', waiter.abort, { once: true });
      pool.queue.push(waiter);
      this.queued += 1;
      this.pump(pool);
    });
  }

  async waitForRetry(input: ModelRetryAdmissionRequest): Promise<ModelRetryAdmissionResult> {
    const retryAfterMs = retryDelayFromHeaders(input.headers, this.now());
    const waitingForRateLimit =
      OVERLOAD_STATUS_CODES.has(input.status ?? 0) || retryAfterMs !== undefined;
    const retryState = waitingForRateLimit ? 'waiting_rate_limit' : 'queued';
    const pool = this.poolFor(input.pool);
    if (input.signal.aborted) {
      this.emitStatus(input, {
        phase: 'failed',
        state: retryState,
        poolId: pool.id,
        limit: pool.currentLimit,
        errorCode: 'AGENT_CANCELED',
      });
      throw admissionError('AGENT_CANCELED', 'The model request was canceled.');
    }
    this.pruneRetryBudgets();
    const jitterCap = Math.min(
      Math.max(0, input.maxDelayMs),
      Math.max(0, input.baseDelayMs) * 2 ** Math.max(0, input.attempt),
    );
    const jitterMs = this.random() * jitterCap;
    const cooldownMs = Math.max(0, pool.cooldownUntil - this.now());
    const delayMs = Math.max(retryAfterMs ?? 0, jitterMs, cooldownMs);
    const budget = this.retryBudgets.get(input.rootRunId) ?? {
      retries: 0,
      waitMs: 0,
      updatedAt: this.now(),
    };
    if (
      budget.retries >= this.rootRetryLimit ||
      budget.waitMs + delayMs > this.rootRetryWaitLimitMs
    ) {
      this.emitStatus(input, {
        phase: 'failed',
        state: retryState,
        poolId: pool.id,
        limit: pool.currentLimit,
        errorCode: 'AGENT_RATE_LIMIT_BUDGET_EXHAUSTED',
      });
      throw admissionError(
        'AGENT_RATE_LIMIT_BUDGET_EXHAUSTED',
        `The root model retry budget is exhausted (${budget.retries}/${this.rootRetryLimit} retries, ${Math.round(budget.waitMs)}/${this.rootRetryWaitLimitMs} ms).`,
      );
    }
    budget.retries += 1;
    budget.waitMs += delayMs;
    budget.updatedAt = this.now();
    this.retryBudgets.set(input.rootRunId, budget);

    const limitingDimension = retryLimitDimension(input.headers);
    this.emitStatus(input, {
      phase: waitingForRateLimit ? 'waiting_rate_limit' : 'retrying',
      state: retryState,
      poolId: pool.id,
      limit: pool.currentLimit,
      retryAt: new Date(this.now() + delayMs).toISOString(),
      limitingDimension,
    });
    try {
      await this.sleep(delayMs, input.signal);
    } catch (error) {
      this.emitStatus(input, {
        phase: 'failed',
        state: retryState,
        poolId: pool.id,
        limit: pool.currentLimit,
        errorCode: errorCode(error) ?? 'AGENT_CANCELED',
      });
      throw error;
    }
    this.emitStatus(input, {
      phase: 'resumed',
      state: 'queued',
      poolId: pool.id,
      limit: pool.currentLimit,
    });
    return {
      delayMs,
      retryAfterMs,
      dimension: limitingDimension,
      poolId: pool.id,
      limit: pool.currentLimit,
      retryBudgetRemaining: this.rootRetryLimit - budget.retries,
      retryWaitRemainingMs: Math.max(0, this.rootRetryWaitLimitMs - budget.waitMs),
    };
  }

  snapshot(): Array<{
    poolId: string;
    endpointKind: 'local' | 'remote';
    active: number;
    queued: number;
    limit: number;
    maxLimit: number;
    cooldownUntil: number;
  }> {
    return [...this.pools.values()].map((pool) => ({
      poolId: pool.id,
      endpointKind: pool.endpointKind,
      active: pool.active,
      queued: pool.queue.length,
      limit: pool.currentLimit,
      maxLimit: pool.maxLimit,
      cooldownUntil: pool.cooldownUntil,
    }));
  }

  private poolFor(descriptor: ModelAdmissionPoolDescriptor): PoolState {
    const id = safePoolId(descriptor);
    const existing = this.pools.get(id);
    if (existing) return existing;
    const endpointKind = resolveEndpointKind(
      descriptor.endpointKind === undefined || descriptor.endpointKind === 'auto'
        ? this.endpointKind
        : descriptor.endpointKind,
      descriptor.baseURL,
    );
    const maxLimit =
      endpointKind === 'local' ? this.localMaxConcurrency : this.remoteMaxConcurrency;
    const initialLimit = endpointKind === 'local' ? 1 : this.remoteInitialConcurrency;
    const pool: PoolState = {
      id,
      endpointKind,
      initialLimit,
      maxLimit,
      currentLimit: Math.min(initialLimit, maxLimit),
      active: 0,
      activeForeground: 0,
      activeBackground: 0,
      queue: [],
      cooldownUntil: 0,
      successes: 0,
      foregroundBurst: 0,
      lastRoot: {},
    };
    this.pools.set(id, pool);
    return pool;
  }

  private pump(pool: PoolState): void {
    if (pool.queue.length === 0) return;
    const cooldownMs = pool.cooldownUntil - this.now();
    if (cooldownMs > 0) {
      if (!pool.cooldownTimer) {
        pool.cooldownTimer = setTimeout(() => {
          pool.cooldownTimer = undefined;
          this.pump(pool);
        }, cooldownMs);
      }
      return;
    }
    if (pool.cooldownTimer) {
      clearTimeout(pool.cooldownTimer);
      pool.cooldownTimer = undefined;
    }

    while (pool.active < pool.currentLimit && pool.queue.length > 0) {
      const waiter = this.selectWaiter(pool);
      if (!waiter) break;
      const index = pool.queue.indexOf(waiter);
      if (index < 0) break;
      pool.queue.splice(index, 1);
      this.queued -= 1;
      waiter.input.signal.removeEventListener('abort', waiter.abort);
      if (waiter.input.signal.aborted) {
        this.emitStatus(waiter.input, {
          phase: 'failed',
          state: 'queued',
          poolId: pool.id,
          limit: pool.currentLimit,
          errorCode: 'AGENT_CANCELED',
        });
        waiter.reject(admissionError('AGENT_CANCELED', 'The model request was canceled.'));
        continue;
      }
      pool.active += 1;
      if (waiter.input.priority === 'foreground') pool.activeForeground += 1;
      else pool.activeBackground += 1;
      const queueWaitMs = Math.max(0, this.now() - waiter.enqueuedAt);
      let released = false;
      this.emitStatus(waiter.input, {
        phase: 'admitted',
        state: 'running',
        poolId: pool.id,
        limit: pool.currentLimit,
        queueWaitMs,
      });
      waiter.resolve({
        poolId: pool.id,
        endpointKind: pool.endpointKind,
        queueWaitMs,
        active: pool.active,
        limit: pool.currentLimit,
        release: (outcome) => {
          if (released) return;
          released = true;
          pool.active = Math.max(0, pool.active - 1);
          if (waiter.input.priority === 'foreground') {
            pool.activeForeground = Math.max(0, pool.activeForeground - 1);
          } else {
            pool.activeBackground = Math.max(0, pool.activeBackground - 1);
          }
          this.recordOutcome(pool, outcome);
          this.emitStatus(waiter.input, {
            phase: 'released',
            state: 'running',
            poolId: pool.id,
            limit: pool.currentLimit,
          });
          this.pump(pool);
        },
      });
    }
  }

  private selectWaiter(pool: PoolState): Waiter | undefined {
    const foreground = pool.queue.filter((waiter) => waiter.input.priority === 'foreground');
    const background = pool.queue.filter((waiter) => waiter.input.priority === 'background');
    let priority: ModelAdmissionPriority;
    if (foreground.length === 0) {
      priority = 'background';
      pool.foregroundBurst = 0;
    } else if (background.length === 0) {
      priority = 'foreground';
      pool.foregroundBurst += 1;
    } else if (pool.foregroundBurst >= 4) {
      priority = 'background';
      pool.foregroundBurst = 0;
    } else if (pool.activeForeground === 0) {
      // Keep one soft slot for the main agent before lending capacity to workers.
      priority = 'foreground';
      pool.foregroundBurst += 1;
    } else {
      priority = 'foreground';
      pool.foregroundBurst += 1;
    }
    const candidates = priority === 'foreground' ? foreground : background;
    return fairRootCandidate(candidates, pool.lastRoot[priority], (rootRunId) => {
      pool.lastRoot[priority] = rootRunId;
    });
  }

  private recordOutcome(pool: PoolState, outcome: ModelAdmissionReleaseOutcome): void {
    if (OVERLOAD_STATUS_CODES.has(outcome.status ?? 0)) {
      this.applyOverload(pool, outcome.headers);
      return;
    }
    if (!outcome.success || outcome.aborted) {
      pool.successes = 0;
      return;
    }
    pool.successes += 1;
    if (pool.successes >= this.additiveIncreaseSuccesses && pool.currentLimit < pool.maxLimit) {
      pool.currentLimit += 1;
      pool.successes = 0;
    }
  }

  private applyOverload(pool: PoolState, headers: Headers | undefined): void {
    pool.successes = 0;
    pool.currentLimit = Math.max(1, Math.floor(pool.currentLimit / 2));
    // A provider that omits Retry-After still needs a short shared cooldown.
    // Otherwise releasing the failed lease immediately pumps every queued
    // request into the same overloaded endpoint before per-request retry
    // backoff can help.
    const delayMs =
      retryDelayFromHeaders(headers, this.now()) ??
      DEFAULT_OVERLOAD_COOLDOWN_MS + this.random() * DEFAULT_OVERLOAD_COOLDOWN_MS;
    pool.cooldownUntil = Math.max(pool.cooldownUntil, this.now() + delayMs);
    pool.cooldownDimension = retryLimitDimension(headers);
    if (pool.cooldownTimer) {
      clearTimeout(pool.cooldownTimer);
      pool.cooldownTimer = undefined;
    }
    if (delayMs > 0) {
      for (const waiter of pool.queue) {
        this.emitStatus(waiter.input, {
          phase: 'waiting_rate_limit',
          state: 'waiting_rate_limit',
          poolId: pool.id,
          limit: pool.currentLimit,
          retryAt: new Date(pool.cooldownUntil).toISOString(),
          limitingDimension: pool.cooldownDimension,
        });
      }
    }
  }

  private pruneRetryBudgets(): void {
    const expiresBefore = this.now() - RETRY_BUDGET_TTL_MS;
    for (const [rootRunId, budget] of this.retryBudgets) {
      if (budget.updatedAt < expiresBefore) this.retryBudgets.delete(rootRunId);
    }
  }

  private emitStatus(
    input: Pick<ModelAdmissionRequest, 'requestId' | 'attempt'>,
    event: Omit<ModelSchedulerStatusEvent, 'type' | 'attempt'>,
  ): void {
    const listeners = this.listeners.get(input.requestId);
    if (!listeners?.size) return;
    const value: ModelSchedulerStatusEvent = {
      type: 'scheduler_status',
      attempt: input.attempt,
      ...event,
    };
    for (const listener of listeners) {
      try {
        listener(value);
      } catch {
        // Diagnostics must never affect model admission.
      }
    }
  }
}

export function resolveModelAdmissionEnvironment(
  env: Record<string, string | undefined>,
): ModelAdmissionEnvironmentConfig {
  const endpointKind = parseEndpointKind(env.AGENT_MODEL_ENDPOINT_KIND);
  const remoteMaxConcurrency = Math.min(
    DEFAULT_REMOTE_MAX_CONCURRENCY,
    positiveEnv(env.AGENT_MODEL_REMOTE_MAX_CONCURRENCY, DEFAULT_REMOTE_MAX_CONCURRENCY),
  );
  const localMaxConcurrency = Math.min(
    2,
    positiveEnv(env.AGENT_MODEL_LOCAL_MAX_CONCURRENCY, DEFAULT_LOCAL_MAX_CONCURRENCY),
  );
  return {
    scheduler: new ModelAdmissionScheduler({
      endpointKind,
      remoteInitialConcurrency: Math.min(2, remoteMaxConcurrency),
      remoteMaxConcurrency,
      localMaxConcurrency,
      queueLimit: positiveEnv(env.AGENT_MODEL_QUEUE_LIMIT, DEFAULT_QUEUE_LIMIT),
      rootRetryLimit: 6,
      rootRetryWaitLimitMs: 90_000,
    }),
    maxRetries: Math.min(2, nonNegativeEnv(env.AGENT_MODEL_MAX_RETRIES, 2)),
  };
}

function fairRootCandidate(
  candidates: Waiter[],
  previousRoot: string | undefined,
  selected: (rootRunId: string) => void,
): Waiter | undefined {
  if (candidates.length === 0) return undefined;
  const candidate =
    candidates.find((waiter) => waiter.input.rootRunId !== previousRoot) ?? candidates[0];
  selected(candidate.input.rootRunId);
  return candidate;
}

function safePoolId(descriptor: ModelAdmissionPoolDescriptor): string {
  const credentialDigest = descriptor.credential
    ? createHash('sha256').update(descriptor.credential).digest('hex')
    : 'anonymous';
  const material = JSON.stringify({
    provider: descriptor.provider.trim().toLowerCase(),
    endpoint: safeEndpointIdentity(descriptor.baseURL),
    credentialDigest,
    organization: descriptor.organization?.trim().toLowerCase() ?? '',
    modelFamily: normalizeModelFamily(descriptor.modelFamily),
  });
  return `model_pool_${createHash('sha256').update(material).digest('hex').slice(0, 24)}`;
}

function safeEndpointIdentity(baseURL: string): string {
  try {
    const parsed = new URL(baseURL);
    const opaqueConfiguration = [parsed.username, parsed.password, parsed.search]
      .filter(Boolean)
      .join('\0');
    const configurationDigest = opaqueConfiguration
      ? createHash('sha256').update(opaqueConfiguration).digest('hex').slice(0, 16)
      : '';
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    return [
      `${parsed.protocol}//${parsed.host.toLowerCase()}${parsed.pathname.replace(/\/$/, '')}`,
      configurationDigest,
    ]
      .filter(Boolean)
      .join('#');
  } catch {
    return createHash('sha256').update(baseURL).digest('hex');
  }
}

function normalizeModelFamily(model: string): string {
  return model
    .trim()
    .toLowerCase()
    .replace(/-\d{4}-\d{2}-\d{2}$/, '')
    .replace(/-\d{8}$/, '')
    .replace(/:(latest|\d+(?:\.\d+)*)$/, '');
}

function resolveEndpointKind(configured: ModelEndpointKind, baseURL: string): 'local' | 'remote' {
  if (configured === 'local' || configured === 'remote') return configured;
  try {
    const hostname = new URL(baseURL).hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (
      hostname === 'localhost' ||
      hostname === '::1' ||
      hostname === '0.0.0.0' ||
      hostname.endsWith('.localhost') ||
      hostname.endsWith('.local') ||
      /^127\./.test(hostname) ||
      /^10\./.test(hostname) ||
      /^192\.168\./.test(hostname) ||
      private172(hostname)
    ) {
      return 'local';
    }
  } catch {
    // Invalid endpoints are handled by fetch; admission remains conservative.
  }
  return 'remote';
}

function private172(hostname: string): boolean {
  const match = /^172\.(\d+)\./.exec(hostname);
  if (!match) return false;
  const second = Number(match[1]);
  return second >= 16 && second <= 31;
}

function retryDelayFromHeaders(headers: Headers | undefined, now: number): number | undefined {
  if (!headers) return undefined;
  const retryAfter = parseRetryAfter(headers.get('retry-after'), now);
  if (retryAfter !== undefined) return retryAfter;
  const resetValues = [
    headers.get('x-ratelimit-reset-requests'),
    headers.get('x-ratelimit-reset-tokens'),
    headers.get('anthropic-ratelimit-requests-reset'),
    headers.get('anthropic-ratelimit-tokens-reset'),
    headers.get('ratelimit-reset'),
  ]
    .map((value) => parseReset(value, now))
    .filter((value): value is number => value !== undefined);
  return resetValues.length > 0 ? Math.max(...resetValues) : undefined;
}

function retryLimitDimension(headers: Headers | undefined): string | undefined {
  if (!headers) return undefined;
  const requestRemaining =
    headers.get('x-ratelimit-remaining-requests') ??
    headers.get('anthropic-ratelimit-requests-remaining');
  const tokenRemaining =
    headers.get('x-ratelimit-remaining-tokens') ??
    headers.get('anthropic-ratelimit-tokens-remaining');
  const requestsExhausted = requestRemaining !== null && Number(requestRemaining) <= 0;
  const tokensExhausted = tokenRemaining !== null && Number(tokenRemaining) <= 0;
  if (requestsExhausted && tokensExhausted) return 'requests,tokens';
  if (requestsExhausted) return 'requests';
  if (tokensExhausted) return 'tokens';
  return headers.get('retry-after') ? 'provider' : undefined;
}

function parseRetryAfter(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const seconds = Number(value);
  if (Number.isFinite(seconds) && seconds >= 0) return seconds * 1_000;
  const timestamp = Date.parse(value);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
}

function parseReset(value: string | null, now: number): number | undefined {
  if (!value) return undefined;
  const trimmed = value.trim().toLowerCase();
  const duration = parseDurationMs(trimmed);
  if (duration !== undefined) return duration;
  const numeric = Number(trimmed);
  if (Number.isFinite(numeric)) {
    if (numeric > 10_000_000_000) return Math.max(0, numeric - now);
    if (numeric > 1_000_000_000) return Math.max(0, numeric * 1_000 - now);
    if (numeric >= 0) return numeric * 1_000;
  }
  const timestamp = Date.parse(trimmed);
  return Number.isFinite(timestamp) ? Math.max(0, timestamp - now) : undefined;
}

function parseDurationMs(value: string): number | undefined {
  const parts = [...value.matchAll(/(\d+(?:\.\d+)?)(ms|s|m|h)/g)];
  if (parts.length === 0 || parts.map((part) => part[0]).join('') !== value) return undefined;
  return parts.reduce((total, part) => {
    const amount = Number(part[1]);
    const multiplier =
      part[2] === 'ms' ? 1 : part[2] === 's' ? 1_000 : part[2] === 'm' ? 60_000 : 3_600_000;
    return total + amount * multiplier;
  }, 0);
}

async function abortableDelay(delayMs: number, signal: AbortSignal): Promise<void> {
  if (signal.aborted) throw admissionError('AGENT_CANCELED', 'The model request was canceled.');
  if (delayMs <= 0) return;
  await new Promise<void>((resolve, reject) => {
    const timer = setTimeout(done, delayMs);
    const abort = () => {
      clearTimeout(timer);
      signal.removeEventListener('abort', abort);
      reject(admissionError('AGENT_CANCELED', 'The model request was canceled.'));
    };
    function done() {
      signal.removeEventListener('abort', abort);
      resolve();
    }
    signal.addEventListener('abort', abort, { once: true });
  });
}

function admissionError(code: string, message: string): Error {
  const error = new Error(message) as Error & { code: string; source: string; retryable: boolean };
  error.name = 'ModelAdmissionError';
  error.code = code;
  error.source = 'scheduler';
  error.retryable = false;
  return error;
}

function errorCode(error: unknown): string | undefined {
  if (!error || typeof error !== 'object') return undefined;
  const code = (error as { code?: unknown }).code;
  return typeof code === 'string' && code.length > 0 ? code : undefined;
}

function parseEndpointKind(value: string | undefined): ModelEndpointKind {
  const normalized = value?.trim().toLowerCase();
  return normalized === 'local' || normalized === 'remote' ? normalized : 'auto';
}

function positiveEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function nonNegativeEnv(value: string | undefined, fallback: number): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

function positiveInteger(value: number | undefined, fallback: number): number {
  return Number.isInteger(value) && (value ?? 0) > 0 ? (value as number) : fallback;
}
