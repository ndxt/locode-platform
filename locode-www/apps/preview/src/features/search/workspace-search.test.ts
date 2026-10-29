import { describe, expect, it, vi } from 'vitest';
import type { FileTabState, FSTreeNode, WorkspaceSearchResult } from '@shenbi/editor-core';
import {
  getPreviewSearchWorkingContent,
  searchPreviewWorkspaceContent,
  type PreviewSearchWorkingContentOptions,
} from './workspace-search';

function file(id: string): FSTreeNode {
  return { id, name: id, path: `/${id}.md`, type: 'file', docType: 'requirement' };
}

function fixture(result: WorkspaceSearchResult = { matches: [], complete: true }) {
  const searchWorkspace = vi.fn(async () => result);
  const controller = new AbortController();
  const getWorkingContent = vi.fn(() => undefined);
  const options = {
    vfs: { searchWorkspace },
    projectId: 'project-a',
    files: [file('visible-a'), file('visible-b')],
    query: 'needle',
    getWorkingContent,
    signal: controller.signal,
  };
  return { searchWorkspace, controller, getWorkingContent, options };
}

describe('searchPreviewWorkspaceContent', () => {
  it('queries the existing text index using only unique visible file ids and ignores hidden results', async () => {
    const test = fixture({
      matches: [
        { fileId: 'visible-a', path: '/a.md', preview: 'needle' },
        { fileId: 'hidden', path: '/secret.md', preview: 'needle' },
      ],
      unavailableFileIds: ['hidden', 'visible-b', 'visible-b'],
      searchedFileCount: 1,
      complete: false,
    });
    const result = await searchPreviewWorkspaceContent({
      ...test.options,
      files: [
        file('visible-a'),
        file('visible-a'),
        file('visible-b'),
        { id: 'directory', name: 'directory', path: '/directory', type: 'directory' },
      ],
    });

    expect(test.searchWorkspace).toHaveBeenCalledWith(
      'project-a',
      {
        kind: 'text',
        query: 'needle',
        fileIds: ['visible-a', 'visible-b'],
        workingContents: {},
        limit: 200,
      },
      test.controller.signal,
    );
    expect(test.getWorkingContent.mock.calls).toEqual([['visible-a'], ['visible-b']]);
    expect(result).toMatchObject({
      matches: [{ fileId: 'visible-a' }],
      failedFileIds: ['visible-b'],
      searchedFiles: 1,
      complete: false,
      truncated: false,
    });
  });

  it('preserves an empty working copy and snapshots object content before awaiting the index', async () => {
    const test = fixture();
    const working = { nested: { text: 'original' } };
    const getWorkingContent = vi.fn((id: string) => (id === 'visible-a' ? '' : working));
    const searching = searchPreviewWorkspaceContent({ ...test.options, getWorkingContent });
    working.nested.text = 'later edit';
    await searching;

    expect(test.searchWorkspace).toHaveBeenCalledWith(
      'project-a',
      expect.objectContaining({
        workingContents: {
          'visible-a': '',
          'visible-b': JSON.stringify({ nested: { text: 'original' } }, null, 2),
        },
      }),
      test.controller.signal,
    );
  });

  it('maps precise line and highlight positions from the native index', async () => {
    const test = fixture({
      matches: [
        {
          fileId: 'visible-a',
          path: '/a.md',
          line: 6,
          column: 300,
          preview: '…context NEEDLE tail…',
          matchStart: 9,
          matchLength: 6,
        },
      ],
      complete: true,
      searchedFileCount: 2,
    });
    await expect(searchPreviewWorkspaceContent(test.options)).resolves.toEqual({
      matches: [
        {
          fileId: 'visible-a',
          lineNumber: 6,
          columnNumber: 300,
          text: '…context NEEDLE tail…',
          matchStart: 9,
          matchLength: 6,
        },
      ],
      searchedFiles: 2,
      failedFileIds: [],
      truncated: false,
      complete: true,
    });
  });

  it('provides safe positions for matches without the newly added offsets', async () => {
    const test = fixture({
      matches: [{ fileId: 'visible-a', path: '/a.md', preview: 'a NEEDLE match', line: 2 }],
      complete: true,
    });
    const result = await searchPreviewWorkspaceContent(test.options);
    expect(result.matches[0]).toEqual({
      fileId: 'visible-a',
      lineNumber: 2,
      columnNumber: 3,
      text: 'a NEEDLE match',
      matchStart: 2,
      matchLength: 6,
    });
  });

  it('exposes pagination, unavailable files and incomplete indexing', async () => {
    const test = fixture({
      matches: [],
      nextCursor: '200',
      complete: false,
      searchedFileCount: 1,
      unavailableFileIds: ['visible-b'],
    });
    await expect(searchPreviewWorkspaceContent(test.options)).resolves.toEqual({
      matches: [],
      searchedFiles: 1,
      failedFileIds: ['visible-b'],
      truncated: true,
      complete: false,
    });
  });

  it('does not query or read working copies for an empty query or an empty file selection', async () => {
    const test = fixture();
    const empty = {
      matches: [],
      searchedFiles: 0,
      failedFileIds: [],
      truncated: false,
      complete: true,
    };
    await expect(searchPreviewWorkspaceContent({ ...test.options, query: '  ' })).resolves.toEqual(
      empty,
    );
    await expect(searchPreviewWorkspaceContent({ ...test.options, files: [] })).resolves.toEqual(
      empty,
    );
    expect(test.searchWorkspace).not.toHaveBeenCalled();
    expect(test.getWorkingContent).not.toHaveBeenCalled();
  });

  it('fails explicitly when the host has no native search capability', async () => {
    const test = fixture();
    await expect(searchPreviewWorkspaceContent({ ...test.options, vfs: {} })).rejects.toThrow(
      '当前工作区未提供全文检索能力',
    );
  });

  it('does not start a search after cancellation', async () => {
    const test = fixture();
    test.controller.abort();
    await expect(searchPreviewWorkspaceContent(test.options)).rejects.toMatchObject({
      name: 'AbortError',
    });
    expect(test.searchWorkspace).not.toHaveBeenCalled();
    expect(test.getWorkingContent).not.toHaveBeenCalled();
  });

  it('handles cancellation triggered by the native index without leaking its rejection', async () => {
    const test = fixture();
    test.searchWorkspace.mockImplementation(() => {
      test.controller.abort();
      return Promise.reject(new DOMException('Index request was aborted.', 'AbortError'));
    });
    await expect(searchPreviewWorkspaceContent(test.options)).rejects.toMatchObject({
      name: 'AbortError',
    });
  });

  it('rejects cancellation immediately and ignores a late result from an index that cannot abort', async () => {
    const test = fixture();
    let resolveIndex!: (result: WorkspaceSearchResult) => void;
    const pending = new Promise<WorkspaceSearchResult>((resolve) => {
      resolveIndex = resolve;
    });
    test.searchWorkspace.mockReturnValue(pending);
    const searching = searchPreviewWorkspaceContent(test.options);
    const rejection = expect(searching).rejects.toMatchObject({ name: 'AbortError' });
    test.controller.abort();
    await rejection;
    resolveIndex({
      matches: [{ fileId: 'visible-a', path: '/a.md', preview: 'needle' }],
      complete: true,
    });
    await Promise.resolve();
  });
});

function workingContentFixture(): PreviewSearchWorkingContentOptions & {
  tab: FileTabState;
} {
  return {
    fileId: 'page-a',
    tab: {
      kind: 'file',
      fileId: 'page-a',
      fileName: 'page-a',
      filePath: '/page-a.page.json',
      docType: 'page',
      isDirty: true,
      loadState: 'ready',
    },
    pageFileId: 'page-a',
    getPageSchema: vi.fn(() => ({ id: 'page-a', body: ['current unsaved page'] })),
    renderer: {
      fileId: 'page-a',
      getWorkingDocument: vi.fn(() => ({ marker: 'current renderer body' })),
    },
    getSessionContent: vi.fn(() => ({ marker: 'session body' })),
  };
}

describe('getPreviewSearchWorkingContent', () => {
  it.each(['loading', 'error'] as const)(
    'leaves a %s page out of overrides even when placeholder state and stale session exist',
    (loadState) => {
      const test = workingContentFixture();
      test.tab.loadState = loadState;
      expect(getPreviewSearchWorkingContent(test)).toBeUndefined();
      expect(test.getPageSchema).not.toHaveBeenCalled();
      expect(test.renderer!.getWorkingDocument).not.toHaveBeenCalled();
      expect(test.getSessionContent).not.toHaveBeenCalled();
    },
  );

  it.each(['page', 'mobile'] as const)(
    'reads current %s schema before the renderer or session',
    (docType) => {
      const test = workingContentFixture();
      test.tab.docType = docType;
      expect(getPreviewSearchWorkingContent(test)).toEqual({
        id: 'page-a',
        body: ['current unsaved page'],
      });
      expect(test.renderer!.getWorkingDocument).not.toHaveBeenCalled();
      expect(test.getSessionContent).not.toHaveBeenCalled();
    },
  );

  it('uses the session for a background page while another page is the current editor state', () => {
    const test = workingContentFixture();
    test.pageFileId = 'other-page';
    test.renderer = null;
    expect(getPreviewSearchWorkingContent(test)).toEqual({ marker: 'session body' });
    expect(test.getPageSchema).not.toHaveBeenCalled();
  });

  it('reads the current renderer working body before its older session mirror', () => {
    const test = workingContentFixture();
    test.tab.docType = 'api';
    expect(getPreviewSearchWorkingContent(test)).toEqual({ marker: 'current renderer body' });
    expect(test.getPageSchema).not.toHaveBeenCalled();
    expect(test.getSessionContent).not.toHaveBeenCalled();
  });

  it('uses the session when the current renderer belongs to another file', () => {
    const test = workingContentFixture();
    test.tab.docType = 'flow';
    test.renderer!.fileId = 'other-flow';
    expect(getPreviewSearchWorkingContent(test)).toEqual({ marker: 'session body' });
    expect(test.renderer!.getWorkingDocument).not.toHaveBeenCalled();
    expect(test.getPageSchema).not.toHaveBeenCalled();
  });

  it('falls back to the session when the current renderer has not registered its working getter', () => {
    const test = workingContentFixture();
    test.tab.docType = 'ontology';
    test.renderer!.getWorkingDocument = vi.fn(() => {
      throw new Error('Working document getter is not registered');
    });
    expect(getPreviewSearchWorkingContent(test)).toEqual({ marker: 'session body' });
    expect(test.getSessionContent).toHaveBeenCalledOnce();
  });

  it('preserves an empty string in the session and returns undefined for a file not yet opened', () => {
    const test = workingContentFixture();
    test.tab.docType = 'requirement';
    test.renderer = null;
    test.getSessionContent = vi.fn(() => '');
    expect(getPreviewSearchWorkingContent(test)).toBe('');
    test.getSessionContent = vi.fn(() => undefined);
    expect(getPreviewSearchWorkingContent({ ...test, tab: undefined })).toBeUndefined();
    expect(test.getPageSchema).not.toHaveBeenCalled();
  });
});
