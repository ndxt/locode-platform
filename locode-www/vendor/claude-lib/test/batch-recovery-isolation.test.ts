import { expect, it } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import {
  browserAutoPermission,
  browserStreamEvents,
  collectBrowserEvents,
  createMemoryWorkspaceAdapter,
  ScriptedBrowserModel,
} from './browserHarness.js';

const valid = {
  version: 1,
  batch: {
    id: 'original',
    objective: 'Retain the registered work',
    scopes: [{ id: 'original', objective: 'Retain the registered work', targets: ['a.json'] }],
    items: [{ path: 'a.json', status: 'pending', checks: [] }],
  },
};

const corruptions = [
  { name: 'unsupported version', saved: { ...valid, version: 99 } },
  { name: 'missing scope', saved: { version: 1, batch: { ...valid.batch, scopes: [] } } },
  {
    name: 'dependency cycle',
    saved: {
      version: 1,
      batch: {
        ...valid.batch,
        scopes: [{ ...valid.batch.scopes[0], targets: ['a.json', 'b.json'] }],
        items: [
          { path: 'a.json', status: 'pending', checks: [], dependencies: ['b.json'] },
          { path: 'b.json', status: 'pending', checks: [], dependencies: ['a.json'] },
        ],
      },
    },
  },
];

it.each(
  (['claude', 'pi'] as const).flatMap((engine) =>
    corruptions.map((corruption) => ({ engine, ...corruption })),
  ),
)(
  '$engine preserves a $name ledger, isolates other sessions and allows a repaired restore',
  async ({ engine, saved }) => {
    const storage = createMemoryStorageAdapter();
    const sessionId = 'damaged-' + engine;
    const key = 'batch-progress-' + sessionId;
    const original = structuredClone(saved);
    await storage.writeAgentMetadata(key, structuredClone(saved), sessionId);
    const writes: string[] = [];
    const writeMetadata = storage.writeAgentMetadata.bind(storage);
    storage.writeAgentMetadata = async (id, value, owner) => {
      writes.push(id);
      await writeMetadata(id, value, owner);
    };
    const workspace = createMemoryWorkspaceAdapter();
    const model = new ScriptedBrowserModel(async () =>
      browserStreamEvents([
        { type: 'text_delta', text: 'Ordinary chat remains available.' },
        { type: 'message_stop', stopReason: 'stop' },
      ]),
    );
    const createRuntime = engine === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;
    const runtime = await createRuntime({
      adapters: { storage, workspace, model, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [] },
    });
    try {
      await expect(
        runtime.createSession({ sessionId, cwd: workspace.cwd(), resume: true }),
      ).rejects.toThrow(/batch checkpoint|dependency/i);
      expect(model.requests).toHaveLength(0);
      expect(writes).not.toContain(key);
      expect(await storage.readAgentMetadata(key)).toStrictEqual(original);

      const unrelated = await runtime.createSession({
        sessionId: 'unrelated-' + engine,
        cwd: workspace.cwd(),
      });
      const events = await collectBrowserEvents(
        unrelated.send('Explain a term without executing work.'),
      );
      expect(events.findLast((event) => event.type === 'result')).toMatchObject({ isError: false });
      expect(model.requests).toHaveLength(1);
      expect(writes).not.toContain(key);
      expect(await storage.readAgentMetadata(key)).toStrictEqual(original);

      // Simulate the caller restoring a known valid backup, not automatic runtime repair.
      await writeMetadata(key, structuredClone(valid), sessionId);
      const restored = await runtime.createSession({
        sessionId,
        cwd: workspace.cwd(),
        resume: true,
      });
      const resumed = await collectBrowserEvents(restored.send('Continue ordinary chat only.'));
      expect(resumed.findLast((event) => event.type === 'result')).toMatchObject({
        isError: false,
      });
      expect(model.requests).toHaveLength(2);
      expect((await storage.readAgentMetadata(key))?.batch).toStrictEqual(valid.batch);
    } finally {
      await runtime.dispose();
    }
  },
);
