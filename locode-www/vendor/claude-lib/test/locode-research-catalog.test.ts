import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createMemoryStorageAdapter } from '../packages/core/src/adapters/memoryStorage.js';
import { createLocalStorageAdapter } from '../packages/node/src/adapters/storage.js';
import { NodeResearchSourceService } from '../packages/node/src/runtime/researchSources.js';
import type { ResearchSourceScope } from '../packages/core/src/runtime/researchSources.js';

const scope = {
  applicationId: 'app-a',
  topUnit: 'tenant-a',
  sessionId: 'session-a',
  ownerFingerprint: 'a'.repeat(64),
};
const key = (identity: ResearchSourceScope) =>
  `locode-research-sources-${createHash('sha256').update(JSON.stringify(identity)).digest('hex')}`;

describe('durable research sources in existing host storage', () => {
  it('recovers sourceId, content, hash and page cursor using a reconstructed native storage adapter', async () => {
    const root = await mkdtemp(join(tmpdir(), 'research-catalog-'));
    try {
      const first = new NodeResearchSourceService({
        scope,
        storage: createLocalStorageAdapter({ rootDir: root }),
        maxPageChars: 7,
      });
      const receipt = await first.extract({ kind: 'text', text: 'Complete\r\nsource😀 material' });
      const page = await first.read({ sourceId: receipt.sourceId });
      const restored = new NodeResearchSourceService({
        scope,
        storage: createLocalStorageAdapter({ rootDir: root }),
        maxPageChars: 7,
      });
      const next = await restored.read({
        sourceId: receipt.sourceId,
        cursor: page.nextCursor,
        expectedHash: receipt.contentHash,
      });
      expect(next.startOffset).toBe(page.endOffset);
      expect(next.contentHash).toBe(receipt.contentHash);
      expect(next.content).toBe('e\nsourc');
      await expect(
        restored.read({ sourceId: receipt.sourceId, expectedHash: 'different' }),
      ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_CHANGED' });
    } finally {
      expect(resolve(root).startsWith(`${resolve(tmpdir())}${sep}`)).toBe(true);
      expect(basename(root).startsWith('research-catalog-')).toBe(true);
      await rm(root, { recursive: true, force: true });
    }
  });

  it('requires exact native app, tenant and session even when another sourceId is supplied directly', async () => {
    const storage = createMemoryStorageAdapter();
    const receipt = await new NodeResearchSourceService({ scope, storage }).extract({
      kind: 'text',
      text: 'Private source',
    });
    for (const identity of [
      { ...scope, applicationId: 'app-b' },
      { ...scope, topUnit: 'tenant-b' },
      { ...scope, sessionId: 'session-b' },
      { ...scope, ownerFingerprint: 'b'.repeat(64) },
    ]) {
      await expect(
        new NodeResearchSourceService({ scope: identity, storage }).read({
          sourceId: receipt.sourceId,
        }),
      ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_NOT_FOUND' });
    }
    const record = await storage.readAgentMetadata(key(scope));
    await storage.writeAgentMetadata(key({ ...scope, applicationId: 'app-b' }), record!);
    await expect(
      new NodeResearchSourceService({ scope: { ...scope, applicationId: 'app-b' }, storage }).read({
        sourceId: receipt.sourceId,
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_NOT_FOUND' });
  });

  it('rejects altered content, receipt or snapshot ownership without rewriting stored user data', async () => {
    for (const mutation of ['content', 'receipt', 'scope']) {
      const storage = createMemoryStorageAdapter();
      const receipt = await new NodeResearchSourceService({ scope, storage }).extract({
        kind: 'text',
        text: 'Original material',
      });
      const saved = structuredClone(await storage.readAgentMetadata(key(scope)))!;
      const snapshot = (saved.sources as Array<Record<string, unknown>>)[0]!;
      if (mutation === 'content') snapshot.content = 'Altered material';
      if (mutation === 'receipt')
        (snapshot.receipt as Record<string, unknown>).unexpectedPayload = 'not a citation';
      if (mutation === 'scope') snapshot.scope = { ...scope, topUnit: 'other' };
      await storage.writeAgentMetadata(key(scope), saved);
      const before = JSON.stringify(saved);
      const service = new NodeResearchSourceService({ scope, storage });
      await expect(service.read({ sourceId: receipt.sourceId })).rejects.toMatchObject({
        code: 'RESEARCH_SOURCE_CHANGED',
      });
      await expect(service.extract({ kind: 'text', text: 'New material' })).rejects.toMatchObject({
        code: 'RESEARCH_SOURCE_CHANGED',
      });
      expect(JSON.stringify(await storage.readAgentMetadata(key(scope)))).toBe(before);
    }
  });

  it('keeps count/character budgets across reconstruction and concurrent scoped instances', async () => {
    const storage = createMemoryStorageAdapter();
    const first = new NodeResearchSourceService({
      scope,
      storage,
      maxSources: 2,
      maxStoredChars: 4,
    });
    const second = new NodeResearchSourceService({
      scope,
      storage,
      maxSources: 2,
      maxStoredChars: 4,
    });
    const receipts = await Promise.all([
      first.extract({ kind: 'text', text: 'ab' }),
      second.extract({ kind: 'text', text: 'cd' }),
    ]);
    const restored = new NodeResearchSourceService({
      scope,
      storage,
      maxSources: 2,
      maxStoredChars: 4,
    });
    expect((await restored.read({ sourceId: receipts[0]!.sourceId })).content).toBe('ab');
    expect((await restored.read({ sourceId: receipts[1]!.sourceId })).content).toBe('cd');
    await expect(restored.extract({ kind: 'text', text: 'e' })).rejects.toMatchObject({
      code: 'RESEARCH_SOURCE_LIMIT',
    });
    await expect(
      new NodeResearchSourceService({ scope, storage, maxStoredChars: 3 }).read({
        sourceId: receipts[0]!.sourceId,
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_SOURCE_LIMIT' });
  });

  it('reports failed storage instead of returning a receipt backed only by volatile memory', async () => {
    let writes = 0;
    const readFailure = new NodeResearchSourceService({
      scope,
      storage: {
        async readAgentMetadata() {
          throw new Error('offline');
        },
        async writeAgentMetadata() {
          writes += 1;
        },
      },
    });
    await expect(readFailure.extract({ kind: 'text', text: 'material' })).rejects.toMatchObject({
      code: 'RESEARCH_STORAGE_FAILED',
    });
    expect(writes).toBe(0);
    const writeFailure = new NodeResearchSourceService({
      scope,
      storage: {
        async readAgentMetadata() {
          return undefined;
        },
        async writeAgentMetadata() {
          throw new Error('disk full');
        },
      },
    });
    await expect(writeFailure.extract({ kind: 'text', text: 'material' })).rejects.toMatchObject({
      code: 'RESEARCH_STORAGE_FAILED',
    });
    await expect(writeFailure.read({ sourceId: 'research_missing' })).rejects.toMatchObject({
      code: 'RESEARCH_SOURCE_NOT_FOUND',
    });
  });

  it('does not fabricate a browser attachment reader in Node', async () => {
    await expect(
      new NodeResearchSourceService({ scope }).extract({
        kind: 'attachment',
        attachmentId: 'selected-id',
      }),
    ).rejects.toMatchObject({ code: 'RESEARCH_FILE_UNAVAILABLE' });
  });
});
