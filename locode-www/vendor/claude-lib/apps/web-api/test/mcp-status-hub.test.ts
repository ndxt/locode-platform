import test from 'node:test';
import assert from 'node:assert/strict';
import { app } from '../src/server.js';
import { McpStatusHub, normalizeRuntimeStatus } from '../src/mcpStatusHub.js';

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
