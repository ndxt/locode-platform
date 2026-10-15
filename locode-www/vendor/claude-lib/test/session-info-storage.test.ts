import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createClaudeCodeAgentRuntime, type RuntimeMessage } from '../packages/core/src/browser.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import { ClaudeWebDatabase } from '@local/claude-code-agent-web';
import { createIndexedDbStorageAdapter } from '../packages/web/src/storage.js';
import { createLocodeRuntimeHost } from '../packages/locode-bridge/src/runtimeHost.js';
import {
  ScriptedBrowserModel,
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
} from './browserHarness.js';

const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  for (const db of databases.splice(0)) {
    db.close();
    await db.delete();
  }
});

function createDb(name = `session-info-fixture-${crypto.randomUUID()}`) {
  const db = new ClaudeWebDatabase(name);
  databases.push(db);
  return db;
}

function fixtureMessages(extra = false): RuntimeMessage[] {
  return [
    { id: 'fixture-user', role: 'user', content: 'Fixture request.' },
    {
      id: 'fixture-tool',
      role: 'tool',
      content: 'Fixture tool failed.',
      metadata: { isError: true, data: new Error('Fixture diagnostic.') },
    },
    ...(extra
      ? [{ id: 'fixture-next', role: 'user' as const, content: 'Checkpoint continuation.' }]
      : []),
  ];
}

function expectError(messages: unknown[]) {
  const error = (messages as RuntimeMessage[]).find(
    (message) => message.role === 'tool' && message.metadata?.data instanceof Error,
  )?.metadata?.data;
  expect(error).toBeInstanceOf(Error);
  expect((error as Error).message).toBe('Fixture diagnostic.');
  expect((error as Error).stack).toContain('Fixture diagnostic.');
}

describe('atomic session information updates', () => {
  it.each(['checkpoint-first', 'metadata-first'] as const)(
    'preserves complete messages, structured Error and latest metadata with %s serialization',
    async (order) => {
      const db = createDb();
      const storage = createIndexedDbStorageAdapter({ db });
      await storage.writeTranscript('fixture', fixtureMessages(), {
        userCode: 'fixture-owner',
        title: 'old',
      });
      const nativeGet = db.sessions.get.bind(db.sessions);
      const snapshots: Array<{ count: number; title: unknown }> = [];
      const get = vi.spyOn(db.sessions, 'get').mockImplementation((key) =>
        nativeGet(key).then((current) => {
          expect(ClaudeWebDatabase.currentTransaction?.mode).toBe('readwrite');
          snapshots.push({ count: current?.messageCount ?? 0, title: current?.metadata?.title });
          return current;
        }),
      );
      const checkpoint = () =>
        storage.writeTranscript('fixture', fixtureMessages(true), { checkpointSequence: 2 });
      const rename = () =>
        db.updateSessionInfo('fixture', {
          metadata: { title: 'manual latest', titleSource: 'manual' },
        });
      const first = ClaudeWebDatabase.ignoreTransaction(() =>
        order === 'checkpoint-first' ? checkpoint() : rename(),
      );
      const second = ClaudeWebDatabase.ignoreTransaction(() =>
        order === 'checkpoint-first' ? rename() : checkpoint(),
      );
      await Promise.all([first, second]);
      get.mockRestore();
      expect(snapshots.slice(0, 2)).toEqual(
        order === 'checkpoint-first'
          ? [
              { count: 2, title: 'old' },
              { count: 3, title: 'old' },
            ]
          : [
              { count: 2, title: 'old' },
              { count: 2, title: 'manual latest' },
            ],
      );
      const current = await db.sessions.get('fixture');
      expect(current?.messages.map((message) => (message as RuntimeMessage).id)).toEqual([
        'fixture-user',
        'fixture-tool',
        'fixture-next',
      ]);
      expect(current?.messageCount).toBe(3);
      expect(current?.metadata).toMatchObject({
        userCode: 'fixture-owner',
        title: 'manual latest',
        titleSource: 'manual',
        checkpointSequence: 2,
      });
      expectError(current!.messages);
    },
  );

  it('reads conditional patches from the latest metadata and does not recreate missing sessions', async () => {
    const db = createDb();
    const storage = createIndexedDbStorageAdapter({ db });
    await storage.writeTranscript('fixture', fixtureMessages(), {
      userCode: 'owner',
      titleSource: 'auto',
    });
    const stale = await db.sessions.get('fixture');
    await db.updateSessionInfo('fixture', {
      metadata: { title: 'manual', titleSource: 'manual', ownerFact: 'new' },
    });
    expect(stale?.metadata?.titleSource).toBe('auto');
    expect(
      await db.updateSessionInfo('fixture', (current) =>
        current.metadata?.titleSource === 'manual'
          ? undefined
          : { metadata: { title: 'late auto' } },
      ),
    ).toBe(false);
    expect(await db.updateSessionInfo('missing', { metadata: { title: 'must not create' } })).toBe(
      false,
    );
    expect(await db.sessions.get('missing')).toBeUndefined();
    expect((await db.sessions.get('fixture'))?.metadata).toMatchObject({
      title: 'manual',
      titleSource: 'manual',
      ownerFact: 'new',
      userCode: 'owner',
    });
    expectError((await db.sessions.get('fixture'))!.messages);
  });

  it.each(['claude', 'pi'] as const)(
    'keeps real %s session tool errors across rename, checkpoint and reconstruction without sending',
    async (engineId) => {
      const db = createDb();
      const storage = createIndexedDbStorageAdapter({ db });
      const workspace = createMemoryWorkspaceAdapter();
      let calls = 0;
      const model = new ScriptedBrowserModel(async () => {
        calls++;
        return browserStreamEvents(
          calls === 1
            ? [
                { type: 'message_start', messageId: 'fixture-assistant-tool' },
                {
                  type: 'tool_use_delta',
                  index: 0,
                  toolUseId: 'fixture-call',
                  name: 'Read',
                  inputDelta: '{}',
                },
                { type: 'message_stop', stopReason: 'tool_calls' },
              ]
            : [
                { type: 'message_start', messageId: 'fixture-assistant-done' },
                { type: 'text_delta', text: 'Fixture finished.' },
                { type: 'message_stop', stopReason: 'stop' },
              ],
        );
      });
      const options = {
        toolRegistry: {
          createTools: () => [
            {
              name: 'Read',
              description: 'Fixture only.',
              effects: { workspace: 'none' as const },
              inputSchema: { type: 'object', properties: {}, additionalProperties: false },
              async *execute() {
                yield* [];
                return {
                  content: 'Fixture failure.',
                  isError: true,
                  data: new Error('Fixture diagnostic.'),
                };
              },
            },
          ],
        },
        adapters: { model, workspace, permissions: browserAutoPermission(), storage },
      };
      const createRuntime =
        engineId === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;
      const runtime = await createRuntime(options);
      try {
        const session = await runtime.createSession({
          sessionId: 'fixture',
          cwd: workspace.cwd(),
          metadata: { userCode: 'owner' },
        });
        await collectBrowserEvents(session.send('Run fixture.'));
        const live = await session.getMessages();
        expectError(live);
        await session.dispose();
        await db.updateSessionInfo(session.id, {
          metadata: { title: 'Renamed', titleSource: 'manual' },
        });
        expectError(await storage.readTranscript(session.id));
        const resumed = await runtime.createSession({
          sessionId: session.id,
          cwd: workspace.cwd(),
          resume: true,
          metadata: { userCode: 'owner', locodeProjectId: 'fixture-project' },
        });
        const messages = await resumed.getMessages();
        expect(messages.map((message) => message.id)).toEqual(live.map((message) => message.id));
        expect(messages.map((message) => message.content)).toEqual(
          live.map((message) => message.content),
        );
        expectError(messages);
        expect(calls).toBe(2);
        await db.updateSessionInfo(session.id, {
          metadata: { title: 'Renamed after resume', titleSource: 'manual', independentFact: 7 },
        });
        await collectBrowserEvents(resumed.send('Next manual request.'));
        const checkpoint = await db.sessions.get(session.id);
        expect(checkpoint?.metadata).toMatchObject({
          userCode: 'owner',
          locodeProjectId: 'fixture-project',
          title: 'Renamed after resume',
          titleSource: 'manual',
          independentFact: 7,
        });
        expectError(checkpoint!.messages);
        expect(
          checkpoint?.messages
            .slice(0, live.length)
            .map((message) => (message as RuntimeMessage).id),
        ).toEqual(live.map((message) => message.id));
        expect(calls).toBe(3);
      } finally {
        await runtime.dispose();
      }
    },
  );

  it('preserves structured diagnostics when a real Locode host ensures an existing session', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ level: 'off', maxLevel: 'off' })),
    );
    const projectId = `session-info-${crypto.randomUUID()}`;
    const db = createDb(`claude-code-agent-locode-${projectId}`);
    const storage = createIndexedDbStorageAdapter({ db });
    const workspace = createMemoryWorkspaceAdapter();
    await storage.writeTranscript('fixture', fixtureMessages(), {
      locodeProjectId: projectId,
      userCode: 'owner',
      customCheckpoint: 5,
    });
    const host = await createLocodeRuntimeHost({
      projectId,
      workspace: workspace as never,
      sessionId: 'fixture',
      resume: true,
      traceLevel: 'off',
      locodeContext: { applicationId: projectId, topUnit: 'fixture', userCode: 'owner' },
    });
    try {
      expectError(await host.session.getMessages());
      expectError((await db.sessions.get('fixture'))!.messages);
      expect((await db.sessions.get('fixture'))?.metadata).toMatchObject({
        userCode: 'owner',
        customCheckpoint: 5,
      });
      expect(fetch).not.toHaveBeenCalledWith(expect.stringContaining('/model'), expect.anything());
    } finally {
      await host.dispose();
    }
  });

  it('rejects an owner changed after the initial restore check before ensuring session metadata', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ level: 'off', maxLevel: 'off' })),
    );
    const projectId = `session-info-${crypto.randomUUID()}`;
    const db = createDb(`claude-code-agent-locode-${projectId}`);
    await createIndexedDbStorageAdapter({ db }).writeTranscript('owned', fixtureMessages(), {
      userCode: 'owner',
    });
    const original = await db.sessions.get('owned');
    const nativeTransaction = ClaudeWebDatabase.prototype.transaction;
    let changed = false;
    const transaction = vi
      .spyOn(ClaudeWebDatabase.prototype, 'transaction')
      .mockImplementation(function (this: ClaudeWebDatabase, mode, ...args) {
        if (!changed && this.name === db.name && mode === 'rw' && args[0] === this.sessions) {
          changed = true;
          const write = ClaudeWebDatabase.ignoreTransaction(() =>
            nativeTransaction.call(db, 'rw', db.sessions, () =>
              db.sessions.put({ ...original!, metadata: { userCode: 'other-owner' } }),
            ),
          );
          return write.then(() => nativeTransaction.call(this, mode, ...args));
        }
        return nativeTransaction.call(this, mode, ...args);
      });
    await expect(
      createLocodeRuntimeHost({
        projectId,
        workspace: createMemoryWorkspaceAdapter() as never,
        sessionId: 'owned',
        resume: true,
        traceLevel: 'off',
        locodeContext: { applicationId: projectId, topUnit: 'fixture', userCode: 'owner' },
      }),
    ).rejects.toMatchObject({ code: 'LOCODE_SESSION_OWNER_UNAVAILABLE' });
    transaction.mockRestore();
    expect((await db.sessions.get('owned'))?.metadata?.userCode).toBe('other-owner');
    expectError((await db.sessions.get('owned'))!.messages);
  });

  it.each(['ensure-first', 'checkpoint-first'] as const)(
    'serializes first host initialization and concurrent checkpoint with %s order',
    async (order) => {
      vi.stubGlobal(
        'fetch',
        vi.fn(async () => Response.json({ level: 'off', maxLevel: 'off' })),
      );
      const projectId = `session-info-${crypto.randomUUID()}`;
      const db = createDb(`claude-code-agent-locode-${projectId}`);
      const storage = createIndexedDbStorageAdapter({ db });
      const workspace = createMemoryWorkspaceAdapter();
      let scheduled = false;
      let intercepted = false;
      let startSecond!: () => void;
      const nativeTransaction = ClaudeWebDatabase.prototype.transaction;
      const transaction = vi
        .spyOn(ClaudeWebDatabase.prototype, 'transaction')
        .mockImplementation(function (this: ClaudeWebDatabase, mode, ...args) {
          if (!intercepted && this.name === db.name && mode === 'rw' && args[0] === this.sessions) {
            intercepted = true;
            const nativeGet = this.sessions.get.bind(this.sessions);
            vi.spyOn(this.sessions, 'get').mockImplementationOnce((key) =>
              nativeGet(key).then((record) => {
                expect(ClaudeWebDatabase.currentTransaction?.mode).toBe('readwrite');
                if (key === 'fresh' && !record) {
                  scheduled = true;
                  // Queue the opposing writer without waiting for it inside the transaction.
                  startSecond();
                }
                return record;
              }),
            );
          }
          return nativeTransaction.call(this, mode, ...args);
        });
      const ensure = () =>
        createLocodeRuntimeHost({
          projectId,
          workspace: workspace as never,
          sessionId: 'fresh',
          resume: false,
          traceLevel: 'off',
          locodeContext: { applicationId: projectId, topUnit: 'fixture', userCode: 'owner' },
        });
      const save = () =>
        storage.writeTranscript('fresh', fixtureMessages(), {
          userCode: 'owner',
          checkpointSequence: 1,
        });
      let hostPromise: ReturnType<typeof ensure>, checkpoint: Promise<void>;
      if (order === 'ensure-first') {
        startSecond = () => {
          checkpoint = ClaudeWebDatabase.ignoreTransaction(save);
        };
        hostPromise = ClaudeWebDatabase.ignoreTransaction(ensure);
        await hostPromise;
      } else {
        startSecond = () => {
          hostPromise = ClaudeWebDatabase.ignoreTransaction(ensure);
        };
        checkpoint = ClaudeWebDatabase.ignoreTransaction(save);
        await checkpoint;
      }
      expect(scheduled).toBe(true);
      const [host] = await Promise.all([hostPromise, checkpoint]);
      transaction.mockRestore();
      try {
        const current = await db.sessions.get('fresh');
        expect(current?.messages).toHaveLength(2);
        expect(current?.metadata).toMatchObject({
          userCode: 'owner',
          checkpointSequence: 1,
          locodeProjectId: projectId,
        });
        expectError(current!.messages);
      } finally {
        await host.dispose();
      }
    },
  );
});
