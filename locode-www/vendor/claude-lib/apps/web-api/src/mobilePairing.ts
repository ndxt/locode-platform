import { randomBytes, randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { Hono } from 'hono';
import type { Context } from 'hono';
import { WebSocket, WebSocketServer } from 'ws';

const DEFAULT_PAIRING_TTL_MS = 5 * 60 * 1000;
const MOBILE_AGENT_WS_PATH = '/api/agent/mobile/ws';
const LOCODE_DEPLOY_PREFIX = '/locode/shenbi';

type JsonRecord = Record<string, unknown>;

export interface MobileAgentQrPayload {
  type: 'locode-agent-pair';
  version: 1;
  baseUrl: string;
  pairingId: string;
  pairingCode: string;
  expiresAt: string;
  projectId: string;
  sessionId: string;
  locodeApiBaseUrl?: string;
}

export interface MobileAgentPairingCreateInput {
  baseUrl?: string;
  locodeApiBaseUrl?: string;
  projectId?: string;
  sessionId?: string;
  sessionTitle?: string;
  userCode?: string;
  userName?: string;
}

export interface MobileAgentPairingInfo {
  pairingId: string;
  pairingCode: string;
  hostToken: string;
  expiresAt: string;
  qrPayload: MobileAgentQrPayload;
}

interface MobileAgentPairingRecord extends MobileAgentPairingInfo {
  createdAt: number;
  projectId: string;
  sessionId: string;
  sessionTitle: string;
  userCode: string;
  userName: string;
  baseUrl: string;
  locodeApiBaseUrl?: string;
  claimedBy?: string;
  mobileToken?: string;
  hostSocket?: WebSocket;
  mobileSocket?: WebSocket;
  lastSnapshot?: unknown;
  revoked: boolean;
}

export interface MobileAgentUser {
  userCode: string;
  userName?: string;
}

export type MobileAgentAuthValidator = (input: {
  token: string;
  expectedUserCode: string;
  locodeApiBaseUrl?: string;
  requestUrl?: string;
}) => Promise<MobileAgentUser>;

export interface MobileAgentPairingServiceOptions {
  ttlMs?: number;
  authValidator?: MobileAgentAuthValidator;
  now?: () => number;
}

export class MobileAgentPairingService {
  private readonly pairings = new Map<string, MobileAgentPairingRecord>();
  private readonly ttlMs: number;
  private readonly authValidator: MobileAgentAuthValidator;
  private readonly now: () => number;

  constructor(options: MobileAgentPairingServiceOptions = {}) {
    this.ttlMs = options.ttlMs ?? DEFAULT_PAIRING_TTL_MS;
    this.authValidator = options.authValidator ?? validateLocodeToken;
    this.now = options.now ?? (() => Date.now());
  }

  createPairing(input: MobileAgentPairingCreateInput): MobileAgentPairingInfo {
    this.cleanupExpired();
    const projectId = stringField(input.projectId);
    const sessionId = stringField(input.sessionId);
    const userCode = stringField(input.userCode);
    if (!projectId) throw new MobilePairingError(400, 'projectId is required.');
    if (!sessionId) throw new MobilePairingError(400, 'sessionId is required.');
    if (!userCode) throw new MobilePairingError(400, 'userCode is required.');

    const pairingId = randomUUID();
    const pairingCode = randomToken(16);
    const hostToken = randomToken(32);
    const createdAt = this.now();
    const expiresAt = new Date(createdAt + this.ttlMs).toISOString();
    const baseUrl = normalizeBaseUrl(input.baseUrl);
    const locodeApiBaseUrl = optionalString(input.locodeApiBaseUrl);
    const sessionTitle = optionalString(input.sessionTitle) ?? '';
    const userName = optionalString(input.userName) ?? userCode;
    const qrPayload: MobileAgentQrPayload = {
      type: 'locode-agent-pair',
      version: 1,
      baseUrl,
      pairingId,
      pairingCode,
      expiresAt,
      projectId,
      sessionId,
      ...(locodeApiBaseUrl ? { locodeApiBaseUrl } : {}),
    };
    const record: MobileAgentPairingRecord = {
      pairingId,
      pairingCode,
      hostToken,
      expiresAt,
      qrPayload,
      createdAt,
      projectId,
      sessionId,
      sessionTitle,
      userCode,
      userName,
      baseUrl,
      ...(locodeApiBaseUrl ? { locodeApiBaseUrl } : {}),
      revoked: false,
    };
    this.pairings.set(pairingId, record);
    return {
      pairingId,
      pairingCode,
      hostToken,
      expiresAt,
      qrPayload,
    };
  }

  getPairing(pairingId: string): MobileAgentPairingRecord | undefined {
    this.cleanupExpired();
    const record = this.pairings.get(pairingId);
    if (!record || record.revoked || this.isExpired(record)) return undefined;
    return record;
  }

  async claimPairing(input: {
    pairingId: string;
    pairingCode: string;
    token: string;
    requestUrl?: string;
  }): Promise<{
    pairingId: string;
    connectToken: string;
    expiresAt: string;
    projectId: string;
    sessionId: string;
    sessionTitle: string;
    userCode: string;
    userName: string;
    wsUrl: string;
  }> {
    const record = this.requirePairing(input.pairingId);
    if (record.pairingCode !== input.pairingCode) {
      throw new MobilePairingError(403, 'Invalid pairing code.');
    }
    if (record.claimedBy || record.mobileToken) {
      throw new MobilePairingError(409, 'Pairing was already claimed.');
    }
    const mobileUser = await this.authValidator({
      token: input.token,
      expectedUserCode: record.userCode,
      locodeApiBaseUrl: record.locodeApiBaseUrl,
      requestUrl: input.requestUrl,
    });
    if (mobileUser.userCode !== record.userCode) {
      throw new MobilePairingError(403, 'Authenticated user does not match pairing owner.');
    }
    const connectToken = randomToken(32);
    record.claimedBy = mobileUser.userCode;
    record.mobileToken = connectToken;
    return {
      pairingId: record.pairingId,
      connectToken,
      expiresAt: record.expiresAt,
      projectId: record.projectId,
      sessionId: record.sessionId,
      sessionTitle: record.sessionTitle,
      userCode: record.userCode,
      userName: record.userName,
      wsUrl: buildWsUrl(record.baseUrl),
    };
  }

  revokePairing(pairingId: string, reason = 'Pairing revoked.'): boolean {
    const record = this.pairings.get(pairingId);
    if (!record) return false;
    record.revoked = true;
    this.notifyMobile(record, { type: 'pairing_expired', reason });
    this.closeSocket(record.hostSocket, reason);
    this.closeSocket(record.mobileSocket, reason);
    this.pairings.delete(pairingId);
    return true;
  }

  disconnectHost(pairingId: string): void {
    this.revokePairing(pairingId, 'Host disconnected.');
  }

  attachWebSocket(server: Server): void {
    const wss = new WebSocketServer({ noServer: true });
    server.on('upgrade', (request, socket, head) => {
      const url = new URL(request.url ?? '/', 'http://localhost');
      const normalizedPath = stripLocodeDeployPrefix(url.pathname);
      if (normalizedPath !== MOBILE_AGENT_WS_PATH) return;
      wss.handleUpgrade(request, socket, head, (ws) => {
        this.handleWebSocket(ws, url);
      });
    });
  }

  private handleWebSocket(socket: WebSocket, url: URL): void {
    this.cleanupExpired();
    const role = url.searchParams.get('role');
    const pairingId = url.searchParams.get('pairingId') ?? '';
    const token = url.searchParams.get('token') ?? '';
    const record = this.getPairing(pairingId);
    if (!record) {
      this.closeSocket(socket, 'Pairing not found or expired.');
      return;
    }
    if (role === 'host') {
      if (token !== record.hostToken) {
        this.closeSocket(socket, 'Invalid host token.');
        return;
      }
      this.closeSocket(record.hostSocket, 'Host reconnected.');
      record.hostSocket = socket;
      this.send(socket, { type: 'pairing_status', mobileConnected: Boolean(record.mobileSocket) });
    } else if (role === 'mobile') {
      if (!record.mobileToken || token !== record.mobileToken) {
        this.closeSocket(socket, 'Invalid mobile token.');
        return;
      }
      this.closeSocket(record.mobileSocket, 'Mobile reconnected.');
      record.mobileSocket = socket;
      this.notifyHost(record, { type: 'mobile_connected' });
      if (record.lastSnapshot !== undefined) {
        this.send(socket, { type: 'snapshot', snapshot: record.lastSnapshot });
      }
    } else {
      this.closeSocket(socket, 'Invalid role.');
      return;
    }

    socket.on('message', (data) => {
      this.handleSocketMessage(record, role, data.toString());
    });
    socket.on('close', () => {
      if (role === 'host' && record.hostSocket === socket) {
        record.hostSocket = undefined;
        this.disconnectHost(record.pairingId);
      }
      if (role === 'mobile' && record.mobileSocket === socket) {
        record.mobileSocket = undefined;
        this.notifyHost(record, { type: 'mobile_disconnected' });
      }
    });
  }

  private handleSocketMessage(
    record: MobileAgentPairingRecord,
    role: string | null,
    rawMessage: string,
  ): void {
    const message = parseJson(rawMessage);
    if (!message) return;
    if (role === 'host') {
      if (message.type === 'host_snapshot') {
        record.lastSnapshot = message.snapshot;
        this.notifyMobile(record, { type: 'snapshot', snapshot: message.snapshot });
        return;
      }
      if (message.type === 'host_event') {
        this.notifyMobile(record, {
          type: 'snapshot_patch',
          patch: message.patch ?? message.event,
        });
        return;
      }
      if (message.type === 'host_revoke') {
        this.revokePairing(record.pairingId, 'Host revoked pairing.');
      }
      return;
    }
    if (role === 'mobile') {
      if (
        message.type === 'send_text' ||
        message.type === 'stop_run' ||
        message.type === 'resolve_permission'
      ) {
        if (!record.hostSocket || record.hostSocket.readyState !== WebSocket.OPEN) {
          this.send(record.mobileSocket, { type: 'error', message: 'Host is offline.' });
          return;
        }
        this.notifyHost(record, message);
      }
    }
  }

  private requirePairing(pairingId: string): MobileAgentPairingRecord {
    const record = this.getPairing(pairingId);
    if (!record) throw new MobilePairingError(404, 'Pairing not found or expired.');
    return record;
  }

  private cleanupExpired(): void {
    for (const record of this.pairings.values()) {
      if (this.isExpired(record) || record.revoked) {
        this.revokePairing(record.pairingId, 'Pairing expired.');
      }
    }
  }

  private isExpired(record: MobileAgentPairingRecord): boolean {
    return this.now() >= Date.parse(record.expiresAt);
  }

  private notifyHost(record: MobileAgentPairingRecord, message: JsonRecord): void {
    this.send(record.hostSocket, message);
  }

  private notifyMobile(record: MobileAgentPairingRecord, message: JsonRecord): void {
    this.send(record.mobileSocket, message);
  }

  private send(socket: WebSocket | undefined, message: JsonRecord): void {
    if (!socket || socket.readyState !== WebSocket.OPEN) return;
    socket.send(JSON.stringify(message));
  }

  private closeSocket(socket: WebSocket | undefined, reason: string): void {
    if (!socket || socket.readyState === WebSocket.CLOSED) return;
    socket.close(1000, reason.slice(0, 120));
  }
}

export class MobilePairingError extends Error {
  constructor(
    readonly status: number,
    message: string,
  ) {
    super(message);
  }
}

export const mobileAgentPairingService = new MobileAgentPairingService();

export function registerMobileAgentPairingRoutes(
  app: Hono,
  service = mobileAgentPairingService,
): void {
  app.post('/api/agent/mobile/pairings', async (context) => {
    try {
      const body = await context.req.json<MobileAgentPairingCreateInput>().catch(() => ({}));
      return context.json(service.createPairing(body));
    } catch (error) {
      return errorResponse(context, error);
    }
  });

  app.get('/api/agent/mobile/pairings/:pairingId', (context) => {
    const record = service.getPairing(context.req.param('pairingId'));
    if (!record) return context.json({ error: 'Pairing not found or expired.' }, 404);
    return context.json({
      pairingId: record.pairingId,
      expiresAt: record.expiresAt,
      projectId: record.projectId,
      sessionId: record.sessionId,
      sessionTitle: record.sessionTitle,
      claimed: Boolean(record.claimedBy),
      hostConnected: Boolean(record.hostSocket),
      mobileConnected: Boolean(record.mobileSocket),
    });
  });

  app.delete('/api/agent/mobile/pairings/:pairingId', (context) => {
    const revoked = service.revokePairing(context.req.param('pairingId'), 'Pairing revoked.');
    return context.json({ revoked });
  });

  app.post('/api/agent/mobile/pairings/:pairingId/claim', async (context) => {
    try {
      const token = authTokenFromContext(context);
      if (!token) return context.json({ error: 'Authentication token is required.' }, 401);
      const body = await context.req
        .json<{ pairingCode?: string }>()
        .catch((): { pairingCode?: string } => ({}));
      const result = await service.claimPairing({
        pairingId: context.req.param('pairingId'),
        pairingCode: String(body.pairingCode ?? ''),
        token,
        requestUrl: context.req.url,
      });
      return context.json(result);
    } catch (error) {
      return errorResponse(context, error);
    }
  });
}

export function attachMobileAgentWebSocket(
  server: Server,
  service = mobileAgentPairingService,
): void {
  service.attachWebSocket(server);
}

async function validateLocodeToken(input: {
  token: string;
  expectedUserCode: string;
  locodeApiBaseUrl?: string;
  requestUrl?: string;
}): Promise<MobileAgentUser> {
  const baseUrl = resolveLocodeApiBaseUrl(input.locodeApiBaseUrl, input.requestUrl);
  const response = await fetch(`${baseUrl}/sys/auth/currentUser`, {
    headers: {
      Accept: 'application/json',
      'x-auth-token': input.token,
    },
  });
  if (!response.ok) {
    throw new MobilePairingError(401, `Locode authentication failed: ${response.status}`);
  }
  const payload = (await response.json().catch(() => ({}))) as unknown;
  const user = extractLocodeUser(payload);
  if (!user.userCode) {
    throw new MobilePairingError(401, 'Locode authentication did not return userCode.');
  }
  if (user.userCode !== input.expectedUserCode) {
    throw new MobilePairingError(403, 'Authenticated user does not match pairing owner.');
  }
  return user;
}

function resolveLocodeApiBaseUrl(configured: string | undefined, requestUrl: string | undefined) {
  if (configured?.trim()) return configured.trim().replace(/\/+$/, '');
  const envBase = process.env.MOBILE_AGENT_LOCODE_API_BASE_URL ?? process.env.LOCODE_API_BASE_URL;
  if (envBase?.trim()) return envBase.trim().replace(/\/+$/, '');
  if (!requestUrl) throw new MobilePairingError(500, 'Locode API base URL is not configured.');
  const url = new URL(requestUrl);
  const path = stripLocodeDeployPrefix(url.pathname);
  if (path !== url.pathname) {
    return `${url.origin}${LOCODE_DEPLOY_PREFIX}/api/locode`;
  }
  return `${url.origin}/apis/locode`;
}

function extractLocodeUser(payload: unknown): MobileAgentUser {
  const root = isRecord(payload) ? payload : {};
  const data = isRecord(root.data) ? root.data : root;
  const userCode = stringField(data.userCode ?? data.loginName ?? data.username);
  const userName = optionalString(data.userName ?? data.displayName ?? data.loginName);
  return {
    userCode,
    ...(userName ? { userName } : {}),
  };
}

function authTokenFromContext(context: Context): string {
  const bearer = context.req.header('authorization') ?? '';
  if (/^Bearer\s+/i.test(bearer)) return bearer.replace(/^Bearer\s+/i, '').trim();
  return context.req.header('x-auth-token') ?? context.req.header('accessToken') ?? '';
}

function errorResponse(context: Context, error: unknown): Response {
  if (error instanceof MobilePairingError) {
    return context.json({ error: error.message }, error.status as 400);
  }
  const message = error instanceof Error ? error.message : String(error);
  return context.json({ error: message }, 500);
}

function buildWsUrl(baseUrl: string): string {
  const url = new URL(`${baseUrl.replace(/\/+$/, '')}${MOBILE_AGENT_WS_PATH}`);
  url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
  return url.toString();
}

function normalizeBaseUrl(value: string | undefined): string {
  if (!value?.trim()) return 'http://localhost:3100';
  return value.trim().replace(/\/+$/, '');
}

function randomToken(bytes: number): string {
  return randomBytes(bytes).toString('base64url');
}

function stringField(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function optionalString(value: unknown): string | undefined {
  const text = stringField(value);
  return text || undefined;
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
}

function parseJson(value: string): JsonRecord | undefined {
  try {
    const parsed = JSON.parse(value) as unknown;
    return isRecord(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}

function stripLocodeDeployPrefix(pathname: string): string {
  return pathname === LOCODE_DEPLOY_PREFIX || pathname.startsWith(`${LOCODE_DEPLOY_PREFIX}/`)
    ? pathname.slice(LOCODE_DEPLOY_PREFIX.length) || '/'
    : pathname;
}
