import { createDisplayError } from '@shenbi/i18n/core';
import { previewText } from '../../frontend-i18n';
import {
  fileContentToSearchText,
  isFileTabState,
  isFileTabUnavailable,
  isPageSchemaDocType,
  type FileContent,
  type FSTreeNode,
  type TabState,
  type VirtualFileSystemAdapter,
  type WorkspaceSearchMatch,
  type WorkspaceTextSearchMatch,
  type WorkspaceTextSearchResult,
} from '@shenbi/editor-core';

export interface PreviewWorkspaceContentSearchOptions {
  vfs: Pick<VirtualFileSystemAdapter, 'searchWorkspace'>;
  projectId: string;
  /** Visible files after the search palette's file-type filter has been applied. */
  files: readonly FSTreeNode[];
  query: string;
  getWorkingContent: (fileId: string) => FileContent | undefined;
  signal: AbortSignal;
}

export interface PreviewSearchWorkingContentOptions {
  fileId: string;
  tab: TabState | undefined;
  pageFileId: string | undefined;
  getPageSchema: () => FileContent;
  renderer: { fileId: string; getWorkingDocument: () => FileContent } | null;
  getSessionContent: () => FileContent | undefined;
}

/** Loading tabs carry placeholder editor state; let the index read their actual saved body. */
export function getPreviewSearchWorkingContent(
  options: PreviewSearchWorkingContentOptions,
): FileContent | undefined {
  const { fileId, tab, pageFileId, getPageSchema, renderer, getSessionContent } = options;
  if (isFileTabUnavailable(tab)) return undefined;
  if (
    isFileTabState(tab) &&
    tab.fileId === fileId &&
    isPageSchemaDocType(tab.docType) &&
    pageFileId === fileId
  ) {
    return getPageSchema();
  }
  if (renderer?.fileId === fileId) {
    try {
      return renderer.getWorkingDocument();
    } catch {
      // Renderers without a working-document getter still maintain their document session.
    }
  }
  return getSessionContent();
}

const SEARCH_RESULT_LIMIT = 200;

function throwIfAborted(signal: AbortSignal): void {
  if (signal.aborted) {
    throw signal.reason ?? new DOMException('The workspace search was aborted.', 'AbortError');
  }
}

function waitWithSignal<T>(promise: Promise<T>, signal: AbortSignal): Promise<T> {
  return new Promise((resolve, reject) => {
    const handleAbort = () => {
      signal.removeEventListener('abort', handleAbort);
      reject(signal.reason ?? new DOMException('The workspace search was aborted.', 'AbortError'));
    };
    promise.then(
      (result) => {
        signal.removeEventListener('abort', handleAbort);
        resolve(result);
      },
      (error: unknown) => {
        signal.removeEventListener('abort', handleAbort);
        reject(error);
      },
    );
    if (signal.aborted) {
      handleAbort();
      return;
    }
    signal.addEventListener('abort', handleAbort, { once: true });
  });
}

function integerOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? Math.floor(value) : fallback;
}

function toTextMatch(match: WorkspaceSearchMatch, query: string): WorkspaceTextSearchMatch {
  const text = match.preview ?? '';
  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const fallbackStart = new RegExp(escapedQuery, 'iu').exec(text)?.index ?? 0;
  const matchStart = Math.min(text.length, Math.max(0, integerOr(match.matchStart, fallbackStart)));
  const matchLength = Math.min(
    text.length - matchStart,
    Math.max(0, integerOr(match.matchLength, query.length)),
  );
  return {
    fileId: match.fileId,
    lineNumber: Math.max(1, integerOr(match.line, 1)),
    columnNumber: Math.max(1, integerOr(match.column, fallbackStart + 1)),
    text,
    matchStart,
    matchLength,
  };
}

/** Search the host's existing index, substituting immutable snapshots of open working copies. */
export async function searchPreviewWorkspaceContent(
  options: PreviewWorkspaceContentSearchOptions,
): Promise<WorkspaceTextSearchResult> {
  const { vfs, projectId, files, query, getWorkingContent, signal } = options;
  throwIfAborted(signal);
  const fileIds = [...new Set(files.filter((file) => file.type === 'file').map((file) => file.id))];
  if (!query.trim() || fileIds.length === 0) {
    return {
      matches: [],
      searchedFiles: 0,
      failedFileIds: [],
      truncated: false,
      complete: true,
    };
  }
  if (!vfs.searchWorkspace)
    throw createDisplayError(() => previewText('thisWorkspaceDoesNotProvideFullTextSearch'));

  const workingContents: Record<string, FileContent> = Object.create(null);
  for (const fileId of fileIds) {
    throwIfAborted(signal);
    const content = getWorkingContent(fileId);
    if (content !== undefined) workingContents[fileId] = fileContentToSearchText(content);
  }
  throwIfAborted(signal);
  const result = await waitWithSignal(
    vfs.searchWorkspace(
      projectId,
      { kind: 'text', query, fileIds, workingContents, limit: SEARCH_RESULT_LIMIT },
      signal,
    ),
    signal,
  );
  throwIfAborted(signal);

  const allowedIds = new Set(fileIds);
  const failedFileIds = [...new Set(result.unavailableFileIds?.filter((id) => allowedIds.has(id)))];
  const matches = result.matches.filter((match) => allowedIds.has(match.fileId));
  const knownSearchedFiles = result.complete
    ? fileIds.length - failedFileIds.length
    : new Set(matches.map((match) => match.fileId)).size;
  return {
    matches: matches.slice(0, SEARCH_RESULT_LIMIT).map((match) => toTextMatch(match, query)),
    searchedFiles: Math.min(
      fileIds.length,
      Math.max(0, integerOr(result.searchedFileCount, knownSearchedFiles)),
    ),
    failedFileIds,
    truncated: Boolean(result.nextCursor) || matches.length > SEARCH_RESULT_LIMIT,
    complete: result.complete,
  };
}
