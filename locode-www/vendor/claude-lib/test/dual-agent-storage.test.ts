import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it } from 'vitest';
import { ClaudeWebDatabase, createIndexedDbStorageAdapter } from '../packages/web/src/index.js';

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

    await expect(db.deleteSessionTree('parent')).resolves.toEqual([
      'parent',
      'child',
      'grandchild',
    ]);
    expect(await db.sessions.toCollection().primaryKeys()).toEqual(['unrelated']);
    expect(await db.piSessionEntries.toCollection().primaryKeys()).toEqual(['unrelated-entry']);
    expect(await db.sidechains.count()).toBe(0);
    expect(await db.agentMetadata.count()).toBe(0);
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
