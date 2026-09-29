import { describe, expect, it } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { ClaudeCodeRuntime } from '../packages/core/src/runtime/ClaudeCodeRuntime.js';
import { createMemoryWorkspaceAdapter, ScriptedBrowserModel } from './browserHarness.js';
import {
  batchCheckpointKey,
  persistBatch,
  restoreBatch,
  type BatchProgress,
} from '../packages/core/src/runtime/batchProgress.js';

const sessionId = 'checkpoint-integrity';
const key = batchCheckpointKey(sessionId);
function checkpoint(): BatchProgress {
  return {
    id: 'phase-2',
    objective: 'Verify the remaining scope',
    scopes: [
      { id: 'phase-1', objective: 'Initial scope', targets: ['a.json'] },
      { id: 'phase-2', objective: 'Verify the remaining scope', targets: ['a.json', 'b.json'] },
    ],
    items: [
      {
        path: 'a.json',
        status: 'in_progress',
        checks: [{ pointer: '/required', equals: true }],
        expected: { id: 'stable-a', required: true },
        verification: {
          saved: false,
          valid: false,
          checksPassed: false,
          readback: 'unknown',
          checkedAt: 123,
          details: ['Save outcome is uncertain; read before retrying'],
        },
        checkRevisions: [
          {
            at: 122,
            reason: 'Confirmed field name',
            previous: { pointer: '/requried', equals: true },
            replacement: { pointer: '/required', equals: true },
          },
        ],
      },
      { path: 'b.json', status: 'blocked', checks: [], blocker: 'Awaiting business decision' },
    ],
  };
}

describe('checkpoint scope integrity', () => {
  it('restores all phases and shared targets without dropping intent, audit or uncertainty', async () => {
    const storage = createMemoryStorageAdapter();
    const batch = checkpoint();
    await persistBatch(storage, sessionId, batch);
    const restored = await restoreBatch(storage, sessionId);
    expect(restored).toEqual(batch);
    batch.scopes[0]!.targets.push('unsaved.json');
    restored!.items[0]!.checks.length = 0;
    expect(await restoreBatch(storage, sessionId)).toEqual(checkpoint());
  });

  const invalid: Array<[string, (batch: BatchProgress) => unknown]> = [
    ['old unscoped format', ({ scopes: _scopes, ...batch }) => batch],
    ['empty scopes', (batch) => ({ ...batch, scopes: [] })],
    ['missing phase', (batch) => ({ ...batch, id: 'absent' })],
    ['different active objective', (batch) => ({ ...batch, objective: 'Changed' })],
    ['duplicate phase ID', (batch) => ({ ...batch, scopes: [...batch.scopes, batch.scopes[0]] })],
    ['duplicate item', (batch) => ({ ...batch, items: [...batch.items, batch.items[0]] })],
    [
      'unscoped item',
      (batch) => ({
        ...batch,
        items: [...batch.items, { path: 'c.json', status: 'pending', checks: [] }],
      }),
    ],
    ['missing target item', (batch) => ({ ...batch, items: batch.items.slice(0, 1) })],
    [
      'duplicate phase target',
      (batch) => ({
        ...batch,
        scopes: [{ ...batch.scopes[0], targets: ['a.json', 'a.json'] }, batch.scopes[1]],
      }),
    ],
    [
      'empty phase',
      (batch) => ({ ...batch, scopes: [{ ...batch.scopes[0], targets: [] }, batch.scopes[1]] }),
    ],
    [
      'non-string target',
      (batch) => ({ ...batch, scopes: [{ ...batch.scopes[0], targets: [1] }, batch.scopes[1]] }),
    ],
    [
      'invalid item status',
      (batch) => ({ ...batch, items: [{ ...batch.items[0], status: 'done' }, batch.items[1]] }),
    ],
    [
      'missing checks',
      (batch) => ({ ...batch, items: [{ ...batch.items[0], checks: null }, batch.items[1]] }),
    ],
  ];
  it.each(invalid)(
    'refuses %s without overwriting or resetting its checkpoint',
    async (_name, corrupt) => {
      const storage = createMemoryStorageAdapter();
      const saved = { version: 1, batch: corrupt(checkpoint()) };
      await storage.writeAgentMetadata(key, saved, sessionId);
      await expect(restoreBatch(storage, sessionId)).rejects.toThrow('Invalid batch checkpoint');
      expect(await storage.readAgentMetadata(key)).toEqual(saved);
    },
  );

  it('refuses inconsistent persistence before replacing a valid checkpoint', async () => {
    const storage = createMemoryStorageAdapter();
    const batch = checkpoint();
    await persistBatch(storage, sessionId, batch);
    batch.scopes.pop();
    await expect(persistBatch(storage, sessionId, batch)).rejects.toThrow(
      'Invalid batch checkpoint',
    );
    expect(await restoreBatch(storage, sessionId)).toEqual(checkpoint());
  });

  it('refuses Max session resume before any model or tool work on incomplete scopes', async () => {
    const storage = createMemoryStorageAdapter();
    const batch = checkpoint();
    batch.scopes.pop();
    const saved = { version: 1, batch };
    await storage.writeAgentMetadata(key, saved, sessionId);
    const model = new ScriptedBrowserModel(async () => {
      throw new Error('Must not invoke model');
    });
    const workspace = createMemoryWorkspaceAdapter();
    const runtime = new ClaudeCodeRuntime({ adapters: { storage, model, workspace } });
    await expect(
      runtime.createSession({ sessionId, cwd: workspace.cwd(), resume: true }),
    ).rejects.toThrow('Invalid batch checkpoint');
    expect(model.requests).toHaveLength(0);
    expect(await storage.readAgentMetadata(key)).toEqual(saved);
  });
});
