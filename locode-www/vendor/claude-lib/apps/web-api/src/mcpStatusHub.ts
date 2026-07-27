import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';

const MCP_CONNECTION_TTL_MS = 75_000;
const MCP_ACTIVITY_TTL_MS = 5_000;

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
}

export interface McpWorkspaceChangeInput {
  fileTreeUpdatedAt?: string;
  fileTreeRevision?: string;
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
}

export interface McpStatusUpdate {
  type: 'status';
  status: McpClientStatus;
}

export interface McpWorkspaceChangeUpdate {
  type: 'workspace-change';
  applicationId: string;
  statusScope: string;
  source: string;
  fileTreeUpdatedAt: string;
  fileTreeRevision: string;
  changeId: string;
  reason: 'file-tree-manifest-updated';
  detectedAt: number;
}

type McpStatusMessage = McpStatusSnapshot | McpStatusUpdate | McpWorkspaceChangeUpdate;

interface WebSocketClient {
  id: string;
  applicationId: string;
  statusScope: string;
  socket: Socket;
}

export class McpStatusHub {
  private readonly clients = new Map<string, McpClientStatus>();
  private readonly sockets = new Map<string, WebSocketClient>();
  private readonly latestWorkspaceChanges = new Map<string, McpWorkspaceChangeUpdate>();

  update(input: McpStatusInput): McpClientStatus {
    const receivedAt = Date.now();
    const now = new Date(receivedAt).toISOString();
    this.pruneExpiredClients(receivedAt);
    const applicationId = normalizeString(input.applicationId);
    if (!applicationId) {
      throw new Error('applicationId is required.');
    }
    const statusScope = normalizeString(input.statusScope) ?? 'legacy';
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
    return status;
  }

  updateMany(input: McpStatusInput): McpClientStatus[] {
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

  snapshot(applicationId: string, statusScope = 'legacy', now = Date.now()): McpStatusSnapshot {
    this.pruneExpiredClients(now);
    const normalizedApplicationId = normalizeString(applicationId) ?? '';
    const normalizedStatusScope = normalizeString(statusScope) ?? 'legacy';
    const workspaceChange = this.latestWorkspaceChanges.get(
      workspaceKey(normalizedApplicationId, normalizedStatusScope),
    );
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
    };
  }

  acceptWebSocket(request: IncomingMessage, socket: Socket): boolean {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/agent/mcp/status/ws') {
      return false;
    }
    const applicationId = normalizeString(url.searchParams.get('applicationId') ?? undefined);
    const statusScope = normalizeString(url.searchParams.get('statusScope') ?? undefined);
    const key = request.headers['sec-websocket-key'];
    if (!applicationId || !statusScope || typeof key !== 'string') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return true;
    }

    socket.write(buildWebSocketHandshake(key));
    const clientId = `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.sockets.set(clientId, { id: clientId, applicationId, statusScope, socket });
    socket.on('data', (chunk) => {
      if (containsCloseFrame(chunk)) {
        socket.end();
      }
    });
    socket.on('close', () => this.sockets.delete(clientId));
    socket.on('error', () => this.sockets.delete(clientId));
    sendWebSocketJson(socket, this.snapshot(applicationId, statusScope));
    return true;
  }

  private broadcastStatus(
    applicationId: string,
    statusScope: string,
    message: McpStatusMessage,
  ): void {
    for (const client of this.sockets.values()) {
      if (client.applicationId !== applicationId || client.statusScope !== statusScope) continue;
      sendWebSocketJson(client.socket, message);
    }
  }

  private broadcastWorkspaceChange(
    applicationId: string,
    statusScope: string,
    message: McpStatusMessage,
  ): void {
    for (const client of this.sockets.values()) {
      if (client.applicationId !== applicationId || client.statusScope !== statusScope) continue;
      sendWebSocketJson(client.socket, message);
    }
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

function readWorkspaceChange(
  applicationId: string,
  statusScope: string,
  source: string,
  input: McpWorkspaceChangeInput | undefined,
): McpWorkspaceChangeUpdate | undefined {
  if (!input) return undefined;
  const fileTreeUpdatedAt = normalizeString(input.fileTreeUpdatedAt);
  const fileTreeRevision = normalizeString(input.fileTreeRevision);
  const changeId = normalizeString(input.changeId);
  if (!fileTreeUpdatedAt || !fileTreeRevision || !changeId) return undefined;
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
  return chunk.length > 0 && (chunk[0] & 0x0f) === 0x08;
}
