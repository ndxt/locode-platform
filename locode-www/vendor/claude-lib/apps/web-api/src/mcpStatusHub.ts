import { createHash, timingSafeEqual } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import {
  parseMcpActivityEventV1,
  type McpActivityEventV1,
  type McpActivityUpdateV1,
} from '@shenbi/locode-mcp-activity';

const MCP_CONNECTION_TTL_MS = 75_000;
const MCP_ACTIVITY_TTL_MS = 5_000;
export const MCP_ACTIVITY_EVENT_TTL_MS = 2 * 60_000;
export const MCP_ACTIVITY_RING_SIZE = 50;
const MCP_STATUS_WS_AUTH_MAX_PAYLOAD_BYTES = 16 * 1024;
const MCP_STATUS_WS_AUTH_MAX_BUFFER_BYTES = MCP_STATUS_WS_AUTH_MAX_PAYLOAD_BYTES + 14;
const mcpStatusRateWindows = new Map<string, { startedAt: number; count: number }>();

export function isMcpStatusOriginAllowed(origin: string | undefined): boolean {
  if (!origin) return true;
  const configured = process.env.LOCODE_MCP_ALLOWED_ORIGINS?.trim();
  if (!configured) return true;
  const allowed = new Set(
    configured
      .split(',')
      .map((value) => value.trim())
      .filter(Boolean),
  );
  return allowed.has('*') || allowed.has(origin);
}

export function resolveMcpStatusToken(
  applicationId: string | undefined,
  statusScope: string | undefined,
): string | undefined {
  const scopedTokens = process.env.LOCODE_MCP_STATUS_TOKENS?.trim();
  if (scopedTokens && applicationId && statusScope) {
    try {
      const parsed = JSON.parse(scopedTokens) as Record<string, unknown>;
      const scoped = parsed[`${applicationId}:${statusScope}`];
      if (typeof scoped === 'string' && scoped.trim()) return scoped.trim();
    } catch {
      // Invalid optional mapping falls back to the rolling-upgrade global token.
    }
  }
  return process.env.LOCODE_MCP_STATUS_TOKEN?.trim() || undefined;
}

export function verifyMcpStatusToken(
  applicationId: string | undefined,
  statusScope: string | undefined,
  token: string | undefined,
): boolean {
  const configured = resolveMcpStatusToken(applicationId, statusScope);
  return !configured || constantTimeEqual(configured, token);
}

export function consumeMcpStatusRateLimit(
  key: string,
  now = Date.now(),
  limit = Number(process.env.LOCODE_MCP_STATUS_RATE_LIMIT ?? 240),
  windowMs = Number(process.env.LOCODE_MCP_STATUS_RATE_WINDOW_MS ?? 60_000),
): boolean {
  const safeLimit = Number.isFinite(limit) && limit > 0 ? Math.floor(limit) : 240;
  const safeWindowMs = Number.isFinite(windowMs) && windowMs > 0 ? windowMs : 60_000;
  const current = mcpStatusRateWindows.get(key);
  if (!current || now - current.startedAt >= safeWindowMs) {
    mcpStatusRateWindows.set(key, { startedAt: now, count: 1 });
    if (mcpStatusRateWindows.size > 2_048) {
      for (const [candidateKey, value] of mcpStatusRateWindows) {
        if (now - value.startedAt >= safeWindowMs) mcpStatusRateWindows.delete(candidateKey);
      }
    }
    return true;
  }
  current.count += 1;
  return current.count <= safeLimit;
}

export function resetMcpStatusRateLimitsForTest(): void {
  mcpStatusRateWindows.clear();
}

export interface McpStatusInput {
  applicationId?: string;
  applicationIds?: string[];
  statusScope?: string;
  clientId?: string;
  clientName?: string;
  source?: string;
  connected?: boolean;
  active?: boolean;
  lastSeenAt?: string;
  lastActivityAt?: string;
  lastToolName?: string;
  workspaceChange?: McpWorkspaceChangeInput;
  activity?: unknown;
}

export interface McpWorkspaceChangeInput {
  fileTreeUpdatedAt?: string;
  fileTreeRevision?: string;
  applicationMapRevision?: number;
  changeId?: string;
  reason?: string;
}

export interface McpClientStatus {
  applicationId: string;
  statusScope: string;
  clientId: string;
  clientName: string;
  source: string;
  connected: boolean;
  active: boolean;
  lastSeenAt: string;
  lastActivityAt?: string;
  lastToolName?: string;
}

export interface McpStatusSnapshot {
  type: 'snapshot';
  applicationId: string;
  statusScope: string;
  clients: McpClientStatus[];
  workspaceChange?: McpWorkspaceChangeUpdate;
  activities?: McpActivityUpdateV1[];
}

export interface McpStatusUpdate {
  type: 'status';
  status: McpClientStatus;
}

interface McpWorkspaceChangeUpdateBase {
  type: 'workspace-change';
  applicationId: string;
  statusScope: string;
  source: string;
  changeId: string;
  detectedAt: number;
}

export interface McpFileTreeWorkspaceChangeUpdate extends McpWorkspaceChangeUpdateBase {
  fileTreeUpdatedAt: string;
  fileTreeRevision: string;
  reason: 'file-tree-manifest-updated';
}

export interface McpApplicationMapWorkspaceChangeUpdate extends McpWorkspaceChangeUpdateBase {
  applicationMapRevision: number;
  reason: 'application-map-updated';
}

export type McpWorkspaceChangeUpdate =
  | McpFileTreeWorkspaceChangeUpdate
  | McpApplicationMapWorkspaceChangeUpdate;

type McpStatusMessage =
  | McpStatusSnapshot
  | McpStatusUpdate
  | McpWorkspaceChangeUpdate
  | McpActivityUpdateV1;

interface WebSocketClient {
  id: string;
  applicationId: string;
  statusScope: string;
  socket: Socket;
  authenticated: boolean;
  authBuffer: Buffer;
}

export class McpStatusHub {
  private readonly clients = new Map<string, McpClientStatus>();
  private readonly sockets = new Map<string, WebSocketClient>();
  private readonly latestWorkspaceChanges = new Map<string, McpWorkspaceChangeUpdate>();
  private readonly activityRings = new Map<string, McpActivityUpdateV1[]>();
  private readonly activitySequences = new Map<string, number>();

  update(input: McpStatusInput): McpClientStatus {
    const receivedAt = Date.now();
    const now = new Date(receivedAt).toISOString();
    this.pruneExpiredClients(receivedAt);
    const applicationId = normalizeString(input.applicationId);
    if (!applicationId) {
      throw new Error('applicationId is required.');
    }
    const statusScope = normalizeString(input.statusScope) ?? 'legacy';
    const activity =
      input.activity !== undefined
        ? parseMcpActivityEventV1(input.activity, { applicationId, statusScope })
        : undefined;
    const clientId =
      normalizeString(input.clientId) ??
      createStableClientId(applicationId, statusScope, input.clientName);
    const key = statusKey(applicationId, statusScope, clientId);
    const existing = this.clients.get(key);
    const active = input.active === true;
    const lastToolName = normalizeString(input.lastToolName) ?? existing?.lastToolName;
    const lastActivityAt = active ? now : existing?.lastActivityAt;
    const status: McpClientStatus = {
      applicationId,
      statusScope,
      clientId,
      clientName: normalizeString(input.clientName) ?? existing?.clientName ?? 'MCP client',
      source: normalizeString(input.source) ?? existing?.source ?? 'stdio',
      connected: input.connected !== false,
      active,
      lastSeenAt: now,
      ...(lastActivityAt ? { lastActivityAt } : {}),
      ...(lastToolName ? { lastToolName } : {}),
    };
    this.clients.set(key, status);
    this.broadcastStatus(applicationId, statusScope, { type: 'status', status });
    const workspaceChange = readWorkspaceChange(
      applicationId,
      statusScope,
      status.source,
      input.workspaceChange,
    );
    if (workspaceChange) {
      this.latestWorkspaceChanges.set(workspaceKey(applicationId, statusScope), workspaceChange);
      this.broadcastWorkspaceChange(applicationId, statusScope, workspaceChange);
    }
    if (activity) {
      this.recordActivity(activity, receivedAt);
    }
    return status;
  }

  updateMany(input: McpStatusInput): McpClientStatus[] {
    if (
      Array.isArray(input.applicationIds) &&
      (input.activity !== undefined || input.workspaceChange !== undefined)
    ) {
      throw new Error('Batch heartbeats cannot include activity or workspaceChange.');
    }
    const applicationIds = Array.from(
      new Set(
        [input.applicationId, ...(Array.isArray(input.applicationIds) ? input.applicationIds : [])]
          .map((applicationId) => normalizeString(applicationId))
          .filter((applicationId): applicationId is string => Boolean(applicationId)),
      ),
    );
    if (applicationIds.length === 0) {
      throw new Error('applicationId or applicationIds is required.');
    }
    return applicationIds.map((applicationId) => this.update({ ...input, applicationId }));
  }

  snapshot(
    applicationId: string,
    statusScope = 'legacy',
    now = Date.now(),
    afterSequence = 0,
  ): McpStatusSnapshot {
    this.pruneExpiredClients(now);
    const normalizedApplicationId = normalizeString(applicationId) ?? '';
    const normalizedStatusScope = normalizeString(statusScope) ?? 'legacy';
    const workspaceChange = this.latestWorkspaceChanges.get(
      workspaceKey(normalizedApplicationId, normalizedStatusScope),
    );
    const activities = this.readActivities(
      normalizedApplicationId,
      normalizedStatusScope,
      now,
    ).filter((activity) => activity.sequence > afterSequence);
    return {
      type: 'snapshot',
      applicationId: normalizedApplicationId,
      statusScope: normalizedStatusScope,
      clients: Array.from(this.clients.values())
        .filter(
          (client) =>
            client.applicationId === normalizedApplicationId &&
            client.statusScope === normalizedStatusScope,
        )
        .map((client) => normalizeRuntimeStatus(client, now))
        .filter((client) => client.connected),
      ...(workspaceChange ? { workspaceChange } : {}),
      ...(activities.length ? { activities } : {}),
    };
  }

  acceptWebSocket(request: IncomingMessage, socket: Socket): boolean {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/agent/mcp/status/ws') {
      return false;
    }
    const origin = typeof request.headers.origin === 'string' ? request.headers.origin : undefined;
    if (!isMcpStatusOriginAllowed(origin)) {
      socket.write('HTTP/1.1 403 Forbidden\r\n\r\n');
      socket.destroy();
      return true;
    }
    const remoteAddress = request.socket.remoteAddress ?? 'unknown';
    if (!consumeMcpStatusRateLimit(`ws:${remoteAddress}`)) {
      socket.write('HTTP/1.1 429 Too Many Requests\r\n\r\n');
      socket.destroy();
      return true;
    }
    const applicationId = normalizeString(url.searchParams.get('applicationId') ?? undefined);
    const statusScope = normalizeString(url.searchParams.get('statusScope') ?? undefined);
    const afterSequence = normalizeNonNegativeInteger(url.searchParams.get('afterSequence')) ?? 0;
    const configuredToken = resolveMcpStatusToken(applicationId, statusScope);
    const requestToken = readBearerToken(request.headers.authorization);
    const key = request.headers['sec-websocket-key'];
    if (!applicationId || !statusScope || typeof key !== 'string') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return true;
    }

    socket.write(buildWebSocketHandshake(key));
    const clientId = `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    const authenticated = !configuredToken || constantTimeEqual(configuredToken, requestToken);
    this.sockets.set(clientId, {
      id: clientId,
      applicationId,
      statusScope,
      socket,
      authenticated,
      authBuffer: Buffer.alloc(0),
    });
    const authTimer =
      configuredToken && !authenticated
        ? setTimeout(() => {
            const current = this.sockets.get(clientId);
            if (current && !current.authenticated) current.socket.destroy();
          }, 5_000)
        : undefined;
    authTimer?.unref?.();
    socket.on('data', (chunk) => {
      const client = this.sockets.get(clientId);
      if (!client) return;
      if (client.authenticated || !configuredToken) {
        if (containsCloseFrame(chunk)) socket.end();
        return;
      }
      const availableBytes = MCP_STATUS_WS_AUTH_MAX_BUFFER_BYTES - client.authBuffer.length;
      const bufferedChunk = chunk.subarray(0, Math.max(0, availableBytes));
      const authBuffer = Buffer.concat([client.authBuffer, bufferedChunk]);
      const frame = readClientFrame(authBuffer);
      if (frame.state === 'incomplete') {
        if (chunk.length > availableBytes) {
          socket.destroy();
          return;
        }
        client.authBuffer = authBuffer;
        return;
      }
      if (frame.state === 'invalid') {
        socket.destroy();
        return;
      }
      client.authBuffer = Buffer.alloc(0);
      if (frame.opcode === 0x08) {
        socket.end();
        return;
      }
      if (frame.opcode !== 0x01) {
        socket.destroy();
        return;
      }
      try {
        const parsed = JSON.parse(frame.payload.toString('utf8')) as {
          type?: unknown;
          token?: unknown;
        };
        if (
          parsed.type === 'auth' &&
          typeof parsed.token === 'string' &&
          constantTimeEqual(configuredToken, parsed.token)
        ) {
          client.authenticated = true;
          if (authTimer) clearTimeout(authTimer);
          sendWebSocketJson(
            socket,
            this.snapshot(applicationId, statusScope, Date.now(), afterSequence),
          );
        } else {
          socket.destroy();
        }
      } catch {
        socket.destroy();
      }
    });
    socket.on('close', () => {
      if (authTimer) clearTimeout(authTimer);
      this.sockets.delete(clientId);
    });
    socket.on('error', () => {
      if (authTimer) clearTimeout(authTimer);
      this.sockets.delete(clientId);
    });
    if (authenticated) {
      sendWebSocketJson(
        socket,
        this.snapshot(applicationId, statusScope, Date.now(), afterSequence),
      );
    }
    return true;
  }

  private broadcastStatus(
    applicationId: string,
    statusScope: string,
    message: McpStatusMessage,
  ): void {
    for (const client of this.sockets.values()) {
      if (
        !client.authenticated ||
        client.applicationId !== applicationId ||
        client.statusScope !== statusScope
      )
        continue;
      sendWebSocketJson(client.socket, message);
    }
  }

  private broadcastWorkspaceChange(
    applicationId: string,
    statusScope: string,
    message: McpStatusMessage,
  ): void {
    for (const client of this.sockets.values()) {
      if (
        !client.authenticated ||
        client.applicationId !== applicationId ||
        client.statusScope !== statusScope
      )
        continue;
      sendWebSocketJson(client.socket, message);
    }
  }

  private recordActivity(activity: McpActivityEventV1, detectedAt: number): void {
    const key = workspaceKey(activity.applicationId, activity.statusScope);
    const current = this.readActivities(activity.applicationId, activity.statusScope, detectedAt);
    if (current.some((item) => item.eventId === activity.eventId)) return;
    // Anchor the cursor to wall-clock time so a web-api restart cannot reset it below the
    // browser's persisted afterSequence value. Multiple events in one millisecond remain ordered.
    const sequence = Math.max(detectedAt * 1_000, (this.activitySequences.get(key) ?? 0) + 1);
    this.activitySequences.set(key, sequence);
    const update: McpActivityUpdateV1 = {
      ...activity,
      type: 'mcp-activity',
      sequence,
      detectedAt,
      expiresAt: detectedAt + MCP_ACTIVITY_EVENT_TTL_MS,
    };
    const ring = [...current, update].slice(-MCP_ACTIVITY_RING_SIZE);
    this.activityRings.set(key, ring);
    this.broadcastStatus(activity.applicationId, activity.statusScope, update);

    // New producers also maintain the old checkpoint stream for rolling upgrades.
    if (activity.workspace) {
      const workspaceChange: McpWorkspaceChangeUpdate = {
        type: 'workspace-change',
        applicationId: activity.applicationId,
        statusScope: activity.statusScope,
        source: activity.source?.transport ?? 'stdio',
        fileTreeUpdatedAt: activity.workspace.updatedAt,
        fileTreeRevision: activity.workspace.revision,
        changeId: activity.workspace.changeId,
        reason: 'file-tree-manifest-updated',
        detectedAt,
      };
      this.latestWorkspaceChanges.set(key, workspaceChange);
      this.broadcastWorkspaceChange(activity.applicationId, activity.statusScope, workspaceChange);
    }
  }

  private readActivities(
    applicationId: string,
    statusScope: string,
    now: number,
  ): McpActivityUpdateV1[] {
    const key = workspaceKey(applicationId, statusScope);
    const current = this.activityRings.get(key) ?? [];
    const active = current.filter((item) => item.expiresAt > now).slice(-MCP_ACTIVITY_RING_SIZE);
    if (active.length) this.activityRings.set(key, active);
    else this.activityRings.delete(key);
    return active;
  }

  private pruneExpiredClients(now: number): void {
    for (const [key, client] of this.clients) {
      const seenAt = Date.parse(client.lastSeenAt);
      if (!Number.isFinite(seenAt) || now - seenAt > MCP_CONNECTION_TTL_MS) {
        this.clients.delete(key);
      }
    }
  }
}

export const mcpStatusHub = new McpStatusHub();

export function normalizeRuntimeStatus(status: McpClientStatus, now = Date.now()): McpClientStatus {
  const seenAt = Date.parse(status.lastSeenAt);
  const connected =
    status.connected && Number.isFinite(seenAt) && now - seenAt <= MCP_CONNECTION_TTL_MS;
  const activityAt = status.lastActivityAt ? Date.parse(status.lastActivityAt) : Number.NaN;
  const active =
    connected &&
    status.active &&
    Boolean(status.lastToolName) &&
    Number.isFinite(activityAt) &&
    now - activityAt <= MCP_ACTIVITY_TTL_MS;
  return {
    ...status,
    connected,
    active,
  };
}

function statusKey(applicationId: string, statusScope: string, clientId: string): string {
  return `${applicationId}:${statusScope}:${clientId}`;
}

function workspaceKey(applicationId: string, statusScope: string): string {
  return `${applicationId}:${statusScope}`;
}

function createStableClientId(
  applicationId: string,
  statusScope: string,
  clientName?: string,
): string {
  return createHash('sha1')
    .update(`${applicationId}:${statusScope}:${normalizeString(clientName) ?? 'MCP client'}`)
    .digest('hex')
    .slice(0, 16);
}

function normalizeString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function normalizeNonNegativeInteger(value: unknown): number | undefined {
  if (typeof value !== 'string' || !value.trim()) return undefined;
  const parsed = Number(value);
  return Number.isSafeInteger(parsed) && parsed >= 0 ? parsed : undefined;
}

function readBearerToken(value: string | undefined): string | undefined {
  if (!value) return undefined;
  const match = /^Bearer\s+(.+)$/i.exec(value.trim());
  return normalizeString(match?.[1]);
}

function constantTimeEqual(expected: string, actual: string | undefined): boolean {
  if (!actual) return false;
  const expectedBytes = Buffer.from(expected);
  const actualBytes = Buffer.from(actual);
  return expectedBytes.length === actualBytes.length && timingSafeEqual(expectedBytes, actualBytes);
}

function readWorkspaceChange(
  applicationId: string,
  statusScope: string,
  source: string,
  input: McpWorkspaceChangeInput | undefined,
): McpWorkspaceChangeUpdate | undefined {
  if (!input) return undefined;
  const changeId = normalizeString(input.changeId);
  if (!changeId) return undefined;
  if (input.reason === 'application-map-updated') {
    const applicationMapRevision = input.applicationMapRevision;
    if (
      typeof applicationMapRevision !== 'number' ||
      !Number.isSafeInteger(applicationMapRevision) ||
      applicationMapRevision < 0
    ) {
      return undefined;
    }
    return {
      type: 'workspace-change',
      applicationId,
      statusScope,
      source,
      applicationMapRevision,
      changeId,
      reason: 'application-map-updated',
      detectedAt: Date.now(),
    };
  }
  const fileTreeUpdatedAt = normalizeString(input.fileTreeUpdatedAt);
  const fileTreeRevision = normalizeString(input.fileTreeRevision);
  if (!fileTreeUpdatedAt || !fileTreeRevision) return undefined;
  return {
    type: 'workspace-change',
    applicationId,
    statusScope,
    source,
    fileTreeUpdatedAt,
    fileTreeRevision,
    changeId,
    reason: 'file-tree-manifest-updated',
    detectedAt: Date.now(),
  };
}

function buildWebSocketHandshake(key: string): string {
  const accept = createHash('sha1')
    .update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`)
    .digest('base64');
  return [
    'HTTP/1.1 101 Switching Protocols',
    'Upgrade: websocket',
    'Connection: Upgrade',
    `Sec-WebSocket-Accept: ${accept}`,
    '',
    '',
  ].join('\r\n');
}

function sendWebSocketJson(socket: Socket, payload: unknown): void {
  if (socket.destroyed || !socket.writable) return;
  socket.write(encodeTextFrame(JSON.stringify(payload)));
}

function encodeTextFrame(text: string): Buffer {
  const payload = Buffer.from(text);
  const header: number[] = [0x81];
  if (payload.length < 126) {
    header.push(payload.length);
  } else if (payload.length <= 0xffff) {
    header.push(126, (payload.length >> 8) & 0xff, payload.length & 0xff);
  } else {
    header.push(127, 0, 0, 0, 0);
    header.push(
      (payload.length >> 24) & 0xff,
      (payload.length >> 16) & 0xff,
      (payload.length >> 8) & 0xff,
      payload.length & 0xff,
    );
  }
  return Buffer.concat([Buffer.from(header), payload]);
}

function containsCloseFrame(chunk: Buffer): boolean {
  return chunk.length > 0 && (chunk[0]! & 0x0f) === 0x08;
}

type ClientFrameReadResult =
  | { state: 'incomplete' }
  | { state: 'invalid' }
  | { state: 'complete'; opcode: number; payload: Buffer };

function readClientFrame(buffer: Buffer): ClientFrameReadResult {
  if (buffer.length < 2) return { state: 'incomplete' };
  const firstByte = buffer[0]!;
  const secondByte = buffer[1]!;
  const finalFrame = (firstByte & 0x80) !== 0;
  const reservedBits = firstByte & 0x70;
  const opcode = firstByte & 0x0f;
  const masked = (secondByte & 0x80) !== 0;
  if (!finalFrame || reservedBits !== 0 || !masked) return { state: 'invalid' };

  let payloadLength = secondByte & 0x7f;
  let offset = 2;
  if (payloadLength === 126) {
    if (buffer.length < offset + 2) return { state: 'incomplete' };
    payloadLength = buffer.readUInt16BE(offset);
    offset += 2;
  } else if (payloadLength === 127) {
    if (buffer.length < offset + 8) return { state: 'incomplete' };
    const extendedLength = buffer.readBigUInt64BE(offset);
    if (extendedLength > BigInt(MCP_STATUS_WS_AUTH_MAX_PAYLOAD_BYTES)) {
      return { state: 'invalid' };
    }
    payloadLength = Number(extendedLength);
    offset += 8;
  }
  if (payloadLength > MCP_STATUS_WS_AUTH_MAX_PAYLOAD_BYTES) return { state: 'invalid' };
  if (buffer.length < offset + 4) return { state: 'incomplete' };
  const frameLength = offset + 4 + payloadLength;
  if (buffer.length < frameLength) return { state: 'incomplete' };
  const mask = buffer.subarray(offset, offset + 4);
  offset += 4;
  const payload = Buffer.allocUnsafe(payloadLength);
  for (let index = 0; index < payloadLength; index += 1) {
    payload[index] = buffer[offset + index]! ^ mask[index % 4]!;
  }
  return { state: 'complete', opcode, payload };
}
