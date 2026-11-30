import 'fake-indexeddb/auto';
import { describe, expect, it, vi } from 'vitest';
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser';
import type { WebAttachmentRecord } from '../packages/web/src/index.js';
import {
  filterKnownExistingWorkspaceAttachments,
  filterWorkspaceAttachmentHistory,
  getWorkspaceAttachmentPath,
  normalizeWorkspaceAttachment,
  normalizeWorkspaceAttachmentRecord,
  normalizeWorkspaceContextPath,
  pruneMissingWorkspaceAttachments,
  pruneWorkspaceAttachmentsForDeletedPath,
  textWithoutFileMentions,
} from '../packages/locode-bridge/src/workspaceAttachmentPruning.js';
import { listRuntimeAttachmentHistory } from '../packages/locode-bridge/src/runtimeHost.js';
import { ClaudeWebDatabase } from '../packages/web/src/database.js';
import { createIndexedDbAttachmentServiceFactory } from '../packages/web/src/attachments.js';
import { buildAtSuggestions } from '../packages/web-ui/src/chat/atSuggestions.js';

const workspaceAttachment = (path: string): RuntimeAttachment => ({
  type: 'file',
  name: path.split('/').at(-1),
  uri: path,
  metadata: {
    source: 'workspace',
    path,
  },
});

const uploadedAttachment: RuntimeAttachment = {
  type: 'document',
  name: 'upload.md',
  data: new Uint8Array([1, 2, 3]),
  metadata: {
    source: 'uploaded',
  },
};

describe('locode agent workspace attachment pruning', () => {
  it('separates actual path and upload mentions from the developer request', () => {
    const path = 'workspace/审批/不要检索领域知识 [草案].md';
    const upload = { ...uploadedAttachment, name: '检索领域知识 规则+.txt' };
    const typedPath = { name: '合法.md', path: '其他/合法.md', isFile: true, isDirectory: false };
    expect(
      textWithoutFileMentions(
        '@' + path + '，@' + upload.name + '；@其他/合法.md。请检索领域知识',
        [workspaceAttachment(path), upload],
        [typedPath],
      ).replace(/\s+/g, ''),
    ).toBe('，；。请检索领域知识');
    expect(textWithoutFileMentions('@其他/合法.md.bak', [], [typedPath])).toBe('@其他/合法.md.bak');
  });

  it('removes current workspace attachments when the deleted path matches', () => {
    const kept = workspaceAttachment('/workspace/keep.api.json');
    const removed = workspaceAttachment('/workspace/delete.api.json');

    const result = pruneWorkspaceAttachmentsForDeletedPath(
      [kept, removed, uploadedAttachment],
      '/delete.api.json',
    );

    expect(result.attachments).toEqual([workspaceAttachment('keep.api.json'), uploadedAttachment]);
    expect(result.removed).toEqual([removed]);
  });

  it('removes child workspace attachments when a directory is deleted', () => {
    const kept = workspaceAttachment('/workspace/other/list.api.json');
    const removed = workspaceAttachment('/workspace/apis/list.api.json');

    const result = pruneWorkspaceAttachmentsForDeletedPath([kept, removed], 'apis');

    expect(result.attachments).toEqual([workspaceAttachment('other/list.api.json')]);
    expect(result.removed).toEqual([removed]);
  });

  it('keeps uploaded attachments and existing workspace attachments', async () => {
    const existing = workspaceAttachment('/workspace/src/app.ts');
    const missing = workspaceAttachment('/workspace/src/missing.ts');
    const stat = vi.fn(async (path: string) => ({
      exists: path === 'src/app.ts',
      isFile: path === 'src/app.ts',
      isDirectory: false,
      size: 0,
    }));

    const result = await pruneMissingWorkspaceAttachments(
      [existing, missing, uploadedAttachment],
      [{ name: 'app.ts', path: 'src/app.ts', isFile: true, isDirectory: false }],
      { stat },
    );

    expect(result.attachments).toEqual([workspaceAttachment('src/app.ts'), uploadedAttachment]);
    expect(result.removed).toEqual([missing]);
    expect(stat).toHaveBeenCalledWith('src/missing.ts');
  });

  it('filters known-missing current attachments from @ suggestions', () => {
    const existing = workspaceAttachment('/workspace/src/app.ts');
    const missing = workspaceAttachment('/workspace/src/missing.ts');

    expect(
      filterKnownExistingWorkspaceAttachments(
        [existing, missing, uploadedAttachment],
        [{ name: 'app.ts', path: 'src/app.ts', isFile: true, isDirectory: false }],
      ),
    ).toEqual([workspaceAttachment('src/app.ts'), uploadedAttachment]);
  });

  it('filters workspace-backed history records that no longer exist', () => {
    const workspaceRecord = {
      id: 'att-workspace',
      sessionId: 'session-1',
      hash: 'hash-1',
      type: 'file',
      name: 'missing.api.json',
      mimeType: 'application/json',
      size: 1,
      createdAt: '2026-01-01T00:00:00.000Z',
      updatedAt: '2026-01-01T00:00:00.000Z',
      sourceUri: '/workspace/missing.api.json',
      blobPath: 'idb://attachments/att-workspace/blob',
      textChars: 2,
      textExtracted: true,
      sessions: ['session-1'],
      summary: '',
      text: '{}',
    } satisfies WebAttachmentRecord;
    const uploadedRecord = {
      ...workspaceRecord,
      id: 'att-uploaded',
      hash: 'hash-2',
      name: 'upload.md',
      sourceUri: undefined,
    } satisfies WebAttachmentRecord;

    expect(filterWorkspaceAttachmentHistory([workspaceRecord, uploadedRecord], [])).toEqual([
      uploadedRecord,
    ]);
  });

  it('normalizes workspace attachment paths from metadata and uri', () => {
    expect(getWorkspaceAttachmentPath(workspaceAttachment('/src/app.ts'))).toBe('src/app.ts');
    expect(
      getWorkspaceAttachmentPath({
        type: 'file',
        uri: '/workspace/src/app.ts',
        metadata: { source: 'workspace' },
      }),
    ).toBe('src/app.ts');
  });

  it('only migrates the old absolute mount in explicit workspace attachment data', () => {
    expect(
      normalizeWorkspaceAttachment(workspaceAttachment('/workspace/workspace/计划.md')),
    ).toEqual(workspaceAttachment('workspace/计划.md'));
    expect(normalizeWorkspaceAttachment(workspaceAttachment('workspace/计划.md'))).toEqual(
      workspaceAttachment('workspace/计划.md'),
    );
    expect(normalizeWorkspaceContextPath('/workspace/计划.md')).toBe('workspace/计划.md');
    expect(normalizeWorkspaceAttachment(uploadedAttachment)).toBe(uploadedAttachment);
    const external = { ...uploadedAttachment, uri: 'https://example.test/workspace/计划.md' };
    expect(normalizeWorkspaceAttachment(external)).toBe(external);
  });

  it.each([
    '/tmp/upload.md',
    'C:\\Users\\developer\\upload.md',
    'https://example.test/workspace/upload.md',
    'file:///tmp/upload.md',
    'data:text/plain,uploaded',
  ])('leaves a non-workspace attachment source unchanged: %s', async (sourceUri) => {
    const record = { id: 'upload', sourceUri } as WebAttachmentRecord;
    expect(normalizeWorkspaceAttachmentRecord(record)).toBe(record);
    expect(filterWorkspaceAttachmentHistory([record], [])).toEqual([record]);
    const attachment = { ...uploadedAttachment, uri: sourceUri };
    expect(getWorkspaceAttachmentPath(attachment)).toBeUndefined();
    expect(await pruneMissingWorkspaceAttachments([attachment], [])).toEqual({
      attachments: [attachment],
      removed: [],
    });
  });

  it('preserves a real workspace directory when pruning and deleting references', async () => {
    const attachment = workspaceAttachment('workspace/计划.md');
    const files = [
      { name: '计划.md', path: 'workspace/计划.md', isFile: true, isDirectory: false },
    ];
    const stat = vi.fn();
    expect(await pruneMissingWorkspaceAttachments([attachment], files, { stat })).toEqual({
      attachments: [attachment],
      removed: [],
    });
    expect(stat).not.toHaveBeenCalled();
    expect(pruneWorkspaceAttachmentsForDeletedPath([attachment], '计划.md').attachments).toEqual([
      attachment,
    ]);
    expect(pruneWorkspaceAttachmentsForDeletedPath([attachment], '/workspace').removed).toEqual([
      attachment,
    ]);
  });

  it('persists new @ references with exactly the relative path shown to the user', async () => {
    const db = new ClaudeWebDatabase(`attachment-relative-${crypto.randomUUID()}`);
    try {
      const path = '每日打卡/反馈.md';
      const suggestion = buildAtSuggestions({
        files: [{ name: '反馈.md', path, isFile: true, isDirectory: false }],
        attachments: [],
        query: '反馈',
      })[0];
      expect(suggestion.label).toBe(path);
      const readTextWithMetadata = vi.fn(async () => ({ exists: true, content: '# 问题' }));
      const service = createIndexedDbAttachmentServiceFactory({ db })({
        sessionId: 'session',
        cwd: '/workspace',
        currentDirectory: '/workspace',
        workspace: { readTextWithMetadata } as never,
      });
      await service.prepare('', [suggestion.attachment]);
      expect(readTextWithMetadata).toHaveBeenCalledWith(path);
      expect((await db.attachments.toArray())[0].sourceUri).toBe(path);
      expect(suggestion.attachment).toMatchObject({ uri: path, metadata: { path } });
    } finally {
      await db.delete();
    }
  });

  it('updates stored legacy source paths only for the authenticated current session', async () => {
    const db = new ClaudeWebDatabase(`attachment-migration-${crypto.randomUUID()}`);
    try {
      const service = createIndexedDbAttachmentServiceFactory({ db })({
        sessionId: 'session',
        cwd: '/workspace',
        currentDirectory: '/workspace',
        workspace: {
          readTextWithMetadata: async () => ({ exists: true, content: '# Legacy' }),
        } as never,
      });
      await service.prepare('', [workspaceAttachment('/workspace/workspace/计划.md')]);
      const original = (await db.attachments.toArray())[0];
      const duplicate = { ...original, id: 'duplicate' };
      await db.attachments.put(duplicate);
      const foreign = {
        ...original,
        id: 'foreign',
        hash: 'foreign-hash',
        sessions: ['another-session'],
      };
      await db.attachments.put(foreign);
      const sessionDb = {
        attachments: db.attachments,
        sessions: { get: async () => ({ metadata: { userCode: 'developer' } }) },
      };
      await expect(
        listRuntimeAttachmentHistory({
          userCode: 'another-developer',
          db: sessionDb,
          session: { id: 'session' },
        } as never),
      ).rejects.toMatchObject({ code: 'LOCODE_SESSION_OWNER_UNAVAILABLE' });
      expect((await db.attachments.get(original.id))?.sourceUri).toBe(
        '/workspace/workspace/计划.md',
      );
      const history = await listRuntimeAttachmentHistory({
        userCode: 'developer',
        db: sessionDb,
        session: { id: 'session' },
      } as never);
      expect(history).toHaveLength(1);
      expect(history[0].sourceUri).toBe('workspace/计划.md');
      const persisted = await db.attachments.get(original.id);
      expect(persisted?.sourceUri).toBe('workspace/计划.md');
      expect(persisted?.text).toBe(original.text);
      expect(persisted?.updatedAt).toBe(original.updatedAt);
      expect((await db.attachments.get('duplicate'))?.sourceUri).toBe('workspace/计划.md');
      expect((await db.attachments.get('foreign'))?.sourceUri).toBe('/workspace/workspace/计划.md');
      expect(normalizeWorkspaceAttachmentRecord(history[0])).toBe(history[0]);
    } finally {
      await db.delete();
    }
  });
});
