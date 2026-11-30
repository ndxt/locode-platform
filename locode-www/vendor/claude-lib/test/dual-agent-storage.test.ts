import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import {
  ClaudeWebDatabase,
  createBrowserSubagentRunStore,
  createIndexedDbStorageAdapter,
  stableSubagentIdentity,
} from '../packages/web/src/index.js';

const databaseNames: string[] = [];

afterEach(async () => {
  for (const name of databaseNames.splice(0)) {
    await deleteIndexedDatabase(name);
  }
});

describe('dual-agent IndexedDB storage', () => {
  it('migrates legacy sessions to visible Claude sessions without changing the database name', async () => {
    const name = nextDatabaseName();
    await createLegacyDatabase(name, {
      sessionId: 'legacy',
      cwd: '/workspace',
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      messageCount: 0,
      messages: [],
      metadata: {},
    });

    const migrated = new ClaudeWebDatabase(name);
    await migrated.open();
    const session = await migrated.sessions.get('legacy');
    expect(migrated.name).toBe(name);
    expect(session).toMatchObject({
      engineId: 'claude',
      visibility: 'visible',
      metadata: {
        engineId: 'claude',
        visibility: 'visible',
      },
    });
    migrated.close();
  });

  it('isolates engine histories and selects the latest session per engine', async () => {
    const name = nextDatabaseName();
    const db = new ClaudeWebDatabase(name);
    const storage = createIndexedDbStorageAdapter({ db });
    await storage.writeTranscript(
      'claude-session',
      [{ id: 'c1', role: 'user', content: 'Claude context' }],
      {
        cwd: '/workspace',
        engineId: 'claude',
      },
    );
    await storage.writeTranscript(
      'pi-session',
      [{ id: 'p1', role: 'user', content: 'Pi context' }],
      {
        cwd: '/workspace',
        engineId: 'pi',
      },
    );

    expect(
      (await storage.listSessions({ engineId: 'claude' })).map((item) => item.sessionId),
    ).toEqual(['claude-session']);
    expect((await storage.listSessions({ engineId: 'pi' })).map((item) => item.sessionId)).toEqual([
      'pi-session',
    ]);
    expect((await storage.getLatestSession({ engineId: 'claude' }))?.sessionId).toBe(
      'claude-session',
    );
    expect((await storage.getLatestSession({ engineId: 'pi' }))?.sessionId).toBe('pi-session');
    db.close();
  });

  it('deletes a Pi parent session, internal children, and related entries transactionally', async () => {
    const name = nextDatabaseName();
    const db = new ClaudeWebDatabase(name);
    await db.sessions.bulkPut([
      sessionRecord('parent'),
      sessionRecord('child', 'parent', 'internal'),
      sessionRecord('grandchild', 'child', 'internal'),
      sessionRecord('unrelated'),
    ]);
    await db.piSessionEntries.bulkPut([
      piEntry('parent-entry', 'parent'),
      piEntry('child-entry', 'child', 'parent'),
      piEntry('grandchild-entry', 'grandchild', 'child'),
      piEntry('unrelated-entry', 'unrelated'),
    ]);
    await db.sidechains.put({
      agentId: 'child-agent',
      sessionId: 'child',
      updatedAt: new Date().toISOString(),
      messages: [],
    });
    await db.agentMetadata.put({
      agentId: 'child-agent',
      sessionId: 'child',
      updatedAt: new Date().toISOString(),
      metadata: {},
    });
    await db.subagentRuns.bulkPut([
      subagentRecord('parent-run', 'parent'),
      subagentRecord('child-run', 'child', 'parent'),
      subagentRecord('unrelated-run', 'unrelated'),
    ]);

    await expect(db.deleteSessionTree('parent')).resolves.toEqual([
      'parent',
      'child',
      'grandchild',
    ]);
    expect(await db.sessions.toCollection().primaryKeys()).toEqual(['unrelated']);
    expect(await db.piSessionEntries.toCollection().primaryKeys()).toEqual(['unrelated-entry']);
    expect(await db.sidechains.count()).toBe(0);
    expect(await db.agentMetadata.count()).toBe(0);
    expect(await db.subagentRuns.toCollection().primaryKeys()).toEqual(['unrelated-run']);
    db.close();
  });

  it('persists stable subagent identities and marks only unfinished runs interrupted on restart', async () => {
    const name = nextDatabaseName();
    const db = new ClaudeWebDatabase(name);
    const store = createBrowserSubagentRunStore({ db });
    const identity = stableSubagentIdentity('run-stable');
    expect(stableSubagentIdentity('run-stable')).toEqual(identity);

    await store.upsertSnapshot(
      {
        runId: 'run-stable',
        rootRunId: 'root-run',
        traceId: 'trace-1',
        agentId: 'agent-stable',
        agentType: 'analyze',
        description: 'Inspect the workspace',
        access: 'read',
        state: 'running',
        background: true,
      },
      {
        projectId: 'project-a',
        sessionId: 'session-a',
        rootSessionId: 'session-a',
        engineId: 'pi',
      },
    );
    await store.upsertSnapshot(
      {
        runId: 'run-stable',
        rootRunId: 'root-run',
        traceId: 'trace-1',
        agentId: 'agent-stable',
        agentType: 'analyze',
        description: 'Inspect the workspace again',
        access: 'read',
        state: 'running',
        background: true,
      },
      {
        projectId: 'project-a',
        sessionId: 'session-a',
        rootSessionId: 'session-a',
        engineId: 'pi',
      },
    );
    await store.upsertSnapshot(
      {
        runId: 'run-complete',
        rootRunId: 'root-run',
        traceId: 'trace-1',
        agentId: 'agent-complete',
        agentType: 'verify',
        description: 'Run tests',
        access: 'read',
        state: 'completed',
        background: true,
        startedAt: '2026-08-20T00:00:00.000Z',
        completedAt: '2026-08-20T00:00:12.000Z',
        result: {
          status: 'completed',
          summary: 'Tests passed',
          usage: { inputTokens: 10, inputCacheTokens: 4, outputTokens: 3 },
          metrics: {
            turns: 4,
            modelRequests: 4,
            modelDurationMs: 12_000,
            resourceReads: 3,
            uniqueResourceReads: 2,
            duplicateResourceReads: 1,
            writeCalls: 1,
            editCalls: 0,
            validateCalls: 1,
            diffCalls: 1,
            firstWriteAfterMs: 5_000,
            permissionWaitMs: 1_000,
            writerWaitMs: 2_000,
            lastMilestone: 'diff',
            phase: 'completed',
          },
        },
      },
      {
        projectId: 'project-a',
        sessionId: 'session-a',
        rootSessionId: 'session-a',
        engineId: 'claude',
      },
    );
    expect(await db.subagentRuns.where('runId').equals('run-stable').count()).toBe(1);
    db.close();

    const reopened = new ClaudeWebDatabase(name);
    const reopenedStore = createBrowserSubagentRunStore({ db: reopened });
    await expect(
      reopenedStore.recoverInterrupted({ projectId: 'project-a', sessionId: 'session-a' }),
    ).resolves.toBe(1);
    await expect(reopenedStore.get('run-stable')).resolves.toMatchObject({
      displayName: identity.displayName,
      colorIndex: identity.colorIndex,
      state: 'interrupted',
      errorCode: 'AGENT_HOST_RESTARTED',
    });
    await expect(reopenedStore.get('run-complete')).resolves.toMatchObject({
      state: 'completed',
      summary: 'Tests passed',
      inputTokens: 10,
      inputCacheTokens: 4,
      outputTokens: 3,
      turns: 4,
      modelRequests: 4,
      resourceReads: 3,
      uniqueResourceReads: 2,
      writeCalls: 1,
      validateCalls: 1,
      diffCalls: 1,
      phase: 'completed',
      permissionWaitMs: 1_000,
      writerWaitMs: 2_000,
      lastMilestone: 'diff',
      activeMs: 9_000,
    });
    reopened.close();
  });

  it('recovers interrupted runs only for the resumed session', async () => {
    const name = nextDatabaseName();
    const db = new ClaudeWebDatabase(name);
    const store = createBrowserSubagentRunStore({ db });
    for (const sessionId of ['session-a', 'session-b']) {
      await store.upsertSnapshot(
        {
          runId: `run-${sessionId}`,
          rootRunId: `root-${sessionId}`,
          traceId: `trace-${sessionId}`,
          agentId: `agent-${sessionId}`,
          agentType: 'analyze',
          description: `Inspect ${sessionId}`,
          access: 'read',
          state: 'running',
          background: true,
        },
        {
          projectId: 'project-a',
          sessionId,
          rootSessionId: sessionId,
          engineId: 'claude',
        },
      );
    }

    await expect(
      store.recoverInterrupted({ projectId: 'project-a', sessionId: 'session-a' }),
    ).resolves.toBe(1);
    await expect(store.get('run-session-a')).resolves.toMatchObject({
      state: 'interrupted',
      errorCode: 'AGENT_HOST_RESTARTED',
    });
    await expect(store.get('run-session-b')).resolves.toMatchObject({ state: 'running' });
    db.close();
  });

  it('maps legacy subagent stream events into the same durable run record', async () => {
    const name = nextDatabaseName();
    const db = new ClaudeWebDatabase(name);
    const store = createBrowserSubagentRunStore({ db });
    const context = {
      projectId: 'project-a',
      sessionId: 'session-a',
      rootSessionId: 'session-a',
      engineId: 'claude' as const,
      traceId: 'trace-a',
      rootRunId: 'root-a',
    };
    await store.recordStreamEvent(
      {
        type: 'subagent_start',
        agentId: 'agent-a',
        agentType: 'verify',
        description: 'Review changes',
        async: true,
      },
      context,
    );
    await store.recordStreamEvent(
      {
        type: 'subagent_event',
        agentId: 'agent-a',
        event: {
          type: 'scheduler_status',
          phase: 'waiting_rate_limit',
          state: 'waiting_rate_limit',
          retryAt: '2026-08-11T12:00:05.000Z',
          limitingDimension: 'requests_per_minute',
          attempt: 2,
          queueWaitMs: 750,
          poolId: 'provider:model-family',
        },
      },
      context,
    );
    await expect(store.get('agent-a')).resolves.toMatchObject({
      state: 'waiting_rate_limit',
      retryAt: '2026-08-11T12:00:05.000Z',
    });
    await store.recordStreamEvent(
      {
        type: 'subagent_event',
        agentId: 'agent-a',
        event: {
          type: 'scheduler_status',
          phase: 'resumed',
          state: 'running',
          attempt: 2,
          poolId: 'provider:model-family',
        },
      },
      context,
    );
    expect((await store.get('agent-a'))?.state).toBe('running');
    expect((await store.get('agent-a'))?.retryAt).toBeUndefined();
    expect((await store.get('agent-a'))?.limitingDimension).toBeUndefined();
    await store.recordStreamEvent(
      {
        type: 'subagent_result',
        agentId: 'agent-a',
        result: { status: 'completed', summary: 'No findings' },
      },
      context,
    );

    await expect(store.get('agent-a')).resolves.toMatchObject({
      runId: 'agent-a',
      rootRunId: 'root-a',
      traceId: 'trace-a',
      role: 'verify',
      state: 'completed',
      summary: 'No findings',
      attempt: 2,
      queueWaitMs: 750,
      schedulerPoolId: 'provider:model-family',
    });
    db.close();
  });
});

function nextDatabaseName(): string {
  const name = `dual-agent-test-${crypto.randomUUID()}`;
  databaseNames.push(name);
  return name;
}

function sessionRecord(
  sessionId: string,
  parentSessionId?: string,
  visibility: 'visible' | 'internal' = 'visible',
) {
  const timestamp = new Date().toISOString();
  return {
    sessionId,
    engineId: 'pi' as const,
    parentSessionId,
    visibility,
    cwd: '/workspace',
    createdAt: timestamp,
    updatedAt: timestamp,
    messageCount: 0,
    messages: [],
    metadata: {
      engineId: 'pi',
      parentSessionId,
      visibility,
    },
  };
}

function piEntry(id: string, sessionId: string, parentSessionId?: string) {
  return {
    id,
    sessionId,
    parentSessionId,
    sequence: 0,
    createdAt: new Date().toISOString(),
    kind: 'fork' as const,
    payload: {},
  };
}

function subagentRecord(id: string, sessionId: string, rootSessionId = sessionId) {
  const timestamp = new Date().toISOString();
  return {
    id,
    runId: id,
    rootRunId: 'root-run',
    traceId: 'trace-1',
    projectId: 'project-a',
    sessionId,
    rootSessionId,
    agentId: `${id}-agent`,
    engineId: 'pi' as const,
    displayName: 'Curie',
    colorIndex: 0,
    role: 'analyze',
    description: 'Inspect files',
    access: 'read' as const,
    writeScopes: [],
    background: true,
    state: 'completed' as const,
    createdAt: timestamp,
    completedAt: timestamp,
    updatedAt: timestamp,
  };
}

async function createLegacyDatabase(name: string, session: Record<string, unknown>): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.open(name, 3);
    request.onerror = () => reject(request.error);
    request.onupgradeneeded = () => {
      const db = request.result;
      const sessions = db.createObjectStore('sessions', { keyPath: 'sessionId' });
      sessions.createIndex('cwd', 'cwd');
      sessions.createIndex('updatedAt', 'updatedAt');
      sessions.createIndex('[cwd+updatedAt]', ['cwd', 'updatedAt']);
      const stores: Array<[string, string]> = [
        ['workspaces', 'id'],
        ['entries', 'key'],
        ['blobs', 'key'],
        ['sidechains', 'agentId'],
        ['agentMetadata', 'agentId'],
        ['attachments', 'id'],
        ['aiRequestLogs', 'id'],
      ];
      for (const [storeName, keyPath] of stores) {
        db.createObjectStore(storeName, { keyPath });
      }
      sessions.put(session);
    };
    request.onsuccess = () => {
      request.result.close();
      resolve();
    };
  });
}

async function deleteIndexedDatabase(name: string): Promise<void> {
  await new Promise<void>((resolve, reject) => {
    const request = indexedDB.deleteDatabase(name);
    request.onerror = () => reject(request.error);
    request.onsuccess = () => resolve();
    request.onblocked = () => resolve();
  });
}
