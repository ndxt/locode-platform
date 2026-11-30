import type {
  AgentTraceContext,
  AgentTraceEvent,
  AgentTraceSink,
} from '@local/claude-code-agent-runtime/browser';
import JSZip from 'jszip';
import {
  getDefaultClaudeWebDatabase,
  type ClaudeWebDatabase,
  type WebAgentTraceEventRecord,
  type WebAgentTraceLevel,
  type WebAgentTraceRunRecord,
} from './database.js';

const DEFAULT_BATCH_SIZE = 25;
const DEFAULT_FLUSH_INTERVAL_MS = 100;
const DEFAULT_RETENTION_DAYS = 14;
const DEFAULT_MAX_BYTES = 100 * 1024 * 1024;
const DEFAULT_MAX_EVENTS = 50_000;
const DEFAULT_DETAIL_BYTES = 1 * 1024 * 1024;
const DEFAULT_DETAIL_HEAD_BYTES = 256 * 1024;
const DEFAULT_MAX_PENDING_MIRROR_EVENTS = 5_000;
const MAX_ERROR_TEXT_CHARS = 16_384;
const MAX_ERROR_NAME_CHARS = 256;

export interface BrowserAgentTraceRetentionOptions {
  days?: number;
  maxBytes?: number;
  maxEvents?: number;
}

export interface BrowserAgentTraceRecorderOptions {
  db?: ClaudeWebDatabase;
  projectId?: string;
  sessionId?: string | (() => string | undefined);
  endpoint?: string;
  headers?: Record<string, string>;
  level?: WebAgentTraceLevel;
  consoleMirror?: boolean;
  fetchImpl?: typeof fetch;
  batchSize?: number;
  flushIntervalMs?: number;
  retention?: BrowserAgentTraceRetentionOptions;
  detailMaxBytes?: number;
  detailHeadBytes?: number;
  now?: () => Date;
  onError?: (error: unknown) => void;
  onLevelChange?: (effectiveLevel: WebAgentTraceLevel) => void;
}

export interface AgentTraceRunQuery {
  traceId?: string;
  projectId?: string;
  sessionId?: string;
  parentRunId?: string;
  status?: WebAgentTraceRunRecord['status'];
  since?: Date | string;
  until?: Date | string;
  limit?: number;
  newestFirst?: boolean;
}

export interface AgentTraceEventQuery {
  traceId?: string;
  runId?: string;
  projectId?: string;
  sessionId?: string;
  source?: string;
  level?: WebAgentTraceEventRecord['level'];
  event?: string;
  since?: Date | string;
  until?: Date | string;
  includeDetail?: boolean;
  limit?: number;
  newestFirst?: boolean;
}

export interface ClearAgentTraceQuery {
  traceId?: string;
  projectId?: string;
  sessionId?: string;
  before?: Date | string;
  includeAiRequests?: boolean;
}

export interface ExportAgentTraceBundleOptions {
  db?: ClaudeWebDatabase;
  traceId: string;
  endpoint?: string;
  headers?: Record<string, string>;
  fetchImpl?: typeof fetch;
  session?: unknown | (() => unknown | Promise<unknown>);
  includeDetail?: boolean;
}

export interface AgentTraceBundleResult {
  blob: Blob;
  fileName: string;
  warnings: string[];
}

export interface AgentTraceMirrorStatus {
  localEvents: number;
  serverAcceptedEvents: number;
  pendingEvents: number;
  lastSuccessAt?: string;
  lastError?: string;
  lastErrorCode?: string;
  droppedEvents: number;
  backoffUntil?: string;
}

interface SidecarTraceConfig {
  serverBuildId?: string;
  enabled?: boolean;
  apiEnabled?: boolean;
  level?: WebAgentTraceLevel;
  maxLevel?: WebAgentTraceLevel;
  /**
   * When true the sidecar policy is authoritative, including an `off` maximum.
   * A missing/unavailable sidecar must not disable browser-only tracing.
   */
  enforceMaxLevel?: boolean;
  ingest?: { maxEvents?: number; maxBytes?: number };
}

interface PendingTraceRecord {
  event: AgentTraceEvent;
  record: WebAgentTraceEventRecord;
}

/**
 * Browser trace sink. Writes are intentionally best-effort: a logging failure must
 * never fail or stall an agent run.
 */
export class BrowserAgentTraceRecorder implements AgentTraceSink {
  readonly db: ClaudeWebDatabase;

  private readonly options: BrowserAgentTraceRecorderOptions;
  private readonly endpoint: string;
  private readonly fetchImpl?: typeof fetch;
  private readonly pending: PendingTraceRecord[] = [];
  private readonly pendingMirror: Array<{ event: AgentTraceEvent; detail: boolean }> = [];
  private readonly detailBuffers = new Map<string, BoundedTraceDetailBuffer>();
  private readonly sourceSequences = new Map<string, number>();
  private readonly batchSize: number;
  private readonly flushIntervalMs: number;
  private readonly now: () => Date;
  private level: WebAgentTraceLevel;
  private serverMaxLevel: WebAgentTraceLevel = 'detailed';
  private consoleMirror: boolean;
  private flushTimer: ReturnType<typeof setTimeout> | undefined;
  private recordChain: Promise<void> = Promise.resolve();
  private writeChain: Promise<void> = Promise.resolve();
  private closed = false;
  private closing = false;
  private closePromise?: Promise<void>;
  private storageDisabled = false;
  private mirrorFailureCount = 0;
  private mirrorRetryAt = 0;
  private localEvents = 0;
  private serverAcceptedEvents = 0;
  private mirrorDroppedEvents = 0;
  private mirrorLastSuccessAt: string | undefined;
  private mirrorLastError: string | undefined;
  private mirrorLastErrorCode: string | undefined;
  private serverBuildId: string | undefined;
  private lastRetentionAt = 0;

  constructor(options: BrowserAgentTraceRecorderOptions = {}) {
    this.options = options;
    this.db = options.db ?? getDefaultClaudeWebDatabase();
    this.endpoint = (options.endpoint ?? '/api/agent-traces').replace(/\/$/, '');
    this.fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
    this.level = options.level ?? 'metadata';
    this.consoleMirror = options.consoleMirror ?? false;
    this.batchSize = positiveInteger(options.batchSize) ?? DEFAULT_BATCH_SIZE;
    this.flushIntervalMs = positiveInteger(options.flushIntervalMs) ?? DEFAULT_FLUSH_INTERVAL_MS;
    this.now = options.now ?? (() => new Date());
    void this.loadSidecarConfig();
  }

  getLevel(): WebAgentTraceLevel {
    return this.level;
  }

  setLevel(level: WebAgentTraceLevel): void {
    const effectiveLevel = clampLevel(level, this.serverMaxLevel);
    const changed = this.updateLevel(effectiveLevel);
    if (!changed && effectiveLevel !== level) this.notifyLevelChange(effectiveLevel);
    if (this.level === 'off') this.detailBuffers.clear();
  }

  async whenReady(): Promise<WebAgentTraceLevel> {
    await this.loadSidecarConfig();
    return this.level;
  }

  setConsoleMirror(enabled: boolean): void {
    this.consoleMirror = enabled;
  }

  getMirrorStatus(): AgentTraceMirrorStatus {
    return {
      localEvents: this.localEvents,
      serverAcceptedEvents: this.serverAcceptedEvents,
      pendingEvents: this.pendingMirror.length,
      lastSuccessAt: this.mirrorLastSuccessAt,
      lastError: this.mirrorLastError,
      lastErrorCode: this.mirrorLastErrorCode,
      droppedEvents: this.mirrorDroppedEvents,
      ...(this.mirrorRetryAt > this.now().getTime()
        ? { backoffUntil: new Date(this.mirrorRetryAt).toISOString() }
        : {}),
    };
  }

  getServerBuildId(): string | undefined {
    return this.serverBuildId;
  }

  async emit(event: AgentTraceEvent): Promise<void> {
    await this.record(event);
  }

  record(event: AgentTraceEvent): Promise<void> {
    if (this.closed || this.closing || this.level === 'off') return Promise.resolve();
    const operation = this.recordChain
      .catch((error) => this.reportError(error))
      .then(() => this.processRecord(event));
    this.recordChain = operation.catch((error) => this.reportError(error));
    return this.recordChain;
  }

  private async processRecord(event: AgentTraceEvent): Promise<void> {
    try {
      await this.loadSidecarConfig();
      if (this.closed || this.level === 'off') return;
      const normalized = this.normalizeEvent(event);
      const detailed = await sanitizeTraceEvent(normalized, 'detailed');
      const metadata = await sanitizeTraceEvent(normalized, 'metadata');
      if (this.consoleMirror && typeof console !== 'undefined') {
        const consoleEvent = this.level === 'detailed' ? detailed : metadata;
        const method =
          consoleEvent.level === 'error'
            ? console.error
            : consoleEvent.level === 'warn'
              ? console.warn
              : console.debug;
        method.call(
          console,
          `[AgentTrace] ${consoleEvent.category}.${consoleEvent.name}`,
          consoleEvent,
        );
      }

      const critical = isCriticalEvent(metadata);
      const terminal = isTerminalEvent(metadata);
      const userAbort = isUserAbortEvent(metadata);
      const detailKey = detailBufferKey(metadata.context);
      const highVolumeDetail = isHighVolumeModelDetailEvent(metadata);
      if (this.level === 'detailed') {
        this.enqueue(metadata, false);
        if (!userAbort) this.enqueue(detailed, true);
      } else {
        if (!highVolumeDetail) this.enqueue(metadata, false);
        const buffer = this.getDetailBuffer(detailKey);
        buffer.push(detailed);
        if (critical && !userAbort) {
          for (const buffered of buffer.drain()) this.enqueue(buffered, true);
          if (buffer.truncated) this.enqueue(createTruncationEvent(metadata, buffer), true);
          this.detailBuffers.delete(detailKey);
        } else if (isNormalTerminalEvent(metadata) || userAbort) {
          this.detailBuffers.delete(detailKey);
        }
      }

      if (terminal || this.pending.length >= this.batchSize) await this.flushPending();
      else this.scheduleFlush();
    } catch (error) {
      this.reportError(error);
    }
  }

  async flush(): Promise<void> {
    await this.drainRecordChain();
    await this.flushPending();
  }

  private async flushPending(): Promise<void> {
    if (this.closed && this.pending.length === 0 && this.pendingMirror.length === 0) return;
    if (this.flushTimer !== undefined) {
      clearTimeout(this.flushTimer);
      this.flushTimer = undefined;
    }
    const batch = this.pending.splice(0);
    if (batch.length === 0 && this.pendingMirror.length === 0) return this.writeChain;
    this.writeChain = this.writeChain
      .catch((error) => this.reportError(error))
      .then(async () => {
        if (batch.length > 0 && !this.storageDisabled) {
          await this.persistBatch(batch);
          this.localEvents += batch.length;
        }
        // Capture the mirror prefix only after earlier writes have settled. If
        // two flushes overlap, an eager snapshot can acknowledge the same old
        // prefix twice and then splice newly arrived events from the queue.
        const mirrorBatch = this.pendingMirror.slice();
        if (mirrorBatch.length > 0) {
          if (this.canAttemptMirror()) {
            const acknowledged = await this.mirrorBatch(mirrorBatch);
            if (acknowledged > 0) this.pendingMirror.splice(0, acknowledged);
          }
          if (this.pendingMirror.length > 0) this.scheduleMirrorRetry();
        }
        await this.enforceRetentionIfDue();
      });
    await this.writeChain.catch((error) => this.reportError(error));
  }

  close(): Promise<void> {
    if (this.closePromise) return this.closePromise;
    this.closing = true;
    this.closePromise = (async () => {
      await this.drainRecordChain();
      await this.flushPending();
      this.closed = true;
      this.closing = false;
      this.detailBuffers.clear();
    })();
    return this.closePromise;
  }

  listRuns(query: AgentTraceRunQuery = {}): Promise<WebAgentTraceRunRecord[]> {
    return listAgentTraceRuns(this.db, query);
  }

  listEvents(query: AgentTraceEventQuery = {}): Promise<WebAgentTraceEventRecord[]> {
    return listAgentTraceEvents(this.db, query);
  }

  async clear(query: ClearAgentTraceQuery = {}): Promise<void> {
    await this.flush();
    await clearAgentTraces(this.db, query);
  }

  async exportTrace(
    traceId: string,
    options: Omit<ExportAgentTraceBundleOptions, 'db' | 'traceId'> = {},
  ): Promise<AgentTraceBundleResult> {
    await this.flush();
    return exportAgentTraceBundle({
      db: this.db,
      traceId,
      endpoint: options.endpoint ?? this.endpoint,
      headers: options.headers ?? this.options.headers,
      fetchImpl: options.fetchImpl ?? this.fetchImpl,
      session: options.session,
      includeDetail: options.includeDetail,
    });
  }

  private async drainRecordChain(): Promise<void> {
    while (true) {
      const snapshot = this.recordChain;
      await snapshot.catch((error) => this.reportError(error));
      if (snapshot === this.recordChain) return;
    }
  }

  private normalizeEvent(event: AgentTraceEvent): AgentTraceEvent {
    const source = event.source || 'browser';
    const currentSequence = this.sourceSequences.get(source) ?? 0;
    const sourceSequence =
      event.sourceSequence > currentSequence ? event.sourceSequence : currentSequence + 1;
    this.sourceSequences.set(source, sourceSequence);
    const sessionId = event.context.sessionId ?? resolveMaybeFunction(this.options.sessionId);
    return {
      ...event,
      schemaVersion: 1,
      timestamp: validDateString(event.timestamp) ?? this.now().toISOString(),
      source,
      sourceSequence,
      context: {
        ...event.context,
        ...(sessionId ? { sessionId } : {}),
        level: clampLevel(event.context.level ?? this.level, this.level),
      },
    };
  }

  private enqueue(event: AgentTraceEvent, detail: boolean): void {
    const record = eventToRecord(event, this.options.projectId, detail);
    this.pending.push({ event, record });
    this.pendingMirror.push({ event, detail });
    if (this.pendingMirror.length > DEFAULT_MAX_PENDING_MIRROR_EVENTS) {
      const removable = this.pendingMirror.findIndex(
        (item) => !isTerminalEvent(item.event) && !isCriticalEvent(item.event),
      );
      this.pendingMirror.splice(removable >= 0 ? removable : 0, 1);
      this.mirrorDroppedEvents += 1;
    }
  }

  private getDetailBuffer(key: string): BoundedTraceDetailBuffer {
    let buffer = this.detailBuffers.get(key);
    if (!buffer) {
      const maxBytes = positiveInteger(this.options.detailMaxBytes) ?? DEFAULT_DETAIL_BYTES;
      const headBytes = Math.min(
        positiveInteger(this.options.detailHeadBytes) ?? DEFAULT_DETAIL_HEAD_BYTES,
        maxBytes,
      );
      buffer = new BoundedTraceDetailBuffer(maxBytes, headBytes);
      this.detailBuffers.set(key, buffer);
    }
    return buffer;
  }

  private scheduleFlush(): void {
    if (this.flushTimer !== undefined || this.closed) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined;
      void this.flush();
    }, this.flushIntervalMs);
  }

  private async persistBatch(batch: PendingTraceRecord[]): Promise<void> {
    const records = batch.map((item) => item.record);
    const runs = buildRunUpdates(records, this.level, this.now());
    try {
      await this.db.transaction(
        'rw',
        [this.db.agentTraceEvents, this.db.agentTraceRuns],
        async () => {
          await this.db.agentTraceEvents.bulkPut(records);
          for (const next of runs) {
            const existing = await this.db.agentTraceRuns.get(next.id);
            await this.db.agentTraceRuns.put(mergeRunRecord(existing, next));
          }
        },
      );
    } catch (error) {
      if (!isQuotaError(error)) throw error;
      await enforceAgentTraceRetention(this.db, {
        projectId: this.options.projectId,
        days: 1,
        maxBytes: Math.floor(this.retentionOptions().maxBytes / 2),
        maxEvents: Math.floor(this.retentionOptions().maxEvents / 2),
      });
      try {
        const retryRecords = records.filter((record) => !record.detail);
        await this.db.transaction(
          'rw',
          [this.db.agentTraceEvents, this.db.agentTraceRuns],
          async () => {
            await this.db.agentTraceEvents.bulkPut(retryRecords);
            for (const next of runs) {
              const existing = await this.db.agentTraceRuns.get(next.id);
              await this.db.agentTraceRuns.put(mergeRunRecord(existing, next));
            }
          },
        );
      } catch (retryError) {
        this.storageDisabled = true;
        this.reportError(retryError);
      }
    }
  }

  private async mirrorBatch(
    pending: Array<{ event: AgentTraceEvent; detail: boolean }>,
  ): Promise<number> {
    if (!this.fetchImpl) return pending.length;
    const config = await this.loadSidecarConfig();
    if (config.enabled === false || config.apiEnabled === false || this.level === 'off') {
      return pending.length;
    }
    const maxEvents = positiveInteger(config.ingest?.maxEvents) ?? this.batchSize;
    const maxBytes = positiveInteger(config.ingest?.maxBytes) ?? 1024 * 1024;
    let acknowledged = 0;
    for (const slice of partitionMirrorBatches(pending, maxEvents, maxBytes)) {
      const mirrorBatchId = createMirrorBatchId(slice);
      try {
        const response = await this.fetchImpl(`${this.endpoint}/events`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', ...(this.options.headers ?? {}) },
          body: JSON.stringify({
            mirrorBatchId,
            events: slice.filter((item) => !item.detail).map((item) => item.event),
            detailEvents: slice.filter((item) => item.detail).map((item) => item.event),
          }),
        });
        if (!response.ok) {
          const details = await readTraceMirrorError(response);
          throw new Error(
            `Trace mirror failed: ${response.status}${details ? ` (${details})` : ''}`,
          );
        }
        const result = (await response.json()) as {
          mirrorBatchId?: unknown;
          accepted?: unknown;
          acceptedDetail?: unknown;
          rejected?: unknown;
          code?: unknown;
        };
        const expectedMetadata = slice.filter((item) => !item.detail).length;
        const expectedDetail = slice.length - expectedMetadata;
        if (
          result.mirrorBatchId !== mirrorBatchId ||
          result.accepted !== expectedMetadata ||
          (result.acceptedDetail ?? 0) !== expectedDetail ||
          (result.rejected ?? 0) !== 0
        ) {
          const error = new Error('Trace mirror acknowledgement was incomplete.');
          (error as Error & { code?: string }).code =
            typeof result.code === 'string' ? result.code : 'AGENT_TRACE_PARTIAL_ACK';
          throw error;
        }
        acknowledged += slice.length;
        this.serverAcceptedEvents += slice.length;
        this.mirrorLastSuccessAt = this.now().toISOString();
        this.mirrorLastError = undefined;
        this.mirrorLastErrorCode = undefined;
        this.mirrorFailureCount = 0;
        this.mirrorRetryAt = 0;
      } catch (error) {
        this.mirrorFailureCount += 1;
        this.mirrorRetryAt =
          this.now().getTime() + Math.min(30_000, 500 * 2 ** (this.mirrorFailureCount - 1));
        this.mirrorLastError = error instanceof Error ? error.message : String(error);
        this.mirrorLastErrorCode =
          error &&
          typeof error === 'object' &&
          typeof (error as { code?: unknown }).code === 'string'
            ? ((error as { code: string }).code ?? 'AGENT_TRACE_MIRROR_FAILED')
            : 'AGENT_TRACE_MIRROR_FAILED';
        this.reportError(error);
        break;
      }
    }
    return acknowledged;
  }

  private scheduleMirrorRetry(): void {
    if (this.flushTimer !== undefined || this.closed) return;
    const delay = Math.max(this.flushIntervalMs, this.mirrorRetryAt - this.now().getTime());
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined;
      void this.flush();
    }, delay);
  }

  private sidecarConfigPromise: Promise<SidecarTraceConfig> | undefined;

  private loadSidecarConfig(): Promise<SidecarTraceConfig> {
    if (!this.fetchImpl) return Promise.resolve({});
    this.sidecarConfigPromise ??= this.fetchImpl(`${this.endpoint}/config`, {
      headers: this.options.headers,
    })
      .then(async (response) => {
        if (!response.ok) {
          if (response.status === 403 || response.status === 404) {
            return { enabled: false };
          }
          return {};
        }
        const config = (await response.json()) as SidecarTraceConfig;
        this.applySidecarConfig(config);
        return config;
      })
      .catch(() => ({}));
    return this.sidecarConfigPromise;
  }

  private applySidecarConfig(config: SidecarTraceConfig): void {
    this.serverBuildId = stringValue(config.serverBuildId);
    if (!config.enforceMaxLevel) return;
    this.serverMaxLevel = config.maxLevel ?? config.level ?? 'off';
    this.updateLevel(clampLevel(this.level, this.serverMaxLevel));
  }

  private updateLevel(level: WebAgentTraceLevel): boolean {
    if (this.level === level) return false;
    this.level = level;
    this.notifyLevelChange(level);
    return true;
  }

  private notifyLevelChange(level: WebAgentTraceLevel): void {
    try {
      this.options.onLevelChange?.(level);
    } catch (error) {
      this.reportError(error);
    }
  }

  private retentionOptions(): Required<BrowserAgentTraceRetentionOptions> {
    return {
      days: positiveNumber(this.options.retention?.days) ?? DEFAULT_RETENTION_DAYS,
      maxBytes: positiveInteger(this.options.retention?.maxBytes) ?? DEFAULT_MAX_BYTES,
      maxEvents: positiveInteger(this.options.retention?.maxEvents) ?? DEFAULT_MAX_EVENTS,
    };
  }

  private canAttemptMirror(): boolean {
    return this.now().getTime() >= this.mirrorRetryAt;
  }

  private async enforceRetentionIfDue(): Promise<void> {
    const now = this.now().getTime();
    if (now - this.lastRetentionAt < 60_000) return;
    this.lastRetentionAt = now;
    await enforceAgentTraceRetention(this.db, {
      ...this.retentionOptions(),
      projectId: this.options.projectId,
      now,
    }).catch((error) => this.reportError(error));
  }

  private reportError(error: unknown): void {
    this.options.onError?.(error);
    if (typeof console !== 'undefined') console.warn('[AgentTrace] logging degraded', error);
  }
}

async function readTraceMirrorError(response: Response): Promise<string | undefined> {
  try {
    const value = (await response.json()) as {
      code?: unknown;
      error?: unknown;
      invalidEventIndex?: unknown;
      invalidDetailEventIndex?: unknown;
    };
    const code = typeof value.code === 'string' ? value.code : undefined;
    const message = typeof value.error === 'string' ? value.error : undefined;
    const indexes = [value.invalidEventIndex, value.invalidDetailEventIndex]
      .filter((item): item is number => Number.isInteger(item) && Number(item) >= 0)
      .join(',');
    return [code, message, indexes ? `invalid index ${indexes}` : undefined]
      .filter(Boolean)
      .join(': ')
      .slice(0, 512);
  } catch {
    return undefined;
  }
}

export function createBrowserAgentTraceRecorder(
  options: BrowserAgentTraceRecorderOptions = {},
): BrowserAgentTraceRecorder {
  return new BrowserAgentTraceRecorder(options);
}

interface BufferedTraceDetailItem {
  event: AgentTraceEvent;
  bytes: number;
  fragment?: {
    part: 'head' | 'tail';
    text: string;
    retainedPayloadBytes: number;
  };
}

export class BoundedTraceDetailBuffer {
  readonly maxBytes: number;
  readonly headBytes: number;
  readonly tailBytes: number;
  truncated = false;
  droppedBytes = 0;

  private readonly head: BufferedTraceDetailItem[] = [];
  private readonly tail: BufferedTraceDetailItem[] = [];
  private headSize = 0;
  private tailSize = 0;

  constructor(maxBytes = DEFAULT_DETAIL_BYTES, headBytes = DEFAULT_DETAIL_HEAD_BYTES) {
    this.maxBytes = Math.max(1, maxBytes);
    this.headBytes = Math.min(Math.max(0, headBytes), this.maxBytes);
    this.tailBytes = this.maxBytes - this.headBytes;
  }

  push(event: AgentTraceEvent): void {
    const serialized = JSON.stringify(event);
    const bytes = utf8Bytes(serialized);
    if (this.headSize + bytes <= this.headBytes) {
      this.head.push({ event, bytes });
      this.headSize += bytes;
      return;
    }
    if (this.tailBytes === 0) {
      this.truncated = true;
      this.droppedBytes += bytes;
      return;
    }

    // A single raw request/tool result may itself exceed the entire request
    // detail budget. Preserve explicit UTF-8 JSON evidence from both ends
    // instead of dropping the event and leaving only a truncation marker.
    if (bytes > this.tailBytes) {
      this.pushFragmented(event, serialized, bytes);
      return;
    }

    this.appendTail({ event, bytes });
  }

  private pushFragmented(event: AgentTraceEvent, serialized: string, bytes: number): void {
    this.truncated = true;
    let retainedPayloadBytes = 0;
    const availableHead = Math.max(0, this.headBytes - this.headSize);
    const head = fitDetailFragment(event, serialized, 'head', availableHead, bytes);
    if (head) {
      this.head.push(head);
      this.headSize += head.bytes;
      retainedPayloadBytes += head.fragment?.retainedPayloadBytes ?? 0;
    }
    const tail = fitDetailFragment(event, serialized, 'tail', this.tailBytes, bytes);
    if (tail) {
      retainedPayloadBytes += tail.fragment?.retainedPayloadBytes ?? 0;
      this.appendTail(tail);
    }
    this.droppedBytes += Math.max(0, bytes - retainedPayloadBytes);
  }

  private appendTail(item: BufferedTraceDetailItem): void {
    this.tail.push(item);
    this.tailSize += item.bytes;
    while (this.tailSize > this.tailBytes && this.tail.length > 0) {
      const first = this.tail[0];
      if (!first) break;
      const targetBytes = first.bytes - (this.tailSize - this.tailBytes);
      const shrunk = first.fragment
        ? fitExistingDetailFragment(first, Math.max(0, targetBytes))
        : undefined;
      if (shrunk && shrunk.bytes < first.bytes) {
        this.tail[0] = shrunk;
        this.tailSize -= first.bytes - shrunk.bytes;
        this.droppedBytes +=
          (first.fragment?.retainedPayloadBytes ?? first.bytes) -
          (shrunk.fragment?.retainedPayloadBytes ?? shrunk.bytes);
        this.truncated = true;
        continue;
      }
      const removed = this.tail.shift();
      if (!removed) break;
      this.tailSize -= removed.bytes;
      this.droppedBytes += removed.fragment?.retainedPayloadBytes ?? removed.bytes;
      this.truncated = true;
    }
  }

  drain(): AgentTraceEvent[] {
    return [...this.head, ...this.tail].map((item) => item.event);
  }

  get retainedBytes(): number {
    return this.headSize + this.tailSize;
  }
}

function fitDetailFragment(
  original: AgentTraceEvent,
  serialized: string,
  part: 'head' | 'tail',
  maxBytes: number,
  originalBytes: number,
): BufferedTraceDetailItem | undefined {
  const base: AgentTraceEvent = {
    schemaVersion: 1,
    timestamp: original.timestamp,
    source: `${original.source}.trace-detail-${part}`,
    sourceSequence: original.sourceSequence,
    level: original.level,
    category: original.category,
    name: `${original.name}.detail_${part}`,
    context: original.context,
    ...(original.durationMs === undefined ? {} : { durationMs: original.durationMs }),
    data: {
      detailFragment: true,
      originalName: original.name,
      originalSource: original.source,
      originalBytes,
      retainedPart: part,
      encoding: 'utf8-json',
      retainedSerialized: '',
    },
  };
  return fitDetailFragmentText(base, serialized, part, maxBytes);
}

function fitExistingDetailFragment(
  item: BufferedTraceDetailItem,
  maxBytes: number,
): BufferedTraceDetailItem | undefined {
  if (!item.fragment) return undefined;
  return fitDetailFragmentText(item.event, item.fragment.text, item.fragment.part, maxBytes);
}

function fitDetailFragmentText(
  base: AgentTraceEvent,
  sourceText: string,
  part: 'head' | 'tail',
  maxBytes: number,
): BufferedTraceDetailItem | undefined {
  const baseData = asPlainRecord(base.data) ?? {};
  const build = (text: string): AgentTraceEvent => ({
    ...base,
    data: { ...baseData, retainedSerialized: text },
  });
  const empty = build('');
  if (utf8Bytes(JSON.stringify(empty)) > maxBytes) return undefined;

  let low = 0;
  let high = sourceText.length;
  let bestText = '';
  let bestEvent = empty;
  let bestBytes = utf8Bytes(JSON.stringify(empty));
  while (low <= high) {
    const length = Math.floor((low + high) / 2);
    const text = sliceFragmentText(sourceText, part, length);
    const event = build(text);
    const bytes = utf8Bytes(JSON.stringify(event));
    if (bytes <= maxBytes) {
      bestText = text;
      bestEvent = event;
      bestBytes = bytes;
      low = length + 1;
    } else {
      high = length - 1;
    }
  }
  if (!bestText) return undefined;
  return {
    event: bestEvent,
    bytes: bestBytes,
    fragment: {
      part,
      text: bestText,
      retainedPayloadBytes: utf8Bytes(bestText),
    },
  };
}

function sliceFragmentText(value: string, part: 'head' | 'tail', length: number): string {
  if (length <= 0) return '';
  if (length >= value.length) return value;
  if (part === 'head') {
    let end = length;
    const last = value.charCodeAt(end - 1);
    if (last >= 0xd800 && last <= 0xdbff) end -= 1;
    return value.slice(0, end);
  }
  let start = value.length - length;
  const first = value.charCodeAt(start);
  if (first >= 0xdc00 && first <= 0xdfff) start += 1;
  return value.slice(start);
}

export async function listAgentTraceRuns(
  db: ClaudeWebDatabase,
  query: AgentTraceRunQuery = {},
): Promise<WebAgentTraceRunRecord[]> {
  const collection = query.traceId
    ? db.agentTraceRuns.where('traceId').equals(query.traceId)
    : query.projectId
      ? db.agentTraceRuns.where('projectId').equals(query.projectId)
      : db.agentTraceRuns.toCollection();
  let records = await collection.toArray();
  records = records.filter((record) => {
    if (query.traceId && record.traceId !== query.traceId) return false;
    if (query.projectId && record.projectId !== query.projectId) return false;
    if (query.sessionId && record.sessionId !== query.sessionId) return false;
    if (query.parentRunId && record.parentRunId !== query.parentRunId) return false;
    if (query.status && record.status !== query.status) return false;
    return inDateRange(record.startedAt, query.since, query.until);
  });
  records.sort((left, right) => Date.parse(left.startedAt) - Date.parse(right.startedAt));
  if (query.newestFirst) records.reverse();
  return records.slice(0, positiveInteger(query.limit) ?? records.length);
}

export async function listAgentTraceEvents(
  db: ClaudeWebDatabase,
  query: AgentTraceEventQuery = {},
): Promise<WebAgentTraceEventRecord[]> {
  const scope = query.traceId
    ? ['traceId', query.traceId]
    : query.runId
      ? ['runId', query.runId]
      : query.sessionId
        ? ['sessionId', query.sessionId]
        : query.projectId
          ? ['projectId', query.projectId]
          : undefined;
  const collection = scope
    ? db.agentTraceEvents.where(scope[0]!).equals(scope[1]!)
    : db.agentTraceEvents.toCollection();
  const compare = query.newestFirst
    ? (left: WebAgentTraceEventRecord, right: WebAgentTraceEventRecord) =>
        compareTraceEvents(right, left)
    : compareTraceEvents;
  const limit = positiveInteger(query.limit);
  const records: WebAgentTraceEventRecord[] = [];
  await collection.each((record) => {
    if (query.traceId && record.traceId !== query.traceId) return false;
    if (query.runId && record.runId !== query.runId) return false;
    if (query.projectId && record.projectId !== query.projectId) return false;
    if (query.sessionId && record.sessionId !== query.sessionId) return false;
    if (query.source && record.source !== query.source) return false;
    if (query.level && record.level !== query.level) return false;
    if (query.event && record.event !== query.event) return false;
    if (!query.includeDetail && record.detail) return false;
    if (!inDateRange(record.timestamp, query.since, query.until)) return;
    if (limit === undefined) records.push(record);
    else retainTraceWindow(records, record, limit, compare);
  });
  return records.sort(compare);
}

// Keep only the requested window while walking the IndexedDB cursor. The root
// is the last record in result order, so memory is O(limit), including details.
function retainTraceWindow(
  heap: WebAgentTraceEventRecord[],
  record: WebAgentTraceEventRecord,
  limit: number,
  compare: (left: WebAgentTraceEventRecord, right: WebAgentTraceEventRecord) => number,
): void {
  if (heap.length < limit) {
    heap.push(record);
    let index = heap.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (compare(heap[parent]!, heap[index]!) >= 0) break;
      [heap[parent], heap[index]] = [heap[index]!, heap[parent]!];
      index = parent;
    }
    return;
  }
  if (compare(record, heap[0]!) >= 0) return;
  heap[0] = record;
  let index = 0;
  while (index * 2 + 1 < heap.length) {
    let child = index * 2 + 1;
    if (child + 1 < heap.length && compare(heap[child + 1]!, heap[child]!) > 0) child++;
    if (compare(heap[index]!, heap[child]!) >= 0) break;
    [heap[index], heap[child]] = [heap[child]!, heap[index]!];
    index = child;
  }
}

export async function clearAgentTraces(
  db: ClaudeWebDatabase,
  query: ClearAgentTraceQuery = {},
): Promise<void> {
  const before = dateMs(query.before);
  const events = query.traceId
    ? await db.agentTraceEvents.where('traceId').equals(query.traceId).toArray()
    : await db.agentTraceEvents.toArray();
  const matchingEvents = events.filter((record) => matchesClear(record, query, before));
  const traceIds = new Set(matchingEvents.map((record) => record.traceId));
  const runs = query.traceId
    ? await db.agentTraceRuns.where('traceId').equals(query.traceId).toArray()
    : await db.agentTraceRuns.toArray();
  const matchingRuns = runs.filter((record) => matchesClear(record, query, before));
  for (const record of matchingRuns) traceIds.add(record.traceId);
  await db.transaction(
    'rw',
    [db.agentTraceEvents, db.agentTraceRuns, db.aiRequestLogs],
    async () => {
      await db.agentTraceEvents.bulkDelete(matchingEvents.map((record) => record.id));
      await db.agentTraceRuns.bulkDelete(matchingRuns.map((record) => record.id));
      if (query.includeAiRequests && traceIds.size > 0) {
        await db.aiRequestLogs
          .where('traceId')
          .anyOf([...traceIds])
          .delete();
      }
    },
  );
}

export async function enforceAgentTraceRetention(
  db: ClaudeWebDatabase,
  options: Required<BrowserAgentTraceRetentionOptions> & {
    projectId?: string;
    now?: number;
  },
): Promise<{ deletedEvents: number; deletedRuns: number }> {
  const now = options.now ?? Date.now();
  const cutoff = now - Math.max(0, options.days) * 86_400_000;
  const all = (await db.agentTraceEvents.toArray())
    .filter((record) => !options.projectId || record.projectId === options.projectId)
    .sort(compareTraceEvents);
  const retained: WebAgentTraceEventRecord[] = [];
  const deleteIds = new Set<string>();
  for (const event of all) {
    if (Date.parse(event.timestamp) < cutoff) deleteIds.add(event.id);
    else retained.push(event);
  }

  let bytes = retained.reduce((sum, record) => sum + record.sizeBytes, 0);
  let count = retained.length;
  for (const event of retained) {
    if (count <= options.maxEvents && bytes <= options.maxBytes) break;
    deleteIds.add(event.id);
    count -= 1;
    bytes -= event.sizeBytes;
  }
  if (deleteIds.size > 0) await db.agentTraceEvents.bulkDelete([...deleteIds]);

  const survivingTraceIds = new Set(
    (await db.agentTraceEvents.toArray()).map((record) => record.traceId),
  );
  const orphanRuns = (await db.agentTraceRuns.toArray()).filter(
    (run) =>
      (!options.projectId || run.projectId === options.projectId) &&
      !survivingTraceIds.has(run.traceId) &&
      (Date.parse(run.updatedAt) < cutoff || run.status !== 'running'),
  );
  if (orphanRuns.length > 0) {
    await db.agentTraceRuns.bulkDelete(orphanRuns.map((record) => record.id));
  }
  return { deletedEvents: deleteIds.size, deletedRuns: orphanRuns.length };
}

export async function exportAgentTraceBundle(
  options: ExportAgentTraceBundleOptions,
): Promise<AgentTraceBundleResult> {
  const db = options.db ?? getDefaultClaudeWebDatabase();
  const warnings: string[] = [];
  const [runs, clientEvents, requests] = await Promise.all([
    listAgentTraceRuns(db, { traceId: options.traceId }),
    listAgentTraceEvents(db, {
      traceId: options.traceId,
      includeDetail: options.includeDetail ?? true,
    }),
    db.aiRequestLogs.where('traceId').equals(options.traceId).toArray(),
  ]);
  const server = await fetchServerTrace(options).catch((error) => {
    warnings.push(`Sidecar trace unavailable: ${errorMessage(error)}`);
    return undefined;
  });
  const sessionValue = await resolveMaybeAsyncFunction(options.session);
  const includeSuccessfulContent = runs.some((run) => run.level === 'detailed');
  const sessionMode = includeSuccessfulContent ? 'detailed' : 'metadata';
  const session =
    sessionValue === undefined ? undefined : await sanitizeUnknown(sessionValue, sessionMode);
  const exportedAt = new Date().toISOString();
  const manifest = {
    schemaVersion: 1,
    traceId: options.traceId,
    exportedAt,
    runCount: runs.length,
    clientEventCount: clientEvents.length,
    serverEventCount: server?.eventCount ?? 0,
    serverDetailEventCount: server?.detailEventCount ?? 0,
    requestCount: requests.length,
    contentMode: sessionMode,
    warnings,
  };
  const zip = new JSZip();
  zip.file('manifest.json', prettyJson(manifest));
  zip.file('runs.json', prettyJson(runs));
  zip.file('client-events.ndjson', recordsToNdjson(clientEvents));
  zip.file('server-events.ndjson', server?.ndjson ?? '');
  if (server?.detailNdjson) {
    zip.file('server-detail-events.ndjson', server.detailNdjson);
  }
  zip.file('ai-requests.json', prettyJson(requests));
  zip.file('session.json', prettyJson(session ?? null));
  const blob = await zip.generateAsync({
    type: 'blob',
    compression: 'DEFLATE',
    compressionOptions: { level: 6 },
  });
  return {
    blob,
    fileName: `agent-trace-${safeFileSegment(options.traceId)}.zip`,
    warnings,
  };
}

interface ServerTraceExport {
  traceId: string;
  eventCount: number;
  detailEventCount: number;
  ndjson: string;
  detailNdjson: string;
}

async function fetchServerTrace(
  options: ExportAgentTraceBundleOptions,
): Promise<ServerTraceExport | undefined> {
  const fetchImpl = options.fetchImpl ?? globalThis.fetch?.bind(globalThis);
  if (!fetchImpl) return undefined;
  const endpoint = (options.endpoint ?? '/api/agent-traces').replace(/\/$/, '');
  const response = await fetchImpl(`${endpoint}/${encodeURIComponent(options.traceId)}/export`, {
    headers: options.headers,
  });
  if (response.status === 404) return undefined;
  if (!response.ok) throw new Error(`Trace export failed: ${response.status}`);
  const payload: unknown = await response.json();
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('traceId' in payload) ||
    payload.traceId !== options.traceId ||
    !('eventCount' in payload) ||
    !Number.isSafeInteger(payload.eventCount) ||
    (payload.eventCount as number) < 0 ||
    !('detailEventCount' in payload) ||
    !Number.isSafeInteger(payload.detailEventCount) ||
    (payload.detailEventCount as number) < 0 ||
    !('ndjson' in payload) ||
    typeof payload.ndjson !== 'string' ||
    !('detailNdjson' in payload) ||
    typeof payload.detailNdjson !== 'string'
  )
    throw new Error('Invalid trace export response.');
  return {
    traceId: payload.traceId,
    eventCount: payload.eventCount as number,
    detailEventCount: payload.detailEventCount as number,
    ndjson: payload.ndjson,
    detailNdjson: payload.detailNdjson,
  };
}

function eventToRecord(
  event: AgentTraceEvent,
  projectId: string | undefined,
  detail: boolean,
): WebAgentTraceEventRecord {
  const context = event.context;
  const timestamp = validDateString(event.timestamp) ?? new Date().toISOString();
  const eventName = event.name.includes('.') ? event.name : `${event.category}.${event.name}`;
  const id = [
    context.traceId,
    context.runId,
    event.source,
    event.sourceSequence,
    detail ? 'detail' : 'metadata',
  ].join(':');
  const data = {
    category: event.category,
    ...(event.durationMs === undefined ? {} : { durationMs: event.durationMs }),
    ...(event.data ? { data: event.data } : {}),
    ...(event.error ? { error: event.error } : {}),
  };
  const base: Omit<WebAgentTraceEventRecord, 'sizeBytes'> = {
    id,
    traceId: context.traceId,
    runId: context.runId,
    projectId,
    sessionId: context.sessionId,
    rootSessionId: context.rootSessionId,
    rootRunId: context.rootRunId,
    parentRunId: context.parentRunId,
    agentId: context.agentId,
    turnId: context.turnId,
    modelRequestId: context.modelRequestId,
    toolUseId: context.toolUseId,
    spanId: context.spanId,
    parentSpanId: context.parentSpanId,
    timestamp,
    source: event.source,
    sourceSequence: event.sourceSequence,
    level: event.level,
    event: eventName,
    terminal: isTerminalEvent(event),
    detail,
    data,
  };
  return { ...base, sizeBytes: utf8Bytes(JSON.stringify(base)) };
}

function buildRunUpdates(
  records: WebAgentTraceEventRecord[],
  level: WebAgentTraceLevel,
  now: Date,
): WebAgentTraceRunRecord[] {
  const runs = new Map<string, WebAgentTraceRunRecord>();
  for (const event of records) {
    if (event.detail) continue;
    const id = `${event.traceId}:${event.runId}`;
    const existing = runs.get(id);
    const terminal = authoritativeRunTerminal(event);
    const status = terminal?.status ?? runStatusFor(event);
    const candidateStatus = status ?? existing?.status ?? 'running';
    const statusState = mergeRunStatus(existing, {
      status: candidateStatus,
      endedAt: status && status !== 'running' ? event.timestamp : undefined,
      statusBasis: status
        ? {
            kind: terminal?.kind ?? 'observation',
            event: event.event,
            source: event.source,
            sourceSequence: event.sourceSequence,
            timestamp: event.timestamp,
          }
        : undefined,
    });
    const updated: WebAgentTraceRunRecord = {
      id,
      traceId: event.traceId,
      runId: event.runId,
      rootRunId: event.rootRunId ?? event.runId,
      parentRunId: event.parentRunId,
      projectId: event.projectId,
      sessionId: event.sessionId,
      rootSessionId: event.rootSessionId,
      agentId: event.agentId,
      engineId: engineIdFrom(event.data),
      level,
      ...statusState,
      startedAt:
        existing && Date.parse(existing.startedAt) < Date.parse(event.timestamp)
          ? existing.startedAt
          : event.timestamp,
      updatedAt: event.timestamp || now.toISOString(),
      eventCount: (existing?.eventCount ?? 0) + 1,
      errorCode: errorCodeFrom(event.data) ?? existing?.errorCode,
    };
    runs.set(id, updated);
  }
  return [...runs.values()];
}

function mergeRunRecord(
  existing: WebAgentTraceRunRecord | undefined,
  next: WebAgentTraceRunRecord,
): WebAgentTraceRunRecord {
  if (!existing) return next;
  return {
    ...existing,
    ...next,
    ...mergeRunStatus(existing, next),
    startedAt:
      Date.parse(existing.startedAt) <= Date.parse(next.startedAt)
        ? existing.startedAt
        : next.startedAt,
    eventCount: existing.eventCount + next.eventCount,
    errorCode: next.errorCode ?? existing.errorCode,
  };
}

type RunStatusState = Pick<WebAgentTraceRunRecord, 'status' | 'endedAt' | 'statusBasis'>;

function mergeRunStatus(
  existing: RunStatusState | undefined,
  next: RunStatusState,
): RunStatusState {
  const selected = selectRunStatus(existing, next);
  return { status: selected.status, endedAt: selected.endedAt, statusBasis: selected.statusBasis };
}

function selectRunStatus(
  existing: RunStatusState | undefined,
  next: RunStatusState,
): RunStatusState {
  if (!existing) return next;
  const previousBasis = existing.statusBasis;
  const nextBasis = next.statusBasis;
  if (!nextBasis) return existing;
  const previousTerminal = previousBasis && previousBasis.kind !== 'observation';
  const nextTerminal = nextBasis.kind !== 'observation';
  if (previousTerminal && !nextTerminal) return existing;
  if (nextTerminal) {
    if (!previousTerminal) return next;
    const previousRank = previousBasis.kind === 'subagent-terminal' ? 2 : 1;
    const nextRank = nextBasis.kind === 'subagent-terminal' ? 2 : 1;
    if (previousRank !== nextRank) return nextRank > previousRank ? next : existing;
    // A real run emits one terminal. Conflicting terminal evidence must not wash
    // an actual failure into success, regardless of arrival order.
    if ((existing.status === 'completed') !== (next.status === 'completed')) {
      return next.status === 'completed' ? existing : next;
    }
    return Date.parse(nextBasis.timestamp) < Date.parse(previousBasis.timestamp) ? next : existing;
  }
  if (!previousBasis) {
    // An old summary with no evidence is not proof of a recovered request.
    return shouldPreserveRunStatus(existing.status, next.status) ? existing : next;
  }
  if (Date.parse(nextBasis.timestamp) < Date.parse(previousBasis.timestamp)) return existing;
  if (next.status === 'running') return next;
  return shouldPreserveRunStatus(existing.status, next.status) ? existing : next;
}

function authoritativeRunTerminal(event: WebAgentTraceEventRecord):
  | {
      status: WebAgentTraceRunRecord['status'];
      kind: NonNullable<WebAgentTraceRunRecord['statusBasis']>['kind'];
    }
  | undefined {
  const category = stringValue(event.data?.category);
  const payload = asPlainRecord(event.data?.data);
  const ownRun = Boolean(
    event.rootRunId &&
    (event.runId === event.rootRunId
      ? !event.parentRunId
      : event.parentRunId && event.parentRunId !== event.runId),
  );
  if (!event.terminal || !ownRun) return;
  if (
    category === 'run' &&
    ((event.source === 'core.runtime' &&
      ['agent.run.completed', 'agent.run.failed'].includes(event.event)) ||
      (event.source === 'pi-runtime' &&
        ['run.completed', 'run.failed', 'run.aborted', 'run.incomplete'].includes(event.event)))
  ) {
    const name = event.event;
    const reason = stringValue(payload?.stopReason) ?? '';
    const code = errorCodeFrom(event.data)?.toUpperCase() ?? '';
    const diagnostics = traceDiagnostics(payload);
    let status: WebAgentTraceRunRecord['status'] = 'error';
    if (name.endsWith('.completed') && event.level !== 'error') status = 'completed';
    else if (/timeout/i.test(reason) || /TIMEOUT|TIMED_OUT/.test(code)) status = 'timeout';
    else if (
      name === 'run.aborted' ||
      /^(aborted|interrupted|cancelled|canceled)$/.test(reason) ||
      diagnostics.transportEnd === 'client_abort'
    )
      status = 'aborted';
    else if (
      name === 'run.incomplete' ||
      /^(incomplete|stream_closed|missing_terminal)$/.test(reason) ||
      diagnostics.protocolOutcome === 'missing_terminal'
    )
      status = 'incomplete';
    return { status, kind: 'engine-terminal' };
  }
  if (
    category === 'subagent' &&
    event.source === 'core.subagent-coordinator' &&
    event.event === 'subagent.run.terminal' &&
    event.parentRunId &&
    event.runId !== event.rootRunId
  ) {
    const status = stringValue(payload?.status);
    if (status === 'completed') return { status: 'completed', kind: 'subagent-terminal' };
    if (status === 'incomplete') return { status: 'incomplete', kind: 'subagent-terminal' };
    if (status === 'canceled' || status === 'interrupted')
      return { status: 'aborted', kind: 'subagent-terminal' };
    if (status === 'failed' || status === 'conflicted')
      return { status: 'error', kind: 'subagent-terminal' };
  }
  if (
    category === 'run' &&
    event.source === 'locode.bridge' &&
    event.event === 'locode.run.preflight_failed' &&
    !event.parentRunId &&
    event.runId === event.rootRunId &&
    event.sessionId &&
    event.sessionId === event.rootSessionId &&
    payload?.phase === 'preflight' &&
    payload.stopReason === 'error'
  )
    return { status: 'error', kind: 'preflight-terminal' };
  return;
}

function shouldPreserveRunStatus(
  existing: WebAgentTraceRunRecord['status'],
  next: WebAgentTraceRunRecord['status'],
): boolean {
  if (existing === 'running') return false;
  if (next === 'running' || next === 'completed') return true;
  return (
    next === 'error' &&
    (existing === 'incomplete' || existing === 'timeout' || existing === 'aborted')
  );
}

async function sanitizeTraceEvent(
  event: AgentTraceEvent,
  mode: 'metadata' | 'detailed',
): Promise<AgentTraceEvent> {
  return {
    ...event,
    context: { ...event.context },
    ...(event.data
      ? { data: (await sanitizeUnknown(event.data, mode)) as Record<string, unknown> }
      : {}),
    ...(event.error
      ? { error: (await sanitizeUnknown(event.error, 'detailed')) as AgentTraceEvent['error'] }
      : {}),
  };
}

async function sanitizeUnknown(
  value: unknown,
  mode: 'metadata' | 'detailed',
  key = '',
  seen = new WeakSet<object>(),
): Promise<unknown> {
  try {
    return await sanitizeUnknownValue(value, mode, key, seen);
  } catch {
    // Diagnostics must not replace the original failure with an accessor/Proxy error.
    return '[Unserializable]';
  }
}

async function sanitizeUnknownValue(
  value: unknown,
  mode: 'metadata' | 'detailed',
  key: string,
  seen: WeakSet<object>,
): Promise<unknown> {
  if (
    value === null ||
    value === undefined ||
    typeof value === 'boolean' ||
    typeof value === 'number'
  ) {
    return value;
  }
  if (typeof value === 'bigint') return value.toString();
  if (typeof value === 'string') return sanitizeString(value, key, mode);
  if (value instanceof Date) return value.toISOString();
  if (isNativeError(value)) {
    if (seen.has(value)) return '[Circular]';
    seen.add(value);
    const properties = ownEnumerableProperties(value);
    const name = errorStringProperty(value, 'name', MAX_ERROR_NAME_CHARS) ?? 'Error';
    const message = errorStringProperty(value, 'message') ?? 'Error details unavailable.';
    if (mode === 'metadata') {
      return {
        name: redactInlineSecrets(name),
        message: redactInlineSecrets(message),
        ...(typeof properties.code === 'string'
          ? { code: redactInlineSecrets(properties.code.slice(0, MAX_ERROR_NAME_CHARS)) }
          : {}),
        ...(typeof properties.source === 'string'
          ? { source: redactInlineSecrets(properties.source.slice(0, MAX_ERROR_NAME_CHARS)) }
          : {}),
        ...(typeof properties.retryable === 'boolean' ? { retryable: properties.retryable } : {}),
      };
    }
    const stack = errorStringProperty(value, 'stack');
    return sanitizeUnknown(
      {
        ...properties,
        name,
        message,
        ...(stack ? { stack } : {}),
      },
      mode,
      'error',
      seen,
    );
  }
  if (isBinary(value)) return { redacted: true, kind: 'binary', bytes: binarySize(value) };
  if (typeof value !== 'object') return String(value);
  if (seen.has(value)) return '[Circular]';
  seen.add(value);
  if (Array.isArray(value)) {
    if (mode === 'metadata' && isContentKey(key)) {
      return {
        redacted: true,
        kind: 'array',
        count: value.length,
        sha256: await sha256(stableStringify(value)),
      };
    }
    const result = await Promise.all(
      value.slice(0, 1_000).map((item) => sanitizeUnknown(item, mode, key, seen)),
    );
    if (value.length > result.length)
      result.push(`[${value.length - result.length} items omitted]`);
    return result;
  }
  const input = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};
  for (const [childKey, childValue] of Object.entries(ownEnumerableProperties(input))) {
    if (childKey === 'sourceCounts') {
      result[childKey] = sanitizeToolCallSourceCounts(childValue);
      continue;
    }
    if (isSecretKey(childKey)) {
      result[childKey] = '[REDACTED]';
      continue;
    }
    if (isUrlKey(childKey) && typeof childValue === 'string') {
      result[childKey] = stripUrlQuery(childValue);
      continue;
    }
    if (isLocationKey(childKey)) {
      result[childKey] = await summarizeLocations(childValue);
      continue;
    }
    if (
      (mode === 'metadata' && isContentKey(childKey)) ||
      (mode === 'detailed' && isSensitiveDetailedContentKey(childKey))
    ) {
      result[childKey] = await summarizeContent(childValue);
      continue;
    }
    result[childKey] = await sanitizeUnknown(childValue, mode, childKey, seen);
  }
  return result;
}

function sanitizeToolCallSourceCounts(value: unknown): Record<string, number> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return {};
  const input = value as Record<string, unknown>;
  const output: Record<string, number> = {};
  for (const source of ['delta', 'message', 'root', 'legacy']) {
    const count = input[source];
    if (typeof count === 'number' && Number.isSafeInteger(count) && count >= 0) {
      output[source] = count;
    }
  }
  return output;
}

async function sanitizeString(
  value: string,
  key: string,
  mode: 'metadata' | 'detailed',
): Promise<unknown> {
  if (isSecretKey(key)) return '[REDACTED]';
  if (isUrlKey(key)) return stripUrlQuery(value);
  if (mode === 'detailed' && /^(raw|body|frame)$/i.test(key)) {
    const parsed = parseJsonRecord(value);
    if (parsed !== undefined) return sanitizeUnknown(parsed, mode, key);
  }
  if (looksLikeSecret(value)) return '[REDACTED_SECRET]';
  if (looksLikeDataUri(value)) return { redacted: true, kind: 'data-uri', chars: value.length };
  if (looksLikeBase64(value)) return { redacted: true, kind: 'base64', chars: value.length };
  if (
    (mode === 'metadata' && isContentKey(key)) ||
    (mode === 'detailed' && isSensitiveDetailedContentKey(key))
  ) {
    return summarizeContent(value);
  }
  return redactInlineSecrets(value);
}

function parseJsonRecord(value: string): unknown | undefined {
  const trimmed = value.trim();
  if (!trimmed.startsWith('{') && !trimmed.startsWith('[')) return undefined;
  try {
    return JSON.parse(trimmed);
  } catch {
    return undefined;
  }
}

async function summarizeContent(value: unknown): Promise<Record<string, unknown>> {
  const serialized = typeof value === 'string' ? value : stableStringify(value);
  return {
    redacted: true,
    kind: Array.isArray(value) ? 'array' : typeof value,
    chars: serialized.length,
    bytes: utf8Bytes(serialized),
    ...(Array.isArray(value) ? { count: value.length } : {}),
    sha256: await sha256(serialized),
  };
}

function isSecretKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, '');
  return (
    normalized.endsWith('authorization') ||
    normalized.endsWith('cookie') ||
    normalized.endsWith('token') ||
    normalized.endsWith('password') ||
    normalized.endsWith('passwd') ||
    normalized.endsWith('secret') ||
    normalized.includes('apikey') ||
    normalized.includes('credential')
  );
}

function isContentKey(key: string): boolean {
  return /^(system|prompt|messages?|content|text|thinking|reasoning|input(?:Delta)?|output|request|response|raw|body|payload|toolInput|toolResult|arguments)$/i.test(
    key,
  );
}

function isSensitiveDetailedContentKey(key: string): boolean {
  return isContentKey(key) || /^(page|partial_json)$/i.test(key);
}

function isUrlKey(key: string): boolean {
  return /^(url|uri|endpoint)$/i.test(key);
}

function isLocationKey(key: string): boolean {
  return /^(path|filePath|sourcePath|destinationPath|targetPath|scopes|writeScopes|referencedPaths)$/i.test(
    key,
  );
}

async function summarizeLocations(value: unknown): Promise<Record<string, unknown>> {
  const locations = (Array.isArray(value) ? value : [value]).filter(
    (item): item is string => typeof item === 'string',
  );
  const extensions = Array.from(
    new Set(
      locations
        .map(
          (location) =>
            /(?:^|\/|\\)(?:[^/\\]+?)(\.[a-z0-9]+(?:\.[a-z0-9]+)?)$/i.exec(location)?.[1],
        )
        .filter((extension): extension is string => Boolean(extension)),
    ),
  ).sort();
  return {
    redacted: true,
    kind: Array.isArray(value) ? 'paths' : 'path',
    count: locations.length,
    extensions,
    sha256: await sha256(stableStringify(locations)),
  };
}

function stripUrlQuery(value: string): string {
  try {
    const parsed = new URL(
      value,
      typeof location === 'undefined' ? 'http://localhost' : location.href,
    );
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    if (!/^[a-z][a-z\d+.-]*:/i.test(value)) return `${parsed.pathname}`;
    return parsed.toString();
  } catch {
    return value.split(/[?#]/, 1)[0] ?? value;
  }
}

function looksLikeDataUri(value: string): boolean {
  return /^data:[^;,]+;base64,/i.test(value);
}

function looksLikeBase64(value: string): boolean {
  const compact = value.replace(/\s/g, '');
  return (
    compact.length >= 256 && compact.length % 4 === 0 && /^[A-Za-z0-9+/]+={0,2}$/.test(compact)
  );
}

function looksLikeSecret(value: string): boolean {
  return /^(?:sk|rk|pk|ghp|github_pat|xox[baprs]|eyJ)[-_A-Za-z0-9.]{16,}$/.test(value.trim());
}

function redactInlineSecrets(value: string): string {
  return value
    .replace(/\b(Bearer\s+)[A-Za-z0-9._~+/-]+=*/gi, '$1[REDACTED]')
    .replace(
      /\b([A-Za-z0-9_-]*(?:api[-_]?key|token|password|passwd|secret|credential))\s*[:=]\s*([^\s,;]+)/gi,
      '$1=[REDACTED]',
    )
    .replace(/\b(?:sk|rk|ghp|github_pat|xox[baprs])[-_A-Za-z0-9.]{16,}\b/gi, '[REDACTED_SECRET]')
    .replace(/https?:\/\/[^\s"'<>]+/gi, (url) => stripUrlQuery(url));
}

function isBinary(value: unknown): boolean {
  return (
    value instanceof ArrayBuffer ||
    ArrayBuffer.isView(value) ||
    (typeof Blob !== 'undefined' && value instanceof Blob)
  );
}

function binarySize(value: unknown): number | undefined {
  if (value instanceof ArrayBuffer) return value.byteLength;
  if (ArrayBuffer.isView(value)) return value.byteLength;
  if (typeof Blob !== 'undefined' && value instanceof Blob) return value.size;
  return undefined;
}

function isNativeError(value: unknown): value is Error {
  if (!value || typeof value !== 'object') return false;
  try {
    // Cross-realm native Errors keep their internal brand and non-enumerable fields.
    // A plain object's Symbol.toStringTag must not manufacture that brand.
    return (
      !(Symbol.toStringTag in value) && Object.prototype.toString.call(value) === '[object Error]'
    );
  } catch {
    return false;
  }
}

function errorProperty(error: object, key: string): unknown {
  try {
    return (error as unknown as Record<string, unknown>)[key];
  } catch {
    return undefined;
  }
}

function errorStringProperty(
  error: Error,
  key: string,
  maxChars = MAX_ERROR_TEXT_CHARS,
): string | undefined {
  const value = errorProperty(error, key);
  if (typeof value !== 'string') return;
  return value.length <= maxChars ? value : `${value.slice(0, maxChars - 11)}[truncated]`;
}

function ownEnumerableProperties(error: object): Record<string, unknown> {
  const result: Record<string, unknown> = {};
  let keys: string[];
  try {
    keys = Object.keys(error);
  } catch {
    return result;
  }
  for (const key of keys) {
    const value = errorProperty(error, key);
    if (value !== undefined) result[key] = value;
  }
  return result;
}

async function sha256(value: string): Promise<string> {
  const bytes = new TextEncoder().encode(value);
  if (globalThis.crypto?.subtle) {
    const digest = await globalThis.crypto.subtle.digest('SHA-256', bytes);
    return [...new Uint8Array(digest)].map((item) => item.toString(16).padStart(2, '0')).join('');
  }
  // Deterministic non-cryptographic fallback for unusual browser test environments.
  let hash = 0x811c9dc5;
  for (const byte of bytes) {
    hash ^= byte;
    hash = Math.imul(hash, 0x01000193);
  }
  return `fnv1a-${(hash >>> 0).toString(16).padStart(8, '0')}`;
}

function stableStringify(value: unknown): string {
  const seen = new WeakSet<object>();
  return JSON.stringify(value, (_key, item) => {
    if (typeof item === 'bigint') return item.toString();
    if (!item || typeof item !== 'object' || Array.isArray(item)) return item;
    if (seen.has(item)) return '[Circular]';
    seen.add(item);
    return Object.fromEntries(
      Object.entries(item as Record<string, unknown>).sort(([left], [right]) =>
        left.localeCompare(right),
      ),
    );
  });
}

function createTruncationEvent(
  terminal: AgentTraceEvent,
  buffer: BoundedTraceDetailBuffer,
): AgentTraceEvent {
  return {
    schemaVersion: 1,
    timestamp: terminal.timestamp,
    source: 'browser.trace-recorder',
    sourceSequence: terminal.sourceSequence,
    level: 'warn',
    category: 'model',
    name: 'detail_truncated',
    context: terminal.context,
    data: {
      maxBytes: buffer.maxBytes,
      headBytes: buffer.headBytes,
      tailBytes: buffer.tailBytes,
      retainedBytes: buffer.retainedBytes,
      droppedBytes: buffer.droppedBytes,
    },
  };
}

function detailBufferKey(context: AgentTraceContext): string {
  return `${context.traceId}:${context.modelRequestId ?? context.turnId ?? context.runId}`;
}

function isCriticalEvent(event: AgentTraceEvent): boolean {
  return event.level === 'error' || isAbnormalName(event.name) || Boolean(event.error);
}

function isAbnormalName(name: string): boolean {
  return /(incomplete|disconnect|missing_terminal|protocol_error|parse_error|failed|failure|timeout|error)$/i.test(
    name,
  );
}

function isUserAbortEvent(event: AgentTraceEvent): boolean {
  const code = event.error?.code?.toUpperCase() ?? '';
  if (/TIMEOUT|TIMED_OUT/.test(code) || /timeout/i.test(event.name)) return false;
  if (
    /(CLIENT|USER)[_-]?(ABORT|CANCEL)/.test(code) ||
    code === 'MODEL_REQUEST_ABORTED' ||
    code === 'PI_ABORTED' ||
    code === 'ABORT_ERR'
  ) {
    return true;
  }
  if (/(client_abort|user_abort|cancelled|canceled|aborted)$/i.test(event.name)) return true;
  const diagnostics = traceDiagnostics(event.data);
  if (
    diagnostics.transportEnd === 'client_abort' &&
    (diagnostics.protocolOutcome === undefined || diagnostics.protocolOutcome === 'aborted')
  ) {
    return true;
  }
  return event.error?.name === 'AbortError' && diagnostics.transportEnd !== 'server_abort';
}

function traceDiagnostics(data: Record<string, unknown> | undefined): {
  transportEnd?: string;
  protocolOutcome?: string;
} {
  const nested = asPlainRecord(data?.diagnostics);
  return {
    transportEnd: stringValue(data?.transportEnd) ?? stringValue(nested?.transportEnd),
    protocolOutcome: stringValue(data?.protocolOutcome) ?? stringValue(nested?.protocolOutcome),
  };
}

function isNormalTerminalEvent(event: AgentTraceEvent): boolean {
  return (
    /(^|[._])(completed|complete|stopped|terminal|success)$/i.test(event.name) &&
    !isCriticalEvent(event)
  );
}

function isHighVolumeModelDetailEvent(event: AgentTraceEvent): boolean {
  return (
    event.category === 'model' &&
    /(^|\.)(proxy\.frames|output)(\.detail|\.delta|\.frame)(\.|$)/i.test(event.name)
  );
}

function isTerminalEvent(event: AgentTraceEvent): boolean {
  return isNormalTerminalEvent(event) || isCriticalEvent(event) || isUserAbortEvent(event);
}

function runStatusFor(
  event: WebAgentTraceEventRecord,
): WebAgentTraceRunRecord['status'] | undefined {
  const name = event.event;
  const data = event.data;
  const category = stringValue(data?.category);
  const payload = asPlainRecord(data?.data);
  const diagnostics = traceDiagnostics(payload);
  const protocolOutcome = diagnostics.protocolOutcome;
  const transportEnd = diagnostics.transportEnd;
  const errorCode = errorCodeFrom(data)?.toUpperCase() ?? '';
  const authoritativeStatus = stringValue(payload?.status);
  if (category === 'subagent' && event.source === 'core.subagent-coordinator') return undefined;
  if (category === 'model' && /^model\.request[._]started$/.test(name)) return 'running';
  if (
    (category === 'run' || category === 'model') &&
    (/timeout/i.test(name) || /TIMEOUT|TIMED_OUT/.test(errorCode))
  ) {
    return 'timeout';
  }
  if (
    (category === 'run' || category === 'model') &&
    (/abort|cancel/i.test(name) ||
      transportEnd === 'client_abort' ||
      /(CLIENT|USER)[_-]?(ABORT|CANCEL)/.test(errorCode) ||
      errorCode === 'MODEL_REQUEST_ABORTED' ||
      errorCode === 'PI_ABORTED')
  ) {
    return 'aborted';
  }
  if (category === 'subagent' && authoritativeStatus === 'incomplete') return 'incomplete';
  if (
    category === 'subagent' &&
    (authoritativeStatus === 'canceled' || authoritativeStatus === 'interrupted')
  ) {
    return 'aborted';
  }
  if (
    category === 'subagent' &&
    (authoritativeStatus === 'failed' || authoritativeStatus === 'conflicted')
  ) {
    return 'error';
  }
  if (category === 'subagent' && authoritativeStatus === 'completed') return 'completed';
  if (
    (category === 'model' || category === 'subagent') &&
    (/incomplete|missing_terminal/i.test(name) || protocolOutcome === 'missing_terminal')
  ) {
    return 'incomplete';
  }
  if (
    (category === 'run' || category === 'subagent' || category === 'model') &&
    (event.level === 'error' || /error|failed|failure/i.test(name))
  ) {
    return 'error';
  }
  if (
    (category === 'run' || category === 'subagent') &&
    /completed|complete|success|terminal/i.test(name) &&
    event.terminal
  ) {
    return 'completed';
  }
  return undefined;
}

function engineIdFrom(data: Record<string, unknown> | undefined): 'claude' | 'pi' | undefined {
  const value = nestedValue(data, 'data', 'engineId');
  return value === 'claude' || value === 'pi' ? value : undefined;
}

function errorCodeFrom(data: Record<string, unknown> | undefined): string | undefined {
  return (
    stringValue(nestedValue(data, 'error', 'code')) ??
    stringValue(nestedValue(data, 'data', 'errorCode')) ??
    stringValue(nestedValue(data, 'data', 'code'))
  );
}

function nestedValue(value: unknown, ...path: string[]): unknown {
  let current = value;
  for (const key of path) {
    if (!current || typeof current !== 'object') return undefined;
    current = (current as Record<string, unknown>)[key];
  }
  return current;
}

function matchesClear(
  record: {
    traceId: string;
    projectId?: string;
    sessionId?: string;
    timestamp?: string;
    updatedAt?: string;
  },
  query: ClearAgentTraceQuery,
  before: number | undefined,
): boolean {
  if (query.traceId && record.traceId !== query.traceId) return false;
  if (query.projectId && record.projectId !== query.projectId) return false;
  if (query.sessionId && record.sessionId !== query.sessionId) return false;
  if (before !== undefined) {
    const time = Date.parse(record.timestamp ?? record.updatedAt ?? '');
    if (!Number.isFinite(time) || time >= before) return false;
  }
  return true;
}

function compareTraceEvents(
  left: WebAgentTraceEventRecord,
  right: WebAgentTraceEventRecord,
): number {
  return (
    Date.parse(left.timestamp) - Date.parse(right.timestamp) ||
    left.source.localeCompare(right.source) ||
    left.sourceSequence - right.sourceSequence ||
    left.id.localeCompare(right.id)
  );
}

function inDateRange(value: string, since?: Date | string, until?: Date | string): boolean {
  const time = Date.parse(value);
  const start = dateMs(since);
  const end = dateMs(until);
  return (
    Number.isFinite(time) &&
    (start === undefined || time >= start) &&
    (end === undefined || time <= end)
  );
}

function dateMs(value: Date | string | undefined): number | undefined {
  if (value === undefined) return undefined;
  const time = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(time) ? time : undefined;
}

function validDateString(value: string): string | undefined {
  return Number.isFinite(Date.parse(value)) ? new Date(value).toISOString() : undefined;
}

function positiveInteger(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isInteger(value) && value > 0 ? value : undefined;
}

function positiveNumber(value: number | undefined): number | undefined {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : undefined;
}

function clampLevel(level: WebAgentTraceLevel, maximum: WebAgentTraceLevel): WebAgentTraceLevel {
  const rank: Record<WebAgentTraceLevel, number> = { off: 0, metadata: 1, detailed: 2 };
  return rank[level] <= rank[maximum] ? level : maximum;
}

function isQuotaError(error: unknown): boolean {
  return (
    (error instanceof DOMException && error.name === 'QuotaExceededError') ||
    /quota/i.test(errorMessage(error))
  );
}

function errorMessage(value: unknown): string {
  if (value instanceof Error) return value.message;
  if (typeof value === 'string') return value;
  if (value && typeof value === 'object' && 'message' in value) {
    return String((value as { message: unknown }).message);
  }
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

function utf8Bytes(value: string): number {
  return new TextEncoder().encode(value).byteLength;
}

function resolveMaybeFunction<T>(value: T | (() => T) | undefined): T | undefined {
  return typeof value === 'function' ? (value as () => T)() : value;
}

async function resolveMaybeAsyncFunction<T>(
  value: T | (() => T | Promise<T>) | undefined,
): Promise<T | undefined> {
  return typeof value === 'function' ? (value as () => T | Promise<T>)() : value;
}

function recordsToNdjson(records: readonly unknown[]): string {
  return records.length === 0
    ? ''
    : `${records.map((record) => JSON.stringify(record)).join('\n')}\n`;
}

function prettyJson(value: unknown): string {
  return `${JSON.stringify(value, null, 2)}\n`;
}

function stringValue(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

function asPlainRecord(value: unknown): Record<string, unknown> | undefined {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : undefined;
}

function safeFileSegment(value: string): string {
  return value.replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 160) || 'unknown';
}

function partitionMirrorBatches(
  pending: Array<{ event: AgentTraceEvent; detail: boolean }>,
  maxEvents: number,
  maxBytes: number,
): Array<Array<{ event: AgentTraceEvent; detail: boolean }>> {
  const batches: Array<Array<{ event: AgentTraceEvent; detail: boolean }>> = [];
  let batch: Array<{ event: AgentTraceEvent; detail: boolean }> = [];
  let batchBytes = 32;
  const itemBudget = Math.max(256, maxBytes - 256);
  for (const item of pending) {
    const fitted = fitMirrorItem(item, itemBudget);
    const bytes = utf8Bytes(JSON.stringify(fitted)) + 1;
    if (batch.length > 0 && (batch.length >= maxEvents || batchBytes + bytes > maxBytes)) {
      batches.push(batch);
      batch = [];
      batchBytes = 32;
    }
    batch.push(fitted);
    batchBytes += bytes;
  }
  if (batch.length > 0) batches.push(batch);
  return batches;
}

function createMirrorBatchId(items: Array<{ event: AgentTraceEvent; detail: boolean }>): string {
  const identity = items
    .map(
      ({ event, detail }) =>
        `${event.context.traceId}:${event.context.runId}:${event.source}:${event.sourceSequence}:${detail ? 1 : 0}`,
    )
    .join('|');
  let hash = 0x811c9dc5;
  for (let index = 0; index < identity.length; index += 1) {
    hash ^= identity.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return `mirror_${(hash >>> 0).toString(16).padStart(8, '0')}_${items.length}`;
}

function fitMirrorItem(
  item: { event: AgentTraceEvent; detail: boolean },
  maxBytes: number,
): { event: AgentTraceEvent; detail: boolean } {
  const serialized = JSON.stringify(item.event);
  const bytes = utf8Bytes(serialized);
  if (bytes <= maxBytes) return item;
  return {
    detail: item.detail,
    event: {
      ...item.event,
      level: item.event.level === 'debug' ? 'warn' : item.event.level,
      data: {
        mirrorTruncated: true,
        originalBytes: bytes,
        reason: 'exceeds_sidecar_ingest_limit',
      },
    },
  };
}
