import 'fake-indexeddb/auto';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  filterLocodeUserSessions,
  resolveLocodeSessionResearchOwner,
} from '../packages/locode-bridge/src/locodeSessionOwner.js';
import { artifactDiffDigest } from '../packages/locode-mcp/src/artifactDiff.js';
import { createLocodeRuntimeHost } from '../packages/locode-bridge/src/runtimeHost.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbStorageAdapter } from '../packages/web/src/storage.js';
import { createIndexedDbAttachmentServiceFactory } from '../packages/web/src/attachments.js';
import { createMemoryWorkspaceAdapter } from './browserHarness.js';

const databases: ClaudeWebDatabase[] = [];
afterEach(async () => {
  vi.unstubAllGlobals();
  for (const db of databases.splice(0)) await db.delete();
});

describe('Locode session research ownership', () => {
  it('binds a new host session to the same stable native user fingerprint', async () => {
    expect(await resolveLocodeSessionResearchOwner('developer', undefined)).toBe(
      await artifactDiffDigest({ userCode: 'developer' }),
    );
    expect(await resolveLocodeSessionResearchOwner('anonymous', undefined)).toBeUndefined();
  });
  it('refuses unknown historical ownership before restoring any transcript or generic attachments', async () => {
    for (const previous of [{}, { metadata: { title: 'old' } }])
      await expect(resolveLocodeSessionResearchOwner('developer', previous)).rejects.toMatchObject({
        code: 'LOCODE_SESSION_OWNER_UNAVAILABLE',
      });
  });
  it('uses persisted native user facts and rejects a different or missing authenticated user', async () => {
    const previous = { metadata: { userCode: 'developer' } };
    expect(await resolveLocodeSessionResearchOwner('developer', previous)).toBe(
      await artifactDiffDigest({ userCode: 'developer' }),
    );
    for (const userCode of ['another-developer', 'anonymous', undefined])
      await expect(resolveLocodeSessionResearchOwner(userCode, previous)).rejects.toMatchObject({
        code: 'LOCODE_SESSION_OWNER_UNAVAILABLE',
      });
  });
  it('rejects corrupt or inconsistent stored identity rather than silently replacing it', async () => {
    for (const metadata of [
      { userCode: 'anonymous' },
      { userCode: ' developer ' },
      { researchOwnerFingerprint: 'invalid' },
      {
        userCode: 'another-developer',
        researchOwnerFingerprint: await artifactDiffDigest({ userCode: 'developer' }),
      },
    ])
      await expect(
        resolveLocodeSessionResearchOwner('developer', { metadata }),
      ).rejects.toMatchObject({
        code: 'LOCODE_SESSION_OWNER_UNAVAILABLE',
      });
  });
  it('rejects restored sessions belonging to another owner before loading history', async () => {
    const fingerprint = await resolveLocodeSessionResearchOwner('developer', undefined);
    const previous = { metadata: { researchOwnerFingerprint: fingerprint } };
    expect(await resolveLocodeSessionResearchOwner('developer', previous)).toBe(fingerprint);
    await expect(
      resolveLocodeSessionResearchOwner('another-developer', previous),
    ).rejects.toMatchObject({
      code: 'LOCODE_SESSION_OWNER_UNAVAILABLE',
    });
    await expect(resolveLocodeSessionResearchOwner(undefined, previous)).rejects.toMatchObject({
      code: 'LOCODE_SESSION_OWNER_UNAVAILABLE',
    });
  });

  it('blocks real same-session history and generic ReadAttachment restoration before caller metadata can claim it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ level: 'off', maxLevel: 'off' })),
    );
    for (const persistedOwner of [undefined, 'other-user']) {
      const projectId = `owner-${crypto.randomUUID()}`;
      const db = new ClaudeWebDatabase(`claude-code-agent-locode-${projectId}`);
      databases.push(db);
      const storage = createIndexedDbStorageAdapter({ db });
      const workspace = createMemoryWorkspaceAdapter();
      await storage.writeTranscript(
        'old-session',
        [{ id: 'private-user-message', role: 'user', content: 'PRIVATE old conversation' }],
        {
          locodeProjectId: projectId,
          ...(persistedOwner ? { userCode: persistedOwner } : {}),
        },
      );
      const service = await createIndexedDbAttachmentServiceFactory({ db })({
        sessionId: 'old-session',
        cwd: workspace.cwd(),
        currentDirectory: workspace.cwd(),
        workspace,
      });
      const prepared = await service.prepare('', [
        {
          type: 'document',
          name: 'private.txt',
          data: new TextEncoder().encode('PRIVATE old attachment'),
        },
      ]);
      // This is the actual generic attachment path that only checks session membership.
      expect((await service.readText(prepared.records[0]!.id)).content).toBe(
        'PRIVATE old attachment',
      );
      const readAfterRestore = vi.fn(async () => {
        await storage.readTranscript('old-session');
        await service.readText(prepared.records[0]!.id);
      });
      await expect(
        createLocodeRuntimeHost({
          projectId,
          workspace: workspace as never,
          sessionId: 'old-session',
          resume: true,
          traceLevel: 'off',
          locodeContext: { applicationId: projectId, topUnit: 'tenant', userCode: 'current-user' },
          metadata: {
            userCode: 'current-user',
            researchOwnerFingerprint: await artifactDiffDigest({ userCode: 'current-user' }),
          },
        }).then(async (host) => {
          try {
            await readAfterRestore();
          } finally {
            await host.dispose();
          }
        }),
      ).rejects.toMatchObject({ code: 'LOCODE_SESSION_OWNER_UNAVAILABLE' });
      expect(readAfterRestore).not.toHaveBeenCalled();
      expect((await storage.readTranscript('old-session'))[0]?.content).toBe(
        'PRIVATE old conversation',
      );
      expect((await db.sessions.get('old-session'))?.metadata?.userCode).toBe(persistedOwner);
      expect((await service.readText(prepared.records[0]!.id)).content).toBe(
        'PRIVATE old attachment',
      );
      // A fresh session remains usable, and native identity wins over caller metadata.
      const host = await createLocodeRuntimeHost({
        projectId,
        workspace: workspace as never,
        sessionId: 'fresh-session',
        resume: false,
        traceLevel: 'off',
        locodeContext: { applicationId: projectId, topUnit: 'tenant', userCode: 'current-user' },
        metadata: { userCode: 'other-user' },
      });
      try {
        expect((await db.sessions.get('fresh-session'))?.metadata?.userCode).toBe('current-user');
        expect(await storage.readTranscript('fresh-session')).toEqual([]);
      } finally {
        await host.dispose();
      }
    }
  });

  it('filters saved titles and counts using the same authenticated restore rule', async () => {
    const records = [
      { metadata: { title: 'own historical title', userCode: 'developer' } },
      {
        metadata: {
          title: 'own bound title',
          researchOwnerFingerprint: await artifactDiffDigest({ userCode: 'developer' }),
        },
      },
      { metadata: { title: 'foreign title', userCode: 'other-user' } },
      { metadata: { title: 'unknown title' } },
      {
        metadata: {
          title: 'inconsistent title',
          userCode: 'other-user',
          researchOwnerFingerprint: await artifactDiffDigest({ userCode: 'developer' }),
        },
      },
    ];
    expect(await filterLocodeUserSessions('developer', records)).toEqual(records.slice(0, 2));
    expect(await filterLocodeUserSessions(undefined, records)).toEqual([]);
    expect(records).toHaveLength(5);
  });

  it('restores a confirmed same-user historical session and keeps its generic attachment available', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => Response.json({ level: 'off', maxLevel: 'off' })),
    );
    const projectId = `owner-${crypto.randomUUID()}`;
    const db = new ClaudeWebDatabase(`claude-code-agent-locode-${projectId}`);
    databases.push(db);
    const storage = createIndexedDbStorageAdapter({ db });
    const workspace = createMemoryWorkspaceAdapter();
    await storage.writeTranscript(
      'owned-session',
      [{ id: 'owned-message', role: 'user', content: 'Own conversation' }],
      {
        locodeProjectId: projectId,
        userCode: 'developer',
      },
    );
    const attachments = await createIndexedDbAttachmentServiceFactory({ db })({
      sessionId: 'owned-session',
      cwd: workspace.cwd(),
      currentDirectory: workspace.cwd(),
      workspace,
    });
    const prepared = await attachments.prepare('', [
      { type: 'document', name: 'own.txt', data: new TextEncoder().encode('Own material') },
    ]);
    const host = await createLocodeRuntimeHost({
      projectId,
      workspace: workspace as never,
      sessionId: 'owned-session',
      resume: true,
      traceLevel: 'off',
      locodeContext: { applicationId: projectId, topUnit: 'tenant', userCode: 'developer' },
    });
    try {
      expect((await host.session.getMessages())[0]?.content).toBe('Own conversation');
      expect((await attachments.readText(prepared.records[0]!.id)).content).toBe('Own material');
      expect((await db.sessions.get('owned-session'))?.metadata?.researchOwnerFingerprint).toBe(
        await artifactDiffDigest({ userCode: 'developer' }),
      );
    } finally {
      await host.dispose();
    }
  });
});
