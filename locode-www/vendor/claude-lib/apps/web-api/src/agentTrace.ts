import { createHash, randomUUID } from 'node:crypto';
import { appendFile, mkdir, readFile, readdir, stat, unlink } from 'node:fs/promises';
import { isAbsolute, join, parse, resolve } from 'node:path';
import {
  isAgentTraceCategory,
  sanitizeTraceErrorDetails,
  type AgentTraceCategory,
  type AgentTraceContext,
  type AgentTraceError,
  type AgentTraceEvent,
  type AgentTraceEventLevel,
  type AgentTraceLevel,
} from '@local/claude-code-agent-runtime/core';

export type AgentTraceCaptureLevel = AgentTraceLevel;
export type {
  AgentTraceCategory,
  AgentTraceContext,
  AgentTraceError,
  AgentTraceEvent,
  AgentTraceEventLevel,
};

export interface AgentTraceConfig {
  rootDir: string;
  level: AgentTraceCaptureLevel;
  maxLevel: AgentTraceCaptureLevel;
  apiEnabled: boolean;
  configReadEnabled: boolean;
  enforceLevel: boolean;
  enforceMaxLevel: boolean;
  retentionDays: number;
  maxBytes: number;
  maxTraceFiles: number;
  detailRetentionHours: number;
  detailMaxBytes: number;
  ingestMaxEvents: number;
  ingestMaxBytes: number;
  exportMaxBytes: number;
  queueMaxEvents: number;
  queueMaxBytes: number;
  writerFailureThreshold: number;
  writerBackoffMs: number;
  allowedOrigins: string[];
}

export interface AgentTraceWriterStatus {
  queuedEvents: number;
  queuedBytes: number;
  droppedEvents: number;
  consecutiveFailures: number;
  backoffUntil?: string;
}

export interface AgentTraceDeleteResult {
  matched: number;
  deleted: number;
}

export interface AgentTraceStoreOptions {
  unlinkFile?: (path: string) => Promise<void>;
}

export interface AgentTraceRequestContext {
  context: AgentTraceContext;
  captureLevel: AgentTraceCaptureLevel;
  responseHeaders: Record<string, string>;
}

export interface AgentTraceExport {
  traceId: string;
  events: AgentTraceEvent[];
  detailEvents: AgentTraceEvent[];
  ndjson: string;
  detailNdjson: string;
}

const SAFE_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9_-]{0,95}$/;
const DATE_DIR_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const TRACE_FILE_PATTERN = /^([A-Za-z0-9][A-Za-z0-9_-]{0,95})(\.detail)?\.jsonl$/;
const LEVEL_RANK: Record<AgentTraceCaptureLevel, number> = {
  off: 0,
  metadata: 1,
  detailed: 2,
};
const SENSITIVE_KEYS = new Set([
  'authorization',
  'cookie',
  'setcookie',
  'apikey',
  'password',
  'secret',
  'clientsecret',
  'accesstoken',
  'refreshtoken',
  'idtoken',
  'credential',
  'credentials',
]);
const TRACE_PAYLOAD_KEYS = new Set([
  // Model prompts and generated artifact/tool payloads are intentionally not
  // persisted, even in detailed traces. Diagnostics retain only shape, size,
  // count and hashes produced by the caller.
  'prompt',
  'system',
  'messages',
  'request',
  'input',
  'content',
  'body',
  'page',
  'arguments',
  'inputdelta',
  'partialjson',
  'text',
  'output',
  'response',
  'toolinput',
  'toolresult',
  'thinking',
  'reasoning',
  'raw',
  'payload',
]);
const TRACE_LOCATION_KEYS = new Set([
  // Detailed traces are diagnostic metadata, not a filesystem or stack dump.
  'stack',
  'path',
  'filepath',
  'sourcepath',
  'destinationpath',
  'targetpath',
  'referencedpaths',
  'writescopes',
]);
const SAFE_METADATA_STRING_KEYS = new Set([
  'provider',
  'model',
  'requestId',
  'modelRequestId',
  'finishReason',
  'stopReason',
  'transportEnd',
  'protocolOutcome',
  'contentType',
  'method',
  'route',
  'status',
  'errorCode',
  'toolName',
  'agentType',
  'role',
  'phase',
  'workOrderHash',
  'contextPackHash',
  'pageHash',
  'argumentHash',
  'toolCallIdHash',
  'conflictType',
  'primaryErrorCode',
  'schemaVersion',
  'inputHash',
]);

export function resolveAgentTraceConfig(
  env: NodeJS.ProcessEnv,
  projectRoot: string,
): AgentTraceConfig {
  const production = env.NODE_ENV === 'production';
  const explicitLevel = parseCaptureLevel(env.AGENT_TRACE_LEVEL);
  const level = explicitLevel ?? (production ? 'off' : 'metadata');
  const maxLevel =
    parseCaptureLevel(env.AGENT_TRACE_MAX_LEVEL) ?? (production ? level : 'detailed');
  const configuredDir = env.AGENT_TRACE_DIR?.trim();
  const defaultRootDir = resolve(projectRoot, '.agent-runtime', 'traces');
  const configuredRootDir = configuredDir
    ? isAbsolute(configuredDir)
      ? resolve(configuredDir)
      : resolve(projectRoot, configuredDir)
    : defaultRootDir;
  const rootDir = isUnsafeTraceRoot(configuredRootDir, projectRoot)
    ? defaultRootDir
    : configuredRootDir;

  const apiEnabled = !production || parseBoolean(env.AGENT_TRACE_API_ENABLED) === true;
  return {
    rootDir,
    level: clampCaptureLevel(level, maxLevel),
    maxLevel,
    apiEnabled,
    // Keep the read-only config discoverable so a production browser can tell an
    // explicit privacy clamp from an unavailable sidecar.
    configReadEnabled: true,
    enforceLevel: production && explicitLevel !== undefined && level !== 'off',
    enforceMaxLevel: production,
    retentionDays: positiveNumber(env.AGENT_TRACE_RETENTION_DAYS, 14),
    maxBytes: positiveNumber(env.AGENT_TRACE_MAX_BYTES, 1024 * 1024 * 1024),
    maxTraceFiles: positiveInteger(env.AGENT_TRACE_MAX_FILES, 500),
    detailRetentionHours: positiveNumber(env.AGENT_TRACE_DETAIL_RETENTION_HOURS, 24),
    detailMaxBytes: positiveNumber(env.AGENT_TRACE_DETAIL_MAX_BYTES, 20 * 1024 * 1024),
    ingestMaxEvents: positiveInteger(env.AGENT_TRACE_INGEST_MAX_EVENTS, 500),
    ingestMaxBytes: positiveNumber(env.AGENT_TRACE_INGEST_MAX_BYTES, 1024 * 1024),
    exportMaxBytes: positiveNumber(env.AGENT_TRACE_EXPORT_MAX_BYTES, 20 * 1024 * 1024),
    queueMaxEvents: positiveInteger(env.AGENT_TRACE_QUEUE_MAX_EVENTS, 10_000),
    queueMaxBytes: positiveNumber(env.AGENT_TRACE_QUEUE_MAX_BYTES, 32 * 1024 * 1024),
    writerFailureThreshold: positiveInteger(env.AGENT_TRACE_WRITER_FAILURE_THRESHOLD, 3),
    writerBackoffMs: positiveNumber(env.AGENT_TRACE_WRITER_BACKOFF_MS, 30_000),
    allowedOrigins: splitCsv(env.AGENT_TRACE_ALLOWED_ORIGINS),
  };
}

export function resolveAgentTraceRequest(
  headers: Headers,
  config: AgentTraceConfig,
  fallback: Partial<AgentTraceContext> = {},
): AgentTraceRequestContext {
  const traceId =
    safeId(headers.get('x-locode-agent-trace-id')) ?? safeId(fallback.traceId) ?? createTraceId();
  const runId =
    safeId(headers.get('x-locode-agent-run-id')) ?? safeId(fallback.runId) ?? createSafeId('run');
  const modelRequestId =
    safeId(headers.get('x-locode-model-request-id')) ??
    safeId(fallback.modelRequestId) ??
    createSafeId('model');
  const requestedLevel =
    parseCaptureLevel(headers.get('x-locode-agent-trace-level')) ??
    parseCaptureLevel(fallback.level) ??
    config.level;
  const captureLevel = clampCaptureLevel(
    config.enforceLevel ? maxCaptureLevel(requestedLevel, config.level) : requestedLevel,
    config.maxLevel,
  );
  const rootRunId = safeId(fallback.rootRunId) ?? runId;
  const context = compactObject({
    ...fallback,
    traceId,
    runId,
    rootRunId,
    modelRequestId,
    clientBuildId:
      safeTraceMetadata(headers.get('x-locode-client-build-id')) ?? fallback.clientBuildId,
    hostInstanceId:
      safeTraceMetadata(headers.get('x-locode-host-instance-id')) ?? fallback.hostInstanceId,
    pageWorkflowProtocolVersion:
      safeTraceMetadata(headers.get('x-locode-page-workflow-protocol-version')) ??
      fallback.pageWorkflowProtocolVersion,
    toolRegistryFingerprint:
      safeTraceMetadata(headers.get('x-locode-tool-registry-fingerprint')) ??
      fallback.toolRegistryFingerprint,
    level: captureLevel,
  }) as AgentTraceContext;

  return {
    context,
    captureLevel,
    responseHeaders: {
      'x-locode-agent-trace-id': traceId,
      'x-locode-agent-run-id': runId,
      'x-locode-model-request-id': modelRequestId,
      'x-locode-agent-trace-level': captureLevel,
      'access-control-expose-headers': [
        'x-locode-agent-trace-id',
        'x-locode-agent-run-id',
        'x-locode-model-request-id',
        'x-locode-agent-trace-level',
      ].join(', '),
    },
  };
}

export function createTraceId(): string {
  return createSafeId('trace');
}

export function isSafeTraceId(value: unknown): value is string {
  return typeof value === 'string' && SAFE_ID_PATTERN.test(value);
}

export function isAllowedTraceOrigin(headers: Headers, config: AgentTraceConfig): boolean {
  const origin = headers.get('origin');
  if (!origin) return true;
  if (config.allowedOrigins.includes(origin)) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  if (['localhost', '127.0.0.1', '::1', '[::1]'].includes(parsed.hostname)) return true;
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  return Boolean(host && parsed.host.toLowerCase() === host.toLowerCase());
}

export function isSameOriginTraceRequest(headers: Headers): boolean {
  const origin = headers.get('origin');
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  if (!host || parsed.host.toLowerCase() !== host.toLowerCase()) return false;
  const protocol = headers.get('x-forwarded-proto');
  return !protocol || parsed.protocol === `${protocol.replace(/:$/, '')}:`;
}

export function redactAgentTraceValue(value: unknown): unknown {
  return redactValue(value, new WeakSet<object>());
}

export function summarizeAgentTracePayload(
  payload: Record<string, unknown>,
): Record<string, unknown> {
  return summarizeMetadataValue(payload, '') as Record<string, unknown>;
}

export function toPublicTraceError(error: unknown, source = 'sidecar'): AgentTraceError {
  const value = errorRecord(error);
  const message = sanitizeTraceErrorMessage(
    stringOrUndefined(value.message) ?? 'Error details unavailable.',
  );
  const details = sanitizeTraceErrorDetails(value.details);
  return compactObject({
    name: redactShortString(stringOrUndefined(value.name)),
    message,
    code: redactShortString(stringOrUndefined(value.code)),
    source: redactShortString(stringOrUndefined(value.source) ?? source),
    retryable: typeof value.retryable === 'boolean' ? value.retryable : undefined,
    ...(details ? { details } : {}),
  }) as unknown as AgentTraceError;
}

export function toDetailedTraceError(error: unknown): Record<string, unknown> {
  return omitTraceLocationFields(
    redactValue(errorRecord(error), new WeakSet<object>(), 'error', true),
  ) as Record<string, unknown>;
}

export class AgentTraceStore {
  private readonly queues = new Map<string, Promise<void>>();
  private readonly sourceSequences = new Map<string, number>();
  private maintenance: Promise<void> | undefined;
  private lastMaintenanceAt = 0;
  private queuedEvents = 0;
  private queuedBytes = 0;
  private droppedEvents = 0;
  private consecutiveFailures = 0;
  private backoffUntil = 0;
  private lastWarningAt = 0;

  private readonly unlinkFile: (path: string) => Promise<void>;

  constructor(
    readonly config: AgentTraceConfig,
    options: AgentTraceStoreOptions = {},
  ) {
    this.unlinkFile = options.unlinkFile ?? unlink;
  }

  nextSequence(traceId: string, source: string): number {
    const key = `${traceId}\0${source}`;
    const next = (this.sourceSequences.get(key) ?? 0) + 1;
    this.sourceSequences.set(key, next);
    return next;
  }

  getWriterStatus(): AgentTraceWriterStatus {
    return {
      queuedEvents: this.queuedEvents,
      queuedBytes: this.queuedBytes,
      droppedEvents: this.droppedEvents,
      consecutiveFailures: this.consecutiveFailures,
      ...(this.backoffUntil > Date.now()
        ? { backoffUntil: new Date(this.backoffUntil).toISOString() }
        : {}),
    };
  }

  createEvent(input: {
    context: AgentTraceContext;
    source?: string;
    level?: AgentTraceEventLevel;
    category: AgentTraceCategory;
    name: string;
    durationMs?: number;
    data?: Record<string, unknown>;
    error?: AgentTraceError;
  }): AgentTraceEvent {
    const source = input.source ?? 'web-api';
    return compactObject({
      schemaVersion: 1,
      timestamp: new Date().toISOString(),
      source,
      sourceSequence: this.nextSequence(input.context.traceId, source),
      level: input.level ?? 'info',
      category: input.category,
      name: input.name,
      context: input.context,
      durationMs: input.durationMs,
      data: input.data,
      error: input.error,
    }) as unknown as AgentTraceEvent;
  }

  append(event: AgentTraceEvent, options: { detail?: boolean } = {}): boolean {
    if (event.context.level === 'off' || this.config.maxLevel === 'off') return false;
    if (!isSafeTraceId(event.context.traceId)) return false;
    const normalized = normalizeTraceEvent(event);
    if (!normalized) return false;
    const detail = options.detail === true;
    const filePath = this.filePath(normalized.context.traceId, detail, normalized.timestamp);
    const line = `${JSON.stringify(redactAgentTraceValue(normalized))}\n`;
    const bytes = Buffer.byteLength(line);
    const lowPriority = detail || normalized.level === 'debug';
    if (!this.reserveQueue(bytes, lowPriority)) return false;
    this.enqueue(filePath, bytes, async () => {
      await mkdir(join(this.config.rootDir, datePart(normalized.timestamp)), { recursive: true });
      await appendFile(filePath, line, 'utf8');
      this.scheduleMaintenance();
    });
    return true;
  }

  appendMany(events: AgentTraceEvent[]): number {
    let accepted = 0;
    for (const event of events) {
      const normalized = normalizeTraceEvent(event);
      if (!normalized) continue;
      const captureLevel = clampCaptureLevel(
        parseCaptureLevel(normalized.context.level) ?? this.config.level,
        this.config.maxLevel,
      );
      if (captureLevel !== 'off') {
        if (
          this.append(
            captureLevel === 'metadata'
              ? summarizeIngestedTraceEvent(normalized)
              : {
                  ...normalized,
                  context: { ...normalized.context, level: captureLevel },
                },
          )
        ) {
          accepted += 1;
        }
      }
    }
    return accepted;
  }

  appendManyDetailed(events: AgentTraceEvent[]): number {
    if (this.config.maxLevel !== 'detailed') return 0;
    let accepted = 0;
    for (const event of events) {
      const normalized = normalizeTraceEvent(event);
      if (!normalized) continue;
      if (this.append(normalized, { detail: true })) accepted += 1;
    }
    return accepted;
  }

  appendDetail(events: AgentTraceEvent[]): void {
    this.appendManyDetailed(events);
  }

  async exportTrace(traceId: string): Promise<AgentTraceExport | undefined> {
    if (!isSafeTraceId(traceId)) return undefined;
    await this.flush();
    const files = await this.findTraceFiles(traceId);
    if (files.length === 0) return undefined;
    let bytes = 0;
    const normal: string[] = [];
    const detail: string[] = [];
    for (const file of files) {
      const info = await stat(file.path);
      bytes += info.size;
      if (bytes > this.config.exportMaxBytes) {
        throw new AgentTraceExportTooLargeError(this.config.exportMaxBytes);
      }
      const content = await readFile(file.path, 'utf8');
      (file.detail ? detail : normal).push(content);
    }
    const ndjson = joinNdjson(normal);
    const detailNdjson = joinNdjson(detail);
    const events = parseNdjson(ndjson);
    const detailEvents = parseNdjson(detailNdjson);
    return {
      traceId,
      events,
      detailEvents,
      ndjson,
      detailNdjson,
    };
  }

  async deleteTrace(traceId: string): Promise<AgentTraceDeleteResult> {
    if (!isSafeTraceId(traceId)) return { matched: 0, deleted: 0 };
    await this.flush();
    const files = await this.findTraceFiles(traceId);
    return this.deleteFiles(files);
  }

  async deleteAllTraces(): Promise<AgentTraceDeleteResult> {
    await this.flush();
    const files = await this.listTraceFiles();
    return this.deleteFiles(files);
  }

  private async deleteFiles(files: TraceFileInfo[]): Promise<AgentTraceDeleteResult> {
    const results = await Promise.all(
      files.map((file) =>
        this.unlinkFile(file.path)
          .then(() => true)
          .catch(() => false),
      ),
    );
    return {
      matched: files.length,
      deleted: results.filter(Boolean).length,
    };
  }

  async flush(): Promise<void> {
    await Promise.all([...this.queues.values()].map((queue) => queue.catch(() => undefined)));
  }

  async runMaintenance(now = Date.now()): Promise<void> {
    const files = await this.listTraceFiles();
    const metadata = files.filter((file) => !file.detail);
    const detail = files.filter((file) => file.detail);
    await pruneFiles(metadata, {
      cutoff: now - this.config.retentionDays * 24 * 60 * 60 * 1000,
      maxBytes: this.config.maxBytes,
      maxFiles: this.config.maxTraceFiles,
    });
    await pruneFiles(detail, {
      cutoff: now - this.config.detailRetentionHours * 60 * 60 * 1000,
      maxBytes: this.config.detailMaxBytes,
      maxFiles: this.config.maxTraceFiles,
    });
  }

  private filePath(traceId: string, detail: boolean, timestamp: string): string {
    return join(
      this.config.rootDir,
      datePart(timestamp),
      `${traceId}${detail ? '.detail' : ''}.jsonl`,
    );
  }

  private enqueue(key: string, bytes: number, operation: () => Promise<void>): void {
    const previous = this.queues.get(key) ?? Promise.resolve();
    const next = previous
      .catch(() => undefined)
      .then(async () => {
        if (this.isBackingOff()) {
          this.recordDrop('writer is backing off after repeated disk failures');
          return;
        }
        await operation();
        this.handleSuccess();
      })
      .catch((error) => this.handleFailure(error))
      .finally(() => {
        this.queuedEvents = Math.max(0, this.queuedEvents - 1);
        this.queuedBytes = Math.max(0, this.queuedBytes - bytes);
        if (this.queues.get(key) === next) this.queues.delete(key);
      });
    this.queues.set(key, next);
  }

  private reserveQueue(bytes: number, lowPriority: boolean): boolean {
    if (this.isBackingOff()) {
      this.recordDrop('writer is backing off after repeated disk failures');
      return false;
    }
    const softEvents = Math.max(1, Math.floor(this.config.queueMaxEvents * 0.8));
    const softBytes = Math.max(1, Math.floor(this.config.queueMaxBytes * 0.8));
    if (lowPriority && (this.queuedEvents >= softEvents || this.queuedBytes + bytes > softBytes)) {
      this.recordDrop('queue pressure: dropped detail/debug event first');
      return false;
    }
    if (
      this.queuedEvents + 1 > this.config.queueMaxEvents ||
      this.queuedBytes + bytes > this.config.queueMaxBytes
    ) {
      this.recordDrop('queue capacity reached');
      return false;
    }
    this.queuedEvents += 1;
    this.queuedBytes += bytes;
    return true;
  }

  private scheduleMaintenance(): void {
    const now = Date.now();
    if (now - this.lastMaintenanceAt < 60_000 || this.maintenance) return;
    this.lastMaintenanceAt = now;
    this.maintenance = this.runMaintenance(now)
      .catch((error) => this.handleFailure(error))
      .finally(() => {
        this.maintenance = undefined;
      });
  }

  private handleFailure(error: unknown): void {
    this.consecutiveFailures += 1;
    if (this.consecutiveFailures >= this.config.writerFailureThreshold) {
      this.backoffUntil = Date.now() + this.config.writerBackoffMs;
      this.warn(
        `writer backing off for ${this.config.writerBackoffMs}ms after ${this.consecutiveFailures} failures: ${errorMessage(error)}`,
        true,
      );
      return;
    }
    this.warn(`writer operation failed: ${errorMessage(error)}`);
  }

  private handleSuccess(): void {
    this.consecutiveFailures = 0;
    this.backoffUntil = 0;
  }

  private isBackingOff(): boolean {
    return this.backoffUntil > Date.now();
  }

  private recordDrop(reason: string): void {
    this.droppedEvents += 1;
    this.warn(`${reason}; dropped=${this.droppedEvents}`);
  }

  private warn(message: string, force = false): void {
    const now = Date.now();
    if (!force && now - this.lastWarningAt < 30_000) return;
    this.lastWarningAt = now;
    console.warn(`[agent-trace] ${message}`);
  }

  private async listTraceFiles(): Promise<TraceFileInfo[]> {
    let dateEntries;
    try {
      dateEntries = await readdir(this.config.rootDir, { withFileTypes: true });
    } catch {
      return [];
    }
    const files: TraceFileInfo[] = [];
    for (const dateEntry of dateEntries) {
      if (!dateEntry.isDirectory() || !DATE_DIR_PATTERN.test(dateEntry.name)) continue;
      const dateDir = join(this.config.rootDir, dateEntry.name);
      let entries;
      try {
        entries = await readdir(dateDir, { withFileTypes: true });
      } catch {
        continue;
      }
      for (const entry of entries) {
        if (!entry.isFile()) continue;
        const match = TRACE_FILE_PATTERN.exec(entry.name);
        if (!match) continue;
        const filePath = join(dateDir, entry.name);
        try {
          const info = await stat(filePath);
          files.push({
            path: filePath,
            traceId: match[1]!,
            detail: Boolean(match[2]),
            size: info.size,
            mtimeMs: info.mtimeMs,
          });
        } catch {
          // A concurrent retention pass may already have removed the file.
        }
      }
    }
    return files;
  }

  private async findTraceFiles(traceId: string): Promise<TraceFileInfo[]> {
    const files = (await this.listTraceFiles()).filter((file) => file.traceId === traceId);
    return files.sort((left, right) => left.mtimeMs - right.mtimeMs);
  }
}

export class AgentTraceDetailBuffer {
  private readonly head: BufferedTraceEvent[] = [];
  private readonly tail: BufferedTraceEvent[] = [];
  private headBytes = 0;
  private tailBytes = 0;
  private omittedBytes = 0;

  constructor(
    private readonly headLimit = 256 * 1024,
    private readonly tailLimit = 768 * 1024,
  ) {}

  add(event: AgentTraceEvent): void {
    const sanitized = redactAgentTraceValue(event) as AgentTraceEvent;
    const serialized = JSON.stringify(sanitized);
    const bytes = Buffer.byteLength(serialized) + 1;
    if (this.headBytes + bytes <= this.headLimit) {
      this.head.push({ event: sanitized, bytes });
      this.headBytes += bytes;
      return;
    }
    if (bytes > this.tailLimit) {
      const raw = Buffer.from(serialized);
      const availableHead = Math.max(0, this.headLimit - this.headBytes);
      const headPreview = createDetailPreviewEvent(sanitized, raw, 'head', availableHead);
      const tailPreview = createDetailPreviewEvent(sanitized, raw, 'tail', this.tailLimit);
      if (headPreview) {
        this.head.push({ event: headPreview.event, bytes: headPreview.bytes });
        this.headBytes += headPreview.bytes;
      }
      if (tailPreview) {
        this.tail.push({ event: tailPreview.event, bytes: tailPreview.bytes });
        this.tailBytes += tailPreview.bytes;
      }
      this.omittedBytes += Math.max(
        0,
        bytes - (headPreview?.sourceBytes ?? 0) - (tailPreview?.sourceBytes ?? 0),
      );
      while (this.tailBytes > this.tailLimit && this.tail.length > 0) {
        const removed = this.tail.shift()!;
        this.tailBytes -= removed.bytes;
        this.omittedBytes += removed.bytes;
      }
      return;
    }
    this.tail.push({ event: sanitized, bytes });
    this.tailBytes += bytes;
    while (this.tailBytes > this.tailLimit && this.tail.length > 0) {
      const removed = this.tail.shift()!;
      this.tailBytes -= removed.bytes;
      this.omittedBytes += removed.bytes;
    }
  }

  drain(createTruncationEvent: (omittedBytes: number) => AgentTraceEvent): AgentTraceEvent[] {
    const out = [...this.head.map((item) => item.event), ...this.tail.map((item) => item.event)];
    if (this.omittedBytes > 0) out.push(createTruncationEvent(this.omittedBytes));
    this.head.length = 0;
    this.tail.length = 0;
    this.headBytes = 0;
    this.tailBytes = 0;
    this.omittedBytes = 0;
    return out;
  }
}

export class AgentTraceExportTooLargeError extends Error {
  readonly code = 'AGENT_TRACE_EXPORT_TOO_LARGE';

  constructor(readonly maxBytes: number) {
    super(`Agent trace export exceeds ${maxBytes} bytes.`);
    this.name = 'AgentTraceExportTooLargeError';
  }
}

export function registerAgentTraceProcessHooks(store: AgentTraceStore): void {
  if (processHooksRegistered) return;
  processHooksRegistered = true;
  let closing = false;
  const flush = () => {
    if (closing) return;
    closing = true;
    void store.flush().finally(() => {
      closing = false;
    });
  };
  process.once('beforeExit', flush);
  for (const signal of ['SIGINT', 'SIGTERM'] as const) {
    process.once(signal, () => {
      if (closing) return;
      closing = true;
      void store.flush().finally(() => {
        process.kill(process.pid, signal);
      });
    });
  }
}

type BufferedTraceEvent = { event: AgentTraceEvent; bytes: number };
type DetailPreviewEvent = BufferedTraceEvent & { sourceBytes: number };
type TraceFileInfo = {
  path: string;
  traceId: string;
  detail: boolean;
  size: number;
  mtimeMs: number;
};
let processHooksRegistered = false;

export function normalizeTraceEvent(value: unknown): AgentTraceEvent | undefined {
  if (!value || typeof value !== 'object') return undefined;
  const event = value as Partial<AgentTraceEvent>;
  const context = event.context;
  if (!context || !isSafeTraceId(context.traceId)) return undefined;
  if (!isSafeTraceId(context.runId) || !isSafeTraceId(context.rootRunId)) return undefined;
  if (event.schemaVersion !== 1 || typeof event.name !== 'string' || !event.name.trim())
    return undefined;
  if (typeof event.source !== 'string' || !event.source.trim() || event.source.length > 96)
    return undefined;
  if (!isEventLevel(event.level) || !isAgentTraceCategory(event.category)) return undefined;
  if (!Number.isSafeInteger(event.sourceSequence) || Number(event.sourceSequence) < 0)
    return undefined;
  const timestamp = validTimestamp(event.timestamp) ? event.timestamp! : new Date().toISOString();
  return {
    ...event,
    timestamp,
    context: compactObject({
      ...context,
      traceId: context.traceId,
      runId: context.runId,
      rootRunId: context.rootRunId,
    }) as AgentTraceContext,
  } as AgentTraceEvent;
}

function summarizeIngestedTraceEvent(event: AgentTraceEvent): AgentTraceEvent {
  return {
    ...event,
    context: { ...event.context, level: 'metadata' },
    ...(event.data ? { data: summarizeAgentTracePayload(event.data) } : {}),
    ...(event.error ? { error: summarizeIngestedTraceError(event.error) } : {}),
  };
}

function summarizeIngestedTraceError(error: AgentTraceError): AgentTraceError {
  const message = sanitizeTraceErrorMessage(String(error.message ?? 'Unknown error'));
  const details = sanitizeTraceErrorDetails(error.details);
  return compactObject({
    name: error.name ? redactString(error.name).slice(0, 128) : undefined,
    message,
    code: error.code ? redactString(error.code).slice(0, 128) : undefined,
    source: error.source ? redactString(error.source).slice(0, 128) : undefined,
    retryable: error.retryable,
    ...(details ? { details } : {}),
  }) as unknown as AgentTraceError;
}

function createDetailPreviewEvent(
  event: AgentTraceEvent,
  serialized: Buffer,
  segment: 'head' | 'tail',
  maxEventBytes: number,
): DetailPreviewEvent | undefined {
  if (maxEventBytes < 512 || serialized.length === 0) return undefined;
  let low = 0;
  let high = Math.min(serialized.length, maxEventBytes);
  let selected: DetailPreviewEvent | undefined;
  while (low <= high) {
    const sourceBytes = Math.floor((low + high) / 2);
    const slice =
      segment === 'head'
        ? serialized.subarray(0, sourceBytes)
        : serialized.subarray(serialized.length - sourceBytes);
    const candidate: AgentTraceEvent = {
      ...event,
      name: `${event.name}.payload_${segment}`,
      data: {
        truncated: true,
        originalEventName: event.name,
        originalBytes: serialized.length,
        segment,
        encoding: 'utf8-json-fragment',
        preview: slice.toString('utf8'),
      },
    };
    const bytes = Buffer.byteLength(JSON.stringify(candidate)) + 1;
    if (bytes <= maxEventBytes) {
      selected = { event: candidate, bytes, sourceBytes };
      low = sourceBytes + 1;
    } else {
      high = sourceBytes - 1;
    }
  }
  return selected;
}

function validTimestamp(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 64 && Number.isFinite(Date.parse(value));
}

function isEventLevel(value: unknown): value is AgentTraceEventLevel {
  return value === 'debug' || value === 'info' || value === 'warn' || value === 'error';
}

function parseNdjson(content: string): AgentTraceEvent[] {
  const events: AgentTraceEvent[] = [];
  for (const line of content.split(/\r?\n/)) {
    if (!line) continue;
    try {
      const event = normalizeTraceEvent(JSON.parse(line));
      if (event) events.push(event);
    } catch {
      // A partially written final line is excluded from exports.
    }
  }
  return events;
}

function joinNdjson(parts: string[]): string {
  const value = parts
    .map((part) => part.replace(/[\r\n]+$/, ''))
    .filter(Boolean)
    .join('\n');
  return value ? `${value}\n` : '';
}

async function pruneFiles(
  files: TraceFileInfo[],
  limits: { cutoff: number; maxBytes: number; maxFiles: number },
): Promise<void> {
  const newestFirst = [...files].sort((left, right) => right.mtimeMs - left.mtimeMs);
  let keptBytes = 0;
  let keptFiles = 0;
  for (const file of newestFirst) {
    const expired = file.mtimeMs < limits.cutoff;
    const overFiles = keptFiles >= limits.maxFiles;
    const overBytes = keptBytes + file.size > limits.maxBytes;
    if (expired || overFiles || overBytes) {
      await unlink(file.path).catch(() => undefined);
      continue;
    }
    keptFiles += 1;
    keptBytes += file.size;
  }
}

function redactValue(
  value: unknown,
  seen: WeakSet<object>,
  key = '',
  withinError = false,
): unknown {
  const errorScope = withinError || key.replace(/[^A-Za-z0-9]/g, '').toLowerCase() === 'error';
  if (isSensitiveKey(key)) return '<redacted>';
  if (isTracePayloadKey(key)) return summarizeRedactedValue(value);
  if (isTraceLocationKey(key)) return '<redacted>';
  if (typeof value === 'string') {
    if (errorScope && key.toLowerCase() === 'message') return sanitizeTraceErrorMessage(value);
    return isUrlKey(key) ? redactUrlValue(value) : redactString(value);
  }
  if (typeof value === 'bigint') return value.toString();
  if (Buffer.isBuffer(value) || value instanceof Uint8Array || value instanceof ArrayBuffer) {
    return `<binary:${byteLength(value)} bytes>`;
  }
  if (value instanceof Error) return redactValue(errorRecord(value), seen, 'error', true);
  if (Array.isArray(value)) return value.map((item) => redactValue(item, seen, key, errorScope));
  if (!value || typeof value !== 'object') return value;
  if (seen.has(value)) return '<circular>';
  seen.add(value);
  const out: Record<string, unknown> = {};
  for (const [nestedKey, nested] of Object.entries(value as Record<string, unknown>)) {
    out[nestedKey] = redactValue(nested, seen, nestedKey, errorScope);
  }
  seen.delete(value);
  return out;
}

function redactString(value: string): string {
  let out = value;
  out = out.replace(/data:([\w.+-]+);base64,[A-Za-z0-9+/=_-]+/g, 'data:$1;base64,<redacted>');
  out = out.replace(/-----BEGIN [^-]+-----[\s\S]*?-----END [^-]+-----/g, '<redacted-pem>');
  out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, 'Bearer <redacted>');
  out = out.replace(/\bsk-[A-Za-z0-9_-]{16,}\b/g, 'sk-<redacted>');
  out = out.replace(
    /\b(?:gh[pousr]_[A-Za-z0-9]{20,}|github_pat_[A-Za-z0-9_]{20,}|rk[-_][A-Za-z0-9_-]{12,}|xox[a-z]-[A-Za-z0-9-]{10,})\b/gi,
    '<redacted-token>',
  );
  out = out.replace(
    /((?:["']?)(?:api[_-]?key|token|password|secret|auth[_-]?token|access[_-]?token|client[_-]?secret)(?:["']?)\s*[:=]\s*)(?:"(?:\\.|[^"\\])*"|'(?:\\.|[^'\\])*'|[^\s,;}\]]+)/gi,
    (match, prefix: string) => {
      const valuePart = match.slice(prefix.length);
      const quote = valuePart[0] === '"' || valuePart[0] === "'" ? valuePart[0] : '';
      return `${prefix}${quote}<redacted>${quote}`;
    },
  );
  out = out.replace(/[A-Za-z0-9+/_-]{512,}={0,2}/g, '<redacted-base64>');
  out = out.replace(/\bhttps?:\/\/[^\s<>"']+/gi, (url) => redactAbsoluteUrl(url));
  return out;
}

/**
 * Error text is useful for diagnosis, but providers and filesystem adapters can
 * embed local paths or rejected request bodies in it. Preserve the bounded
 * diagnostic sentence while replacing those values with stable markers.
 */
function sanitizeTraceErrorMessage(value: string): string {
  let message = redactString(value)
    .replace(/[\r\n\0]+/g, ' ')
    .trim();
  message = message
    .replace(/(?<![A-Za-z0-9])[A-Za-z]:[\\/][^\s<>"'`]+/g, '<path>')
    .replace(/\\\\[^\s<>"'`]+/g, '<path>')
    .replace(/(?<![A-Za-z0-9:/])\/(?:[^\s<>"'`/]+\/)+[^\s<>"'`]+/g, '<path>');

  // Validators and provider SDKs sometimes append the rejected JSON value to
  // their message. Keep the surrounding diagnosis, never the artifact body.
  message = message
    .replace(/\{[\s\S]*\}/g, '<payload>')
    .replace(/\[(?=[^\]]*(?:\{|["'][^"'\u005b\u005d]+["']\s*:))[\s\S]*\]/g, '<payload>')
    .replace(/(["'])[^"']{96,}\1/g, '<value>')
    .replace(
      /\b(content|body|output|response|toolResult|page)\s*[:=]\s*[^\s]{32,}/gi,
      '$1=<payload>',
    )
    .replace(/\s{2,}/g, ' ')
    .trim();

  if (!message) return 'Error details were redacted.';
  if (message.length <= 512) return message;
  return `Error details were redacted (chars=${value.length}, sha256=${sha256(value)}).`;
}

function summarizeMetadataValue(value: unknown, key: string): unknown {
  if (isSensitiveKey(key)) return '<redacted>';
  if (isTracePayloadKey(key)) return summarizeRedactedValue(value);
  if (isTraceLocationKey(key)) return '<redacted>';
  if (typeof value === 'string') {
    if (SAFE_METADATA_STRING_KEYS.has(key) && value.length <= 256) return redactString(value);
    return { kind: 'string', chars: value.length, sha256: sha256(value) };
  }
  if (Buffer.isBuffer(value) || value instanceof Uint8Array || value instanceof ArrayBuffer) {
    return { kind: 'binary', bytes: byteLength(value) };
  }
  if (Array.isArray(value)) {
    return {
      kind: 'array',
      count: value.length,
      sha256: sha256(JSON.stringify(redactAgentTraceValue(value))),
    };
  }
  if (value instanceof Error) return summarizeMetadataValue(errorRecord(value), key);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([nestedKey, nested]) => [
        nestedKey,
        summarizeMetadataValue(nested, nestedKey),
      ]),
    );
  }
  if (typeof value === 'bigint') return value.toString();
  return value;
}

function isSensitiveKey(key: string): boolean {
  const normalized = key.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  return (
    SENSITIVE_KEYS.has(normalized) ||
    normalized.endsWith('token') ||
    normalized.endsWith('password') ||
    normalized.endsWith('secret') ||
    normalized.includes('apikey') ||
    normalized.includes('credential')
  );
}

function isTracePayloadKey(key: string): boolean {
  return TRACE_PAYLOAD_KEYS.has(key.replace(/[^A-Za-z0-9]/g, '').toLowerCase());
}

function isTraceLocationKey(key: string): boolean {
  return TRACE_LOCATION_KEYS.has(key.replace(/[^A-Za-z0-9]/g, '').toLowerCase());
}

function omitTraceLocationFields(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(omitTraceLocationFields);
  if (!value || typeof value !== 'object') return value;
  return Object.fromEntries(
    Object.entries(value as Record<string, unknown>)
      .filter(([key]) => !isTraceLocationKey(key))
      .map(([key, nested]) => [key, omitTraceLocationFields(nested)]),
  );
}

function summarizeRedactedValue(value: unknown): Record<string, unknown> {
  const existing = existingRedactedTraceSummary(value);
  if (existing) return existing;
  const serialized = serializeForTraceHash(value);
  return {
    redacted: true,
    kind: Array.isArray(value) ? 'array' : typeof value,
    chars: serialized.length,
    bytes: Buffer.byteLength(serialized, 'utf8'),
    ...(Array.isArray(value) ? { count: value.length } : {}),
    sha256: sha256(serialized),
  };
}

function existingRedactedTraceSummary(value: unknown): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined;
  const record = value as Record<string, unknown>;
  if (
    record.redacted !== true ||
    typeof record.kind !== 'string' ||
    typeof record.sha256 !== 'string' ||
    !/^[a-f0-9]{64}$/.test(record.sha256) ||
    typeof record.chars !== 'number' ||
    !Number.isSafeInteger(record.chars) ||
    record.chars < 0
  ) {
    return undefined;
  }
  const bytes =
    typeof record.bytes === 'number' && Number.isSafeInteger(record.bytes) && record.bytes >= 0
      ? record.bytes
      : undefined;
  const count =
    typeof record.count === 'number' && Number.isSafeInteger(record.count) && record.count >= 0
      ? record.count
      : undefined;
  return compactObject({
    redacted: true,
    kind: record.kind.slice(0, 32),
    chars: record.chars,
    bytes,
    count,
    sha256: record.sha256,
  });
}

function serializeForTraceHash(value: unknown): string {
  if (typeof value === 'string') return value;
  const seen = new WeakSet<object>();
  try {
    return JSON.stringify(value, (_key, item: unknown) => {
      if (typeof item === 'bigint') return item.toString();
      if (item && typeof item === 'object') {
        if (seen.has(item)) return '<circular>';
        seen.add(item);
      }
      return item;
    });
  } catch {
    return String(value);
  }
}

function isUrlKey(key: string): boolean {
  const normalized = key.replace(/[^A-Za-z0-9]/g, '').toLowerCase();
  return (
    normalized === 'url' ||
    normalized === 'uri' ||
    normalized === 'href' ||
    normalized === 'endpoint' ||
    normalized.endsWith('url') ||
    normalized.endsWith('uri')
  );
}

function redactUrlValue(value: string): string {
  if (/^https?:\/\//i.test(value)) return redactAbsoluteUrl(value);
  if (!value.includes('?') && !value.includes('#')) return redactString(value);
  const queryIndex = value.indexOf('?');
  const fragmentIndex = value.indexOf('#');
  const cutAt = [queryIndex, fragmentIndex]
    .filter((index) => index >= 0)
    .reduce((lowest, index) => Math.min(lowest, index), value.length);
  return redactString(value.slice(0, cutAt));
}

function redactAbsoluteUrl(value: string): string {
  const trailing = value.match(/[),.;!?]+$/)?.[0] ?? '';
  const candidate = trailing ? value.slice(0, -trailing.length) : value;
  try {
    const parsed = new URL(candidate);
    parsed.username = '';
    parsed.password = '';
    parsed.search = '';
    parsed.hash = '';
    return `${parsed.toString()}${trailing}`;
  } catch {
    const queryIndex = candidate.indexOf('?');
    const fragmentIndex = candidate.indexOf('#');
    const cutAt = [queryIndex, fragmentIndex]
      .filter((index) => index >= 0)
      .reduce((lowest, index) => Math.min(lowest, index), candidate.length);
    return `${candidate.slice(0, cutAt)}${trailing}`;
  }
}

function errorRecord(error: unknown): Record<string, unknown> {
  if (error && (typeof error === 'object' || typeof error === 'function')) {
    const fields: Record<string, unknown> = {};
    // Never spread unknown errors or read their accessors outside the guarded reader.
    for (const key of [
      'name',
      'message',
      'code',
      'source',
      'retryable',
      'diagnostics',
      'details',
      'traceId',
      'modelRequestId',
    ])
      fields[key] = readTraceCauseProperty(error, key);
    return compactObject({
      ...fields,
      cause: traceErrorCause(readTraceCauseProperty(error, 'cause'), 0, new WeakSet([error])),
    });
  }
  return { message: String(error) };
}

/** Keep bounded transport diagnostics, never arbitrary provider/request fields from a cause. */
function traceErrorCause(
  value: unknown,
  depth: number,
  seen: WeakSet<object>,
): Record<string, unknown> | string | number | boolean | undefined {
  if (value === undefined || value === null) return undefined;
  if (typeof value === 'string') return sanitizeTraceErrorMessage(value);
  if (typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value)))
    return value;
  if (typeof value !== 'object') return undefined;
  if (seen.has(value)) return '<circular>';
  if (depth >= 3) return '<cause-depth-limit>';
  seen.add(value);
  const result: Record<string, unknown> = {};
  for (const key of ['name', 'message', 'code', 'errno', 'syscall'] as const) {
    const field = readTraceCauseProperty(value, key);
    if (typeof field === 'string') {
      const sanitized = sanitizeTraceErrorMessage(field);
      result[key] = key === 'message' ? sanitized : sanitized.slice(0, 128);
    } else if (key === 'errno' && typeof field === 'number' && Number.isFinite(field)) {
      result[key] = field;
    }
  }
  const cause = traceErrorCause(readTraceCauseProperty(value, 'cause'), depth + 1, seen);
  seen.delete(value);
  return compactObject({ ...result, cause });
}

function readTraceCauseProperty(value: object, key: string): unknown {
  try {
    return Reflect.get(value, key);
  } catch {
    return undefined;
  }
}

function byteLength(value: Buffer | Uint8Array | ArrayBuffer): number {
  return value instanceof ArrayBuffer ? value.byteLength : value.byteLength;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('hex');
}

function datePart(timestamp: string): string {
  const parsed = new Date(timestamp);
  return Number.isFinite(parsed.getTime())
    ? parsed.toISOString().slice(0, 10)
    : new Date().toISOString().slice(0, 10);
}

function createSafeId(prefix: string): string {
  return `${prefix}_${randomUUID().replace(/-/g, '')}`;
}

function safeId(value: unknown): string | undefined {
  return isSafeTraceId(value) ? value : undefined;
}

function safeTraceMetadata(value: unknown): string | undefined {
  if (typeof value !== 'string') return undefined;
  const trimmed = value.trim();
  return trimmed && trimmed.length <= 192 && !/[\r\n\0]/.test(trimmed) ? trimmed : undefined;
}

function parseCaptureLevel(value: unknown): AgentTraceCaptureLevel | undefined {
  return value === 'off' || value === 'metadata' || value === 'detailed' ? value : undefined;
}

function clampCaptureLevel(
  requested: AgentTraceCaptureLevel,
  maximum: AgentTraceCaptureLevel,
): AgentTraceCaptureLevel {
  return LEVEL_RANK[requested] <= LEVEL_RANK[maximum] ? requested : maximum;
}

function maxCaptureLevel(
  left: AgentTraceCaptureLevel,
  right: AgentTraceCaptureLevel,
): AgentTraceCaptureLevel {
  return LEVEL_RANK[left] >= LEVEL_RANK[right] ? left : right;
}

function parseBoolean(value: string | undefined): boolean | undefined {
  if (!value) return undefined;
  if (/^(1|true|yes|on)$/i.test(value)) return true;
  if (/^(0|false|no|off)$/i.test(value)) return false;
  return undefined;
}

function positiveNumber(value: string | undefined, fallback: number): number {
  const parsed = value === undefined ? Number.NaN : Number(value);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

function positiveInteger(value: string | undefined, fallback: number): number {
  const parsed = positiveNumber(value, fallback);
  return Number.isSafeInteger(parsed) ? parsed : fallback;
}

function splitCsv(value: string | undefined): string[] {
  return value
    ? value
        .split(',')
        .map((item) => item.trim())
        .filter(Boolean)
    : [];
}

function isUnsafeTraceRoot(candidate: string, projectRoot: string): boolean {
  const normalized = resolve(candidate);
  return normalized === parse(normalized).root || normalized === resolve(projectRoot);
}

function stringOrUndefined(value: unknown): string | undefined {
  return typeof value === 'string' && value ? value : undefined;
}

function redactShortString(value: string | undefined): string | undefined {
  return value === undefined ? undefined : redactString(value).slice(0, 128);
}

function compactObject<T extends Record<string, unknown>>(value: T): T {
  return Object.fromEntries(
    Object.entries(value).filter(([, nested]) => nested !== undefined),
  ) as T;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}
