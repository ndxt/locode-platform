import { createHash } from 'node:crypto';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';

const MCP_CONNECTION_TTL_MS = 75_000;
const MCP_ACTIVITY_TTL_MS = 5_000;

export interface McpStatusInput {
  applicationId?: string;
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
  reason?: string;
}

export interface McpClientStatus {
  applicationId: string;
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
  clients: McpClientStatus[];
}

export interface McpStatusUpdate {
  type: 'status';
  status: McpClientStatus;
}

export interface McpWorkspaceChangeUpdate {
  type: 'workspace-change';
  applicationId: string;
  source: string;
  fileTreeUpdatedAt: string;
  reason: 'file-tree-manifest-updated';
  detectedAt: number;
}

type McpStatusMessage = McpStatusSnapshot | McpStatusUpdate | McpWorkspaceChangeUpdate;

interface WebSocketClient {
  id: string;
  applicationId: string;
  socket: Socket;
}

export class McpStatusHub {
  private readonly clients = new Map<string, McpClientStatus>();
  private readonly sockets = new Map<string, WebSocketClient>();

  update(input: McpStatusInput): McpClientStatus {
    const now = new Date().toISOString();
    const applicationId = normalizeString(input.applicationId);
    if (!applicationId) {
      throw new Error('applicationId is required.');
    }
    const clientId =
      normalizeString(input.clientId) ?? createStableClientId(applicationId, input.clientName);
    const key = statusKey(applicationId, clientId);
    const existing = this.clients.get(key);
    const active = input.active === true;
    const lastToolName = normalizeString(input.lastToolName) ?? existing?.lastToolName;
    const lastActivityAt = active
      ? (normalizeString(input.lastActivityAt) ?? now)
      : existing?.lastActivityAt;
    const status: McpClientStatus = {
      applicationId,
      clientId,
      clientName: normalizeString(input.clientName) ?? existing?.clientName ?? 'Codex',
      source: normalizeString(input.source) ?? existing?.source ?? 'stdio',
      connected: input.connected !== false,
      active,
      lastSeenAt: normalizeString(input.lastSeenAt) ?? now,
      ...(lastActivityAt ? { lastActivityAt } : {}),
      ...(lastToolName ? { lastToolName } : {}),
    };
    this.clients.set(key, status);
    this.broadcast(applicationId, { type: 'status', status });
    const workspaceChange = readWorkspaceChange(
      applicationId,
      status.source,
      input.workspaceChange,
    );
    if (workspaceChange) {
      this.broadcast(applicationId, workspaceChange);
    }
    return status;
  }

  snapshot(applicationId: string, now = Date.now()): McpStatusSnapshot {
    const normalizedApplicationId = normalizeString(applicationId) ?? '';
    return {
      type: 'snapshot',
      applicationId: normalizedApplicationId,
      clients: Array.from(this.clients.values())
        .filter((client) => client.applicationId === normalizedApplicationId)
        .map((client) => normalizeRuntimeStatus(client, now))
        .filter((client) => client.connected),
    };
  }

  acceptWebSocket(request: IncomingMessage, socket: Socket): boolean {
    const url = new URL(request.url ?? '/', 'http://localhost');
    if (url.pathname !== '/api/agent/mcp/status/ws') {
      return false;
    }
    const applicationId = normalizeString(url.searchParams.get('applicationId') ?? undefined);
    const key = request.headers['sec-websocket-key'];
    if (!applicationId || typeof key !== 'string') {
      socket.write('HTTP/1.1 400 Bad Request\r\n\r\n');
      socket.destroy();
      return true;
    }

    socket.write(buildWebSocketHandshake(key));
    const clientId = `ws-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
    this.sockets.set(clientId, { id: clientId, applicationId, socket });
    socket.on('data', (chunk) => {
      if (containsCloseFrame(chunk)) {
        socket.end();
      }
    });
    socket.on('close', () => this.sockets.delete(clientId));
    socket.on('error', () => this.sockets.delete(clientId));
    sendWebSocketJson(socket, this.snapshot(applicationId));
    return true;
  }

  private broadcast(applicationId: string, message: McpStatusMessage): void {
    for (const client of this.sockets.values()) {
      if (client.applicationId !== applicationId) continue;
      sendWebSocketJson(client.socket, message);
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

function statusKey(applicationId: string, clientId: string): string {
  return `${applicationId}:${clientId}`;
}

function createStableClientId(applicationId: string, clientName?: string): string {
  return createHash('sha1')
    .update(`${applicationId}:${normalizeString(clientName) ?? 'Codex'}`)
    .digest('hex')
    .slice(0, 16);
}

function normalizeString(value: unknown): string | undefined {
  return typeof value === 'string' && value.trim() ? value.trim() : undefined;
}

function readWorkspaceChange(
  applicationId: string,
  source: string,
  input: McpWorkspaceChangeInput | undefined,
): McpWorkspaceChangeUpdate | undefined {
  if (!input) return undefined;
  const fileTreeUpdatedAt = normalizeString(input.fileTreeUpdatedAt);
  if (!fileTreeUpdatedAt) return undefined;
  return {
    type: 'workspace-change',
    applicationId,
    source,
    fileTreeUpdatedAt,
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
