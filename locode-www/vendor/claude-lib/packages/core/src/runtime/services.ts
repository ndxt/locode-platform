import type { ModelAdapter } from '../adapters/types.js';
import type { RuntimeAttachment, RuntimeContentBlock } from '../protocol/events.js';
import type {
  AttachmentRuntimeOptions,
  MemoryRuntimeOptions,
  WebFetchRuntimeOptions,
} from './types.js';
import type { WorkspaceAdapter } from '../adapters/types.js';

export type MaybePromise<T> = T | Promise<T>;

export interface PreparedRuntimeAttachments {
  text: string;
  contentBlocks?: RuntimeContentBlock[];
  records: AttachmentRecord[];
}

export interface AttachmentRecord {
  id: string;
  hash: string;
  type: RuntimeAttachment['type'];
  name: string;
  mimeType?: string;
  size: number;
  createdAt: string;
  updatedAt: string;
  sourceUri?: string;
  blobPath: string;
  textPath?: string;
  textChars: number;
  textExtracted: boolean;
  extractionError?: string;
  sessions: string[];
  summary: string;
}

export interface AttachmentTextReadResult {
  record: AttachmentRecord;
  content: string;
  startLine: number;
  totalLines: number;
}

export interface AttachmentSearchResult {
  record: AttachmentRecord;
  snippet: string;
  index: number;
}

export interface RuntimeAttachmentService {
  prepare(
    text: string,
    attachments: RuntimeAttachment[] | undefined,
  ): Promise<PreparedRuntimeAttachments>;
  list(): Promise<AttachmentRecord[]>;
  readText(
    id: string,
    options?: { offsetLine?: number; limitLines?: number },
  ): Promise<AttachmentTextReadResult>;
  search(query: string, options?: { maxResults?: number }): Promise<AttachmentSearchResult[]>;
}

export interface RuntimeMemoryService {
  loadSystemPromptBlock(): Promise<string | undefined>;
}

export type WebFetchResult =
  | {
      type: 'content';
      url: string;
      finalUrl: string;
      status: number;
      statusText: string;
      contentType: string;
      bytes: number;
      markdown: string;
      persistedPath?: string;
      persistedSize?: number;
      fromCache?: boolean;
    }
  | {
      type: 'redirect';
      originalUrl: string;
      redirectUrl: string;
      status: number;
      statusText: string;
    };

export interface RuntimeWebFetchService {
  fetch(url: string, signal?: AbortSignal): Promise<WebFetchResult>;
  applyPrompt(
    prompt: string,
    markdown: string,
    signal: AbortSignal,
    sessionId?: string,
  ): Promise<string>;
}

export interface RuntimeServiceFactories {
  createAttachmentService?(input: {
    sessionId: string;
    cwd: string;
    currentDirectory: string;
    workspace: WorkspaceAdapter;
    options?: AttachmentRuntimeOptions;
  }): MaybePromise<RuntimeAttachmentService>;
  createMemoryService?(input: {
    cwd: string;
    currentDirectory: string;
    workspace: WorkspaceAdapter;
    options?: MemoryRuntimeOptions;
  }): MaybePromise<RuntimeMemoryService>;
  createWebFetchService?(input: {
    model?: string;
    modelAdapter: ModelAdapter;
    options?: WebFetchRuntimeOptions;
  }): MaybePromise<RuntimeWebFetchService>;
}
