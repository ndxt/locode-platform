import type { FileContent } from './adapters/file-storage';

export interface WorkspaceTextSearchMatch {
  fileId: string;
  /** One-based line and column in the searched text. */
  lineNumber: number;
  columnNumber: number;
  text: string;
  /** Highlight offsets within text, measured in UTF-16 code units. */
  matchStart: number;
  matchLength: number;
}

export interface WorkspaceTextSearchResult {
  matches: WorkspaceTextSearchMatch[];
  /** Files whose content was successfully read and searched. */
  searchedFiles: number;
  failedFileIds: string[];
  /** More matches exist than the returned result limit. */
  truncated: boolean;
  /** False when any selected file content could not be searched. */
  complete: boolean;
}

const MAX_CONTEXT_LENGTH = 238;

/** The same textual form is used for persistent VFS indexes and unsaved working contents. */
export function fileContentToSearchText(content: FileContent): string {
  return typeof content === 'string' ? content : JSON.stringify(content, null, 2);
}

function createMatch(
  fileId: string,
  lineNumber: number,
  line: string,
  matchIndex: number,
  matchLength: number,
): WorkspaceTextSearchMatch {
  const visibleMatchLength = Math.min(matchLength, MAX_CONTEXT_LENGTH);
  const leadingContext = Math.floor((MAX_CONTEXT_LENGTH - visibleMatchLength) / 2);
  let start = Math.max(0, matchIndex - leadingContext);
  let end = Math.min(line.length, start + MAX_CONTEXT_LENGTH);
  start = Math.max(0, end - MAX_CONTEXT_LENGTH);
  // Avoid cutting a UTF-16 surrogate pair at either context boundary.
  if (start > 0 && /[\uDC00-\uDFFF]/.test(line[start]!)) start -= 1;
  if (end < line.length && /[\uD800-\uDBFF]/.test(line[end - 1]!)) end -= 1;
  const prefix = start > 0 ? '…' : '';
  const suffix = end < line.length ? '…' : '';

  return {
    fileId,
    lineNumber,
    columnNumber: matchIndex + 1,
    text: `${prefix}${line.slice(start, end)}${suffix}`,
    matchStart: matchIndex - start + prefix.length,
    matchLength: Math.min(matchLength, end - matchIndex),
  };
}

/**
 * Finds non-overlapping, case-insensitive literal occurrences in document order.
 * Offsets refer to the displayed context, while line/column refer to the full searched text.
 */
export function findWorkspaceTextMatches(
  fileId: string,
  text: string,
  query: string,
  maxResults = Number.POSITIVE_INFINITY,
): WorkspaceTextSearchMatch[] {
  if (!query.trim() || maxResults <= 0) return [];
  const limit = Number.isNaN(maxResults) ? Number.POSITIVE_INFINITY : Math.floor(maxResults);
  const escapedQuery = query.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const pattern = new RegExp(escapedQuery, 'giu');
  const matches: WorkspaceTextSearchMatch[] = [];
  const lines = text.split(/\r\n|\n|\r/);
  for (let lineIndex = 0; lineIndex < lines.length; lineIndex += 1) {
    const line = lines[lineIndex]!;
    pattern.lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = pattern.exec(line)) !== null) {
      matches.push(createMatch(fileId, lineIndex + 1, line, match.index, match[0].length));
      if (matches.length >= limit) return matches;
    }
  }
  return matches;
}
