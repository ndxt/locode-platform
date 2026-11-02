import { expect, it } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createClaudeCodeAgentRuntime } from '../packages/core/src/runtime/createRuntime.js';
import { createPiAgentRuntime } from '../../../packages/agent-pi/src/index.js';
import { createTodoWriteTool } from '../packages/core/src/tools/todo/createTodoWriteTool.js';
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
    const reads: string[] = [];
    const readMetadata = storage.readAgentMetadata.bind(storage);
    storage.readAgentMetadata = async (id) => {
      reads.push(id);
      return readMetadata(id);
    };
    const writeMetadata = storage.writeAgentMetadata.bind(storage);
    storage.writeAgentMetadata = async (id, value, owner) => {
      writes.push(id);
      await writeMetadata(id, value, owner);
    };
    const workspace = createMemoryWorkspaceAdapter();
    let inspect = false;
    const model = new ScriptedBrowserModel(async () => {
      if (inspect) {
        inspect = false;
        return browserStreamEvents([
          {
            type: 'tool_use_delta',
            index: 0,
            toolUseId: 'inspect-ledger',
            name: 'TodoWrite',
            inputDelta: JSON.stringify({ inspect: 'a.json' }),
          },
          { type: 'message_stop', stopReason: 'tool_calls' },
        ]);
      }
      return browserStreamEvents([
        { type: 'text_delta', text: 'Ordinary chat remains available.' },
        { type: 'message_stop', stopReason: 'stop' },
      ]);
    });
    const createRuntime = engine === 'claude' ? createClaudeCodeAgentRuntime : createPiAgentRuntime;
    const runtime = await createRuntime({
      adapters: { storage, workspace, model, permissions: browserAutoPermission() },
      toolRegistry: { createTools: () => [createTodoWriteTool()] },
    });
    try {
      const damaged = await runtime.createSession({
        sessionId,
        cwd: workspace.cwd(),
        resume: true,
      });
      expect(model.requests).toHaveLength(0);
      expect(reads).not.toContain(key);
      expect(writes).not.toContain(key);
      expect(await readMetadata(key)).toStrictEqual(original);

      const ordinary = await collectBrowserEvents(damaged.send('Continue ordinary chat only.'));
      expect(ordinary.findLast((event) => event.type === 'result')).toMatchObject({
        isError: false,
      });
      expect(model.requests).toHaveLength(1);
      expect(reads).not.toContain(key);
      expect(writes).not.toContain(key);
      expect(await readMetadata(key)).toStrictEqual(original);

      inspect = true;
      const failedRead = await collectBrowserEvents(
        damaged.send('Inspect the retained a.json record.'),
      );
      const rejected = failedRead.find((event) => event.type === 'tool_result');
      expect(rejected).toMatchObject({ isError: true });
      expect(rejected?.type === 'tool_result' && rejected.result).toMatch(
        /Cannot read batch progress:.*(?:batch checkpoint|dependency)/i,
      );
      expect(reads.filter((id) => id === key)).toHaveLength(1);
      expect(writes).not.toContain(key);
      expect(await readMetadata(key)).toStrictEqual(original);

      const unrelated = await runtime.createSession({
        sessionId: 'unrelated-' + engine,
        cwd: workspace.cwd(),
      });
      const events = await collectBrowserEvents(
        unrelated.send('Explain a term without executing work.'),
      );
      expect(events.findLast((event) => event.type === 'result')).toMatchObject({ isError: false });
      expect(model.requests).toHaveLength(4);
      expect(reads.filter((id) => id === key)).toHaveLength(1);
      expect(writes).not.toContain(key);
      expect(await readMetadata(key)).toStrictEqual(original);

      // Simulate the caller restoring a known valid backup, not automatic runtime repair.
      await writeMetadata(key, structuredClone(valid), sessionId);
      const restored = await runtime.createSession({
        sessionId,
        cwd: workspace.cwd(),
        resume: true,
      });
      inspect = true;
      const resumed = await collectBrowserEvents(
        restored.send('Inspect the repaired a.json record.'),
      );
      expect(resumed.findLast((event) => event.type === 'result')).toMatchObject({
        isError: false,
      });
      const readback = resumed.find((event) => event.type === 'tool_result');
      expect(readback?.isError).not.toBe(true);
      expect(readback?.type === 'tool_result' && readback.result).toStrictEqual(
        valid.batch.items[0],
      );
      expect(model.requests).toHaveLength(6);
      expect(reads.filter((id) => id === key)).toHaveLength(2);
      expect(writes).not.toContain(key);
      expect((await readMetadata(key))?.batch).toStrictEqual(valid.batch);
    } finally {
      await runtime.dispose();
    }
  },
);
