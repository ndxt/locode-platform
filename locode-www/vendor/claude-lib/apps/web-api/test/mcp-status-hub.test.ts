import test from 'node:test';
import assert from 'node:assert/strict';
import { EventEmitter } from 'node:events';
import type { IncomingMessage } from 'node:http';
import type { Socket } from 'node:net';
import { app } from '../src/server.js';
import {
  isMcpStatusOriginAllowed,
  McpStatusHub,
  normalizeRuntimeStatus,
  resetMcpStatusRateLimitsForTest,
} from '../src/mcpStatusHub.js';

test('McpStatusHub stores per-application snapshots and normalizes activity', () => {
  const hub = new McpStatusHub();
  const status = hub.update({
    applicationId: 'app-1',
    statusScope: 'scope-a',
    clientId: 'codex',
    clientName: 'Codex',
    source: 'stdio',
    active: true,
    lastSeenAt: '2026-06-17T10:00:00.000Z',
    lastActivityAt: '2026-06-17T10:00:00.000Z',
    lastToolName: 'mcp__locode_context__get',
  });

  assert.equal(status.connected, true);
  assert.equal(status.active, true);
  assert.equal(
    hub.snapshot('app-2', 'scope-a', Date.parse('2026-06-17T10:00:01.000Z')).clients.length,
    0,
  );
  assert.equal(
    hub.snapshot('app-1', 'scope-b', Date.parse('2026-06-17T10:00:01.000Z')).clients.length,
    0,
  );

  const snapshot = hub.snapshot('app-1', 'scope-a', Date.parse('2026-06-17T10:00:01.000Z'));
  assert.equal(snapshot.type, 'snapshot');
  assert.equal(snapshot.statusScope, 'scope-a');
  assert.equal(snapshot.clients.length, 1);
  assert.equal(snapshot.clients[0]?.lastToolName, 'mcp__locode_context__get');

  const receivedAt = Date.parse(status.lastSeenAt);
  const inactive = normalizeRuntimeStatus(status, receivedAt + 6_000);
  assert.equal(inactive.connected, true);
  assert.equal(inactive.active, false);

  const disconnected = normalizeRuntimeStatus(status, receivedAt + 76_000);
  assert.equal(disconnected.connected, false);
  assert.equal(disconnected.active, false);
});

test('McpStatusHub isolates workspace checkpoints by application and status scope', () => {
  const hub = new McpStatusHub();
  hub.update({
    applicationId: 'app-1',
    statusScope: 'scope-a',
    clientId: 'codex',
    workspaceChange: {
      changeId: 'change-1',
      fileTreeRevision: 'revision-1',
      fileTreeUpdatedAt: '2026-06-17T10:00:00.000Z',
    },
  });

  assert.equal(hub.snapshot('app-1', 'scope-a').workspaceChange?.changeId, 'change-1');
  assert.equal(hub.snapshot('app-1', 'scope-b').workspaceChange, undefined);
  assert.equal(hub.snapshot('app-2', 'scope-a').workspaceChange, undefined);
});

test('McpStatusHub stores application map workspace changes', () => {
  const hub = new McpStatusHub();
  hub.update({
    applicationId: 'app-map',
    statusScope: 'scope-map',
    clientId: 'codex',
    source: 'stdio',
    workspaceChange: {
      applicationMapRevision: 7,
      changeId: 'application-map-change-1',
      reason: 'application-map-updated',
    },
  });

  const workspaceChange = hub.snapshot('app-map', 'scope-map').workspaceChange;
  assert.ok(workspaceChange?.reason === 'application-map-updated');
  assert.equal(workspaceChange.applicationMapRevision, 7);
  assert.equal(workspaceChange.changeId, 'application-map-change-1');
  assert.equal(workspaceChange.source, 'stdio');
  assert.equal(Number.isFinite(workspaceChange.detectedAt), true);
});

test('McpStatusHub allows multiple clients in one scope without leaking to other scopes', () => {
  const hub = new McpStatusHub();
  const now = '2026-06-17T10:00:00.000Z';
  hub.update({
    applicationId: 'app-1',
    statusScope: 'scope-a',
    clientId: 'codex-1',
    lastSeenAt: now,
  });
  hub.update({
    applicationId: 'app-1',
    statusScope: 'scope-a',
    clientId: 'codex-2',
    lastSeenAt: now,
  });
  hub.update({
    applicationId: 'app-1',
    statusScope: 'scope-b',
    clientId: 'codex-3',
    lastSeenAt: now,
  });

  assert.equal(
    hub.snapshot('app-1', 'scope-a', Date.parse('2026-06-17T10:00:01.000Z')).clients.length,
    2,
  );
  assert.equal(
    hub.snapshot('app-1', 'scope-b', Date.parse('2026-06-17T10:00:01.000Z')).clients.length,
    1,
  );
});

test('McpStatusHub expands a batch heartbeat into per-application snapshots', () => {
  const hub = new McpStatusHub();
  const statuses = hub.updateMany({
    applicationIds: ['app-1', 'app-2', 'app-1'],
    statusScope: 'scope-global',
    clientId: 'codex-global',
    lastSeenAt: '2026-06-17T10:00:00.000Z',
  });

  assert.deepEqual(
    statuses.map((status) => status.applicationId),
    ['app-1', 'app-2'],
  );
  assert.equal(
    hub.snapshot('app-1', 'scope-global', Date.parse('2026-06-17T10:00:01.000Z')).clients.length,
    1,
  );
  assert.equal(
    hub.snapshot('app-2', 'scope-global', Date.parse('2026-06-17T10:00:01.000Z')).clients.length,
    1,
  );
});

test('McpStatusHub validates, deduplicates, sequences, and replays activity events', () => {
  const hub = new McpStatusHub();
  const activity = {
    schemaVersion: 1 as const,
    eventId: 'event-1',
    operationId: 'operation-1',
    phase: 'succeeded' as const,
    applicationId: 'app-activity',
    statusScope: 'scope-activity',
    occurredAt: new Date().toISOString(),
    toolName: 'locode_artifact_commit',
    workspace: {
      changeId: 'change-activity',
      revision: 'revision-activity',
      updatedAt: new Date().toISOString(),
      reason: 'file-tree-manifest-updated' as const,
    },
    targets: [
      {
        targetId: 'file-1',
        kind: 'file' as const,
        fileId: 'file-1',
        surface: 'page' as const,
        action: 'updated' as const,
      },
    ],
    primaryTargetId: 'file-1',
  };
  hub.update({
    applicationId: 'app-activity',
    statusScope: 'scope-activity',
    activity,
  });
  hub.update({
    applicationId: 'app-activity',
    statusScope: 'scope-activity',
    activity,
  });

  const snapshot = hub.snapshot('app-activity', 'scope-activity');
  assert.equal(snapshot.activities?.length, 1);
  const sequence = snapshot.activities?.[0]?.sequence ?? 0;
  assert.equal(Number.isSafeInteger(sequence), true);
  assert.ok(sequence >= Date.now() * 1_000 - 60_000_000);
  assert.equal(snapshot.workspaceChange?.changeId, 'change-activity');
  assert.equal(
    hub.snapshot('app-activity', 'scope-activity', Date.now(), sequence).activities,
    undefined,
  );
});

test('McpStatusHub rejects activity envelope mismatch and batch write events', () => {
  const activity = {
    schemaVersion: 1,
    eventId: 'event-mismatch',
    operationId: 'operation-mismatch',
    phase: 'started',
    applicationId: 'different-app',
    statusScope: 'scope-a',
    occurredAt: new Date().toISOString(),
    toolName: 'locode_artifact_commit',
    targets: [],
  };
  const hub = new McpStatusHub();
  assert.throws(() => hub.update({ applicationId: 'app-1', statusScope: 'scope-a', activity }));
  assert.throws(() =>
    hub.updateMany({
      applicationIds: ['app-1'],
      statusScope: 'scope-a',
      activity,
    }),
  );
});

test('McpStatusHub retains the newest 50 activities for two minutes', () => {
  const hub = new McpStatusHub();
  const now = Date.now();
  for (let index = 1; index <= 55; index += 1) {
    hub.update({
      applicationId: 'app-ring',
      statusScope: 'scope-ring',
      activity: {
        schemaVersion: 1,
        eventId: `event-${index}`,
        operationId: `operation-${index}`,
        phase: 'succeeded',
        applicationId: 'app-ring',
        statusScope: 'scope-ring',
        occurredAt: new Date(now).toISOString(),
        toolName: 'locode_artifact_commit',
        targets: [],
      },
    });
  }
  const snapshot = hub.snapshot('app-ring', 'scope-ring', now + 1);
  assert.equal(snapshot.activities?.length, 50);
  const sequences = snapshot.activities?.map((activity) => activity.sequence) ?? [];
  assert.equal(
    sequences.every((sequence) => Number.isSafeInteger(sequence)),
    true,
  );
  assert.equal(
    sequences.every((sequence, index) => index === 0 || sequence > sequences[index - 1]!),
    true,
  );
  assert.equal(new Set(sequences).size, sequences.length);
  assert.equal(hub.snapshot('app-ring', 'scope-ring', now + 121_000).activities, undefined);
});

test('McpStatusHub emits a cursor newer than a previous process cursor', () => {
  const oldProcess = new McpStatusHub();
  oldProcess.update({
    applicationId: 'app-restart',
    statusScope: 'scope-restart',
    activity: {
      schemaVersion: 1,
      eventId: 'event-before-restart',
      operationId: 'operation-before-restart',
      phase: 'succeeded',
      applicationId: 'app-restart',
      statusScope: 'scope-restart',
      occurredAt: new Date().toISOString(),
      toolName: 'locode_artifact_commit',
      targets: [],
    },
  });
  const previousCursor =
    oldProcess.snapshot('app-restart', 'scope-restart').activities?.[0]?.sequence ?? 0;

  // A real process restart necessarily takes longer than one millisecond. Cross that boundary so
  // this in-process regression test models the same cursor ordering guarantee deterministically.
  while (Date.now() * 1_000 <= previousCursor) {
    // Intentional sub-millisecond spin.
  }

  const restartedProcess = new McpStatusHub();
  restartedProcess.update({
    applicationId: 'app-restart',
    statusScope: 'scope-restart',
    activity: {
      schemaVersion: 1,
      eventId: 'event-after-restart',
      operationId: 'operation-after-restart',
      phase: 'succeeded',
      applicationId: 'app-restart',
      statusScope: 'scope-restart',
      occurredAt: new Date().toISOString(),
      toolName: 'locode_artifact_commit',
      targets: [],
    },
  });

  assert.equal(
    restartedProcess.snapshot('app-restart', 'scope-restart', Date.now(), previousCursor).activities
      ?.length,
    1,
  );
});

test('MCP status WebSocket buffers fragmented auth and accepts a coalesced trailing frame', () => {
  const previousToken = process.env.LOCODE_MCP_STATUS_TOKEN;
  process.env.LOCODE_MCP_STATUS_TOKEN = 'fragmented-status-secret';
  resetMcpStatusRateLimitsForTest();
  const hub = new McpStatusHub();
  const socket = new TestWebSocket();
  try {
    assert.equal(
      hub.acceptWebSocket(
        createWebSocketRequest('app-ws-fragmented', 'scope-ws-fragmented', '198.51.100.51'),
        socket as unknown as Socket,
      ),
      true,
    );
    const authFrame = encodeMaskedClientTextFrame(
      JSON.stringify({ type: 'auth', token: 'fragmented-status-secret' }),
    );
    const trailingFrame = encodeMaskedClientTextFrame(JSON.stringify({ type: 'ignored' }));

    socket.emit('data', authFrame.subarray(0, 1));
    socket.emit('data', authFrame.subarray(1, 7));
    assert.equal(socket.writes.length, 1);
    assert.equal(socket.destroyed, false);

    socket.emit('data', Buffer.concat([authFrame.subarray(7), trailingFrame]));
    assert.equal(socket.destroyed, false);
    assert.equal(socket.writes.length, 2);
    const snapshot = decodeServerTextFrame(socket.writes[1]!) as {
      type?: string;
      applicationId?: string;
      statusScope?: string;
    };
    assert.equal(snapshot.type, 'snapshot');
    assert.equal(snapshot.applicationId, 'app-ws-fragmented');
    assert.equal(snapshot.statusScope, 'scope-ws-fragmented');
  } finally {
    socket.destroy();
    resetMcpStatusRateLimitsForTest();
    if (previousToken === undefined) delete process.env.LOCODE_MCP_STATUS_TOKEN;
    else process.env.LOCODE_MCP_STATUS_TOKEN = previousToken;
  }
});

test('MCP status WebSocket rejects an auth frame beyond the bounded payload buffer', () => {
  const previousToken = process.env.LOCODE_MCP_STATUS_TOKEN;
  process.env.LOCODE_MCP_STATUS_TOKEN = 'bounded-status-secret';
  resetMcpStatusRateLimitsForTest();
  const hub = new McpStatusHub();
  const socket = new TestWebSocket();
  try {
    assert.equal(
      hub.acceptWebSocket(
        createWebSocketRequest('app-ws-bounded', 'scope-ws-bounded', '198.51.100.52'),
        socket as unknown as Socket,
      ),
      true,
    );
    const oversizedFrame = encodeMaskedClientTextFrame('x'.repeat(16 * 1024 + 1));
    socket.emit('data', oversizedFrame.subarray(0, 4));

    assert.equal(socket.destroyed, true);
    assert.equal(socket.writes.length, 1);
  } finally {
    socket.destroy();
    resetMcpStatusRateLimitsForTest();
    if (previousToken === undefined) delete process.env.LOCODE_MCP_STATUS_TOKEN;
    else process.env.LOCODE_MCP_STATUS_TOKEN = previousToken;
  }
});

test('MCP status HTTP endpoint accepts status reports', async () => {
  const response = await app.request('/api/agent/mcp/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'app-route',
      statusScope: 'scope-route',
      clientId: 'codex',
      clientName: 'Codex',
      source: 'stdio',
      connected: true,
      active: false,
      lastSeenAt: '2026-06-17T10:00:00.000Z',
    }),
  });

  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    ok?: boolean;
    status?: { applicationId?: string; statusScope?: string; connected?: boolean };
  };
  assert.equal(payload.ok, true);
  assert.equal(payload.status?.applicationId, 'app-route');
  assert.equal(payload.status?.statusScope, 'scope-route');
  assert.equal(payload.status?.connected, true);
});

test('MCP status HTTP endpoint rejects non-object JSON reports', async () => {
  const response = await app.request('/api/agent/mcp/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: 'null',
  });
  assert.equal(response.status, 400);
});

test('MCP status HTTP endpoint accepts batch status reports', async () => {
  const response = await app.request('/api/agent/mcp/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      applicationIds: ['app-route-a', 'app-route-b'],
      statusScope: 'scope-route-global',
      clientId: 'codex',
      connected: true,
      active: false,
      lastSeenAt: '2026-06-17T10:00:00.000Z',
    }),
  });

  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    ok?: boolean;
    statuses?: Array<{ applicationId?: string; statusScope?: string }>;
  };
  assert.equal(payload.ok, true);
  assert.deepEqual(
    payload.statuses?.map((status) => status.applicationId),
    ['app-route-a', 'app-route-b'],
  );
  assert.equal(
    payload.statuses?.every((status) => status.statusScope === 'scope-route-global'),
    true,
  );
});

test('MCP status HTTP endpoint accepts workspace change reports', async () => {
  const response = await app.request('/api/agent/mcp/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      applicationId: 'app-route-workspace',
      statusScope: 'scope-route-workspace',
      clientId: 'codex',
      clientName: 'Codex',
      source: 'stdio',
      connected: true,
      active: false,
      lastSeenAt: '2026-06-17T10:00:00.000Z',
      workspaceChange: {
        changeId: 'change-route',
        fileTreeRevision: 'revision-route',
        fileTreeUpdatedAt: '2026-06-17T10:00:01.000Z',
        reason: 'file-tree-manifest-updated',
      },
    }),
  });

  assert.equal(response.status, 200);
  const payload = (await response.json()) as {
    ok?: boolean;
    status?: {
      applicationId?: string;
      statusScope?: string;
      connected?: boolean;
      active?: boolean;
    };
  };
  assert.equal(payload.ok, true);
  assert.equal(payload.status?.applicationId, 'app-route-workspace');
  assert.equal(payload.status?.statusScope, 'scope-route-workspace');
  assert.equal(payload.status?.connected, true);
  assert.equal(payload.status?.active, false);
});

test('MCP status HTTP endpoint enforces optional status bearer token', async () => {
  const previous = process.env.LOCODE_MCP_STATUS_TOKEN;
  process.env.LOCODE_MCP_STATUS_TOKEN = 'status-secret';
  try {
    const unauthorized = await app.request('/api/agent/mcp/status', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ applicationId: 'app-token', statusScope: 'scope-token' }),
    });
    assert.equal(unauthorized.status, 401);
    const authorized = await app.request('/api/agent/mcp/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: 'Bearer status-secret',
      },
      body: JSON.stringify({ applicationId: 'app-token', statusScope: 'scope-token' }),
    });
    assert.equal(authorized.status, 200);
  } finally {
    if (previous === undefined) delete process.env.LOCODE_MCP_STATUS_TOKEN;
    else process.env.LOCODE_MCP_STATUS_TOKEN = previous;
  }
});

test('MCP status bearer tokens can be bound to application and scope', async () => {
  const previous = process.env.LOCODE_MCP_STATUS_TOKENS;
  process.env.LOCODE_MCP_STATUS_TOKENS = JSON.stringify({
    'app-scoped:scope-a': 'token-a',
    'app-scoped:scope-b': 'token-b',
  });
  try {
    const report = (scope: string, token: string) =>
      app.request('/api/agent/mcp/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ applicationId: 'app-scoped', statusScope: scope }),
      });
    assert.equal((await report('scope-a', 'token-a')).status, 200);
    assert.equal((await report('scope-a', 'token-b')).status, 401);
    assert.equal((await report('scope-b', 'token-b')).status, 200);
  } finally {
    if (previous === undefined) delete process.env.LOCODE_MCP_STATUS_TOKENS;
    else process.env.LOCODE_MCP_STATUS_TOKENS = previous;
  }
});

test('MCP batch status reports cannot bypass application-bound tokens', async () => {
  const previous = process.env.LOCODE_MCP_STATUS_TOKENS;
  process.env.LOCODE_MCP_STATUS_TOKENS = JSON.stringify({
    'app-batch-protected:scope-batch': 'batch-secret',
  });
  try {
    const report = (token?: string) =>
      app.request('/api/agent/mcp/status', {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          ...(token ? { Authorization: `Bearer ${token}` } : {}),
        },
        body: JSON.stringify({
          applicationIds: ['app-batch-open', 'app-batch-protected'],
          statusScope: 'scope-batch',
        }),
      });
    assert.equal((await report()).status, 401);
    assert.equal((await report('batch-secret')).status, 200);
  } finally {
    if (previous === undefined) delete process.env.LOCODE_MCP_STATUS_TOKENS;
    else process.env.LOCODE_MCP_STATUS_TOKENS = previous;
  }
});

test('MCP status HTTP endpoint rejects oversized reports', async () => {
  const response = await app.request('/api/agent/mcp/status', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ applicationId: 'app-large', padding: 'x'.repeat(129 * 1024) }),
  });
  assert.equal(response.status, 413);
});

test('MCP status channel enforces configured Origin allowlist', async () => {
  const previous = process.env.LOCODE_MCP_ALLOWED_ORIGINS;
  process.env.LOCODE_MCP_ALLOWED_ORIGINS = 'https://locode.example.com';
  try {
    assert.equal(isMcpStatusOriginAllowed('https://locode.example.com'), true);
    assert.equal(isMcpStatusOriginAllowed('https://evil.example.com'), false);
    const forbidden = await app.request('/api/agent/mcp/status', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Origin: 'https://evil.example.com',
      },
      body: JSON.stringify({ applicationId: 'app-origin', statusScope: 'scope-origin' }),
    });
    assert.equal(forbidden.status, 403);
  } finally {
    if (previous === undefined) delete process.env.LOCODE_MCP_ALLOWED_ORIGINS;
    else process.env.LOCODE_MCP_ALLOWED_ORIGINS = previous;
  }
});

test('MCP status endpoint rate limits a channel without affecting business writes', async () => {
  const previousLimit = process.env.LOCODE_MCP_STATUS_RATE_LIMIT;
  process.env.LOCODE_MCP_STATUS_RATE_LIMIT = '1';
  resetMcpStatusRateLimitsForTest();
  try {
    const request = () =>
      app.request('/api/agent/mcp/status', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'X-Real-IP': '198.51.100.44' },
        body: JSON.stringify({ applicationId: 'app-rate', statusScope: 'scope-rate' }),
      });
    assert.equal((await request()).status, 200);
    assert.equal((await request()).status, 429);
  } finally {
    resetMcpStatusRateLimitsForTest();
    if (previousLimit === undefined) delete process.env.LOCODE_MCP_STATUS_RATE_LIMIT;
    else process.env.LOCODE_MCP_STATUS_RATE_LIMIT = previousLimit;
  }
});

class TestWebSocket extends EventEmitter {
  readonly writes: Buffer[] = [];
  destroyed = false;
  writable = true;

  write(value: string | Uint8Array): boolean {
    this.writes.push(Buffer.isBuffer(value) ? Buffer.from(value) : Buffer.from(value));
    return true;
  }

  destroy(): this {
    if (this.destroyed) return this;
    this.destroyed = true;
    this.writable = false;
    this.emit('close');
    return this;
  }

  end(): this {
    this.writable = false;
    this.emit('close');
    return this;
  }
}

function createWebSocketRequest(
  applicationId: string,
  statusScope: string,
  remoteAddress: string,
): IncomingMessage {
  return {
    url: `/api/agent/mcp/status/ws?applicationId=${encodeURIComponent(applicationId)}&statusScope=${encodeURIComponent(statusScope)}`,
    headers: { 'sec-websocket-key': 'dGhlIHNhbXBsZSBub25jZQ==' },
    socket: { remoteAddress },
  } as unknown as IncomingMessage;
}

function encodeMaskedClientTextFrame(text: string): Buffer {
  const payload = Buffer.from(text, 'utf8');
  const mask = Buffer.from([0x13, 0x37, 0x42, 0x99]);
  let header: Buffer;
  if (payload.length < 126) {
    header = Buffer.from([0x81, 0x80 | payload.length]);
  } else if (payload.length <= 0xffff) {
    header = Buffer.allocUnsafe(4);
    header[0] = 0x81;
    header[1] = 0x80 | 126;
    header.writeUInt16BE(payload.length, 2);
  } else {
    header = Buffer.allocUnsafe(10);
    header[0] = 0x81;
    header[1] = 0x80 | 127;
    header.writeBigUInt64BE(BigInt(payload.length), 2);
  }
  const maskedPayload = Buffer.allocUnsafe(payload.length);
  for (let index = 0; index < payload.length; index += 1) {
    maskedPayload[index] = payload[index]! ^ mask[index % mask.length]!;
  }
  return Buffer.concat([header, mask, maskedPayload]);
}

function decodeServerTextFrame(frame: Buffer): unknown {
  assert.equal(frame[0], 0x81);
  let payloadLength = frame[1]! & 0x7f;
  let offset = 2;
  if (payloadLength === 126) {
    payloadLength = frame.readUInt16BE(offset);
    offset += 2;
  } else if (payloadLength === 127) {
    payloadLength = Number(frame.readBigUInt64BE(offset));
    offset += 8;
  }
  return JSON.parse(frame.subarray(offset, offset + payloadLength).toString('utf8'));
}
