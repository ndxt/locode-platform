import { describe, expect, it, vi } from 'vitest';
import type { RuntimeAttachment } from '@local/claude-code-agent-runtime/browser';
import type { WebAttachmentRecord } from '../packages/web/src/index.js';
import {
  filterKnownExistingWorkspaceAttachments,
  filterWorkspaceAttachmentHistory,
  getWorkspaceAttachmentPath,
  pruneMissingWorkspaceAttachments,
  pruneWorkspaceAttachmentsForDeletedPath,
} from '../packages/locode-bridge/src/workspaceAttachmentPruning.js';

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
  it('removes current workspace attachments when the deleted path matches', () => {
    const kept = workspaceAttachment('/workspace/keep.api.json');
    const removed = workspaceAttachment('/workspace/delete.api.json');

    const result = pruneWorkspaceAttachmentsForDeletedPath(
      [kept, removed, uploadedAttachment],
      '/delete.api.json',
    );

    expect(result.attachments).toEqual([kept, uploadedAttachment]);
    expect(result.removed).toEqual([removed]);
  });

  it('removes child workspace attachments when a directory is deleted', () => {
    const kept = workspaceAttachment('/workspace/other/list.api.json');
    const removed = workspaceAttachment('/workspace/apis/list.api.json');

    const result = pruneWorkspaceAttachmentsForDeletedPath([kept, removed], '/workspace/apis');

    expect(result.attachments).toEqual([kept]);
    expect(result.removed).toEqual([removed]);
  });

  it('keeps uploaded attachments and existing workspace attachments', async () => {
    const existing = workspaceAttachment('/workspace/src/app.ts');
    const missing = workspaceAttachment('/workspace/src/missing.ts');
    const stat = vi.fn(async (path: string) => ({
      exists: path === '/workspace/src/app.ts',
      isFile: path === '/workspace/src/app.ts',
      isDirectory: false,
      size: 0,
    }));

    const result = await pruneMissingWorkspaceAttachments(
      [existing, missing, uploadedAttachment],
      [{ name: 'app.ts', path: '/workspace/src/app.ts', isFile: true, isDirectory: false }],
      { stat },
    );

    expect(result.attachments).toEqual([existing, uploadedAttachment]);
    expect(result.removed).toEqual([missing]);
    expect(stat).toHaveBeenCalledWith('/workspace/src/missing.ts');
  });

  it('filters known-missing current attachments from @ suggestions', () => {
    const existing = workspaceAttachment('/workspace/src/app.ts');
    const missing = workspaceAttachment('/workspace/src/missing.ts');

    expect(
      filterKnownExistingWorkspaceAttachments(
        [existing, missing, uploadedAttachment],
        [{ name: 'app.ts', path: '/workspace/src/app.ts', isFile: true, isDirectory: false }],
      ),
    ).toEqual([existing, uploadedAttachment]);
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
    expect(getWorkspaceAttachmentPath(workspaceAttachment('/src/app.ts'))).toBe(
      '/workspace/src/app.ts',
    );
    expect(
      getWorkspaceAttachmentPath({
        type: 'file',
        uri: '/workspace/src/app.ts',
        metadata: { source: 'workspace' },
      }),
    ).toBe('/workspace/src/app.ts');
  });
});
