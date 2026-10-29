import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { IDBFactory, IDBKeyRange, IDBObjectStore, IDBRequest } from 'fake-indexeddb';
import type { FileContent, DocType } from './file-storage';
import { IndexedDBFileSystemAdapter } from './indexeddb-fs';

describe('IndexedDB workspace search', () => {
  const projectId = 'workspace-search';
  let adapter: IndexedDBFileSystemAdapter;

  beforeEach(() => {
    vi.stubGlobal('IDBRequest', IDBRequest);
    vi.stubGlobal('IDBKeyRange', IDBKeyRange);
    vi.stubGlobal('indexedDB', new IDBFactory());
    adapter = new IndexedDBFileSystemAdapter();
  });

  afterEach(() => {
    adapter.dispose();
    vi.unstubAllGlobals();
  });

  async function createFile(id: string, content: FileContent, docType: DocType = 'requirement') {
    return adapter.createFile(projectId, null, id, docType, content, { id });
  }

  async function useSearchIndex(
    action: (store: IDBObjectStore) => globalThis.IDBRequest,
    mode: IDBTransactionMode = 'readonly',
  ): Promise<unknown> {
    const database = await new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open(`shenbi-vfs-${projectId}`);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => reject(request.error);
    });
    try {
      return await new Promise<unknown>((resolve, reject) => {
        const transaction = database.transaction('fs_search_index', mode);
        const request = action(transaction.objectStore('fs_search_index'));
        transaction.oncomplete = () => resolve(request.result);
        transaction.onerror = () => reject(transaction.error);
        transaction.onabort = () => reject(transaction.error);
      });
    } finally {
      database.close();
    }
  }

  async function addUncachedFile(id: string) {
    await adapter.applyRemoteMetadataSnapshot(
      projectId,
      [
        {
          node: {
            id,
            name: id,
            type: 'file',
            docType: 'requirement',
            parentId: null,
            path: `/${id}.md`,
            createdAt: 1,
            updatedAt: 1,
          },
          state: {
            fileId: id,
            docType: 'requirement',
            remoteId: `remote-${id}`,
            status: 'clean',
            localRevision: 0,
            remoteNodeRevision: '1',
            remoteContentRevision: '1',
            updatedAt: 1,
          },
        },
      ],
      [],
      { mode: 'merge' },
    );
  }

  it('returns each literal occurrence with accurate positions and highlight offsets in path order', async () => {
    await createFile('z-file', 'needle');
    await createFile('a-file', '申请人\r\nNEEDLE needle');
    const result = await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' });
    expect(result).toEqual({
      matches: [
        {
          fileId: 'a-file',
          path: '/a-file.md',
          line: 2,
          column: 1,
          preview: 'NEEDLE needle',
          matchStart: 0,
          matchLength: 6,
        },
        {
          fileId: 'a-file',
          path: '/a-file.md',
          line: 2,
          column: 8,
          preview: 'NEEDLE needle',
          matchStart: 7,
          matchLength: 6,
        },
        {
          fileId: 'z-file',
          path: '/z-file.md',
          line: 1,
          column: 1,
          preview: 'needle',
          matchStart: 0,
          matchLength: 6,
        },
      ],
      complete: true,
      searchedFileCount: 2,
    });
  });

  it('applies both the file ID whitelist and type filter without reporting unrelated missing content', async () => {
    await createFile('page', { title: 'needle' }, 'page');
    await createFile('markdown', 'needle');
    await addUncachedFile('unavailable');
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'needle',
        fileIds: ['page', 'markdown'],
        docTypes: ['requirement'],
      }),
    ).toMatchObject({
      matches: [expect.objectContaining({ fileId: 'markdown' })],
      complete: true,
      searchedFileCount: 1,
    });
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'needle',
        fileIds: [],
      }),
    ).toEqual({ matches: [], complete: true, searchedFileCount: 0 });
  });

  it('searches the working copy instead of saved matches without persisting the override', async () => {
    await createFile('file', 'saved needle');
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'needle',
        workingContents: { file: 'changed content' },
      }),
    ).toEqual({ matches: [], complete: true, searchedFileCount: 1 });
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'changed',
        workingContents: { file: 'changed content' },
      }),
    ).toMatchObject({
      matches: [expect.objectContaining({ preview: 'changed content' })],
      complete: true,
    });
    expect(await adapter.readFile(projectId, 'file')).toBe('saved needle');
    expect(
      (await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' })).matches,
    ).toHaveLength(1);
  });

  it('treats an own empty-string working copy as authoritative and ignores inherited overrides', async () => {
    await createFile('file', 'saved needle');
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'needle',
        workingContents: { file: '' },
      }),
    ).toEqual({ matches: [], complete: true, searchedFileCount: 1 });
    const inherited = Object.create({ file: '' }) as Record<string, FileContent>;
    expect(
      (
        await adapter.searchWorkspace(projectId, {
          kind: 'text',
          query: 'needle',
          workingContents: inherited,
        })
      ).matches,
    ).toHaveLength(1);
  });

  it('uses in-memory JSON for an uncached file and counts it complete without writing an index', async () => {
    await addUncachedFile('file');
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: '申请人',
        workingContents: { file: { title: '申请人' } },
      }),
    ).toMatchObject({
      matches: [
        expect.objectContaining({ fileId: 'file', line: 2, preview: '  "title": "申请人"' }),
      ],
      complete: true,
      searchedFileCount: 1,
    });
    expect(await adapter.searchWorkspace(projectId, { kind: 'text', query: '申请人' })).toEqual({
      matches: [],
      complete: false,
      searchedFileCount: 0,
      unavailableFileIds: ['file'],
    });
  });

  it('backfills a missing index from cached content using the canonical text conversion', async () => {
    await createFile('file', { title: '申请人' }, 'page');
    await useSearchIndex((store) => store.delete('file'), 'readwrite');
    expect(await useSearchIndex((store) => store.get('file'))).toBeUndefined();
    expect(
      await adapter.searchWorkspace(projectId, { kind: 'text', query: '申请人' }),
    ).toMatchObject({
      matches: [expect.objectContaining({ fileId: 'file', line: 2 })],
      complete: true,
      searchedFileCount: 1,
    });
    expect(await useSearchIndex((store) => store.get('file'))).toMatchObject({
      fileId: 'file',
      text: '{\n  "title": "申请人"\n}',
    });
  });

  it('uses a concurrent save completed after the index snapshot without overwriting its newer row', async () => {
    await createFile('file', 'previous needle');
    await useSearchIndex((store) => store.delete('file'), 'readwrite');
    const getAll = IDBObjectStore.prototype.getAll;
    let saved = false;
    const hook = vi.spyOn(IDBObjectStore.prototype, 'getAll').mockImplementation(function (
      ...args
    ) {
      const request = getAll.apply(this, args);
      if (this.name === 'fs_search_index' && this.transaction.mode === 'readonly' && !saved) {
        saved = true;
        request.addEventListener('success', () => {
          const transaction = this.transaction.db.transaction(
            ['fs_content', 'fs_search_index'],
            'readwrite',
          );
          transaction.objectStore('fs_content').put({
            fileId: 'file',
            content: 'latest needle',
            updatedAt: 2,
          });
          transaction.objectStore('fs_search_index').put({
            fileId: 'file',
            text: 'latest needle',
            updatedAt: 2,
          });
        });
      }
      return request;
    });
    try {
      expect(
        await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' }),
      ).toMatchObject({
        matches: [expect.objectContaining({ preview: 'latest needle' })],
        complete: true,
      });
      expect(await useSearchIndex((store) => store.get('file'))).toMatchObject({
        text: 'latest needle',
        updatedAt: 2,
      });
    } finally {
      hook.mockRestore();
    }
  });

  it('does not backfill a saved index when an own working copy already provides the searched text', async () => {
    await createFile('file', 'saved needle');
    await useSearchIndex((store) => store.delete('file'), 'readwrite');
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'needle',
        workingContents: { file: '' },
      }),
    ).toEqual({ matches: [], complete: true, searchedFileCount: 1 });
    expect(await useSearchIndex((store) => store.get('file'))).toBeUndefined();
    expect(await adapter.readFile(projectId, 'file')).toBe('saved needle');
    expect(
      (await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' })).matches,
    ).toHaveLength(1);
  });

  it('reports unavailable files while preserving successful matches', async () => {
    await createFile('available', 'needle');
    await addUncachedFile('unavailable');
    expect(
      await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' }),
    ).toMatchObject({
      matches: [expect.objectContaining({ fileId: 'available' })],
      complete: false,
      searchedFileCount: 1,
      unavailableFileIds: ['unavailable'],
    });
  });

  it('does not silently fall back to saved text when a working copy cannot serialize', async () => {
    await createFile('file', 'saved needle');
    const circular: Record<string, unknown> = {};
    circular.self = circular;
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'text',
        query: 'needle',
        workingContents: { file: circular },
      }),
    ).toEqual({ matches: [], complete: false, searchedFileCount: 0, unavailableFileIds: ['file'] });
  });

  it('retains existing path and regular expression search contracts', async () => {
    await createFile('a-file', 'first\r\nAlpha 42\nBeta 7');
    await createFile('b-file', 'unrelated');
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'path',
        query: 'FILE',
        fileIds: ['a-file'],
      }),
    ).toEqual({
      matches: [{ fileId: 'a-file', path: '/a-file.md' }],
      complete: true,
      searchedFileCount: 1,
    });
    expect(
      await adapter.searchWorkspace(projectId, {
        kind: 'regex',
        query: '^Alpha \\d+$',
      }),
    ).toEqual({
      matches: [{ fileId: 'a-file', path: '/a-file.md', line: 2, preview: 'Alpha 42' }],
      complete: true,
      searchedFileCount: 2,
    });
  });

  it('paginates occurrences and only reports another page when an extra match exists', async () => {
    await createFile('file', 'needle\n'.repeat(101));
    const first = await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' });
    expect(first.matches).toHaveLength(100);
    expect(first.nextCursor).toBe('100');
    const second = await adapter.searchWorkspace(projectId, {
      kind: 'text',
      query: 'needle',
      cursor: first.nextCursor,
    });
    expect(second.matches).toHaveLength(1);
    expect(second.matches[0]?.line).toBe(101);
    expect(second.nextCursor).toBeUndefined();
    const exact = await adapter.searchWorkspace(projectId, {
      kind: 'text',
      query: 'needle',
      limit: 101,
    });
    expect(exact.matches).toHaveLength(101);
    expect(exact.nextCursor).toBeUndefined();
  });

  it('counts only evaluated files when a full result page stops further text matching', async () => {
    await createFile('a-file', 'needle\n'.repeat(101));
    await createFile('z-file', 'unrelated');
    const result = await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' });
    expect(result.matches).toHaveLength(100);
    expect(result.nextCursor).toBe('100');
    expect(result.searchedFileCount).toBe(1);
    expect(result.complete).toBe(true);
  });

  it('returns centered long-line context which includes the actual matched text', async () => {
    await createFile('file', `${'前'.repeat(500)}needle${'后'.repeat(500)}`);
    const match = (await adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' }))
      .matches[0]!;
    expect(match.column).toBe(501);
    expect(match.preview!.length).toBeLessThanOrEqual(240);
    expect(match.preview!.slice(match.matchStart!, match.matchStart! + match.matchLength!)).toBe(
      'needle',
    );
  });

  it('does not initialize IndexedDB for blank text or a pre-cancelled query', async () => {
    const open = vi.spyOn(indexedDB, 'open');
    expect(await adapter.searchWorkspace(projectId, { kind: 'text', query: ' \t' })).toEqual({
      matches: [],
      complete: true,
      searchedFileCount: 0,
    });
    const controller = new AbortController();
    controller.abort(new Error('Custom cancellation reason'));
    await expect(
      adapter.searchWorkspace(projectId, { kind: 'text', query: 'needle' }, controller.signal),
    ).rejects.toMatchObject({ name: 'AbortError' });
    expect(open).not.toHaveBeenCalled();
  });

  it('rejects an in-flight cancelled search instead of returning stale results', async () => {
    await createFile('file', 'needle');
    const controller = new AbortController();
    const pending = adapter.searchWorkspace(
      projectId,
      { kind: 'text', query: 'needle' },
      controller.signal,
    );
    controller.abort();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
