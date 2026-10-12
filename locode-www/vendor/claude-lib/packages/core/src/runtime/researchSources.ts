import type { WebSearchSource } from '../adapters/types.js';

export interface ResearchSourceScope {
  applicationId: string;
  topUnit: string;
  sessionId: string;
  /** Stable native user identity digest, supplied by the host rather than tool arguments. */
  ownerFingerprint: string;
}

export type ResearchDocumentInput =
  | { kind: 'text'; text: string; title?: string }
  | { kind: 'upload'; bytes: Uint8Array; name: string; mimeType?: string }
  | { kind: 'local'; path: string }
  | { kind: 'attachment'; attachmentId: string }
  | { kind: 'platform-file'; fileId: string };

export interface ResearchSourceReceipt {
  sourceId: string;
  kind: 'text' | 'document' | 'web';
  uri: string;
  title: string;
  contentHash: string;
  totalChars: number;
  createdAt: string;
  origin: 'input' | 'upload' | 'attachment' | 'local' | 'platform-file' | 'web';
  mimeType?: string;
  originalUrl?: string;
  finalUrl?: string;
}

export interface ResearchSourceReadInput {
  sourceId: string;
  cursor?: string;
  /** The frozen content identity returned when this source was imported. */
  expectedHash?: string;
  /** Character count, bounded by the trusted host's page budget. */
  limit?: number;
}

export interface ResearchSourcePage extends ResearchSourceReceipt {
  content: string;
  startOffset: number;
  endOffset: number;
  hasMore: boolean;
  nextCursor?: string;
}

export interface ResearchSourceRedirect {
  type: 'redirect';
  originalUrl: string;
  redirectUrl: string;
  status: number;
  /** The caller must explicitly select the redirect URL for a new fetch. */
  requiresExplicitFollow: true;
}

export interface ResearchSearchInput {
  query: string;
  maxResults?: number;
  domains?: string[];
}

export type ResearchSearchProviderResult =
  | { status: 'ok'; sources: WebSearchSource[] }
  | { status: 'unsupported' | 'not_configured'; reason: string };

export type ResearchSearchProvider = (input: {
  query: string;
  maxResults: number;
  domains?: string[];
  scope: Readonly<ResearchSourceScope>;
  signal?: AbortSignal;
}) => Promise<ResearchSearchProviderResult>;

export type ResearchSearchResult =
  | { status: 'ok' | 'empty'; query: string; sources: WebSearchSource[] }
  | { status: 'not_configured' | 'unsupported'; query: string; sources: []; reason: string }
  | { status: 'failed'; query: string; sources: []; error: ResearchSourceFailure };

export interface ResearchSourceService {
  extract(input: ResearchDocumentInput, signal?: AbortSignal): Promise<ResearchSourceReceipt>;
  fetch(
    input: { url: string },
    signal?: AbortSignal,
  ): Promise<ResearchSourceReceipt | ResearchSourceRedirect>;
  search(input: ResearchSearchInput, signal?: AbortSignal): Promise<ResearchSearchResult>;
  read(input: ResearchSourceReadInput, signal?: AbortSignal): Promise<ResearchSourcePage>;
}

export type ResearchSourceErrorCode =
  | 'RESEARCH_SCOPE_INVALID'
  | 'RESEARCH_INPUT_INVALID'
  | 'RESEARCH_SOURCE_NOT_FOUND'
  | 'RESEARCH_SOURCE_CHANGED'
  | 'RESEARCH_STORAGE_FAILED'
  | 'RESEARCH_CURSOR_INVALID'
  | 'RESEARCH_SOURCE_LIMIT'
  | 'RESEARCH_EXTRACTION_EMPTY'
  | 'RESEARCH_EXTRACTION_FAILED'
  | 'RESEARCH_LOCAL_DISABLED'
  | 'RESEARCH_LOCAL_INVALID'
  | 'RESEARCH_FILE_UNAVAILABLE'
  | 'RESEARCH_FETCH_UNAVAILABLE'
  | 'RESEARCH_FETCH_BLOCKED'
  | 'RESEARCH_FETCH_FAILED'
  | 'RESEARCH_FETCH_UNSUPPORTED'
  | 'RESEARCH_SEARCH_FAILED';

export interface ResearchSourceFailure {
  code: ResearchSourceErrorCode;
  message: string;
  retryable: boolean;
}

export class ResearchSourceError extends Error implements ResearchSourceFailure {
  constructor(
    readonly code: ResearchSourceErrorCode,
    message: string,
    readonly retryable = false,
  ) {
    super(message);
    this.name = 'ResearchSourceError';
  }
}

export interface ResearchSourceSnapshot {
  receipt: ResearchSourceReceipt;
  scope: ResearchSourceScope;
  content: string;
}

export const DEFAULT_RESEARCH_PAGE_CHARS = 4_000;
export const MAX_RESEARCH_PAGE_CHARS = 20_000;

export function sameResearchSourceScope(
  left: ResearchSourceScope,
  right: ResearchSourceScope,
): boolean {
  return (
    left.applicationId === right.applicationId &&
    left.topUnit === right.topUnit &&
    left.sessionId === right.sessionId &&
    left.ownerFingerprint === right.ownerFingerprint
  );
}

/** Pure bounded pagination; the service must check ownership before invoking this helper. */
export function paginateResearchSource(
  snapshot: ResearchSourceSnapshot,
  input: ResearchSourceReadInput,
  maxChars = DEFAULT_RESEARCH_PAGE_CHARS,
): ResearchSourcePage {
  const receipt = snapshot.receipt;
  if (input.sourceId !== receipt.sourceId) {
    throw new ResearchSourceError(
      'RESEARCH_SOURCE_NOT_FOUND',
      'Research source is not available in this scope.',
    );
  }
  if (input.expectedHash !== undefined && input.expectedHash !== receipt.contentHash) {
    throw new ResearchSourceError(
      'RESEARCH_SOURCE_CHANGED',
      'Research source content hash does not match.',
    );
  }
  if (!Number.isSafeInteger(maxChars) || maxChars < 1 || maxChars > MAX_RESEARCH_PAGE_CHARS) {
    throw new ResearchSourceError('RESEARCH_INPUT_INVALID', 'Invalid research source page budget.');
  }
  const requested = input.limit ?? maxChars;
  if (!Number.isSafeInteger(requested) || requested < 1) {
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research source limit must be a positive integer.',
    );
  }
  let startOffset = 0;
  if (input.cursor !== undefined) {
    const cursor = parseResearchCursor(input.cursor);
    if (
      cursor.sourceId !== receipt.sourceId ||
      cursor.contentHash !== receipt.contentHash ||
      cursor.offset > snapshot.content.length ||
      splitsCharacter(snapshot.content, cursor.offset)
    ) {
      throw new ResearchSourceError(
        'RESEARCH_CURSOR_INVALID',
        'Research cursor does not match this source snapshot.',
      );
    }
    startOffset = cursor.offset;
  }
  let endOffset = Math.min(snapshot.content.length, startOffset + Math.min(requested, maxChars));
  if (splitsCharacter(snapshot.content, endOffset)) endOffset -= 1;
  if (endOffset === startOffset && startOffset < snapshot.content.length) {
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research page limit is too small for the current character.',
    );
  }
  const hasMore = endOffset < snapshot.content.length;
  return {
    ...receipt,
    content: snapshot.content.slice(startOffset, endOffset),
    startOffset,
    endOffset,
    hasMore,
    ...(hasMore
      ? {
          nextCursor: JSON.stringify({
            sourceId: receipt.sourceId,
            contentHash: receipt.contentHash,
            offset: endOffset,
          }),
        }
      : {}),
  };
}

function splitsCharacter(content: string, offset: number): boolean {
  if (offset < 1 || offset >= content.length) return false;
  const previous = content.charCodeAt(offset - 1);
  const next = content.charCodeAt(offset);
  return previous >= 0xd800 && previous <= 0xdbff && next >= 0xdc00 && next <= 0xdfff;
}

/** Literal URL checks only. DNS and actual connection policy belong to the configured fetcher. */
export function parseResearchPublicUrl(value: string): URL {
  if (typeof value !== 'string' || value.length > 4_096)
    throw new ResearchSourceError(
      'RESEARCH_INPUT_INVALID',
      'Research URL must contain at most 4096 characters.',
    );
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ResearchSourceError('RESEARCH_INPUT_INVALID', 'Research URL is invalid.');
  }
  const hostname = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (
    !['http:', 'https:'].includes(url.protocol) ||
    url.username ||
    url.password ||
    hostname === 'localhost' ||
    hostname.endsWith('.localhost') ||
    hostname.endsWith('.local') ||
    ((hostname.includes(':') || /^\d+(?:\.\d+){3}$/.test(hostname)) &&
      !isPublicResearchAddress(hostname))
  ) {
    throw new ResearchSourceError(
      'RESEARCH_FETCH_BLOCKED',
      'Research fetch permits public HTTP(S) URLs without credentials.',
    );
  }
  url.hash = '';
  return url;
}

export function isPublicResearchAddress(address: string): boolean {
  if (/^\d+(?:\.\d+){3}$/.test(address)) {
    const parts = address.split('.').map(Number);
    if (parts.some((part) => part > 255)) return false;
    const [a, b, c] = parts;
    return (
      a !== 0 &&
      a !== 10 &&
      a !== 127 &&
      a! < 224 &&
      !(a === 100 && b! >= 64 && b! <= 127) &&
      !(a === 169 && b === 254) &&
      !(a === 172 && b! >= 16 && b! <= 31) &&
      !(a === 192 && b === 168) &&
      !(a === 192 && b === 0 && (c === 0 || c === 2)) &&
      !(a === 198 && (b === 18 || b === 19 || (b === 51 && c === 100))) &&
      !(a === 203 && b === 0 && c === 113)
    );
  }
  try {
    new URL(`http://[${address}]/`);
  } catch {
    return false;
  }
  const lower = address.toLowerCase();
  return (
    /^[23][0-9a-f]{3}:/.test(lower) && !/^2001:(?:db8|0):/.test(lower) && !lower.startsWith('2002:')
  );
}

function parseResearchCursor(value: string): {
  sourceId: string;
  contentHash: string;
  offset: number;
} {
  let parsed: unknown;
  try {
    if (typeof value !== 'string' || value.length > 1_024) throw new Error();
    parsed = JSON.parse(value);
  } catch {
    throw new ResearchSourceError('RESEARCH_CURSOR_INVALID', 'Invalid research source cursor.');
  }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
    throw new ResearchSourceError('RESEARCH_CURSOR_INVALID', 'Invalid research source cursor.');
  }
  const record = parsed as Record<string, unknown>;
  if (
    Object.keys(record).length !== 3 ||
    typeof record.sourceId !== 'string' ||
    typeof record.contentHash !== 'string' ||
    !Number.isSafeInteger(record.offset) ||
    (record.offset as number) < 0
  ) {
    throw new ResearchSourceError('RESEARCH_CURSOR_INVALID', 'Invalid research source cursor.');
  }
  return {
    sourceId: record.sourceId,
    contentHash: record.contentHash,
    offset: record.offset as number,
  };
}
